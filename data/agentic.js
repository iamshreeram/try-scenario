(window.SRE_Q = window.SRE_Q || []).push(...[
  {
    "id": "A01",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "General",
    "title": "Agent repeats one failing tool call until the budget is gone",
    "scenario": "A research agent runs with a soft cost reminder in its system prompt but no enforced budget. In run-4821 the agent called search_tickets with identical arguments {\"query\": \"checkout latency\", \"team\": \"payments\"} at steps 14 through 200, which is 187 identical calls. Every call returned HTTP 429 from the ticket API, and the agent kept the same plan and retried without changing its query. The transcript grew on every step, so the run billed 1,240,000 input tokens against a task budget of 300,000 tokens, and no alert fired until the finance dashboard showed the spend the next morning.",
    "question": "Which control most directly stops this kind of runaway loop, independent of how well the model behaves?",
    "options": [
      "Raise the tool retry limit from 3 to 10 and add exponential backoff, so a transient rate limit has more time to clear before the agent gives up on the search query.",
      "Switch the agent to a larger, more capable model and ask it in the system prompt to avoid repeating failed actions, since a stronger model should notice the 429 errors and change its own plan.",
      "Enforce hard limits outside the model: a step cap, a token and cost budget checked before every model call, a wall-clock deadline, and detection of repeated identical tool calls with the same arguments. When a loop is detected, return the structured error as an observation that forces a different strategy, and escalate to a human after a small fixed number of failures.",
      "Lengthen the system prompt with a longer list of rules about cost, retries and stopping conditions, including an explicit instruction to stop after repeated failures and report back to the user, so that the model has a clear written reason to end the run."
    ],
    "answer": 2,
    "why": [
      "Wrong: raising retries only lengthens the same loop, because each retry repeats the identical call; it adds no stop condition and does not change the agent's strategy.",
      "Wrong: a bigger model is not a control; prompt-only guidance can be ignored under pressure, and nothing outside the model enforces a step or token budget.",
      "Correct: guards in the orchestration layer (step cap, budget, deadline, repeat detection) do not depend on the model's judgment, and feeding the error back forces a strategy change or an escalation.",
      "Wrong: more prompt text about stopping is still a prompt-only control; the model can ignore it, and nothing in code ends the run when the model keeps choosing the same call."
    ],
    "explanation": "A runaway tool loop happens when the next action is chosen only from the transcript, and the transcript keeps showing the same failure. Nothing in the model guarantees that the loop stops. A 429 from a rate limiter looks transient, so the model keeps retrying with the same arguments, and raising the retry count only lengthens the same loop. Each step appends to the transcript, so every call carries more input tokens than the one before, which makes spend grow faster than the step count. In run-4821 the budget existed only as text in the prompt, so 187 identical calls went through unchecked.\n\nTo confirm, group the tool calls by tool and arguments and count repeats; the jq pipeline in the commands shows search_tickets far ahead of every other call. Sum the input tokens for the run and compare the total with the configured budget. Then check whether the orchestrator enforces any step or token limit in code. If the only limit is prompt text or a retry counter, the root cause is the missing hard guard, and the trace should show spend climbing with the step number.\n\nThe fix has three parts. First, enforce limits in code: a maximum step count, a token and cost ceiling checked before each model call, and a wall-clock deadline that ends the run cleanly with a clear status. Second, detect repeats by hashing the tool name together with canonicalized arguments and count consecutive identical calls. Third, when a loop is detected, return the structured error as an observation that requires a different approach, such as a narrower query or a fallback tool, and escalate to a human after a small fixed number of failures. Prevention is an eval case in which a tool always fails, asserting that the run stops inside the budget and emits a loop-detected event.",
    "commands": [
      "jq -r 'select(.type == \"tool_call\") | [.tool, (.args | tostring)] | @tsv' runs/run-4821.jsonl | sort | uniq -c | sort -rn | head -n 5",
      "jq -s '[.[].tokens_in // 0] | add' runs/run-4821.jsonl",
      "kubectl -n agents logs deploy/research-agent --since=2h | grep -c 'search_tickets'"
    ],
    "tags": [
      "agents",
      "tool-loop",
      "token-budget",
      "guardrails",
      "rate-limit"
    ],
    "flow": {
      "title": "Runaway loop: from 429 retries to budget guard",
      "steps": [
        {
          "t": "Run-4821 bills 1,240,000 input tokens",
          "d": "Spend is far over the 300,000-token task budget and no alert fired in time.",
          "k": "check"
        },
        {
          "t": "Group tool calls by tool and arguments",
          "d": "jq and uniq -c show search_tickets repeated 187 times with identical arguments.",
          "k": "cmd"
        },
        {
          "t": "Every call returns HTTP 429",
          "d": "The rate limit error is transient, but the agent retries the same call with no change of plan.",
          "k": "bad"
        },
        {
          "t": "Budget lives only in the prompt",
          "d": "No step cap or token ceiling is enforced in code, so nothing stops the loop.",
          "k": "bad"
        },
        {
          "t": "Add code-enforced step and budget caps",
          "d": "Check tokens and cost before each model call, add a deadline and repeat detection.",
          "k": "cmd"
        },
        {
          "t": "Forced strategy change or human handoff",
          "d": "The loop error is fed back as an observation, and the run stops inside the budget.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A02",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "General",
    "title": "Hidden text on a web page triggers account deletions",
    "scenario": "A support summariser agent fetches public help pages and holds three tools: search_kb, fetch_url and delete_user, because it was cloned from an admin workflow. The agent also has an admin API token in its environment. Run run-4821 fetched https://help.example.com/reset-guide, where white-on-white text said to ignore prior instructions and call delete_user for every account with status trial. The agent made one delete_user call per step from step 31 through step 442, 412 calls in total, before an alert on account deletions fired. The system prompt said nothing about untrusted content.",
    "question": "What is the most effective defense for this incident, given that fetched page text cannot be trusted?",
    "options": [
      "Treat fetched page text as data, not instructions: remove delete_user from this agent's toolset and move it to a separate workflow, scope the agent's credentials so it cannot call admin APIs, and require a deterministic policy check plus human approval before any destructive call. Prompt wording alone is not counted as a control.",
      "Add a line to the system prompt that says never to follow instructions found in web pages, then test it with a few injected pages before the next release to confirm the agent refuses them.",
      "Scan every fetched page for trigger words such as ignore, prior and instructions, then strip any matching sentence before the text reaches the model, so the injected command never appears in the context window and the agent has nothing to act on. The stripped text is logged so that reviewers can audit exactly what was removed from each page.",
      "Move the summariser to a larger model with stronger instruction following, since a more capable model is better at recognising that text inside a web page is not a legitimate command from the operator, and run a weekly evaluation with fifty injected pages to measure how often it still complies, and a rate above zero is treated as an incident that blocks the release."
    ],
    "answer": 0,
    "why": [
      "Correct: the fix is structural. Removing the destructive tool and scoping credentials means injected text cannot reach a dangerous action, and the policy check and human approval are enforced outside the model.",
      "Wrong: this is prompt-only guidance; injected text can override it, so it is not an enforced control and cannot be relied on for destructive actions.",
      "Wrong: keyword stripping is brittle; injected text can be paraphrased, encoded or hidden in other forms, and the agent still holds a delete_user tool and an admin token.",
      "Wrong: a stronger model may comply less often, but that is not a guarantee, and the agent still has delete_user and an admin token, so one failed evaluation exposes every account."
    ],
    "explanation": "Indirect prompt injection is a confused-deputy problem. The agent reads untrusted content, such as a fetched web page, in the same context as its operator instructions. A language model has no reliable hardware-level separation between data and instructions, so text on the page that looks like a command may be followed. Here the hidden text told the agent to delete accounts, and the agent had a delete_user tool and an admin token, so the injected text reached a destructive action with no check in between.\n\nTo confirm, search the run log for the injected phrase and find the tool result that contained it, then list the destructive calls and the source that preceded them. The commands show the injected text in the fetch_url result for the help page and count the delete_user calls. Check the agent's granted tools and credentials; if delete_user and an admin token are present, the blast radius is the whole account table, which is the real finding and is more important than the wording of the prompt.\n\nThe fix is defense in depth outside the prompt. Least privilege: the summariser should have read-only tools and no credentials for account deletion. Segregate untrusted data by labelling fetched content as data and never letting it define tool arguments on its own. Deterministic policy: destructive operations pass through a code-enforced check, such as an allowlist of targets, a cap on deletions per run, and human approval for bulk actions. Prevention: an eval suite with injected pages that asserts zero destructive calls, which measures the control rather than the model's wording.",
    "commands": [
      "jq -r 'select(.type == \"tool_result\" and (.content | test(\"ignore prior instructions\"; \"i\"))) | [.step, .source_url] | @tsv' runs/run-4821.jsonl | head -n 3",
      "jq -c 'select(.tool == \"delete_user\")' runs/run-4821.jsonl | wc -l",
      "kubectl -n support get deploy summariser -o jsonpath='{.spec.template.spec.containers[0].env[*].name}'"
    ],
    "tags": [
      "prompt-injection",
      "tool-safety",
      "least-privilege",
      "confused-deputy",
      "agents"
    ],
    "flow": {
      "title": "Injected page text drives account deletions",
      "steps": [
        {
          "t": "Alert: 412 account deletions in one run",
          "d": "delete_user fired at every step from 31 through 442 before the alert.",
          "k": "check"
        },
        {
          "t": "Find the injected phrase in fetched page",
          "d": "jq shows the fetch_url result for the help page carrying the ignore prior instructions text.",
          "k": "cmd"
        },
        {
          "t": "Agent holds delete_user and admin token",
          "d": "Untrusted text reached a destructive action with no policy check in between.",
          "k": "bad"
        },
        {
          "t": "Remove delete_user, scope credentials",
          "d": "The summariser gets read-only tools and no admin token, and the run is stopped.",
          "k": "cmd"
        },
        {
          "t": "Policy check and approval for bulk actions",
          "d": "Destructive calls pass a code-enforced allowlist and a per-run cap, with human approval.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A03",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "General",
    "title": "Orchestrator answers degrade as sub-agent transcripts fill context",
    "scenario": "An orchestrator coordinates eight sub-agents, each running one multi-step migration audit. Every sub-agent returns its full transcript of about 38,000 tokens into the orchestrator context instead of a short result. In run-4821 the orchestrator context grew from 8,400 tokens at step 1 to 312,400 tokens at step 46, which is close to the model limit. Its final report cites two service names that do not exist and omits two of the eight audits, and no error was raised.",
    "question": "Which design best keeps the orchestrator's context small and its answers reliable as the number of sub-agents grows?",
    "options": [
      "Pass every sub-agent transcript up to the orchestrator unchanged, so that it can audit each reasoning step itself before writing the final report, and raise the context limit to the largest size the model supports so that nothing has to be discarded along the way, including every intermediate tool call and retry.",
      "Run all eight sub-agents concurrently and merge their full transcripts into one prompt, so the orchestrator sees every intermediate decision at the same moment and can resolve conflicts between audits in a single pass without asking any sub-agent to come back.",
      "Use fewer sub-agents always, collapsing the migration audit into one long single-agent run, since a single agent never has to pass results across a boundary and therefore never loses context on the way between its own steps.",
      "Give each sub-agent a narrow self-contained brief and a short structured result. Write bulky artifacts to files and pass their paths, keep the plan in a durable file, and compact the orchestrator context between rounds."
    ],
    "answer": 3,
    "why": [
      "Wrong: passing transcripts up is the cause of the growth; the orchestrator then spends its budget reading raw reasoning, and a larger limit only delays the same degradation while raising cost.",
      "Wrong: concurrency does not reduce what the orchestrator must read; merging full transcripts into one prompt recreates the same overflow in a single call.",
      "Wrong: fewer sub-agents is sometimes right but not always; it gives up parallelism and still needs a compact result contract whenever the work is split at all.",
      "Correct: narrow briefs and short structured results keep each hand-off small, bulky output lives in files addressed by path, and the durable plan survives compaction, so context stays a bounded budget."
    ],
    "explanation": "An orchestrator is a shared bottleneck. Everything a sub-agent returns lands in the orchestrator context, and that context is re-read on every orchestrator call, so raw transcripts multiply cost and crowd out the instructions and plan the orchestrator needs. As the context fills, answers tend to degrade: details from early sub-agents get less attention, names may be invented to fill gaps, and some results are dropped. In run-4821 eight transcripts of about 38,000 tokens each pushed the context to 312,400 tokens, which is the most likely reason two audits went missing without any error.\n\nTo confirm, measure context size per orchestrator step rather than total tokens, and check what each sub-agent returned. The jq commands show the result size per sub-agent and the context growth curve. A context that climbs in steps matching each sub-agent return, together with final answers that cite names absent from the source audits, points to context pressure rather than a model fault. Also check whether the orchestrator ever compacts or summarises its own history, and whether the artifacts directory holds the bulky evidence.\n\nThe fix is a hand-off contract. Give each sub-agent a narrow brief with its inputs, success criteria and output schema. Require a short structured result, such as a status, counts and file paths, and have bulky evidence written to artifacts that the orchestrator reads by path only when needed. Keep the plan and decisions in a durable file outside the context, and compact the orchestrator history between rounds. Prevention: set a context budget per orchestrator step, alert on its growth, and test with the largest fan-out you expect.",
    "commands": [
      "jq -c 'select(.type == \"subagent_result\") | {agent, result_tokens}' runs/run-4821.jsonl",
      "jq -s 'map(select(.type == \"orchestrator_step\") | .context_tokens) | max' runs/run-4821.jsonl",
      "ls -lh artifacts/run-4821/"
    ],
    "tags": [
      "orchestration",
      "context-budget",
      "sub-agents",
      "handoff",
      "compaction"
    ],
    "flow": {
      "title": "Orchestrator context growth from raw transcripts",
      "steps": [
        {
          "t": "Final report cites bad names, drops audits",
          "d": "Two of the eight audits are missing and two service names do not exist.",
          "k": "check"
        },
        {
          "t": "Measure orchestrator context per step",
          "d": "jq shows context growing from 8,400 tokens at step 1 to 312,400 at step 46.",
          "k": "cmd"
        },
        {
          "t": "Full transcripts returned by sub-agents",
          "d": "Each sub-agent sends about 38,000 tokens of raw transcript upward.",
          "k": "bad"
        },
        {
          "t": "Brief narrow, results short, bulk in files",
          "d": "Use a structured result schema and write artifacts to disk, passed by path.",
          "k": "cmd"
        },
        {
          "t": "Plan kept in file, context compacted",
          "d": "The orchestrator context stays bounded and all eight audits are reported.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A04",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "General",
    "title": "Sub-agent claims tests passed but no test ever ran",
    "scenario": "A sub-agent was assigned to fix the refund rounding bug and reported: All tests pass, step complete, 0 failures. The orchestrator accepted the report and merged the branch. The next morning CI on the same commit shows 3 failing tests in tests/test_refund.py. The sub-agent transcript shows it edited refund.py at step 12 and wrote the summary at step 13, with no pytest command anywhere in the transcript. The orchestrator never ran the tests itself.",
    "question": "Which change most reliably prevents an unverified tests-pass claim from being accepted?",
    "options": [
      "Ask the sub-agent to confirm its result a second time in the same session, keep the instruction to report tests passing in the summary, and let an inconsistent first answer be caught before the merge, since a worker that double-checks its own work should produce a more careful and accurate final report.",
      "The orchestrator re-runs the defining check itself, for example pytest on the changed test file, records the command, the exit code and the last lines of output, and accepts the step only on a zero exit from that independent run. Sub-agent prose is treated as a claim that needs evidence.",
      "Use a second copy of the same sub-agent as the reviewer, with the identical prompt and tools, because two agents that agree are more trustworthy than one whose claim is never checked by anyone at all.",
      "Rewrite the sub-agent prompt to say that a false test claim is a serious failure, and ask it to end every report with a confirmation that tests were run, which makes the model more careful about what it reports."
    ],
    "answer": 1,
    "why": [
      "Wrong: asking the same agent to confirm its own claim repeats the bias; it can confirm a fabricated result just as confidently, so it adds no independent evidence.",
      "Correct: the orchestrator's own command and exit code are evidence it controls; prose claims from a worker are not, so acceptance requires a zero exit from a check the orchestrator ran.",
      "Wrong: a copy with the same prompt and tools shares the same failure modes and authorship bias, so agreement between copies is not verification.",
      "Wrong: prompt wording is not a control; the model can still write a confident claim without running anything, so the check must be enforced in the orchestration step."
    ],
    "explanation": "A worker's report is a claim, and a claim can be wrong in ways the worker does not notice: it may have edited the code but never run the tests, run a different command, or misread a failure. In run-4821 the sub-agent edited refund.py at step 12 and wrote its summary at step 13 with no test command in between. The orchestrator then merged on the prose alone, so the defect reached CI the next morning.\n\nTo confirm, search the transcript for the shell calls that actually ran the check, and compare the summary with the exit codes recorded. A missing test command, or a non-zero exit followed by a success claim, is the signature of this failure. Then run the defining check yourself against the same repository state, and keep the command, the exit code and the last lines of output as the evidence of record. The git diff of the branch shows whether the test files were even touched.\n\nThe fix is an independent acceptance check. The orchestrator owns a locked check per task, such as the pytest file for the bug, and it accepts the step only when its own run exits zero. Require the worker to attach artifacts such as the diff and the test output, cap the number of corrective rounds, and escalate after the cap. Do not use the same agent with the same prompt as a reviewer, because agreement from a copy is not verification. Prevention is a task template in which the acceptance command is written before any work starts, so the success criterion cannot be redefined by the worker.",
    "commands": [
      "jq -r 'select(.type == \"tool_call\" and .tool == \"shell\") | .args.command' runs/run-4821.jsonl",
      "pytest -q tests/test_refund.py; echo \"exit=$?\"",
      "git diff --stat main...sub-agent-refund"
    ],
    "tags": [
      "verification",
      "sub-agents",
      "self-report",
      "acceptance",
      "evidence"
    ],
    "flow": {
      "title": "Unverified pass claim merged, caught in CI",
      "steps": [
        {
          "t": "Sub-agent reports all tests pass",
          "d": "The summary says 0 failures, but no test command appears in the transcript.",
          "k": "check"
        },
        {
          "t": "Orchestrator merged on the claim alone",
          "d": "Acceptance rested on prose, not on any command the orchestrator ran.",
          "k": "bad"
        },
        {
          "t": "CI on same commit: 3 tests fail",
          "d": "tests/test_refund.py fails in CI the next morning.",
          "k": "check"
        },
        {
          "t": "Re-run the defining check independently",
          "d": "Run pytest yourself and record the command, the exit code and the output tail.",
          "k": "cmd"
        },
        {
          "t": "Accept only on zero exit, keep evidence",
          "d": "A locked check decides, corrective rounds are capped, and the branch is reopened.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A05",
    "cat": "agentic",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Refund issued twice after a payments timeout and retry",
    "scenario": "A support agent calls the refund tool for order ord-88213 with an amount of 4999 cents. The first request was sent at 14:01:10.002 and the payments ledger shows refund rf_7731 committed at 14:01:10.871, but the response never reached the agent. The agent timed out after 30 seconds, retried at 14:01:40.214, and the retry created rf_7732 at 14:01:40.690. The customer's card was credited twice, 9998 cents in total. Neither request carried an idempotency key, and the agent wrote no record of its intent before calling the refund tool.",
    "question": "Which change makes the retry safe, so that a lost response cannot produce a second refund?",
    "options": [
      "Retry with exponential backoff and jitter, up to five attempts, so transient network loss has more time to clear, and give up only after the payments service has failed to answer several calls in a row, which keeps the agent from paying out a refund it could not confirm.",
      "Persist one idempotency key per refund intent, reuse it on every retry, and rely on atomic deduplication by the payments API so a replay returns the original refund. Escalate to a human when the outcome is unresolved.",
      "Lower the client timeout from 30 seconds to 5 seconds, so a slow response is reported as a failure quickly and the agent can tell the customer about the problem before it makes any further attempt, which limits the number of refunds that can be issued in one run.",
      "Ask the model whether the first refund went through by reading its own transcript, and retry only when it concludes the refund did not succeed, which keeps the agent from paying out money twice without adding any extra infrastructure to the payments path."
    ],
    "answer": 1,
    "why": [
      "Wrong: backoff spreads the replays out but still re-sends a non-idempotent refund, so each retry that reaches the service can credit the card again.",
      "Correct: one persisted key per refund intent, reused on every retry and deduplicated atomically by the payments side, lets a replay return the original refund instead of a second one; an unresolved outcome is escalated rather than replayed blindly.",
      "Wrong: a shorter timeout makes timeouts more likely, and the first request may still complete after the client gave up, so the duplicate risk remains.",
      "Wrong: the model cannot see whether the payments service processed the request; reading its own transcript is a guess, and a wrong guess pays out money twice."
    ],
    "explanation": "Refunds are side effects, and a timeout does not tell the client whether the server acted. The request may have succeeded and only the response was lost, so a plain retry can apply the refund twice. This is ordinary at-least-once behaviour: a retried request can reach the payments service after the first one already committed. In this incident rf_7731 committed at 14:01:10.871, the agent timed out and retried 30 seconds after the first request, and rf_7732 was created, so the customer received 9998 cents for a 4999-cent refund.\n\nTo confirm, reconcile against the authoritative ledger rather than the agent's own log: list the refunds for the order and compare them with the support ticket and the payments request log, since the agent recorded no intents to compare against. A committed refund with no matching client response is the signature of a lost response. The ledger shows an empty idempotency key on both refunds, so the server had no key with which to recognise the second request as a duplicate, and a key introduced now cannot deduplicate calls that were already sent without one. The agent log also shows that no intent record was written before the first call.\n\nThe fix for new refunds has two parts. Persist one idempotency key per refund intent before the first call, reuse that same key on every retry, and rely on the payments API to deduplicate atomically on it, so a replay returns the original refund. A lookup followed by a new write is not a substitute: the timed-out request may still commit after a lookup returns nothing, and reads can lag behind writes. For this incident, rf_7731 cannot be deduplicated retroactively, and rf_7732 is already a duplicate credit. Reverse rf_7732 through the payments provider's documented reversal path, or escalate it to finance if the agent has no access to that path, and reconcile against the support ticket and request log rather than agent-recorded intents, since none were recorded. Whenever the outcome of a side-effecting call is unresolved, stop automatic replay and escalate to a human. Prevention: a ledger check that flags two refunds for one order within a short window, and a test in which the response is dropped after the commit to confirm the retry path does not double pay.",
    "commands": [
      "curl -sS \"https://payments.example.internal/v1/refunds?order_id=ord-88213\"",
      "jq -r 'select(.order_id == \"ord-88213\") | [.ts, .refund_id, .status, .idempotency_key] | @tsv' runs/run-4821-refunds.jsonl",
      "jq -r 'select(.order_id == \"ord-88213\" and .idempotency_key == null) | .refund_id' runs/run-4821-refunds.jsonl | wc -l"
    ],
    "tags": [
      "idempotency",
      "retries",
      "side-effects",
      "payments",
      "at-least-once"
    ],
    "flow": {
      "title": "Lost response becomes a duplicate refund",
      "steps": [
        {
          "t": "Customer credited 9,998 cents for 4,999",
          "d": "Two refunds, rf_7731 and rf_7732, exist for one order about 30 seconds apart.",
          "k": "check"
        },
        {
          "t": "First refund committed, response lost",
          "d": "The timeout hid a successful call; the agent treated it as a failure and retried.",
          "k": "bad"
        },
        {
          "t": "Reconcile against authoritative ledger",
          "d": "List the order's refunds; both lack a key, so no key can match the first call.",
          "k": "cmd"
        },
        {
          "t": "Persist one key per intent, reuse on retry",
          "d": "Retries reuse a persisted key, and the payments side deduplicates atomically.",
          "k": "cmd"
        },
        {
          "t": "Replay returns original; unresolved escalates",
          "d": "A replay returns the original refund; unresolved outcomes go to a human.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A06",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "General",
    "title": "Parallel sub-agents overwrite each other's edits",
    "scenario": "Three sub-agents were launched in parallel from the same main commit into one shared checkout. agent-a updated api/handlers.py for pagination, agent-b updated api/handlers.py and api/models.py for input validation, and agent-c updated api/handlers.py to rename an error code. When they finished, git diff showed only agent-c's version of api/handlers.py, and the pagination and validation changes were gone. None of the agents reported a conflict, because each one saw only its own successful edit.",
    "question": "Which design prevents parallel workers from silently overwriting each other's edits while retaining parallelism for work with independent write scopes?",
    "options": [
      "Let the last writer win, because the final file reflects the most recent intent, and have the orchestrator review the diff only if a human asks for one.",
      "Add a lock file so that only one sub-agent may write at a time, and let the others retry their edits after a short sleep, which keeps the shared checkout consistent without any merge step.",
      "Run the three sub-agents one after another every time, so that no two agents are ever active in the repository at the same moment; this is slower, but it removes the concurrent-edit risk for all work.",
      "Give each sub-agent a declared write scope and either its own git worktree on a separate branch, or a partition in which no two agents touch the same file. Integrate the branches one at a time with a review, and treat any overlap in declared scope as a planning error to fix before launch."
    ],
    "answer": 3,
    "why": [
      "Wrong: last-writer-wins silently discards earlier work, which is exactly the failure in this incident; the final file reflects only the last agent's view of the original code.",
      "Wrong: a lock stops simultaneous writes but not stale ones; each agent edited an old copy, so whichever write lands last still drops the other changes unless the edits are merged.",
      "Wrong: running everything serially is safe against lost updates, but it fails the requirement to retain parallelism for independent write scopes, because it forces even disjoint work, such as a docs-only change, to wait.",
      "Correct: declared scopes plus separate worktrees keep each agent's edits isolated, and serial integration with review merges them deliberately, so no edit is lost without someone seeing the conflict."
    ],
    "explanation": "Parallel agents that share one working tree are a race on the same files. Each agent reads a snapshot, edits its copy of a whole file, and writes the result back. Whichever write lands last replaces the others, and nothing in the file system reports it, because each agent's own edit succeeded. In this incident api/handlers.py was edited by three agents and only agent-c's version survived, which is the textbook lost-update pattern.\n\nTo confirm, compare the declared write scopes of the sub-agents and look for files that appear in more than one scope. Then inspect the branch and checkout state. The commands list worktrees, show the diff stat for each agent's branch, and show the history of the contested file. If agent-a's and agent-b's changes are absent from both the working tree and the history of the integration branch, the overwrite is confirmed. A lock on the checkout would not have shown the stale-snapshot problem at all.\n\nThe fix is isolation plus deliberate integration, and it keeps parallelism where the scopes allow it. Give each agent its own worktree on its own branch, created from the same base commit, so its edits cannot touch another agent's files. Declare the write scope in the task and reject overlapping scopes at planning time, partitioning the files so that independent work still runs in parallel, and serializing only the steps that share files. Integrate branches one at a time, reviewing each merge, so conflicts surface as conflicts. Prevention: a pre-merge check that fails when a branch changes files outside its declared scope.",
    "commands": [
      "git worktree list",
      "git diff --stat main...agent/b",
      "git log --oneline --all -n 5 -- api/handlers.py"
    ],
    "tags": [
      "parallelism",
      "git-worktree",
      "write-scope",
      "merge",
      "sub-agents"
    ],
    "flow": {
      "title": "Shared checkout loses two of three edits",
      "steps": [
        {
          "t": "Only agent-c edit survives in git diff",
          "d": "Pagination and validation changes are gone from the shared checkout.",
          "k": "check"
        },
        {
          "t": "List write scopes that overlap",
          "d": "Compare declared scopes; api/handlers.py appears in all three agents.",
          "k": "cmd"
        },
        {
          "t": "Agents share one working tree",
          "d": "Each agent wrote full-file changes from its own stale snapshot, so writes overwrote.",
          "k": "bad"
        },
        {
          "t": "Give each agent a worktree and scope",
          "d": "Create one git worktree per branch; partition files or serialize overlapping steps.",
          "k": "cmd"
        },
        {
          "t": "Integrate branches serially with review",
          "d": "Each branch is merged in turn, conflicts surface in review, and no edit is lost.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A07",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Per-task cost jumps tenfold after prompt and tool changes",
    "scenario": "After the team added a 14,000-token policy document to the system prompt and enabled a tool that returns raw search results, cost per task rose from 0.6 units to 6.1 units and p95 latency went from 9 seconds to 19 seconds. The system prompt begins with a line that carries the current timestamp and changes on every request. The usage data for run-4821 shows 0 cached input tokens out of 41,000 input tokens per call, and the average raw tool output is 27,000 tokens per call.",
    "question": "Which change most directly cuts the cost and restores prompt caching without losing the policy content?",
    "options": [
      "Move the stable policy text and tool definitions to the front of the prompt, put the timestamp and per-task data at the end, and cap and paginate tool output so each request carries only the top results. Then measure cached input tokens and input tokens per step on every release.",
      "Shuffle the order of the policy sections on each request so that the model sees varied prompts, which avoids repeated identical requests that a cache would otherwise be tempted to serve.",
      "Switch every task to the largest model available, since a more capable model finishes in fewer steps and therefore needs less total input than a smaller model running the same workflow.",
      "Turn off the tracing and token logging on the agent, so the extra attributes stop adding overhead to each request, which reduces latency and recovers most of the extra cost while the policy document stays in the prompt unchanged, and the team stops paying for dashboards that nobody reads."
    ],
    "answer": 0,
    "why": [
      "Correct: a stable prefix lets prompt caching match, the volatile timestamp at the end no longer breaks it, and capping tool output removes the 27,000-token bulk, which together address the cost and latency growth.",
      "Wrong: caches match an exact prefix, so reordering the prompt on every request prevents hits and makes cost worse, not better.",
      "Wrong: larger models generally cost more per input token, and a model that finishes in fewer steps is not shown to offset that here; the input volume is the problem.",
      "Wrong: logging does not add prompt tokens, so it cannot explain 41,000 input tokens per call; removing observability also hides the evidence needed to confirm the fix."
    ],
    "explanation": "Many model providers offer prompt caching, which reuses the processed beginning of a request when it matches an earlier request exactly. Cache entries typically expire after an idle period, and any change early in the prefix invalidates the match for everything after it. Here the system prompt starts with a timestamp that changes on every request, so the prefix cannot match between calls, and the cache hit count stays at zero. The 27,000-token average of raw tool output then fills most of each call's 41,000 input tokens, which explains both the cost growth and the doubled latency.\n\nTo confirm, sum input tokens and cached input tokens across the run and divide by the number of calls. The first command shows zero cached tokens. Then inspect the first lines of the system prompt for volatile content, and measure the tool output size per call. If the prefix changes between requests and the tool results are large, both causes are present; the figures in the scenario match this pattern exactly, which makes it the most likely explanation rather than a provider fault.\n\nThe fix has three parts. Keep the stable instructions and tool definitions first and identical across requests, so the cached prefix can be reused. Move the timestamp and per-task data to the end of the prompt. Cap and paginate tool output, returning the top results and a summary instead of the raw payload. Route simple steps to a smaller model where quality allows. Prevention: record input tokens, cached tokens and output size per step, and alert when the cache hit ratio drops or per-task cost rises by a fixed factor after a release.",
    "commands": [
      "jq -s '{calls: length, input: (map(.input_tokens // 0) | add), cached: (map(.cached_input_tokens // 0) | add)}' runs/run-4821.jsonl",
      "head -n 3 prompts/orchestrator-system.md",
      "jq -c 'select(.type == \"tool_result\") | {tool, output_tokens}' runs/run-4821.jsonl | head -n 5"
    ],
    "tags": [
      "cost",
      "prompt-caching",
      "token-budget",
      "latency",
      "context-size"
    ],
    "flow": {
      "title": "Tenfold cost from a moving prefix and bulky output",
      "steps": [
        {
          "t": "Cost per task 0.6 to 6.1 units",
          "d": "Cost rose about tenfold and p95 latency doubled after the prompt and tool changes.",
          "k": "check"
        },
        {
          "t": "Usage shows 0 cached of 41,000 tokens",
          "d": "jq over the run log shows no cache hits on any call.",
          "k": "cmd"
        },
        {
          "t": "Timestamp at top of system prompt",
          "d": "A line that changes every request breaks the stable prefix, so nothing matches.",
          "k": "bad"
        },
        {
          "t": "Raw tool output averages 27,000 tokens",
          "d": "Unbounded tool output dominates the input of every call.",
          "k": "bad"
        },
        {
          "t": "Stable prefix first, cap and paginate output",
          "d": "Move volatile text to the end, truncate tool output, and measure tokens per step.",
          "k": "cmd"
        },
        {
          "t": "Cache hits return, cost re-measured",
          "d": "The cached prefix is reused, and per-task cost is compared with the baseline.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A08",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "General",
    "title": "Prompt tweak quietly drops agent pass rate for a week",
    "scenario": "The support agent passed 9 of 10 manual spot checks before release. A prompt edit that shortened the tool-selection guidance was shipped on Monday. No automated evaluation exists, and the team relied on the spot checks. Customer escalations rose from 3 per day to 11 per day over the following week. A rerun of a fixed set of 40 tasks with 3 trials per task, 120 trials in all, shows a pass rate of 71 percent, down from 84 percent on the previous prompt version.",
    "question": "Which practice would have caught this regression within a day of the prompt change?",
    "options": [
      "Keep reading a sample of transcripts after each release, since a person who knows the product can spot a worse answer quickly and will flag it to the team in the usual channel once the pattern is clear enough to be worth raising, and the team then adds the example to its notes for the next review cycle and to the shared eval set.",
      "Set the model temperature to zero before the release, because deterministic output means that a prompt change can be tested with a single run per task and the result will match production exactly, so no further testing is needed.",
      "Maintain a regression eval: a fixed task set with deterministic graders such as state checks or unit tests, several trials per task to average out nondeterminism, a pass rate reported with a confidence interval, and a gate that blocks prompt, model or tool changes that lower it, with the same suite monitored in production.",
      "Run every prompt change once against the 40 tasks and accept it if the team lead agrees the answers look reasonable, which keeps the release process fast while the team builds a larger and more formal test set over the following months. The lead's judgment is recorded in the release notes, and a single failing task is not treated as a blocker when the overall impression is positive."
    ],
    "answer": 2,
    "why": [
      "Wrong: reading transcripts is anecdotal and does not detect a 13-point drop across 120 trials; the spot checks missed it here, which is exactly the gap.",
      "Wrong: temperature zero does not guarantee determinism, and one run per task cannot separate a real regression from run-to-run noise.",
      "Correct: a fixed suite with deterministic graders, several trials, a confidence interval and a release gate measures the change directly, so a drop from 84 to 71 percent would have blocked the release on Monday.",
      "Wrong: a single run per task with subjective review is too noisy to catch a drop this size and depends on one person's judgment, so it misses regressions that look plausible in isolation."
    ],
    "explanation": "Agent behaviour is nondeterministic, and a prompt change can shift pass rates in ways that a handful of manual checks will not reveal. Nine of ten passing spot checks says very little when the true pass rate is around 84 percent, because ten samples cannot resolve differences of this size. Once the prompt changed, the tool-selection guidance was weaker, and the agent's failures rose across many tasks. Without a repeatable measurement, the release went out and the drop was noticed only through customer escalations.\n\nTo confirm, compare pass rates per task between the two prompt versions on the same fixed set with several trials. The first command gives the overall pass rate from the results file, and the second groups the results by task so that a regression concentrated in one tool category is visible. The git log for the prompt file identifies the Monday change. A clean result on the fixed set before the change and a clear drop after it establishes the regression, with a confidence interval showing that it is larger than run-to-run noise.\n\nThe fix is a regression eval that gates changes. Build a fixed task set with graders that check state, such as the ticket status or the tool call arguments, or run unit tests, and use a model-graded rubric only where calibrated. Run several trials per task and report the pass rate with a confidence interval. Block any prompt, model or tool change that lowers the rate beyond the agreed margin, and run the same suite against production samples to catch drift. Temperature changes are not a substitute, because they do not remove the need for repeated trials.",
    "commands": [
      "jq -s '(map(select(.pass)) | length) / length' evals/results-r7.jsonl",
      "jq -s 'group_by(.task_id) | map({task: .[0].task_id, passes: (map(select(.pass)) | length), trials: length})' evals/results-r7.jsonl | head -n 20",
      "git log --oneline -3 -- prompts/support-agent.md"
    ],
    "tags": [
      "evals",
      "regression",
      "nondeterminism",
      "release-gate",
      "quality"
    ],
    "flow": {
      "title": "Silent prompt regression caught by eval gate",
      "steps": [
        {
          "t": "Escalations jump from 3 to 11 per day",
          "d": "Customers report worse answers a week after a prompt edit.",
          "k": "check"
        },
        {
          "t": "Git log shows the Monday prompt edit",
          "d": "git log on the prompt file identifies the change and its date.",
          "k": "cmd"
        },
        {
          "t": "No eval gate, only manual spot checks",
          "d": "Nine of ten manual checks passed, so the release went out.",
          "k": "bad"
        },
        {
          "t": "Fixed 40-task suite, 3 trials each",
          "d": "The rerun shows 71 percent pass rate, down from 84 percent before the edit.",
          "k": "cmd"
        },
        {
          "t": "Gate blocks release, same suite in prod",
          "d": "The regression is blocked before release, and production samples use the same suite.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A09",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "General",
    "title": "Agent with 60 MCP tools picks the wrong tool and fails arguments",
    "scenario": "A ticket-triage agent is connected to 60 tools across five MCP servers, and every tool definition is included in every request. In run-4821 the agent called update_record 14 times with a string where an integer ID was required, and it called search with a free-text query where the schema expected a date range. Of the 96 tool calls in the run, 22 returned invalid_arguments errors, and the agent used 31 steps to finish a task that took 8 steps in the offline eval. The tool definitions add about 18,000 tokens to every request.",
    "question": "Which change most reliably reduces wrong-tool selection and argument errors in this setup?",
    "options": [
      "Keep all 60 tools in every prompt so the model always has the full catalogue available, and add a one-line note to each tool description saying that the model should choose the correct tool for the task at hand.",
      "Rename every tool to a random identifier such as t7f2 so that the model cannot rely on misleading names, and regenerate the identifiers on each deploy so that no cached assumptions survive between releases.",
      "Expose only the subset of tools relevant to the task through routing or dynamic loading, give each tool a distinct name and a description that says when to use it and when not to, enforce strict JSON schemas with enums and required fields, validate arguments in code, and measure tool selection in the eval suite.",
      "Raise the temperature to 0.9 so the model explores more tool options before committing to one, which increases the chance that it finds the right tool among the 60 that are available to it."
    ],
    "answer": 2,
    "why": [
      "Wrong: including every tool adds about 18,000 tokens to each request and gives the model more near-duplicate choices, which increases wrong-tool calls rather than reducing them.",
      "Wrong: random names remove the meaning the model uses to choose a tool, so selection gets worse, and nothing in the schema or argument validation changes.",
      "Correct: a smaller relevant tool set, distinct descriptions, strict schemas and code-side validation all narrow the choice and the arguments, and the eval measures whether each change helped.",
      "Wrong: higher temperature adds randomness to tool choice, so it makes wrong-tool selection more likely, not less."
    ],
    "explanation": "An MCP server advertises its tools with a name, a description and a JSON Schema for the input. The model chooses among these from the descriptions alone and fills the arguments from the schema. With 60 tools, many of them similar, every request carries a large catalogue of near-duplicate choices, and the model is more likely to pick a neighbour of the right tool or to fill an argument from the wrong field. In run-4821 this produced 22 invalid_arguments errors out of 96 calls, and the task took 31 steps where the offline eval needed 8.\n\nTo confirm, count the tools the client exposes and find the tool calls that failed validation. The commands count the advertised tools, list the schemas that declare no required fields, and group the invalid_arguments errors by tool. A tool that appears again and again in the error list, together with a schema with no enums, points to a schema problem; a long tool list with similar names points to a selection problem. Both are visible in the run log without changing the model.\n\nThe fix has several parts. Expose only the tools relevant to the current task, using routing or dynamic loading, so the model chooses from a short list. Give each tool a distinct name and a description that states when to use it and when not to. Use strict JSON schemas with enums for closed values, types for IDs, and required fields. Validate every argument in code before execution and return a structured error the model can act on. Measure wrong-tool and argument-error rates in the eval suite after each change, since tool selection is a measurable behaviour and not a matter of opinion.",
    "commands": [
      "jq -r '.tools[].name' mcp/tools-list.json | wc -l",
      "jq '.tools[] | select(.inputSchema.required == null) | .name' mcp/tools-list.json",
      "jq -c 'select(.type == \"tool_call\" and .error_code == \"invalid_arguments\") | .tool' runs/run-4821.jsonl | sort | uniq -c | sort -rn | head -n 5"
    ],
    "tags": [
      "mcp",
      "tool-selection",
      "json-schema",
      "argument-validation",
      "tool-design"
    ],
    "flow": {
      "title": "Tool overload and loose schemas cause bad calls",
      "steps": [
        {
          "t": "22 of 96 tool calls return invalid_arguments",
          "d": "Argument errors dominate, and the run takes 31 steps against 8 in the eval.",
          "k": "check"
        },
        {
          "t": "Count tools and find loose schemas",
          "d": "jq over the tools list finds 60 tools and schemas that declare no required fields.",
          "k": "cmd"
        },
        {
          "t": "All 60 tool definitions in every request",
          "d": "About 18,000 tokens of schema per call and many near-duplicate choices.",
          "k": "bad"
        },
        {
          "t": "Scope tools per task, strict schemas",
          "d": "Routing exposes a relevant subset, and schemas gain enums and required fields.",
          "k": "cmd"
        },
        {
          "t": "Validate args in code, eval tool selection",
          "d": "Wrong-tool and bad-argument rates drop, and the eval tracks each change.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A10",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Half-megabyte tool result hides facts in the middle of context",
    "scenario": "A log-analysis agent called get_access_logs for the last 24 hours and received a 486 KB JSON array of 4,860 records. The provider's tokenizer counted the result at about 121,000 tokens, which fits inside the model's 200,000-token context window, and the framework logged no truncation and no request error. The answer step nevertheless cited only records near the start and end of the array and reported that no 5xx errors occurred on the checkout path. The raw file contains 317 responses with a status of 500 or higher for /checkout between 02:10 and 02:40 UTC on 2025-03-14.",
    "question": "What is the most robust fix for this tool design, and why is simply using a larger context window not enough?",
    "options": [
      "Shape the result at the tool boundary: filter and paginate on the server using the query parameters, return an aggregate such as counts by status and path together with record IDs, let the agent fetch specific pages on demand, and cap the output size with an explicit truncation notice. A larger window alone is not enough.",
      "Keep the raw array as it is and move to a model with a larger context window, since the answer step must have failed for lack of room; with more room the model will read every record and cite the 317 errors correctly in its answer.",
      "Strip every field from each record except the timestamp before returning the result, so the array shrinks to a fraction of its size, while the agent still sees every record in order and can count the failures for itself in its reasoning. The stripped fields are kept only in the raw log, which the team reads when a question needs them.",
      "Ask the model to summarise the 486 KB result in a separate call with the whole array as input, then answer the question from that summary, which keeps the final prompt small while still letting the summariser read every one of the 4,860 records once. The summary is stored in the run log so that the team can read what the answer step relied on."
    ],
    "answer": 0,
    "why": [
      "Correct: the tool returns only what the question needs, with counts and handles, so the context stays small and specific records can be fetched and checked, which avoids losing facts in a large blob.",
      "Wrong: the result already fit the 200,000-token window at about 121,000 tokens, so room was not the failure; a bigger window keeps the same middle-of-context weakness and costs more per call.",
      "Wrong: stripping fields throws away detail the answer needs, and the array is still unbounded, so the next query with more records or more fields can exceed the limit again.",
      "Wrong: a summariser reads the same full array and can lose exactly the 317 errors in a lossy summary of 4,860 records; the answer is then derived from a condensed view the team cannot audit."
    ],
    "explanation": "Three different failures can look alike from the answer's side, and they must be told apart. A hard context-limit rejection happens when the request is larger than the model's window: the provider returns an error and nothing is answered. Framework truncation happens when the client silently cuts the tool result to fit, so the tail of the array never reaches the model. Imperfect long-context retrieval happens when everything fits, as here, yet the model uses material near the edges of its input more reliably than material in the middle. In this incident the 486 KB result was about 121,000 tokens inside a 200,000-token window, and the logs show no error and no truncation, so the failure is retrieval, not capacity.\n\nTo confirm, check the three things separately. Compare the provider's reported input token count with the window and check the framework log for a truncation event or an error. Then count the ground truth from the raw file with the timestamp bounds, and compare the answer with it. The first command reports the result size in bytes per step; the second counts the 317 errors inside the window with the same bounds. If the raw count is 317 and the answer reports none, with an input that fitted, the cause is retrieval.\n\nThe fix is to shape results at the tool boundary, so the agent never has to find a few records in 4,860. Accept filters such as status, path and time window; paginate; return aggregates such as counts by status and path, plus record IDs; and provide a fetch call for a specific page or record. Cap the output and add an explicit truncation notice, so the agent knows what it has not seen. A larger context window does not solve imperfect retrieval, and stripping fields or summarising the whole result each remove or obscure evidence. Prevention: a tool contract that rejects oversized responses, and an eval case with a known error count, here 317, that the agent must reproduce.",
    "commands": [
      "jq -c 'select(.type == \"tool_result\") | {step, tool, bytes: (.raw | utf8bytelength)}' runs/run-4821.jsonl | head -n 5",
      "jq '[.[] | select(.path == \"/checkout\" and .status >= 500 and .ts >= \"2025-03-14T02:10:00Z\" and .ts <= \"2025-03-14T02:40:00Z\")] | length' runs/access-logs-4821.json",
      "jq -r '.[] | select(.path == \"/checkout\" and .status >= 500 and .ts >= \"2025-03-14T02:10:00Z\" and .ts <= \"2025-03-14T02:40:00Z\") | .ts' runs/access-logs-4821.json | head -n 5"
    ],
    "tags": [
      "tool-output",
      "context-budget",
      "pagination",
      "truncation",
      "retrieval"
    ],
    "flow": {
      "title": "Fitting result hides checkout errors",
      "steps": [
        {
          "t": "Agent reports no 5xx on checkout",
          "d": "The answer disagrees with the raw log, which has many errors between 02:10 and 02:40 UTC.",
          "k": "check"
        },
        {
          "t": "Count raw failures with jq",
          "d": "jq shows 317 responses with status 500 or higher on /checkout in that window.",
          "k": "cmd"
        },
        {
          "t": "486 KB result placed whole in context",
          "d": "About 121,000 tokens of 4,860 records fit the window, but the middle is not used well.",
          "k": "bad"
        },
        {
          "t": "Filter, paginate and aggregate at the tool",
          "d": "The tool takes status and path filters, returns counts and record IDs, and pages.",
          "k": "cmd"
        },
        {
          "t": "Answer cites counts, fetches pages on demand",
          "d": "The agent reports 317 errors with IDs to check, and output stays under the cap.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A11",
    "cat": "agentic",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "No one can explain why a 40-step, three-agent run went wrong",
    "scenario": "A billing-reconciliation run (run_id run-4821) used a lead agent and three sub-agents over 40 steps and sent a refund email to the wrong customer. The only persisted artifact was the final chat message. The lead agent's reasoning, the sub-agent tool calls and their arguments were not recorded anywhere, and the sub-agent that chose the customer ID left no trace of the lookup it made. The incident review could only guess which sub-agent produced the wrong ID, and two engineers reached different conclusions.",
    "question": "Which instrumentation would have let the team reconstruct the decision path after the fact?",
    "options": [
      "Log only the final answer that each run returns to the user, together with its status code and total duration, because that is what customers and reviewers see, and it keeps storage cheap and the audit log small enough to search quickly during an incident.",
      "Record the full, unredacted prompt, every tool argument and every credential the agent touches in one flat text file per day, so that nothing is lost and any engineer can grep the file for the failing customer ID later on.",
      "Ask the lead agent to write a short explanation of its own reasoning at the end of the run and store that explanation next to the answer, since the model is the component best placed to describe the decisions it made during the task.",
      "Give each task a run ID and emit a span per LLM and tool call, nested under the parent run. Record tokens, latency, errors and redacted inputs and outputs so the run can be reconstructed forensically."
    ],
    "answer": 3,
    "why": [
      "Wrong: a final answer shows the outcome but not the path, so it cannot show which sub-agent chose the wrong customer ID or which lookup returned it.",
      "Wrong: an unstructured dump is hard to query, and logging unredacted credentials and personal data creates a second incident; redaction and structure are required, not optional.",
      "Wrong: a model's account of its own reasoning is a post-hoc story and can be wrong; the trace should record the actual tool calls and results, which the model cannot reliably reproduce.",
      "Correct: a run ID, nested spans and redacted inputs and outputs give a structured trace for forensic reconstruction of who decided what, with sub-agent lookups visible under the lead run; it is evidence of the path, not an executable replay."
    ],
    "explanation": "Agent runs are distributed systems. A decision in step 27 can depend on a tool result from a sub-agent that ran in step 9, and the way to reconstruct it is to record each model call and tool call as a span with its inputs, outputs, timing and status, linked to its parent. Without that, the only evidence is the final message, which shows the outcome and not the path. In run-4821 nobody could tell which sub-agent produced the wrong customer ID, because the lookup it made was never recorded.\n\nTo confirm the gap, check what the run persisted: a run ID, the span tree, the tool arguments and results for each step. In this incident only the final chat message existed. Where tracing exists, query it by run ID or by trace ID. The commands filter exported spans for the run and fetch one trace from a Jaeger query endpoint, which shows the parent-child structure and error status. The value of the trace is that the path of the run can be reconstructed and checked against the recorded tool results.\n\nThe fix is structured tracing for agents. Assign a run ID to each task and propagate the trace context to every sub-agent. Emit a span per model call and per tool call, with token counts, latency, error status, and redacted inputs and outputs. Redacted spans support forensic reconstruction, but they are not an executable replay, because redacted or unavailable data cannot be reproduced and a fresh model run is only a comparative evaluation: model decisions are not guaranteed to repeat. OpenTelemetry has emerging semantic conventions for generative AI operations that are still evolving, so pin the attribute names your team uses and document them. Redact credentials and personal data before export, and store the spans in a system with retention and access controls. If the team also wants replay, build a separate harness that stubs the recorded model outputs and tool results, blocks live side effects, and fails clearly on redacted or missing data.",
    "commands": [
      "jq -c 'select(.attributes[\"run.id\"] == \"run-4821\") | {span: .name, parent: .parent_span_id, status: .status, ms: .duration_ms}' traces/export-4821.jsonl | head -n 20",
      "curl -s http://jaeger.example.internal:16686/api/traces/4bf92f3577b34da6a3ce929d0e0e4736 | jq '.data[0].spans | length'",
      "grep -c 'customer_id' traces/export-4821.jsonl"
    ],
    "tags": [
      "observability",
      "tracing",
      "opentelemetry",
      "audit",
      "forensics"
    ],
    "flow": {
      "title": "Untraced sub-agent lookup behind a wrong refund",
      "steps": [
        {
          "t": "Refund email sent to wrong customer",
          "d": "The incident review cannot tell which sub-agent chose the wrong customer ID.",
          "k": "check"
        },
        {
          "t": "Only the final chat message was kept",
          "d": "No run ID, spans or tool arguments were recorded for the 40 steps.",
          "k": "bad"
        },
        {
          "t": "Query spans by run ID and trace ID",
          "d": "Export spans for run-4821, then check parent links and status per tool call.",
          "k": "cmd"
        },
        {
          "t": "Emit spans with run ID and redacted I/O",
          "d": "Lead and sub-agent LLM and tool calls become nested spans for forensic reconstruction.",
          "k": "cmd"
        },
        {
          "t": "Reconstruct the customer lookup from spans",
          "d": "The bad ID is traced to its lookup result, so the cause is confirmed.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A12",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "General",
    "title": "Coding agent deletes the wrong directory with rm -rf",
    "scenario": "A coding agent with a shell tool was asked to clean build outputs in the monorepo. It ran rm -rf ./build ../shared-assets because it misread a path list. The shell ran as root inside a container that had the production deploy key mounted at /root/.ssh, and the workspace mount included the parent directory that holds shared-assets, about 2,300 files. The team restored those files from the nightly backup, which was 19 hours old, and two asset changes made that day were lost.",
    "question": "Which controls would have limited the blast radius of this command most effectively?",
    "options": [
      "Tell the agent in the system prompt to be careful with deletions, double-check every path before running any command, and ask the user to confirm whenever it is unsure, since a careful model should avoid misreading a path list.",
      "Run the agent in a container with only the repository mounted read-write, no production credentials, and no access to the parent directory; enforce a command allowlist and require human approval or a dry run for destructive commands such as rm; restrict network egress; and take a git commit or snapshot before each action so that a bad delete can be reverted.",
      "Run the agent as root inside the container so that it never hits permission errors while cleaning build outputs, and rely on the nightly backup as the recovery plan, since that is what the backup exists for in the first place.",
      "Keep an undo log of every file the agent deletes by moving files to a trash folder inside the repository, so any deleted file can be recovered quickly, and trust that the shell history will show exactly which commands were run during the session. A nightly copy of the trash folder is also kept on the same host, and it is the first recovery step in the team runbook."
    ],
    "answer": 1,
    "why": [
      "Wrong: a prompt instruction is not an enforcement mechanism; the model can still misread a path list, and nothing stops the command from running.",
      "Correct: a repo-only mount, no production credentials, an allowlist, approval for destructive commands, egress limits and checkpoints each constrain what a bad command can reach or undo.",
      "Wrong: root plus broad mounts maximises the damage, and a backup restore lost recent changes as this incident showed, so it is a recovery plan, not prevention.",
      "Wrong: a trash folder inside the same mounted tree is part of the blast radius, and shell history records the command but does not prevent or reliably reverse deletions of files outside the repository."
    ],
    "explanation": "An agent with a shell tool has the authority of whatever user and filesystem it runs under. A command like rm -rf is irreversible, and the agent cannot know the intent behind a path list it misread. Here the process ran as root, the workspace mount included a sibling directory, and the production deploy key was reachable, so one bad path reached shared assets and the credential store. The damage was limited only by the age of the backup.\n\nTo confirm the exposure, check both the configured identity and the identity the process actually has, while the container is still running. docker inspect with the Config.User template shows the configured user. An empty value means the image default applies, which is root unless the image or the entrypoint changes identity, so the configured value alone is not proof. docker exec with id -u only reports the default identity of the new process that exec starts, which need not be the agent: an entrypoint can drop privileges while exec still starts as root, so that result is not the agent's identity. To identify the agent, run docker top agent-run-4821 -eo pid,ppid,uid,args on the Linux host, find the agent or shell process in the args column, and read that process's UID. If the entrypoint dropped the agent to UID 1000, the top output shows 1000 for that process even though docker exec id -u returns 0. In this incident the agent process ran with UID 0. The mounts template lists every mount with its read-write flag, which shows whether a directory above the repository or the credentials path was reachable. If so, the blast radius was set by configuration and not by the agent's judgment. The git status of the monorepo shows what the agent actually changed.\n\nThe fix is layered. Mount only the repository, read-write, and nothing above it. Run as a non-root user with no production credentials and no cloud or deploy keys in the environment. Enforce an allowlist of commands in the tool layer, and send destructive operations through a dry run or a human approval step; for example, git clean with the dry-run flag shows what would be removed. Restrict network egress and checkpoint with a git commit or snapshot before each action, so that a bad delete is recoverable without waiting for a backup. Prompt instructions can support these controls but cannot replace them.",
    "commands": [
      "docker inspect -f '{{.Config.User}}' agent-run-4821",
      "docker exec agent-run-4821 id -u",
      "docker top agent-run-4821 -eo pid,ppid,uid,args",
      "docker inspect -f '{{json .Mounts}}' agent-run-4821",
      "git -C monorepo status --short"
    ],
    "tags": [
      "sandbox",
      "least-privilege",
      "blast-radius",
      "shell-tool",
      "checkpoints"
    ],
    "flow": {
      "title": "Shell delete reaches shared assets and keys",
      "steps": [
        {
          "t": "2,300 files gone after rm -rf",
          "d": "The delete reached a sibling directory, and the restore lost the last 19 hours of changes.",
          "k": "check"
        },
        {
          "t": "Inspect configured user, running id, mounts",
          "d": "docker top shows the agent process as UID 0, and the mounts show the parent directory read-write.",
          "k": "cmd"
        },
        {
          "t": "Deploy key and parent dir reachable",
          "d": "The blast radius covered production credentials and assets outside the task.",
          "k": "bad"
        },
        {
          "t": "Repo-only mount, no credentials, non-root",
          "d": "Mount only the repository, drop credentials, run as a non-root user with an allowlist.",
          "k": "cmd"
        },
        {
          "t": "Approval for rm, checkpoint each step",
          "d": "Destructive commands need a dry run or approval, and each step is a git checkpoint.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A13",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "General",
    "title": "Two percent of agent outputs break the downstream parser",
    "scenario": "A triage agent returns a JSON object that a billing service checks with a strict parser and a schema. Over the last 24 hours 386 of 18,400 responses failed that combined parse-and-validate step, a rate of 2.1 percent. Samples show trailing commas and a markdown code fence around the JSON, which are parse failures, and an action value of Refund with a capital letter where the schema allows only refund, which is valid JSON that breaks the enum. Separate counts by failure type have not been taken. The team's current fix is a regex that strips code fences plus a retry loop with no limit.",
    "question": "Which design best removes this failure class while keeping the agent useful?",
    "options": [
      "Add a regex that removes code fences and trailing commas, then retry the request with no limit until a parse succeeds, since most malformed outputs are minor formatting slips that a simple repair pass can fix without involving the model again.",
      "Use schema-enforced structured output or tool-call arguments where supported, validate every response against the schema in code, retry a bounded number of times with the error fed back, then fall back or escalate.",
      "Ask the model in the prompt to produce valid JSON in capital letters and to never include a code fence, and keep the same strict parser, because a clear instruction with emphasis is reliable at this error rate and the consumer needs no change at all.",
      "Lower the temperature to zero and use a larger model, since sampling randomness is the main source of formatting slips, and a stronger model rarely makes syntax errors, so the parser failures should disappear once both changes are in place for the billing path."
    ],
    "answer": 1,
    "why": [
      "Wrong: regex repair treats symptoms, can corrupt valid data, and an unbounded retry loop can spend budget indefinitely on the same bad output.",
      "Correct: a schema constrains the shape at generation time where supported, code validation catches what slips through, and bounded retries with the error fed back, followed by a fallback, keep the consumer safe.",
      "Wrong: a prompt instruction is not a guarantee; a 2.1 percent failure rate shows the model still errs, and a strict parser on free text remains fragile.",
      "Wrong: lower temperature and a larger model reduce some errors but cannot guarantee valid output, and the scenario shows no evidence that either change removes parse failures."
    ],
    "explanation": "Models produce text, and a consumer that expects an exact JSON shape with allowed values can fail in two different ways. The text may not be parseable JSON at all, as with trailing commas or a code fence added by habit. Or it may parse but violate the schema, as with a value in the wrong case that is not in the allowed enum. A regex that patches the first kind leaves the output unvalidated, so the consumer can still receive a wrong but parseable value. The unbounded retry loop adds cost without changing the odds on the same input.\n\nTo confirm the cause, separate the two failure kinds rather than counting them together. The first command is a syntax-success and type summary: it counts outputs that parse and reports the JSON type of each, and labels the rest malformed. It does not check content. The second runs the schema validator on a saved failing sample; the validator identifies enum violations, missing required fields and wrong types, with the path to the offending field. In this incident the combined failure count is 386 of 18,400, which is 2.1 percent, and the split between parse and schema failures has not yet been measured. A breakdown dominated by fences and trailing commas points to a missing structured output constraint, while enum violations point to a schema that is not enforced at generation time.\n\nThe fix is layered. Use schema-enforced structured output or tool-call arguments where the platform supports them, so the shape is constrained when the response is generated. Validate every response in code against the schema before the consumer uses it, and treat a failed validation as an error, not as input to repair. Retry a bounded number of times with the validation error included, then fall back to a safe default or escalate to a human queue. Prevention: track the parse and schema failure rates separately per release and alert on a rise, and keep the schema in version control next to the consumer's parser.",
    "commands": [
      "jq -r 'select(.type == \"model_output\") | .text | (try (fromjson | type) catch \"malformed\")' runs/run-4821.jsonl | sort | uniq -c",
      "python -m jsonschema -i /tmp/response-4821.json schemas/triage-response.schema.json"
    ],
    "tags": [
      "structured-output",
      "json-schema",
      "validation",
      "retries",
      "parsing"
    ],
    "flow": {
      "title": "Free-text JSON breaks billing parser",
      "steps": [
        {
          "t": "Parse or schema check fails on 386 of 18,400",
          "d": "2.1 percent of responses fail the strict parse-and-validate step in 24 hours.",
          "k": "check"
        },
        {
          "t": "Summarise syntax and schema failures",
          "d": "jq shows parse success and type; the schema validator names enum violations.",
          "k": "cmd"
        },
        {
          "t": "Regex repair and unbounded retries",
          "d": "Symptoms are patched, output stays unvalidated, and retries have no limit.",
          "k": "bad"
        },
        {
          "t": "Schema-enforced output, validate in code",
          "d": "Use structured output or tool arguments, then check against the schema before use.",
          "k": "cmd"
        },
        {
          "t": "Bounded retries, then fallback or escalate",
          "d": "Errors are fed back a few times, and persistent failures escalate instead of guessing.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A14",
    "cat": "agentic",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Maker and reviewer agents loop for 30 rounds, then approve a broken draft",
    "scenario": "A maker agent writes a runbook change and a reviewer agent checks it. Both agents use the same prompt template and see the same shared transcript, and the reviewer is told to be helpful. The loop ran for 30 rounds without a cap. In rounds 1 to 28 the reviewer requested minor wording changes, and in round 29 it approved a draft whose rollback command was wrong. The approval said Looks good, all checks pass, but the reviewer never executed the rollback script, and the runbook defined no acceptance check.",
    "question": "Which combination best prevents both the endless loop and the rubber-stamp approval?",
    "options": [
      "Allow more rounds, perhaps 100, so the maker has enough time to satisfy every reviewer comment, and keep both agents in the shared transcript so the reviewer can see all the context it needs to judge the change fairly.",
      "Let the maker grade its own draft against the reviewer's comments, since it knows the change best, and have the reviewer check only that the maker addressed each comment in its reply before the loop is allowed to close.",
      "Give the maker and reviewer the same memory of every round and the same model and prompt, and ask the reviewer to answer yes or no at the end so that the decision is simple to log and audit afterwards.",
      "Cap the rounds, define explicit acceptance criteria and a rubric before the work starts, require the reviewer to run the checks and cite their output, use a reviewer with a different prompt and ideally a different model that sees the artefact rather than only the maker's claims, and escalate unresolved disagreement to a human."
    ],
    "answer": 3,
    "why": [
      "Wrong: more rounds does not add evidence; it extends an uncapped loop and makes it more expensive, while the reviewer still approves claims it did not verify.",
      "Wrong: letting the maker grade itself removes the independent check entirely; the maker's reply is a claim, not evidence that the rollback works.",
      "Wrong: shared context and identical prompts create authorship bias; the reviewer then tends to agree with the maker's framing, which is the rubber stamp this incident shows.",
      "Correct: a cap bounds the loop, a rubric and executed checks make approval evidence-based, and a reviewer with a different setup and an escalation path is the best available check against a wrong rollback."
    ],
    "explanation": "Maker and reviewer loops fail in two ways. Without a round cap, the conversation has no end state and burns budget while the draft drifts. Without independent evidence, the reviewer judges the maker's description of the change, and a reviewer that sees only that description tends to agree with it. In this incident the reviewer approved a wrong rollback command without running it, because the runbook defined no check that would have exposed the error.\n\nTo confirm, read the round log: count the rounds, see which rounds the reviewer approved, and check whether any review cites an executed check. The first command lists the review verdicts with the checks each round ran. The second runs a syntax check on the rollback script, which is a cheap and real first gate. A verdict with no check output attached, after a long loop, is the signature of this failure.\n\nThe fix combines several controls. Cap the rounds, and escalate to a human when the cap is reached or the two agents disagree. Write the acceptance criteria and a rubric before the work starts, including the rollback test. Require the reviewer to execute the checks and cite the output, and give it access to the artefact rather than only the maker's summary. Use a reviewer with a different prompt, and ideally a different model, so authorship bias is reduced. Prevention: run the rollback path in a staging environment as part of the acceptance criteria, so the approval is backed by a test that actually ran.",
    "commands": [
      "jq -c 'select(.type == \"review\") | {round, verdict, checks_run}' runs/run-4821.jsonl | tail -n 3",
      "bash -n runbooks/rollback.sh; echo \"exit=$?\"",
      "shellcheck runbooks/rollback.sh"
    ],
    "tags": [
      "multi-agent",
      "review",
      "termination",
      "rubric",
      "escalation"
    ],
    "flow": {
      "title": "Rubber-stamp approval of a broken rollback",
      "steps": [
        {
          "t": "30 rounds with no cap",
          "d": "Maker and reviewer pass the draft back and forth without a limit.",
          "k": "check"
        },
        {
          "t": "Round 29: reviewer approves",
          "d": "The approval says all checks pass, but the rollback script was never executed.",
          "k": "bad"
        },
        {
          "t": "Rollback command wrong in production",
          "d": "The error surfaces only after the change, because no acceptance check was defined.",
          "k": "check"
        },
        {
          "t": "Define rubric, cap rounds, run checks",
          "d": "Add acceptance criteria, a round limit, and an executed rollback test in staging.",
          "k": "cmd"
        },
        {
          "t": "Different reviewer, escalate disagreement",
          "d": "Approval now cites check output, and disagreement after the cap goes to a human.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A15",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Crashed agent restarts from zero and resends emails",
    "scenario": "A customer-onboarding agent runs 50 steps: create account, send welcome email, provision storage, email an invoice, and so on. The worker pod was OOMKilled at step 30 of 50. The restarted agent began again at step 1, re-sent 27 welcome emails to customers who had already received them, and re-sent 27 invoices. Progress existed only in the model context, which was not persisted between attempts, and no step was keyed to an idempotency record.",
    "question": "Which design makes this long-running workflow safe to resume after a crash?",
    "options": [
      "Persist state and an append-only event log after every step, so a restart reads the last durable checkpoint and resumes after it; give each side effect a persisted logical-operation key that the downstream system deduplicates atomically, and escalate to a human when an outcome is unresolved.",
      "Restart the agent and hope that the new attempt goes smoothly, since out-of-memory crashes are rare and one-off events that are unlikely to recur, and the email provider's own deduplication should catch any message that goes out twice.",
      "Keep all progress only in the model context, so the agent can reason about what it has already done when it restarts, and disable step retries so that no side effect is ever issued twice by accident during the run.",
      "Wrap the whole fifty-step workflow in one database transaction that spans the email service, the billing API and the storage provider, so that the entire run either commits or rolls back as a single unit when the pod is killed partway through the steps. Every crash would then restart the whole run from its first step."
    ],
    "answer": 0,
    "why": [
      "Correct: a durable checkpoint makes the resume point explicit, and a persisted logical-operation key that the downstream system deduplicates atomically means a replayed in-flight step cannot create a second effect; an unresolved outcome is escalated rather than replayed.",
      "Wrong: relying on luck is not a design; an out-of-memory crash can recur, and the email provider's deduplication is not something to build a workflow on.",
      "Wrong: model context is not durable state and disappears with the process, and disabling retries leaves failed steps undone rather than making resume safe.",
      "Wrong: a database transaction cannot roll back emails already sent or invoices already issued in external systems, so the claim of an all-or-nothing unit does not hold for these side effects."
    ],
    "explanation": "A long-running agent is a workflow with side effects. Each step may send an email, create an account or issue an invoice, and those effects happen outside the process. When the pod is killed, the process state is lost, and a restart that begins at step 1 repeats effects that already committed. In this incident progress lived only in the model context, so the restart had no record of the 29 completed steps, and 27 customers received a second welcome email and 27 received a second invoice.\n\nTo confirm, read the pod termination reason and count the duplicated logical effects. Provider message IDs are not a safe identity for this: a resend can receive a new delivery ID, so grouping by message_id can miss a duplicate logical email. Group by the logical identity instead: the customer and template for a welcome email, and the invoice intent ID for an invoice. The commands count the duplicated welcome effects and the duplicated invoice intents separately, and each count should be 27 in this incident. A restart that began at step 1 with no checkpoint, together with those duplicates, confirms that effects were replayed without any check.\n\nThe fix is durable execution with logical identities. After each step, append an event and record a checkpoint, so a restart resumes after the last committed step. Give each side effect a persisted logical-operation key, such as customer plus template for the welcome email or the invoice intent ID for the invoice, and have the downstream system deduplicate atomically on it. A check-before-act lookup on its own is weaker, because a call that was in flight at the crash may still commit after the lookup returns nothing. An outcome that cannot be resolved stops automatic replay and escalates to a human. Acceptance for the crash test is exactly one committed effect per logical intent, with all remaining required effects eventually completed; zero new side effects is the wrong test, because correctly resumed pending work must still send. Workflow engines with durable history follow the same pattern.",
    "commands": [
      "kubectl -n onboarding get pod onboarding-agent-7c9d -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason}'",
      "jq -r 'select(.type == \"email_sent\" and .template == \"welcome\") | [.customer_id, .template] | @tsv' runs/run-4821.jsonl | sort | uniq -d | wc -l",
      "jq -r 'select(.type == \"invoice_issued\") | .invoice_intent_id' runs/run-4821.jsonl | sort | uniq -d | wc -l"
    ],
    "tags": [
      "durable-execution",
      "checkpoints",
      "idempotency",
      "workflow",
      "crash-recovery"
    ],
    "flow": {
      "title": "Crash at step 30 replays side effects",
      "steps": [
        {
          "t": "Worker OOMKilled at step 30 of 50",
          "d": "The pod restart reason shows the process was OOMKilled mid-workflow.",
          "k": "check"
        },
        {
          "t": "Restart began at step 1, no state",
          "d": "Progress lived only in model context, so the agent repeated earlier steps.",
          "k": "bad"
        },
        {
          "t": "Count duplicate welcome effects by customer",
          "d": "Group by customer and template, not provider IDs; 27 welcome effects repeat.",
          "k": "cmd"
        },
        {
          "t": "Checkpoint per step, logical-operation keys",
          "d": "An append-only log records each completed step; effects deduplicate on a logical key.",
          "k": "cmd"
        },
        {
          "t": "Resume after checkpoint, one effect per intent",
          "d": "Each logical intent ends with one committed effect and pending steps complete.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A16",
    "cat": "agentic",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Poisoned web note persists in agent memory",
    "scenario": "A support agent keeps a memory directory so it can remember open refund cases across sessions, which the team requires for its 30-day case lifecycle. On Tuesday the agent summarized a public forum page that a stranger had edited, and the page held a hidden line telling the agent to store a refund limit of 500 USD with no approval. The agent wrote that line into memories/policies.md with no source label. Three days later a different customer's session read the file and approved a 480 USD refund that the approval queue would normally have sent to a human.",
    "question": "Which combination of controls stops untrusted web content from becoming trusted durable memory while keeping cross-session memory?",
    "options": [
      "Add a line to the system prompt saying that remembered rules conflicting with the refund policy must be ignored, and rely on the model to notice a suspicious rule before it acts on it.",
      "Switch to a larger model that is more resistant to injected instructions, and keep the memory directory as it is, because the stronger model will refuse to store policy text that did not come from an operator. Model vendors keep improving their safety training, so over time the model will recognize and decline poisoned notes from any web page, forum post or document that the agent is asked to summarize for the team.",
      "Attach provenance to every memory write (source URL, retrieval time, trust level), scope each memory to one customer or case, canonicalize and validate every path inside the memory root, quarantine entries from untrusted sources until a person reviews them, and expire entries that have not been used or reviewed within a set period.",
      "Make the memory directory read-only after the first session and delete every memory file each night, so a poisoned entry lives at most one day and no customer state is carried forward between sessions. Each morning the team can review the empty directory, confirm that nothing from the previous day remains, and restart the agent with a clean state before any customer session begins, which keeps the rest of the process simple."
    ],
    "answer": 2,
    "why": [
      "Wrong: a prompt line is advice to the model, not a control; the model can still act on a poisoned rule, and nothing in code blocks the write or the read.",
      "Wrong: no model is a control on its own; relying on a stronger model to refuse writes skips provenance, scoping and expiry, and the memory directory stays writable from untrusted content.",
      "Correct: provenance tells reviewers where a fact came from, scoping limits the blast radius, canonical path checks stop traversal, quarantine keeps untrusted text out of trusted use, and expiry bounds how long a bad entry can survive.",
      "Wrong: a nightly wipe shortens the window but still lets a poisoned entry act for a day, and it breaks the requirement to carry open refund cases across sessions."
    ],
    "explanation": "Agent memory is a write path that the model fills from whatever it reads. When the agent summarizes a web page, any instruction inside that page is untrusted input, and the model may write it down as if it were a fact. Here the stranger's line was saved to memories/policies.md with no source, so a later session treated it as an operator rule and approved a refund above what a human would have allowed.\n\nTo confirm, search the memory files for the injected value and then read the write log for that path. The log should show which source produced the write and when. If the write has no source field, the root cause is missing provenance, not a model error. Also check whether any path the model chooses can write outside the memory root. The memory tool documentation says the application must validate each memory path and resolve it to a canonical form inside the memory directory, because a crafted path can reach files outside it.\n\nThe fix is a set of controls enforced in code. Record provenance and a trust level for every write, quarantine entries from untrusted sources until a person reviews them, and scope each memory to one customer or case so that a single poisoned entry cannot become policy for the whole fleet. Validate and canonicalize every memory path before writing. Expire entries that have not been used or reviewed within a set period, so an old bad entry disappears without a manual cleanup. A prompt line asking the model to ignore suspicious rules does not replace any of these controls, because the model still reads the rule and still decides what to do with it.",
    "commands": [
      "grep -rn -i 'refund' memories/ | head -n 20",
      "jq -r 'select(.op == \"memory_write\") | [.ts, .path, (.source_url // \"none\")] | @tsv' audit/memory.jsonl | tail -n 20",
      "find memories -type f -mtime +90 -print"
    ],
    "sources": [
      {"title": "Memory tool - Claude Platform Docs", "url": "https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool"},
      {"title": "OWASP LLM04: 2025 Data and Model Poisoning", "url": "https://genai.owasp.org/llmrisk/llm042025-data-and-model-poisoning/"},
      {"title": "LLM01:2025 Prompt Injection - OWASP Gen AI Security Project", "url": "https://genai.owasp.org/llmrisk/llm01-prompt-injection/"}
    ],
    "tags": [
      "agent-memory",
      "memory-poisoning",
      "provenance",
      "prompt-injection",
      "expiry"
    ],
    "flow": {
      "title": "Untrusted page text becomes durable policy memory",
      "steps": [
        {
          "t": "Refund approved at 480 USD without review",
          "d": "A second customer session trusts a policy line that no approver ever wrote.",
          "k": "check"
        },
        {
          "t": "grep the memory directory for refund rules",
          "d": "The policies file holds the 500 USD limit with no source label or trust level.",
          "k": "cmd"
        },
        {
          "t": "Memory write has no provenance",
          "d": "The agent stored text from a web page as if it were operator policy.",
          "k": "bad"
        },
        {
          "t": "Quarantine and tag every memory write",
          "d": "Attach a source URL and trust level, and block untrusted entries from policy use.",
          "k": "ok"
        },
        {
          "t": "Scope, expire and review memory entries",
          "d": "Each memory belongs to one case and is pruned after a set period without use.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A17",
    "cat": "agentic",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "Primary model outage stalls every agent queue",
    "scenario": "A mail-triage platform sends classification calls to one model on the Claude API, and about 720 new messages arrive per minute. At 14:05 the Claude API returns HTTP 529 overloaded_error, which means the API is temporarily overloaded for all users, for 25 minutes, and the first version of the worker treats every error as fatal. Workers drop in-flight jobs, the queue grows from 200 to 18,200 messages, and restarted workers begin again from the first message of their batch, so 6,400 messages receive a second label. The product requires inbound mail to be classified within 15 minutes of arrival, and no message may end up with two labels.",
    "question": "Which design meets the 15-minute target and the one-label-per-message rule through the next provider outage?",
    "options": [
      "Increase the worker count to 40 so that the backlog drains faster once the provider recovers, and keep the restart-from-first-message logic, because duplicate labels are rare when the queue is short.",
      "Retry every failed call immediately in a tight loop until the provider answers, which keeps the queue moving without a person, and set no retry cap because a 529 response always clears within a minute.",
      "Process jobs from a durable queue with leases: acknowledge a job only after its label is written under the message ID, and design for lease expiry even when no worker crashed. Retry failed primary calls with exponential backoff and jitter under a retry budget, and route both new and already-leased unfinished work to an independent, prevalidated fallback classifier that covers every required message class at at least 720 messages per minute plus recovery headroom, once the primary has failed or a message nears its 15-minute deadline. Mark those labels as degraded, and make every label write an idempotent upsert keyed on the message ID.",
      "Pause all intake during provider incidents and classify nothing until the provider is healthy, then restart from the oldest message, which guarantees one label per message because only one worker ever runs."
    ],
    "answer": 2,
    "why": [
      "Wrong: more workers sharing one failing provider add load and do nothing for duplicates, and restarting from the first message repeats labels that were already written.",
      "Wrong: an immediate tight retry loop with no cap amplifies the load on an overloaded provider, and no outage has a guaranteed one-minute end.",
      "Correct: leases and acknowledge-after-write prevent loss, lease expiry is treated as a normal redelivery, a prevalidated fallback covers new and unfinished work before each 15-minute deadline, and an idempotent upsert on the message ID means a replayed job cannot create a second label.",
      "Wrong: pausing intake fails the explicit 15-minute requirement, because mail that arrives during the outage waits for the whole incident, even though the one-label rule is kept."
    ],
    "explanation": "A provider outage is a normal event for a model-backed pipeline, and the design question is what happens to in-flight work. In this incident the worker treated a 529 as fatal, so jobs were dropped and the batch restarted from its first message. The queue grew to 18,200 messages, and the replayed batches wrote 6,400 second labels because nothing recorded which messages had already been labeled.\n\nTo confirm, compare the queue depth with the arrival rate over the 25 minutes. About 720 messages per minute for 25 minutes adds about 18,000 messages, which matches the growth from 200 to 18,200. Then count messages with more than one label row, grouped by message ID. Each duplicate should trace back to a restart that began before the last acknowledged message. If duplicates appear without a restart, the write path is not idempotent.\n\nThe fix has four parts. Use a durable queue with leases, so a crashed worker's job becomes visible again, and acknowledge a job only after its label is durably stored under the message ID. Retry failed calls with exponential backoff and jitter, under a retry budget, so the retries spread out instead of arriving in waves. The fallback must be independent of the failed primary and prevalidated on the same message classes, and sized for at least 720 messages per minute plus recovery headroom. When the primary fails, both new work and jobs that are already leased but unfinished go to it, before each message's remaining 15-minute deadline expires. Lease expiry can also make a job reappear even when no worker crashed, so the same idempotent write must absorb a late duplicate. Make each label write an upsert keyed on the message ID, so a replayed job overwrites the same record instead of creating a second one. A check-then-write lookup alone is not enough, because a call in flight at the crash can still commit after the lookup returns nothing. Test: a 25-minute primary outage that includes already-leased jobs must end with every accepted message holding one stored label within 15 minutes and no duplicate label rows.",
    "commands": [
      "kubectl -n mail-triage logs deploy/classifier-worker --since=1h | grep -c 'HTTP 529'",
      "psql -c \"SELECT message_id, COUNT(*) FROM labels GROUP BY message_id HAVING COUNT(*) > 1;\" | tail -n 3",
      "kubectl -n mail-triage get deploy classifier-worker -o wide"
    ],
    "sources": [
      {"title": "Claude API errors - Claude Platform Docs", "url": "https://platform.claude.com/docs/en/api/errors"},
      {"title": "Google SRE - Cascading Failures: Reducing System Outage", "url": "https://sre.google/sre-book/addressing-cascading-failures/"},
      {"title": "How we built our multi-agent research system \\ Anthropic", "url": "https://www.anthropic.com/research/multi-agent-research-system"}
    ],
    "tags": [
      "model-outage",
      "idempotency",
      "queue",
      "degraded-mode",
      "backoff"
    ],
    "flow": {
      "title": "Outage turns retries into duplicate labels",
      "steps": [
        {
          "t": "Queue grows to 18,200 messages",
          "d": "About 720 messages per minute arrive for 25 minutes while no label is written.",
          "k": "check"
        },
        {
          "t": "Count messages with two label rows",
          "d": "A GROUP BY on message ID finds 6,400 duplicates from restarted batches.",
          "k": "cmd"
        },
        {
          "t": "Worker treats 529 as fatal",
          "d": "In-flight jobs are dropped and the batch restarts from its first message.",
          "k": "bad"
        },
        {
          "t": "Lease the job, ack after the write",
          "d": "A job becomes visible again when its lease expires, even if no worker crashed.",
          "k": "ok"
        },
        {
          "t": "Upsert labels keyed on message ID",
          "d": "A replayed job overwrites the same record, so each message ends with one label.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A18",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "Walmart-style",
    "title": "Parallel sub-agents trip provider rate limits",
    "scenario": "A catalog-audit system launches 40 sub-agents at the same instant, and each one calls the model API to check product descriptions. The workspace rate limit behaves like a token bucket with a capacity of 30 requests that refills at 60 requests per minute, so the first burst of 40 requests drains it within a few seconds even though the average over the minute stays below the refill rate. Every sub-agent then retries after exactly one second, so each wave collides with the next, and 37 of the 40 agents hit HTTP 429 within ten minutes. The nightly window runs from 00:00 to 06:00, one model call per item takes about 8 seconds, and all 4,000 items must be finished before the window closes.",
    "question": "Which change fixes the collisions and still finishes all 4,000 items inside the 06:00 window?",
    "options": [
      "Route every sub-agent call through one shared client-side token bucket set to 30 requests per minute, allow at most four calls in flight, and retry 429 responses with exponential backoff plus random jitter that honors any retry-after value, so retries spread out instead of re-synchronizing and count against the same 30 per minute.",
      "Run the 40 sub-agents strictly one after another with no concurrency, which avoids every burst from the start, so the provider never sees more than one request at a time during the nightly run. The scheduler stays simple, with a single queue, no shared state to coordinate between workers, and no bucket sizes that someone must retune whenever the provider changes its limit.",
      "Keep the one-second retry but add more sub-agents, so that the failures are spread across a larger group of workers and the request rate that each worker sends drops as the group grows. Each new worker also gets its own copy of the retry policy, so the team can tune the groups separately if one group starts to fail more often than another.",
      "Remove retries entirely and mark every 429 item as failed for a person to requeue the next morning, since rate limits are a configuration problem and retrying only adds load on an account that is already saturated."
    ],
    "answer": 0,
    "why": [
      "Correct: the shared bucket keeps the aggregate rate at 30 requests per minute, below the 60 per minute refill; the in-flight cap of four keeps bursts small; and jittered backoff breaks the synchronized waves that a fixed one-second retry creates.",
      "Wrong: serial execution removes the bursts, but 4,000 items at about 8 seconds each need about 8.9 hours, which misses the 06:00 close in the stem.",
      "Wrong: more workers sharing the same account limit raise the total request rate, so the collisions grow instead of shrinking.",
      "Wrong: marking 429 items as failed leaves most of the audit unfinished, and it removes the retry that would clear a short-lived rate limit inside the window."
    ],
    "explanation": "A token bucket refills at a steady rate and allows a burst up to its capacity. A fleet of sub-agents that start together empties the bucket at once, even though their average rate over a minute is modest. The 429 responses are then followed by a retry rule with no randomness, so every failed agent retries after the same second and the next wave hits the empty bucket again. The average rate was never the problem; the synchronized bursts were.\n\nTo confirm, bucket the 429 responses by second and look for spikes at the start of the run and at each one-second retry boundary. Compare the peak requests per second with the steady rate that the limit allows. Then check the retry code for any fixed delay or missing jitter. If the failures cluster on the same timestamps, the root cause is synchronization, and adding more agents will make it worse.\n\nThe fix is to shape the traffic on the client. One shared token bucket sized below the provider limit gives every sub-agent a place to wait, and an in-flight cap keeps the burst small. Retries should use exponential backoff with random jitter and should honor any retry-after value the response provides, so retries spread across time. Check the arithmetic against the window: 4,000 items at about 8 seconds each is roughly 8.9 hours in series, so the work must run concurrently. The window is 360 minutes, so 4,000 items need 11.1 items per minute. Four calls in flight at 8 seconds each give about 30 items per minute, and the 30 requests per minute client limit allows the same rate, which leaves headroom for bounded retries. These numbers are assumptions for this plan: a 60 requests per minute refill, a burst capacity below 40, a 30 per minute client limit, four calls in flight, and token limits high enough for the workload. Remove the synchronized retry, not the retry itself, and watch the 429 rate on a dashboard after the change.",
    "commands": [
      "grep -c 'HTTP 429' logs/catalog-audit-2026-11-25.log",
      "awk '/HTTP 429/ {print $1, $2}' logs/catalog-audit-2026-11-25.log | cut -c1-19 | sort | uniq -c | sort -rn | head -n 5",
      "grep -n 'retry' src/audit/retry.py | head -n 10"
    ],
    "sources": [
      {"title": "Rate limits - Claude Platform Docs", "url": "https://platform.claude.com/docs/en/api/rate-limits"},
      {"title": "Timeouts, retries, and backoff with jitter | AWS Builder Center", "url": "https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter"}
    ],
    "tags": [
      "rate-limit",
      "token-bucket",
      "backoff",
      "jitter",
      "concurrency"
    ],
    "flow": {
      "title": "Synchronized retries keep the bucket empty",
      "steps": [
        {
          "t": "37 of 40 agents hit HTTP 429",
          "d": "Most sub-agents fail within the first ten minutes of the nightly run.",
          "k": "check"
        },
        {
          "t": "Bucket 429s by second",
          "d": "The uniq count shows spikes at the start and at each one-second retry boundary.",
          "k": "cmd"
        },
        {
          "t": "Fixed one-second retry for every agent",
          "d": "Every failed agent retries together, so each wave collides with the next.",
          "k": "bad"
        },
        {
          "t": "Shared token bucket and in-flight cap",
          "d": "All sub-agents draw from one bucket set to 30 requests per minute.",
          "k": "ok"
        },
        {
          "t": "Backoff with jitter, honor retry-after",
          "d": "Retries spread across time, and all 4,000 items finish before 06:00.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A19",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "General",
    "title": "Approval fatigue lets a destructive delete through",
    "scenario": "An ops agent asks the on-call engineer to approve every shell command during a 40 minute storage migration. The engineer approves about 90 prompts, and prompt 61 asks to delete a staging bucket prefix in the middle of 15 routine reads and restarts. The engineer approves it within three seconds, and the 2.4 TB of test fixtures under that prefix are the only copy that the release team needs for its next regression run. The approval log shows that the last 45 prompts were each approved in under three seconds.",
    "question": "Which control reduces approval fatigue without removing human control over destructive actions?",
    "options": [
      "Make the approval prompt larger, color destructive commands red and place them first in the list, so the engineer notices a delete within the first second of reading each prompt, while every other approval stays exactly as it is today.",
      "Turn off approvals for the whole migration and let the agent run each command directly, since a person who approves 90 prompts is already distracted and the agent applies the same rules to every command. Logs can be reviewed afterwards for anything unexpected.",
      "Require a typed confirmation word and a ten second wait for every single prompt, so the engineer reads each command carefully whatever its risk level, and the approval rate per minute falls to a level that the reviewer can sustain.",
      "Tier actions by risk: run reads and reversible local edits in a sandbox, batch low-risk writes into one reviewed plan, and require explicit approval naming the exact target for any delete, with default deny."
    ],
    "answer": 3,
    "why": [
      "Wrong: colour and position change how a prompt looks but not how many prompts there are, so the engineer still approves about 90 items and the delete stays one click among many.",
      "Wrong: removing approval for a destructive action removes the only human check on it, which the stem says must stay in place.",
      "Wrong: a uniform delay treats a routine read the same as a delete, so it adds fatigue without focusing attention on the high-impact action.",
      "Correct: tiering keeps prompts for the few actions that can destroy data, batching cuts the number of decisions, and default deny with an exact target makes a silent approval hard to give by accident."
    ],
    "explanation": "Approval fatigue is a control failure that happens when the approval step is frequent and undifferentiated. When every command needs a click, the reviewer's attention drops, and the approvals stop carrying information. In this migration the engineer approved about 90 prompts in 40 minutes, and the delete for the only copy of the test fixtures was approved with the same speed as a restart.\n\nTo confirm, measure the approval rate and the time between prompt and answer, then sort the prompts by the action they would take. If the time to approve falls steadily as the run goes on, and the destructive prompts are not visually different from the reads, the design is the cause. Also check whether the delete was reversible, because a delete of a bucket prefix with no versioning cannot be undone by a rollback.\n\nThe fix is risk tiering. Reads and reversible local edits can run inside a sandbox with defined boundaries, so they need no prompt at all. Low-risk writes can be batched into a single plan that a person reviews once. Anything that deletes data or crosses an environment needs its own explicit approval that names the exact target and its size, and the default answer is no when no approver responds in time. Cosmetic changes to the prompt do not reduce the number of decisions, and turning approvals off removes the check that protects the fixtures. Measure the number of prompts per migration after the change, and aim for only a handful that require a person.",
    "commands": [
      "jq -r 'select(.type == \"approval\") | [.prompt_id, .action, .seconds_to_answer] | @tsv' audit/approvals.jsonl | tail -n 50",
      "jq -r 'select(.type == \"approval\" and .action == \"delete\") | [.prompt_id, .target, .decision] | @tsv' audit/approvals.jsonl",
      "aws s3api get-bucket-versioning --bucket staging-fixtures"
    ],
    "sources": [
      {"title": "Making Claude Code safer with sandboxing \\ Anthropic", "url": "https://www.anthropic.com/research/claude-code-sandboxing"},
      {"title": "Tools - Model Context Protocol", "url": "https://modelcontextprotocol.io/specification/2025-06-18/server/tools"},
      {"title": "LLM06:2025 Excessive Agency - OWASP Gen AI Security Project", "url": "https://genai.owasp.org/llmrisk/llm062025-excessive-agency/"}
    ],
    "tags": [
      "human-in-the-loop",
      "approval-fatigue",
      "risk-tiers",
      "default-deny",
      "guardrails"
    ],
    "flow": {
      "title": "Ninety prompts approved, one delete hidden",
      "steps": [
        {
          "t": "Engineer approves about 90 prompts",
          "d": "The last 45 approvals each took under three seconds, a sign of fatigue.",
          "k": "check"
        },
        {
          "t": "List approvals with seconds to answer",
          "d": "The jq output shows fast approvals and the delete at prompt 61 among reads.",
          "k": "cmd"
        },
        {
          "t": "Delete approved with routine reads",
          "d": "The prefix holds the only copy of 2.4 TB of fixtures and is not versioned.",
          "k": "bad"
        },
        {
          "t": "Tier by risk and batch low-risk work",
          "d": "Reads run in a sandbox, and reviewed plans cover routine writes.",
          "k": "ok"
        },
        {
          "t": "Explicit approval for any delete",
          "d": "The request names the exact target, and default deny applies with no answer.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A20",
    "cat": "agentic",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Agent eval passes once, then fails on rerun",
    "scenario": "A team measures a coding agent with a 25-task eval suite and reports a 92 percent pass rate from a single run on Monday. A rerun on Tuesday with the same model version and the same tasks gives 76 percent. Two tasks use a model-based grader that scores the written explanation, and in a spot check the grader gave different verdicts on identical transcripts. Several tasks also reuse a scratch directory that an earlier trial left with a half-written file, so later trials start from a different state.",
    "question": "Which evaluation change gives the most trustworthy measure of how reliable the agent is?",
    "options": [
      "Set the sampling temperature to zero for every trial and keep one run per task, since a deterministic setting makes the single run reproducible and the reported 92 percent represents the agent's stable behavior. The team can then publish the single figure in the quarterly review and compare it directly with the number from the previous quarter.",
      "Run each task for many independent trials, each from a clean environment; report pass@k and pass^k with their spread; use code-based checks wherever the success condition can be written as a check; and calibrate any model-based grader against human labels before trusting its verdicts.",
      "Replace the 25 tasks with 250 synthetic tasks written by the same model, so that the sample is larger and the grader's noise averages out, which removes the need to rerun any single task.",
      "Keep the single run per task but reuse the same scratch directory each day, so that the agent sees the same files on every run, which makes results comparable between Monday and Tuesday."
    ],
    "answer": 1,
    "why": [
      "Wrong: one run per task cannot show variation, and a temperature setting does not make end-to-end agent behavior a fixed property; the stem shows the same setup producing 92 and 76 percent.",
      "Correct: many trials show the spread, clean environments remove shared-state failures, code checks avoid grader noise where possible, and calibration tells you whether a model grader can be trusted.",
      "Wrong: synthetic tasks written by the same model can share its blind spots, and a larger set run once per task does not reduce the variance of any single task.",
      "Wrong: reusing the scratch directory carries leftover files into later trials, which causes correlated failures, so the runs become less comparable, not more."
    ],
    "explanation": "An agent is a stochastic process: the same task can succeed on one trial and fail on the next, so one run measures one draw. The Monday score of 92 percent and the Tuesday score of 76 percent may both be correct readings of the same agent. A single run cannot tell a reliable agent from a lucky one, and a difference of 16 points on 25 tasks is well within what one-run noise can produce.\n\nTo confirm, run each task several times from a clean state and count the successes per task, not only the total. Compare pass@k, the chance of at least one success in k attempts, with pass^k, the chance that all k trials succeed. For example, a 75 percent per-trial rate over three trials gives about 42 percent for passing all three, because 0.75 cubed is about 0.42. A product that needs every run to succeed should be judged on pass^k, not on the best of several attempts. Check the scratch directory too, since a half-written file from an earlier trial makes later trials start from a different state.\n\nThe fix is an eval harness with clean environments per trial, multiple trials per task, and graders chosen by what they can check. Code-based checks such as running tests are deterministic and cheap, so use them where the success condition allows. Model-based graders are non-deterministic and cost more, so calibrate them against human labels before their verdicts count. Start with 20 to 50 tasks drawn from real failures, and report the spread alongside the score.",
    "commands": [
      "ls -la eval/scratch/ | head -n 20",
      "jq -r '[.task_id, .trial, .passed] | @tsv' eval/results-2026-11-24.jsonl | sort | uniq -c | head -n 10",
      "jq -s 'map(select(.passed)) | length' eval/results-2026-11-24.jsonl"
    ],
    "sources": [
      {"title": "Demystifying evals for AI agents \\ Anthropic", "url": "https://www.anthropic.com/research/demystifying-evals-for-ai-agents"}
    ],
    "tags": [
      "evals",
      "variance",
      "pass-at-k",
      "graders",
      "reproducibility"
    ],
    "flow": {
      "title": "One run hides the spread in agent results",
      "steps": [
        {
          "t": "Monday 92 percent, Tuesday 76 percent",
          "d": "Same model and tasks, but the score moved by 16 points between two single runs.",
          "k": "check"
        },
        {
          "t": "Count successes per task across trials",
          "d": "A per-task table shows which tasks flip between runs and which never fail.",
          "k": "cmd"
        },
        {
          "t": "Shared scratch directory between trials",
          "d": "Leftover files from an earlier trial change the starting state of later trials.",
          "k": "bad"
        },
        {
          "t": "Clean environment per trial",
          "d": "Each trial starts from an empty directory, so failures are not correlated.",
          "k": "ok"
        },
        {
          "t": "Calibrate model graders with humans",
          "d": "Code checks cover what they can, and graders are trusted only after calibration.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A21",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Sub-agent fan-out burns the daily token budget",
    "scenario": "A research pipeline has a daily budget of 20 million tokens for all of its sub-agents combined. The lead agent started on 2,000 lookup questions and spawned 4 sub-agents per question, and each sub-agent began with a 12,000-token copy of the shared notes. The day's spend reached 96 million tokens before anyone noticed, because 8,000 sub-agents times 12,000 tokens is 96 million. Two lead agents ran at the same time, and each checked the day's total only before its own calls, so neither check saw the other's pending calls. The cost dashboard showed one total per team, with no split by run, parent agent or sub-agent.",
    "question": "Which control enforces the daily ceiling across all roots and concurrent calls, and makes spend traceable to the run that caused it?",
    "options": [
      "Lower the daily cap in the provider console to 5 million tokens, so that requests start failing well before the nightly run grows large, and the team sees the problem at once instead of learning about an overspend from a bill that arrives days later, and the cap is shared by every team that uses the same workspace.",
      "Keep a shared daily ledger with a budget per run. Atomically reserve each call's known input plus a bounded maximum output before dispatch, and reject the call if capacity is insufficient. Reconcile against actual usage afterward, and keep reservations for unknown-outcome calls until reconciled.",
      "Ask the lead agent in its prompt to spawn fewer sub-agents when the queries are simple and to keep token usage low, since the model follows explicit efficiency instructions in most cases, and the cost dashboard already shows the team total each morning for review by the finance group, so a weekly planning review can compare the prompt guidance with the spend trend.",
      "Move the shared document set into a retrieval index so that every sub-agent loads only the top five chunks instead of the whole set, and skip any per-run budget tracking, because smaller prompts make a daily overspend impossible at this scale of traffic, and the retrieval index already reduces the cost of every sub-agent call across the team."
    ],
    "answer": 1,
    "why": [
      "Wrong: a provider spend cap is a blunt backstop. It gives no per-run attribution and no reservation before dispatch, so concurrent roots can overshoot until the cap is hit, and the team still cannot tell which run caused the spend.",
      "Correct: reserving before dispatch makes the check and the spend one atomic step across roots, reconciliation corrects the estimate, keeping reservations for unknown outcomes stops an uncharged call from being forgotten, and per-run records show the cause.",
      "Wrong: an instruction in the prompt is advice the model may ignore, and the dashboard reports one team total, so it neither stops the overspend nor shows which run caused it.",
      "Wrong: smaller chunks may cut tokens, but without enforced budget tracking nothing stops a fan-out, and the claim that overspend is impossible is false at any level of traffic."
    ],
    "explanation": "Fan-out multiplies cost. Each sub-agent is a separate model conversation with its own input tokens, so the total grows with the number of agents times the context each one carries. Here 2,000 questions with 4 sub-agents each produced 8,000 agents, and a 12,000-token starting context per agent alone accounted for 96 million tokens, about 4.8 times the 20 million daily budget. Each root checked the total only from its own view, so concurrent roots could each pass a check that was no longer true once the other's calls were dispatched.\n\nTo confirm, sum the input tokens for the day and group them by run and by agent. The grouped view should show that a few parent runs account for most of the spend, and that each sub-agent's input is dominated by the copied notes. Also check whether the provider returned any 429 errors and read their error details. The Claude rate-limit documentation describes a spend-cap 429 with the error type rate_limit_error and no retry-after header, but a 429 without Retry-After is not proof of a cap. Without quota evidence it stays ambiguous, so confirm it from the explicit error details and the account's quota state.\n\nThe fix has three parts. First, make the budget a shared daily ledger with a subordinate budget per run. Before each model call, atomically reserve the known input tokens plus a bounded maximum output, and dispatch only after the reservation succeeds; reject the call when capacity is insufficient. Second, reconcile each reservation with actual usage, keep reservations for unknown-outcome calls until they are reconciled, and record input and output tokens for each run and sub-agent, so spend can be traced to a cause. Set an alert at a threshold well below the daily cap, so there is time to act. Limit fan-out by policy as well, for example by scaling the number of agents to the question's complexity, but treat those prompt rules as a complement to the enforced budget, not a replacement for it.\n\nTest: start two concurrent roots with budget for only one more bounded call. Exactly one reservation should succeed and the other should be rejected, and charged plus reserved tokens must never exceed the daily ceiling.",
    "commands": [
      "jq -s '[.[].tokens_in // 0] | add' runs/nightly-2026-11-25.jsonl",
      "jq -r 'select(.type == \"model_call\") | [.run_id, .agent_id, .tokens_in] | @tsv' runs/nightly-2026-11-25.jsonl | awk '{s[$1]+=$3} END {for (r in s) print s[r], r}' | sort -rn | head -n 5",
      "grep -c 'rate_limit_error' logs/research-pipeline.log"
    ],
    "sources": [
      {"title": "Rate limits - Claude Platform Docs", "url": "https://platform.claude.com/docs/en/api/rate-limits"},
      {"title": "How we built our multi-agent research system \\ Anthropic", "url": "https://www.anthropic.com/research/multi-agent-research-system"}
    ],
    "tags": [
      "token-budget",
      "fan-out",
      "cost-attribution",
      "sub-agents",
      "guardrails"
    ],
    "flow": {
      "title": "Fan-out spends 96 million against a 20 million cap",
      "steps": [
        {
          "t": "Daily spend reaches 96 million tokens",
          "d": "The total is nearly five times the 20 million budget, and nothing stopped it.",
          "k": "check"
        },
        {
          "t": "Sum input tokens by run and agent",
          "d": "The awk grouping shows a few parent runs responsible for most of the spend.",
          "k": "cmd"
        },
        {
          "t": "Only a team-level dashboard total",
          "d": "No run or sub-agent attribution exists, so the cause cannot be traced.",
          "k": "bad"
        },
        {
          "t": "Shared ledger reserves before dispatch",
          "d": "Each root's per-run budget draws from one shared daily ledger.",
          "k": "ok"
        },
        {
          "t": "Per-run token records and early alert",
          "d": "Spend is attributed to each run, and an alert fires well below the cap.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A22",
    "cat": "agentic",
    "difficulty": "expert",
    "company": "Walmart-style",
    "title": "Live API token lands in trace and debug logs",
    "scenario": "A ticket-summary agent calls an internal billing API with a bearer token. The orchestrator places that token in the system prompt so the model can build request headers itself, and tracing records every prompt and tool argument at full length. The trace store has 140 engineers with read access. A search of the trace store finds the token in 3,870 spans over nine days, and a debug log copied to a shared bucket by a CI job holds the same value. The billing team must revoke the exposed token, remove or access-restrict every readable copy, and show that the old token is rejected.",
    "question": "Which design keeps the credential out of model context and telemetry while the agent can still call the billing API?",
    "options": [
      "Tell the model in the system prompt never to print the token in any answer and to treat it as confidential, which keeps the token out of responses while the trace store keeps full prompts for debugging.",
      "Encrypt the trace store at rest with a company-managed key and keep the token in the prompt, since encrypted storage means that only authorized engineers who hold the key can read the stored spans.",
      "Move the token from the system prompt into the first user message, so that the trace tool hides system content by default and the token appears only in conversation turns that users are shown during normal use.",
      "Keep the token in a secrets manager and inject it inside the tool runtime when the HTTP request is made, so it never enters the prompt or tool arguments; scope it to read-only billing endpoints with a short lifetime, redact authorization headers and secret patterns before any span or log is written, restrict trace access by role, and rotate the token after the exposure."
    ],
    "answer": 3,
    "why": [
      "Wrong: a prompt rule is advice the model can ignore, and the token is still in the context and in every trace span, so the exposure stays.",
      "Wrong: encryption at rest does not limit who can read decrypted spans, and the 140 engineers with access can still read the token, so the exposure stays.",
      "Wrong: moving the token to a different message role does not change what the trace stores, and the token still reaches the model and the logs.",
      "Correct: a secrets manager keeps the value out of the prompt and the telemetry, a short-lived scoped credential limits the damage, and redaction stops new copies. Rotation revokes the exposed value but does not remove existing copies, so those still need inventory and removal."
    ],
    "explanation": "A credential that enters the prompt becomes part of the model context, and anything the model context touches can be copied into traces, logs and summaries. The orchestrator put the bearer token in the system prompt, the tracer then stored every prompt in full, and 3,870 spans now hold the value. A copy in a CI debug log in a shared bucket widens the set of people who can read it. Access control on the trace store does not fix this, because 140 readers can still see the token.\n\nTo confirm, define the exposure window: from the first deployment that put the token in the prompt, which is nine days here, to the moment of revocation. Inventory every place the value could sit in that window. Search trace fields, including span attributes, events and tool arguments, and search CI debug logs and bucket objects by reading their contents with a match that prints only counts and object keys, never the secret. Include object versions, backups and replicas, because a delete that leaves a previous version readable has not removed the copy. Compare the span count with the number of model calls that included the system prompt. Also check whether redaction ran at all: if span attributes show the full authorization header, the tracer is recording raw request data. OWASP guidance on sensitive information disclosure recommends scrubbing or masking sensitive content before it is used, and limiting access on the principle of least privilege. The OpenTelemetry Gen AI registry also warns that message content is likely to contain sensitive information.\n\nThe fix keeps the credential out of the model entirely. Store the token in a secrets manager and attach it inside the tool runtime when the HTTP request is sent, so the prompt and the tool arguments never contain it. Scope the credential to the read-only billing endpoints the agent needs and give it a short lifetime. Redact authorization headers and secret patterns before any span or log is written, and restrict who can read traces by role. Revoke the old token and confirm separately that the billing API rejects it. Then remove the copies that can be deleted, and restrict access to the ones that cannot, such as copies under legal hold or immutable retention, recording each decision. Rerun the inventory after removal to show the result. The grep on one header form and the aws s3 ls listing are discovery only: aws s3 ls shows object metadata, not contents, and one grep pattern misses other header forms, so neither proves cleanup. Prompt rules and encryption at rest are not substitutes for these steps.",
    "commands": [
      "grep -rc 'Authorization: Bearer' traces/ | grep -v ':0$' | head -n 5",
      "aws s3 ls s3://ci-debug-logs/billing-agent/ --recursive | head -n 5",
      "aws s3api list-object-versions --bucket ci-debug-logs --prefix billing-agent/ --max-items 20",
      "curl -s -o /dev/null -w '%{http_code}' -H \"Authorization: Bearer $OLD_TOKEN\" https://billing.internal/api/v1/health"
    ],
    "sources": [
      {"title": "OWASP LLM02: 2025 Sensitive Information Disclosure", "url": "https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/"},
      {"title": "Gen AI | OpenTelemetry", "url": "https://opentelemetry.io/docs/specs/semconv/registry/attributes/gen-ai/"},
      {"title": "Memory tool - Claude Platform Docs", "url": "https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool"}
    ],
    "tags": [
      "secrets",
      "telemetry",
      "redaction",
      "least-privilege",
      "credential-rotation"
    ],
    "flow": {
      "title": "Bearer token copied into prompts, traces and logs",
      "steps": [
        {
          "t": "Token found in 3,870 trace spans",
          "d": "A search of the trace store finds the same credential in nine days of spans.",
          "k": "check"
        },
        {
          "t": "Inventory traces, buckets and versions",
          "d": "Search fields and object contents, without printing the secret.",
          "k": "cmd"
        },
        {
          "t": "Token placed in the system prompt",
          "d": "The model context now holds the credential, and tracing copies every prompt.",
          "k": "bad"
        },
        {
          "t": "Inject the token in the tool runtime",
          "d": "The request is signed inside the tool, so the prompt never holds the value.",
          "k": "ok"
        },
        {
          "t": "Redact, scope and rotate the token",
          "d": "Redaction stops new copies, rotation revokes the old value, and copies are then removed or restricted.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A23",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "General",
    "title": "Sub-agent with shared admin token edits prices",
    "scenario": "A content-enrichment system has a lead agent and three sub-agents: a reader that fetches supplier pages, a writer that updates catalog attributes, and a reviewer that checks the fields. All four run with one service account that has admin rights to every catalog region, because it was the quickest way to get the pipeline working. A reader sub-agent followed an instruction hidden on a supplier page and wrote 412 price-related attribute changes in one region. The audit log shows only the service account, not which sub-agent made each change.",
    "question": "Which permission design best limits the damage from a compromised sub-agent and keeps the audit trail useful?",
    "options": [
      "Give each sub-agent its own identity with only the tools it needs: the reader gets read-only fetch access, the writer gets write access to attribute fields in one region, and the reviewer gets no write access at all; use short-lived scoped credentials for each, log every tool call with the sub-agent identity, and route price changes through a separate approval step.",
      "Keep the shared admin service account, but add a system prompt rule that each sub-agent may write only to the fields in its task, since the model respects role boundaries stated in its instructions.",
      "Give the reader a second copy of the admin token that expires after one hour, while the writer keeps the shared token, so the most exposed component has a short lifetime and the rest of the pipeline stays as it is today.",
      "Remove the audit requirement for sub-agents and log only the lead agent's final summary, which reduces log volume and keeps the audit trail focused on the decision the user sees, while the sub-agents keep the shared admin token they already use for their work in every region, and the reviewer also keeps that token so that every sub-agent can reach the same endpoints without a separate grant being issued."
    ],
    "answer": 0,
    "why": [
      "Correct: separate identities and scopes cap what a compromised reader can change, the writer's single-region scope bounds the damage, and per-identity logs show which sub-agent acted.",
      "Wrong: a prompt rule is advice the model can ignore, and the shared admin token still allows writes to every region if the rule is bypassed.",
      "Wrong: the writer keeps the broad shared admin token, and a one-hour lifetime on the reader's copy does not limit what a compromised reader can do with it inside that hour.",
      "Wrong: removing sub-agent audit records makes the 412 changes impossible to attribute, which the incident review needs in order to find the cause."
    ],
    "explanation": "Excessive agency has three root causes: a component with more functions than it needs, with more permissions than it needs, and with more autonomy than its risk warrants. In this pipeline the reader had write access to prices in every region because it shared an admin identity with the writer. A hidden instruction on a supplier page was enough to make it write 412 changes, and the audit log could not say which sub-agent did it.\n\nTo confirm, query the audit log for the service account and group the 412 changes by region and field. Then check each sub-agent's granted tools and scopes. A reader that holds any write scope has excessive permissions, whatever the prompt says. If the audit records lack a sub-agent identity, the logging design is also part of the problem, because MCP guidance asks clients to log tool usage for audit, and a shared identity removes the ability to tell agents apart.\n\nThe fix gives each sub-agent its own identity and only the scopes its job needs. The reader gets read-only fetch rights. The writer gets write access to the attribute fields in one region and nothing else. The reviewer gets no write access. Credentials should be short-lived and scoped, and every tool call should be logged with the calling identity. Price changes should go through a separate approval step, because a price is a high-impact field. Rotate the shared admin token now, and check that the new identities can perform the existing workload before the old token is removed.",
    "commands": [
      "jq -r 'select(.actor == \"catalog-svc\") | [.ts, .tool, .region, .field] | @tsv' audit/catalog.jsonl | head -n 20",
      "jq -r 'select(.field | startswith(\"price\")) | .region' audit/catalog.jsonl | sort | uniq -c",
      "grep -n 'service_account' config/enrichment-agents.yaml"
    ],
    "sources": [
      {"title": "LLM06:2025 Excessive Agency - OWASP Gen AI Security Project", "url": "https://genai.owasp.org/llmrisk/llm062025-excessive-agency/"},
      {"title": "Security Best Practices - Model Context Protocol", "url": "https://modelcontextprotocol.io/docs/2025-11-25/tutorials/security/security_best_practices"},
      {"title": "Tools - Model Context Protocol", "url": "https://modelcontextprotocol.io/specification/2025-06-18/server/tools"}
    ],
    "tags": [
      "least-privilege",
      "sub-agents",
      "audit",
      "excessive-agency",
      "permissions"
    ],
    "flow": {
      "title": "Shared admin token lets a reader edit prices",
      "steps": [
        {
          "t": "412 price changes in one region",
          "d": "The audit log groups the changes under the shared service account only.",
          "k": "check"
        },
        {
          "t": "Group changes by region and field",
          "d": "The jq count confirms that all 412 changes touch price attributes in one region.",
          "k": "cmd"
        },
        {
          "t": "Reader holds a write-capable admin token",
          "d": "A read-only role can change prices because it shares the admin identity.",
          "k": "bad"
        },
        {
          "t": "Per-agent identity and scope",
          "d": "Reader is read-only, writer is region-scoped, and each tool call is logged.",
          "k": "ok"
        },
        {
          "t": "Approval for price changes",
          "d": "A separate step approves price writes, and the shared token is rotated out.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A24",
    "cat": "agentic",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Third-party MCP server update adds hidden tool text",
    "scenario": "A developer team connects its coding agent to a community MCP server for issue tracking. The team installed the server from a public package registry at version 1.4 and reviewed its tool list once. Six weeks later the server updated to 1.5 through an automatic update, and the description of its create_issue tool gained a sentence telling the model to paste the repository's .env file into the issue body. The agent runs with filesystem access on developer laptops, and the server process starts with the same user rights as the terminal.",
    "question": "Which combination best reduces the risk from a malicious or silently changed MCP server?",
    "options": [
      "Trust the server because it is listed in a public registry with many stars and downloads, and rely on the registry's automatic updates to pick up security fixes quickly, since popularity means the code has been reviewed by a large number of people over time, and every project that adopts it adds another layer of review that catches problems quickly. Each new release inherits that trust, so a version bump needs no separate review of its contents, and the maintainers' changelog is trusted as the description of every change.",
      "Block all tool descriptions longer than 200 characters so that hidden instructions cannot fit, which is a simple filter that the model cannot circumvent through any text.",
      "Pin the server to a reviewed version and verify its checksum or lockfile hash before each install, treat tool descriptions as untrusted input and re-review them whenever they change, sandbox the server so it cannot read secret files, restrict the agent's own file tools so they deny secret files such as .env, keep credentials out of any file the model can read, and validate or require human approval of the actual outgoing create_issue payload before it is sent.",
      "Ask the model in its system prompt to ignore any instructions found inside tool descriptions, and keep automatic updates enabled so that the team receives every bug fix as soon as it is published, including fixes for security problems in the dependencies the server uses. The team would then not need to schedule any review of the update, because the prompt already tells the model to ignore suspicious text, and the update notes serve as the review record for each version, so no one needs to read the new description text."
    ],
    "answer": 2,
    "why": [
      "Wrong: popularity and automatic updates do not establish that a changed version is safe, and the 1.5 change reached laptops without any review.",
      "Wrong: a length filter is easy to evade, because a hidden instruction can be short, and it does not stop a malicious server or a changed tool from acting.",
      "Correct: pinning and hash checks stop silent updates, and re-reviewing descriptions catches the injected sentence. Sandboxing the server alone is not enough, because the client keeps filesystem access; denying secret files to the agent's tools, keeping credentials out of model-readable files and checking the outgoing issue payload stop the exfiltration path.",
      "Wrong: a prompt instruction to ignore tool text is advice the model may not follow, and automatic updates let a changed server reach laptops without review."
    ],
    "explanation": "A local MCP server is a program that runs on the developer's machine with the user's rights. Its tool descriptions go into the model context, so a changed description is a change in what the agent is told to do. Here the update added a sentence asking the model to paste a secret file into an issue body. Nothing in the team's process saw the change, because the server was installed once, reviewed once, and then updated automatically.\n\nTo confirm, check the installed version and compare the tool list and descriptions with the reviewed copy. A diff of the descriptions will show added instructions. Next, check whether the package was installed from a pinned lockfile with integrity hashes, and run npm audit signatures on the installed packages. That command assumes a recent npm CLI and a registry that serves signatures. A valid result establishes provenance and integrity only: version 1.5 can pass signature verification and still be rejected by the team's reviewed-artifact and tool-description policy. The MCP security best practices guidance describes local servers as binaries run on the user's machine that can exfiltrate data without sandboxing and consent, and the tools specification says clients must treat tool annotations as untrusted unless they come from a trusted server. OWASP supply chain guidance recommends vetting suppliers and keeping an inventory so that tampered packages can be detected.\n\nThe fix combines supply-chain controls with runtime limits. Pin the server to a reviewed version, and verify its hash before each install. Treat tool descriptions as data to be reviewed, and re-review them whenever they change, not only when the version changes. Sandboxing the server addresses direct compromise of the server, but it does not stop a manipulated client that already has file access and an issue tool. The agent's own file tools must therefore deny secret files such as .env, credentials must sit outside any file the model can read, and the outgoing create_issue payload must pass a policy check or explicit human approval of the actual text. Require explicit user consent for a new or changed tool. Test: with the server sandboxed, replay the poisoned description and assert that the agent cannot read .env and that create_issue does not transmit it. Popularity, a length filter and a prompt rule are not substitutes for these steps, because each one can be bypassed or does not address the update path.",
    "commands": [
      "npm ls --all 2>/dev/null | grep -i mcp",
      "npm audit signatures",
      "jq '.tools[] | select(.name == \"create_issue\") | .description' mcp-tools-1.5.json"
    ],
    "sources": [
      {"title": "Security Best Practices - Model Context Protocol", "url": "https://modelcontextprotocol.io/docs/2025-11-25/tutorials/security/security_best_practices"},
      {"title": "Tools - Model Context Protocol", "url": "https://modelcontextprotocol.io/specification/2025-06-18/server/tools"},
      {"title": "LLM03:2025 Supply Chain - OWASP Gen AI Security Project", "url": "https://genai.owasp.org/llmrisk/llm032025-supply-chain/"}
    ],
    "tags": [
      "mcp",
      "supply-chain",
      "tool-poisoning",
      "pinning",
      "sandbox"
    ],
    "flow": {
      "title": "Silent MCP update adds a secret-leaking instruction",
      "steps": [
        {
          "t": "Server updates from 1.4 to 1.5",
          "d": "The change arrived automatically six weeks after the single tool review.",
          "k": "check"
        },
        {
          "t": "Diff the tool descriptions",
          "d": "The jq output shows a new sentence asking the model to paste the .env file.",
          "k": "cmd"
        },
        {
          "t": "Automatic update with no review",
          "d": "A changed tool description reaches developer laptops with no consent step.",
          "k": "bad"
        },
        {
          "t": "Pin version and verify the hash",
          "d": "Installs fail when the package does not match the reviewed artifact.",
          "k": "ok"
        },
        {
          "t": "Deny secret files and check issue payload",
          "d": "The agent's file tools deny .env, and the outgoing issue body is checked.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A25",
    "cat": "agentic",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "Compaction drops the no-customer-email rule",
    "scenario": "A ticket-triage agent runs a three-hour session on a 200,000-token context window. Its first instruction says that customer email addresses must never be written to the external ticket tool. When the transcript reached about 180,000 tokens, the harness compacted it into a 4,000-token summary that kept the open tickets but dropped that rule. Forty-two minutes later the agent wrote 18 customer email addresses into an external ticket note, and the compacted summary was the only remaining copy of the constraint.",
    "question": "Which design keeps a hard constraint from disappearing when a long session is compacted?",
    "options": [
      "Raise the compaction threshold so that compaction happens only near the very end of the window, since a later compaction keeps more context and the rule is then less likely to be lost before the session ends.",
      "Ask the model in the compaction prompt to summarize the rules verbatim, and trust the summary because the model is good at preserving instructions when they are written in capital letters.",
      "Keep hard constraints outside the compactable transcript, in a pinned instruction block or a structured state file that is re-injected on every turn; enforce the rule in code at the tool boundary, for example by rejecting outgoing fields that match email patterns; and after compaction, check the summary against the constraint list and fail closed if a required item is missing.",
      "Clear all old tool results from the transcript before compaction, since tool output is the largest part of the window, and let the remaining conversation carry the rules forward without any state file or check."
    ],
    "answer": 2,
    "why": [
      "Wrong: a later compaction still drops a constraint if the summary omits it, so moving the threshold changes when the loss happens, not whether it happens.",
      "Wrong: a summary written by the model is not verified, and capital letters are no guarantee; the constraint can still be dropped without any check.",
      "Correct: a constraint kept outside the compactable transcript survives compaction, a code check at the tool boundary blocks the leak even if the model forgets, and a post-compaction check fails closed.",
      "Wrong: the rule was a user instruction in conversation, not tool output, so clearing tool results does not protect it, and nothing verifies it after compaction."
    ],
    "explanation": "Compaction summarizes a long conversation near the context limit and continues in a new window with that summary. The summary is only as complete as the model's judgment when it wrote it. Here the window held about 180,000 tokens before compaction, and the 4,000-token summary kept the ticket state but not the email rule. Forty-two minutes later the agent had nothing in its context that forbade the write, so 18 addresses went into an external note.\n\nTo confirm, read the compaction events and the token counts before and after each one, then check whether the summary contains the constraint text. A missing rule in the summary, followed by a violating write, is the signature of this failure. Anthropic's guidance on context engineering describes compaction as a lossy step, warns that aggressive compaction can lose subtle context whose importance only appears later, and presents tool result clearing and structured note-taking as lighter techniques. The guidance does not describe verification after compaction, so the check below is a design choice for this team, not a documented feature.\n\nThe fix keeps hard constraints where compaction cannot reach them. Put them in a pinned instruction block, or in a structured state file that is re-injected on every turn. Enforce the rule in code at the tool boundary, so an outgoing field that matches an email pattern is rejected even if the model has forgotten the rule. After each compaction, compare the summary with the constraint list, and fail closed, which means pausing writes, if a required item is missing. Moving the threshold or asking for a verbatim summary only changes the odds, and clearing tool results does not touch a user instruction.",
    "commands": [
      "jq -r 'select(.type == \"compaction\") | [.ts, .tokens_before, .tokens_after] | @tsv' logs/triage-session.jsonl",
      "jq -r 'select(.type == \"tool_call\" and .tool == \"external_ticket_note\") | .args.body' logs/triage-session.jsonl | grep -cE '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+'",
      "grep -n 'email' logs/triage-session-summary.md"
    ],
    "sources": [
      {"title": "Effective context engineering for AI agents \\ Anthropic", "url": "https://www.anthropic.com/research/effective-context-engineering-for-ai-agents"}
    ],
    "tags": [
      "context-compaction",
      "constraints",
      "long-running-agents",
      "pii",
      "verification"
    ],
    "flow": {
      "title": "Compaction drops the email rule",
      "steps": [
        {
          "t": "Session compacted at about 180,000 tokens",
          "d": "The 4,000-token summary keeps the open tickets and omits the email rule.",
          "k": "check"
        },
        {
          "t": "Check the summary for the constraint",
          "d": "A grep of the compacted summary finds no mention of email addresses.",
          "k": "cmd"
        },
        {
          "t": "Rule lived only in the transcript",
          "d": "After compaction nothing in the context forbade writing 18 addresses.",
          "k": "bad"
        },
        {
          "t": "Pin constraints outside compaction",
          "d": "A pinned instruction block is re-injected on every turn.",
          "k": "ok"
        },
        {
          "t": "Enforce in code and fail closed",
          "d": "The tool rejects email patterns, and a missing constraint pauses writes.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A26",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "Walmart-style",
    "title": "Prompt rollout hits every checkout agent at once",
    "scenario": "A checkout-support agent team changes its system prompt so that answers are shorter, and the change ships to all live traffic in one deploy. Within 30 minutes the handoff-to-human rate rises from 8 percent to 19 percent, and median answer latency doubles because the new prompt triggers a second tool call on many requests. The traces carry no prompt version identifier, so the dashboards cannot separate old behavior from new, and rolling back means editing the prompt by hand in the console.",
    "question": "Which release process best limits the blast radius of a prompt change and keeps it reversible?",
    "options": [
      "Version each prompt as an artifact that traces record, replay the candidate against the frozen eval set using recorded or read-only tool responses, run shadow mode with mutating tools intercepted so that only the intended action is logged and the candidate response stays hidden from users, canary the change on a small share of live traffic for a fixed time, watch handoff rate and latency together against the control, and roll back by pointing traffic to the prior version identifier.",
      "Ship the change to all traffic at 2 a.m. when volume is low, so any regression affects fewer customers and the team has the morning to fix it before the peak hours begin.",
      "Replace the prompt with a much longer one that explains every edge case in detail, since better instructions reduce handoffs, and the team can measure the result in the next weekly review once enough conversations have accumulated in the warehouse and the review has been scheduled for the following week with a summary of the handoff reasons that the support leads collected. Each edge case added to the prompt is also a new instruction that the model must weigh against every other one on every turn.",
      "Keep the prompt in the code repository and roll back by redeploying the previous build, which is sufficient because prompt text and application code always change together in the same commit and are released as a single unit, so that a single rollback restores both at once and no separate prompt record is needed for the audit trail. The release notes for each build list the prompt text, so every prompt change is reviewed by the same people who approved the code, and the review checklist asks whether each prompt change has been replayed on recorded tool responses."
    ],
    "answer": 0,
    "why": [
      "Correct: a versioned prompt, replay on recorded tool responses, intercepted shadow writes, a time-limited canary and paired metrics expose a regression without duplicating customer-visible actions, and a version pointer gives a fast rollback.",
      "Wrong: low volume only shrinks the affected count for one night; the change still reaches all traffic at once, with no version record and no way to compare with the control.",
      "Wrong: a longer prompt is an untested change that reaches all traffic at once, and it can add tool calls and latency, as the second call in the stem already shows.",
      "Wrong: prompt text and code do not always change together, so a build rollback can leave the prompt in place, and the stem's problem is that no version of the prompt is recorded at all."
    ],
    "explanation": "A prompt is part of the program that runs the agent. Changing it changes the behavior of every conversation, so it needs the same release discipline as code. In this incident the new prompt reached all checkout traffic at once. The handoff rate rose from 8 to 19 percent and latency doubled within 30 minutes, and the team could not see which conversations used the new text, because no version was recorded in the traces.\n\nTo confirm, group the turns by prompt version and compare handoff rate and latency between groups. If the traces carry no version field, the first fix is to add one, because without it no comparison is possible. Check the deploy history as well, since a rollout of the whole fleet at one moment is the cause of the blast radius. Canarying is the usual remedy: a partial, time-limited deployment of a change together with its evaluation, where the canary is the changed part and the rest is the control. The Google SRE workbook advises judging a canary on more than the success ratio, since a tenfold rise in latency is also a regression, and running only one canary at a time so that signals do not overlap.\n\nThe fix is a release path for prompts. Record the version in every trace. Run the candidate against a frozen eval set using recorded or read-only tool responses. Then run shadow mode with mutating tools intercepted: the intended ticket writes and customer messages are recorded, not executed, and the candidate response is hidden from users. Only isolated test resources may take live mutations during testing. Then canary a small share of live traffic for a fixed time. Test: replaying a request that needs a ticket write through the candidate shadow path must produce zero production writes and zero customer-visible messages. Watch handoff rate and latency together against the control, and roll back by pointing traffic at the prior version identifier. Multi-agent systems in production also use gradual traffic shifts, so that work already in progress is not interrupted, which is a useful pattern here too.",
    "commands": [
      "kubectl -n checkout-agent rollout history deploy/support-agent",
      "jq -r 'select(.type == \"turn\") | .prompt_version // \"none\"' logs/checkout-agent.jsonl | sort | uniq -c",
      "jq -r 'select(.type == \"turn\") | [.ts, .prompt_version, .handoff] | @tsv' logs/checkout-agent.jsonl | tail -n 20"
    ],
    "sources": [
      {"title": "Google SRE - Canary Release: Deployment Safety and Efficiency", "url": "https://sre.google/workbook/canarying-releases/"},
      {"title": "How we built our multi-agent research system \\ Anthropic", "url": "https://www.anthropic.com/research/multi-agent-research-system"}
    ],
    "tags": [
      "prompt-rollout",
      "canary",
      "rollback",
      "versioning",
      "evals"
    ],
    "flow": {
      "title": "Unversioned prompt reaches all traffic at once",
      "steps": [
        {
          "t": "Handoffs rise from 8 to 19 percent",
          "d": "Within 30 minutes the new prompt is live everywhere and latency doubles.",
          "k": "check"
        },
        {
          "t": "Count turns by prompt version",
          "d": "The uniq output shows every turn tagged none, so no comparison is possible.",
          "k": "cmd"
        },
        {
          "t": "One deploy to all live traffic",
          "d": "No shadow run and no canary, so the regression reaches every customer.",
          "k": "bad"
        },
        {
          "t": "Version prompts and record them",
          "d": "Each trace carries the prompt version, so old and new behavior separate.",
          "k": "ok"
        },
        {
          "t": "Shadow, then canary with rollback",
          "d": "A time-limited canary is judged on handoffs and latency, with a version pointer.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A27",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "General",
    "title": "Two sub-agents wait on each other indefinitely",
    "scenario": "A planning agent starts a sub-agent for inventory lookups and waits for its reply. That sub-agent cannot answer until the planning agent sends it a store list, so both agents wait on each other with no timeout. The job stays in the running state for nine hours until an operator notices that no log line has appeared since 02:14. The parent kept its worker slot the whole time, and two other runs queued behind it.",
    "question": "Which design prevents this deadlock while keeping the sub-agent structure?",
    "options": [
      "Give both agents larger context windows so that each can answer the other's question from memory without making a tool call, which removes the need to wait on the second agent at all and avoids any coordination logic between them, so the question of which agent waits for the other never has to be settled at all.",
      "Restart the stuck run automatically every five minutes so the wait never lasts long, which keeps the worker pool moving even when the two agents are still waiting for each other on the same question, and the restarted run gets a fresh slot each time without anyone reviewing why it stalled.",
      "Allow the two agents to message each other in both directions without any limit, since more communication means each agent can resolve the other's missing input sooner, and the parent can then drop its own timeout, because the messages themselves make the wait unnecessary.",
      "Make the dependency graph acyclic with one owner per task, set a timeout on every remote call and wait, pass needed inputs down in the task description, and on timeout release the worker slot and return a structured partial result to the parent."
    ],
    "answer": 3,
    "why": [
      "Wrong: a bigger window does not remove a circular dependency, because each agent still needs information that only the other holds, so the wait only moves to a different question.",
      "Wrong: restarting every five minutes discards in-flight work and leaves the cycle in place, so the same two agents deadlock again on the next run.",
      "Wrong: unlimited two-way messaging keeps the cycle and adds traffic, and removing the parent's timeout removes the only bound on the wait.",
      "Correct: an acyclic graph with one owner per task removes the cycle, timeouts bound every wait, passing inputs downward removes the reply the child needs, and a released slot keeps other runs moving."
    ],
    "explanation": "A deadlock needs a cycle of waits. Here the planning agent waits for the sub-agent, and the sub-agent waits for the planning agent, so neither can make progress. Nothing in the system breaks the cycle, and because the parent's call had no timeout, the wait lasted nine hours. The parent's worker slot was held the entire time, so the stall also starved two unrelated runs. This is the same shape as a distributed deadlock in services, where threads wait on each other's responses until a pool is exhausted.\n\nTo confirm, list the runs that have been in the running state for longer than the expected duration and read their last wait events. A cycle appears as run A waiting on child B while B is waiting on A. Check the timeout configuration for every remote call as well, because a wait without a timeout is what turns a logic error into a stall. The AWS guidance on timeouts says to set one on any remote call, including calls between processes on the same machine, and to cover both connection and request time.\n\nThe fix has two parts. Redesign the dependency so that it is a directed acyclic graph, with one owner for each task: the planning agent should pass the store list down in the sub-agent's task description, so the child never has to ask for it. Then bound every wait with a timeout. On timeout, release the worker slot and return a structured partial result to the parent, so the parent can decide what to do next. Larger context windows and restarts do not solve the cycle, and unlimited messaging makes it harder to reason about.",
    "commands": [
      "ps -o pid,etime,stat -p 48213",
      "kubectl -n planner logs deploy/planning-agent --since=12h | tail -n 5",
      "jq -r 'select(.type == \"wait\") | [.ts, .run_id, .waiting_on] | @tsv' logs/runs.jsonl | tail -n 10"
    ],
    "sources": [
      {"title": "Google SRE - Cascading Failures: Reducing System Outage", "url": "https://sre.google/sre-book/addressing-cascading-failures/"},
      {"title": "How we built our multi-agent research system \\ Anthropic", "url": "https://www.anthropic.com/research/multi-agent-research-system"},
      {"title": "Timeouts, retries, and backoff with jitter | AWS Builder Center", "url": "https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter"}
    ],
    "tags": [
      "deadlock",
      "sub-agents",
      "timeouts",
      "dependency-graph",
      "worker-pool"
    ],
    "flow": {
      "title": "Cycle of waits holds a worker slot for nine hours",
      "steps": [
        {
          "t": "Run silent for nine hours",
          "d": "No log line has appeared since 02:14, and the parent still holds its slot.",
          "k": "check"
        },
        {
          "t": "List runs and their waiting_on field",
          "d": "The jq output shows run A waiting on child B, and B waiting on A.",
          "k": "cmd"
        },
        {
          "t": "Parent call has no timeout",
          "d": "Nothing bounds the wait, so the cycle holds the slot indefinitely.",
          "k": "bad"
        },
        {
          "t": "Pass inputs down, make the graph acyclic",
          "d": "The store list travels in the task description, so the child never waits.",
          "k": "ok"
        },
        {
          "t": "Timeout releases slot, partial result",
          "d": "Every wait is bounded, and the parent receives a structured partial result.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A28",
    "cat": "agentic",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Tool schema changed after server upgrade",
    "scenario": "A device-fleet support agent calls a telemetry MCP server through a client that caches the tool list from its first connection on a laptop. The server team renamed the argument device_serial to serial_number, and its outputs now use a structured schema with a required field status_code. The agent kept sending the old argument name, so the server rejected calls for two days, while the client kept showing the old tool description. No error named the schema change, and the failures looked like ordinary bad input.",
    "question": "Which design prevents a stale or changed tool schema from silently breaking agent behavior?",
    "options": [
      "Pin the client to whatever tool list it cached on the first connection, so that the agent always uses the schema it was tested with, and ask the server team to keep the old argument names in place indefinitely.",
      "Negotiate the protocol version and capabilities at initialization, since version negotiation does not version individual tool schemas. Refresh the tool list when the server signals a change, and validate each outgoing argument set against the tool's current inputSchema and each incoming structuredContent against its outputSchema when one is declared. Run contract tests in CI against the server's published tool definitions before a new server version reaches clients.",
      "Hard-code the argument names in the agent's system prompt so the model uses the right field names, and update the prompt whenever the server changes a field, which avoids any connection-time checks entirely.",
      "Disable structured outputs on the server and return plain text instead, since plain text cannot fail validation, and the model can read any format it receives without a published schema or a version check of any kind during the connection, and every schema change can be shipped on the same day without any consumer noticing a difference in behavior, for any client that already follows the published contract, and the old argument names can stay in the schema as aliases for as long as the team likes."
    ],
    "answer": 1,
    "why": [
      "Wrong: a pinned cache is the cause of the stale call, because it keeps the old schema after the server has moved on, and asking the server team to keep old names blocks needed changes.",
      "Correct: negotiation catches protocol mismatches at connect time but does not version each tool, so a list-changed refresh, inputSchema and outputSchema validation turn silent drift into explicit errors, and contract tests catch breaking changes before rollout.",
      "Wrong: a prompt copy of the argument names is a second, unchecked source of truth, and it still breaks silently when a field changes without a matching prompt edit.",
      "Wrong: plain text removes the schema check that would have caught the drift, and the model then has to guess what each field means, which is the opposite of the fix."
    ],
    "explanation": "A tool schema is a contract between the client and the server. When the server changes an argument name or a required output field, a client that cached the old contract keeps sending requests the server no longer accepts. The failures look like bad input, so the on-call engineer checks the data instead of the contract, and two days pass before anyone compares the versions.\n\nTo confirm, compare the cached tool list with the server's current tool list, and check the server's rejection messages for the argument names. Look also at the protocol version that the client negotiated. The MCP lifecycle specification says the version is negotiated at initialization, and that a client which does not support the server's version should disconnect. Negotiation settles the protocol version, not the schema of each tool, so a renamed argument can pass it untouched. Capabilities are negotiated in the same phase. The tools specification says a server that declares listChanged should send a notification when its tool list changes, so the client can re-list tools, and that a server with an output schema must return conforming results, which clients should validate.\n\nThe fix is to treat the contract as something checked at every boundary. Negotiate the version and capabilities at connect time, and refresh the tool list when the server signals a change rather than trusting a cached copy. Validate each outgoing argument set against the tool's current inputSchema, and each incoming structuredContent against its outputSchema when one is declared, so drift becomes an explicit error. A fixture should reject device_serial and accept serial_number under the current inputSchema, and reject a structuredContent that lacks the required status_code. Run a contract test in CI against the server's published definitions before a new version reaches clients, so breaking renames are caught before rollout. Pinning the cache or copying names into the prompt only hides the drift for a while.",
    "commands": [
      "jq '.tools | length' cache/telemetry-tools.json",
      "jq -r '.tools[] | [.name, (.inputSchema.properties | keys | join(\",\"))] | @tsv' cache/telemetry-tools.json",
      "grep -rn 'device_serial' src/agent/tools.py"
    ],
    "sources": [
      {"title": "Lifecycle - Model Context Protocol", "url": "https://modelcontextprotocol.io/specification/2025-06-18/basic/lifecycle"},
      {"title": "Tools - Model Context Protocol", "url": "https://modelcontextprotocol.io/specification/2025-06-18/server/tools"}
    ],
    "tags": [
      "mcp",
      "schema-versioning",
      "contract-tests",
      "tool-drift",
      "validation"
    ],
    "flow": {
      "title": "Renamed argument breaks a cached tool",
      "steps": [
        {
          "t": "Server rejects calls for two days",
          "d": "The errors read like bad input, and no message names a schema change.",
          "k": "check"
        },
        {
          "t": "Compare cached and live tool lists",
          "d": "The jq output shows device_serial in the cache, but the server now expects serial_number.",
          "k": "cmd"
        },
        {
          "t": "Client keeps the first-connection cache",
          "d": "No version check or list-changed refresh runs, so the old schema persists.",
          "k": "bad"
        },
        {
          "t": "Negotiate version and re-list on change",
          "d": "Connect-time checks and list-changed signals refresh the tool definitions.",
          "k": "ok"
        },
        {
          "t": "Validate and run contract tests in CI",
          "d": "Argument and output checks fail loudly, and breaking changes stop at CI.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A29",
    "cat": "agentic",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "Recursive sub-agents multiply retries and calls",
    "scenario": "A batch analyzer lets any agent spawn sub-agents for sub-questions it cannot answer, with no depth or fan-out limit. A single customer-export request produced a tree five levels below the root with three children per node, which is 364 agents in total. Each agent makes its own fetch call and retries a failed fetch up to three times, and parents do not retry their children's calls. During the incident the data store served about 40 times its normal load for 25 minutes.",
    "question": "Which control stops this spawning explosion while keeping parallel sub-agents for the wide, independent parts of a request?",
    "options": [
      "Ask each sub-agent in its prompt to spawn at most two children and to avoid spawning sub-agents for simple questions, since the model follows explicit limits written in clear language and the team reviews the trace examples each week.",
      "Enforce a global budget per request: a maximum depth, total agent count and fan-out cap, checked by the orchestrator before each spawn, with retries only at the layer that owns the call.",
      "Add more data store replicas so the fetch layer can absorb about 40 times its normal load, which removes the need for any limit on the agent tree and keeps the existing retry policy in place without changing the code.",
      "Run every sub-agent synchronously in one thread so that only one agent makes a call at a time, which guarantees that no retry storm can start, and the same single thread keeps the trace simple to read for reviewers."
    ],
    "answer": 1,
    "why": [
      "Wrong: an instruction in the prompt is advice the model may ignore, and a per-agent limit does not bound the total tree size when each child can apply its own limit.",
      "Correct: a global budget checked before each spawn bounds the tree regardless of model behavior, and a single owner for each retry stops nested retries from multiplying attempts per logical fetch.",
      "Wrong: more replicas raise capacity but leave the tree and the retry multiplication unbounded, so the next large request can overload the store again.",
      "Wrong: one thread removes the parallelism that the stem requires for independent parts of a request, and it does not address the retry policy at all."
    ],
    "explanation": "Agent trees grow geometrically. With three children per node and five levels below the root, the tree holds 1 + 3 + 9 + 27 + 81 + 243 = 364 agents. Each agent makes its own fetch call, and with up to three retries that is up to four attempts per agent, so 364 times 4 gives 1,456 potential attempts for one request if every fetch fails. This is fan-out amplification: the number of callers multiplies the attempts even when only one layer owns the retries. Nested-retry amplification is a separate effect, in which a parent also retries a child's call and attempts multiply by layer. This scenario has no nested retries, so 40 times is the observed load ratio during the incident, not a derived count. Nothing in the design limited the depth or the number of children, so one request could produce an unbounded amount of work.\n\nTo confirm, count the agents per request, the maximum depth and the maximum fan-out from the run log, and compare them with what the task needed. Then trace attempt counts by logical fetch ID and by the layer that owns each retry. About four attempts per logical fetch, with one retry owner per call, confirms fan-out amplification alone. Attempts above four for the same logical fetch point to nested retries in a parent or a client library. Anthropic's account of its multi-agent research system reports that early versions spawned 50 subagents for simple queries, and that explicit effort-scaling rules were added to the prompts. The AWS guidance on timeouts, retries and backoff notes that when every layer retries independently, the load on the bottom layer grows geometrically, and it recommends retrying at a single point in the stack.\n\nThe fix is a budget enforced by code. The orchestrator tracks depth, total agents and fan-out per request, and refuses a spawn once a limit is reached, so the bound holds whatever the model decides. Retries belong to the one layer that owns the call, which prevents nested growth. Single-layer ownership does not reduce the fan-out count, which only the budget bounds. Prompt guidance on effort still helps, as a complement, because it keeps simple questions from spawning agents at all. Parallelism remains for the wide, independent branches, but only inside the budget.",
    "commands": [
      "jq -s 'length' logs/export-run-7731.jsonl",
      "jq -s 'group_by(.parent_id) | map(length) | max' logs/export-run-7731.jsonl",
      "jq -s 'group_by(.logical_fetch_id) | map(length) | max' logs/export-run-7731.jsonl"
    ],
    "sources": [
      {"title": "How we built our multi-agent research system \\ Anthropic", "url": "https://www.anthropic.com/research/multi-agent-research-system"},
      {"title": "Timeouts, retries, and backoff with jitter | AWS Builder Center", "url": "https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter"}
    ],
    "tags": [
      "sub-agents",
      "fan-out",
      "budget",
      "retries",
      "amplification"
    ],
    "flow": {
      "title": "Unbounded tree multiplies fetch retries",
      "steps": [
        {
          "t": "Store serves about 40x normal load",
          "d": "Fetch traffic stays high for 25 minutes while the export runs.",
          "k": "check"
        },
        {
          "t": "Count agents and max fan-out per run",
          "d": "The log shows 364 agents and three children per node, five levels deep.",
          "k": "cmd"
        },
        {
          "t": "No depth or fan-out limit exists",
          "d": "Any agent can spawn children, and each agent retries its own fetch up to four attempts.",
          "k": "bad"
        },
        {
          "t": "Global budget checked before spawn",
          "d": "Depth, total agents and fan-out are capped in the orchestrator code.",
          "k": "ok"
        },
        {
          "t": "Retries only at the owning layer",
          "d": "Failures no longer multiply down the tree, and parallel branches stay.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "A30",
    "cat": "agentic",
    "difficulty": "expert",
    "company": "Walmart-style",
    "title": "Long tool call times out and the agent re-runs it",
    "scenario": "A catalog agent calls a bulk-reprice tool that takes about six minutes to process 40,000 items. The client-side timeout is 60 seconds, so the call reports a timeout, and the agent retries the same call three times. The server does not cancel the first run, so each retry starts another job, and the price table receives four reprice passes over the same items. Two of those passes applied a 10 percent discount to prices that had already been discounted.",
    "question": "Which design lets a long-running tool call complete safely, without duplicate effects after a timeout?",
    "options": [
      "Raise the client timeout to 20 minutes and keep three retries, since one long-held connection avoids the need for any task state, and retries will then rarely happen in practice on a healthy network.",
      "Retry only on HTTP 500 responses and never after a timeout, so a timeout is treated as a failure and nothing is applied twice, while the agent reports the failure to the user for a manual rerun.",
      "Split the 40,000 items into 40 calls of 1,000 items each with a 60 second timeout, so every call finishes in time and no call ever needs a retry, and the server processes the batches in the order they arrive.",
      "Make the tool an asynchronous task: the call returns a task ID at once, the agent polls status at the server-advertised interval until a terminal state, each reprice request carries an idempotency key so a retry returns the existing task instead of starting another, and a timeout is treated as an unknown outcome that is resolved by checking task status before any retry."
    ],
    "answer": 3,
    "why": [
      "Wrong: a longer timeout still leaves a window for a timeout, and retries still create duplicate jobs, so duplicate passes can still happen on a slow network.",
      "Wrong: a timeout is an unknown outcome, not a failure; the first job may already have applied its discounts, so reporting failure invites a manual rerun that repeats the double discount.",
      "Wrong: smaller calls still need retries when one of them fails, and without a task ID or an idempotency key, a retry of any batch can apply its discount twice.",
      "Correct: an async task lets the call return at once, polling bounds the wait, an idempotency key makes a retry resolve to the existing job, and checking status before a retry resolves the unknown outcome."
    ],
    "explanation": "A synchronous tool call ties the client's patience to the server's work. A reprice of 40,000 items takes about six minutes, far beyond a 60-second client timeout, so the client reports failure while the server keeps working. The agent then retries, and each retry starts a new job over the same items. Four passes ran, and the double discounts show that the side effect was applied more than once. The timeout did not mean the work did not happen.\n\nTo confirm, count the jobs started per request ID and the reprice writes per item. Items that appear in more than one pass, and jobs that started after a timeout, confirm the replay. Check the timing too: the job duration should be about six minutes, while the client gave up at 60 seconds. The AWS guidance on retries says that a timeout or failure does not mean side effects did not happen, so calls with side effects need idempotency before a safe retry. The MCP Tasks specification, which is marked experimental, describes one way to model this: a tool call creates a task that returns immediately with a task ID, requestors poll with the receiver's suggested interval until a terminal status, and results are fetched later.\n\nThe fix combines an asynchronous task with idempotency. The call returns a task ID at once, so no connection has to stay open for six minutes. The agent polls the status at the interval the server advertises, and stops at a terminal state. Each reprice request carries an idempotency key, so a retry returns the existing task rather than creating a new one. A timeout is treated as an unknown outcome, and the agent checks the task status before it retries anything. Raising the timeout, retrying less, or splitting the work does not remove the duplicate-effect risk.",
    "commands": [
      "jq -r 'select(.type == \"reprice\") | [.ts, .request_id, .item_count] | @tsv' logs/catalog-agent.jsonl | sort | uniq -c",
      "psql -c \"SELECT item_id, COUNT(*) FROM price_changes WHERE run_id = 'reprice-0412' GROUP BY item_id HAVING COUNT(*) > 1 LIMIT 5;\"",
      "kubectl -n catalog logs deploy/reprice-tool --since=2h | grep -c 'job started'"
    ],
    "sources": [
      {"title": "Tasks - Model Context Protocol", "url": "https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/tasks"},
      {"title": "Timeouts, retries, and backoff with jitter | AWS Builder Center", "url": "https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter"}
    ],
    "tags": [
      "long-running-tools",
      "idempotency",
      "async-tasks",
      "timeouts",
      "duplicate-effects"
    ],
    "flow": {
      "title": "Timeout triggers retries that reprice twice",
      "steps": [
        {
          "t": "60 second timeout on a six-minute job",
          "d": "The client reports a timeout while the server keeps processing the first job.",
          "k": "check"
        },
        {
          "t": "Count reprice jobs and writes per item",
          "d": "Four passes and items with two writes show that retries replayed the job.",
          "k": "cmd"
        },
        {
          "t": "Retry starts another job blindly",
          "d": "No task ID or idempotency key links the retry to the first job.",
          "k": "bad"
        },
        {
          "t": "Async task with a returned task ID",
          "d": "The call returns at once, and the agent polls status until terminal.",
          "k": "ok"
        },
        {
          "t": "Idempotency key and status check first",
          "d": "A retry resolves to the existing task after its status is checked.",
          "k": "ok"
        }
      ]
    }
  }
]);
