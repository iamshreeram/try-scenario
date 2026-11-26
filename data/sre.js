(window.SRE_Q = window.SRE_Q || []).push(...[
  {
    "id": "S01",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Burn-rate alerting for a 99.9 percent SLO",
    "scenario": "The checkout API has a 99.9 percent availability SLO over 30 days, which leaves an error budget of 0.1 percent of requests (about 43.2 minutes of full outage per month). At 14:05 the 5xx ratio jumped to 2 percent and stayed there, but the current alert fires only when the 30-day error ratio crosses 0.1 percent, so nobody was paged for 40 minutes. The alert query used is sum(rate(http_requests_total{code=~'5..'}[30d])) / sum(rate(http_requests_total[30d])), which barely moved during the spike. The team wants paging that catches fast burns quickly and does not wake people for brief blips.",
    "question": "Which alerting design best detects this 2 percent error rate quickly while avoiding pages for short blips?",
    "options": [
      "Page as soon as the 30-day error ratio crosses 0.1 percent, because that is the exact moment the monthly budget is breached and the alert is then meaningful for the whole month.",
      "Page when the 5-minute error ratio exceeds 0.1 percent, because any sustained excess above the SLO target is a budget leak and short windows react fastest to every change.",
      "Page on a burn rate of 14.4x over both a 1-hour and a 5-minute window, and open a ticket on a burn rate of 1x over 3 days, so the long window confirms significance and the short window lets the alert clear quickly after recovery.",
      "Page when the average error ratio across the 30-day window stays above 99.9 percent availability, because averaging over the full budget period smooths spikes and avoids noisy paging."
    ],
    "answer": 2,
    "why": [
      "Wrong: the 30-day ratio alert fires only after most of the budget is already spent, so it is a lagging signal and the misconception is that a budget threshold is an alert threshold.",
      "Wrong: a single 5-minute window is fast but noisy and fails to show significance, so brief blips page humans; the misconception is that the shortest window is always best.",
      "Correct: a burn rate is observed error rate divided by allowed error rate, so 14.4x exhausts a 30-day budget in about 2 days and consumes 2 percent of it in one hour, which justifies a page; pairing a long and a short window gives both significance and fast reset.",
      "Wrong: averaging over the full budget period hides a 2 percent spike inside a 30-day mean, so the misconception is that a period average is a suitable paging signal."
    ],
    "commands": [
      "sum(rate(http_requests_total{code=~'5..'}[1h])) / sum(rate(http_requests_total[1h]))",
      "sum(rate(http_requests_total{code=~'5..'}[5m])) / sum(rate(http_requests_total[5m]))",
      "(sum(rate(http_requests_total{code=~'5..'}[1h])) / sum(rate(http_requests_total[1h]))) / 0.001",
      "kubectl -n monitoring get prometheusrule checkout-slo -o yaml"
    ],
    "tags": [
      "slo",
      "error-budget",
      "burn-rate",
      "alerting",
      "prometheus"
    ],
    "explanation": "An SLO is a target such as 99.9 percent of requests succeeding over a rolling window. The complement, 0.1 percent, is the error budget: the amount of unreliability you are allowed to spend. Burn rate normalises consumption against that budget. Burn rate equals observed error rate divided by allowed error rate. If the budget period is 30 days and you burn at rate B, the budget is exhausted in 30 / B days under a constant request rate and a fully available budget, and the fraction consumed in a window of length w is B times w divided by 30 days.\n\nWorked example: at a sustained 2 percent error ratio the burn rate is 0.02 / 0.001 = 20. Assuming a constant request rate and a fully available budget at the start, the budget would be gone in 30 / 20 = 1.5 days. A threshold of 14.4 is a standard fast-burn level: 30 days = 720 hours, so a 1-hour window at 14.4x consumes 14.4 x 1 / 720 = 0.02, that is 2 percent of the monthly budget, and at that rate the budget lasts 30 / 14.4, about 2.08 days. That is the reason a 14.4x page over 1 hour is considered urgent while a 1x ticket over 3 days is not. The one-hour window is a trailing average, so after a step from 0.1 percent to 2 percent it reaches 1.44 percent, the 14.4x level, only after about 42 minutes at 2 percent, assuming the rest of the hour ran at the 0.1 percent target. The page therefore arrives during the ramp, not at the moment of the step.\n\nHow to apply it: use multiple windows. The long window, for example 1 hour, establishes that the burn is real and large enough to matter. The short window, for example 5 minutes, must also exceed the threshold, which means the alert resets quickly once the incident is mitigated instead of staying red for an hour. Slower tiers, such as 6x over 6 hours for a page and 1x over 3 days for a ticket, catch slow leaks that short windows would miss.\n\nPitfalls: a threshold on the whole-period ratio is a budget report, not an alert; it fires too late. A single short window is fast but flaps on noise and cannot show significance. An average over the full period hides spikes. Always derive thresholds from the SLO target and the window length, and review the alert after each incident to confirm it fired within the expected minutes.",
    "flow": {
      "title": "Multi-window burn-rate paging",
      "steps": [
        {
          "t": "Error ratio jumps to 2 percent",
          "d": "The 5xx ratio rises from 0.1 percent to 2 percent and stays there.",
          "k": "bad"
        },
        {
          "t": "Compute burn rate over 1h",
          "d": "Divide the observed 1-hour error ratio by the 0.001 allowed ratio; the reading reaches 20x only after the 2 percent level has held for a full hour.",
          "k": "check"
        },
        {
          "t": "Confirm on 5m window",
          "d": "Check that the 5-minute burn also exceeds 14.4x so the burn is current and not a past blip.",
          "k": "check"
        },
        {
          "t": "Page on-call",
          "d": "Both windows above 14.4x trigger a page because the 30-day budget would be gone in about two days.",
          "k": "cmd"
        },
        {
          "t": "Mitigate and watch short window",
          "d": "After mitigation the 5-minute burn drops below threshold and the alert resolves without manual silencing.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S02",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Why averaged p99 latency hides real tail latency",
    "scenario": "A service runs on 50 pods and its dashboard panel is built from avg(histogram_quantile(0.99, rate(http_request_duration_seconds_bucket[5m]))) across pods. The panel shows a p99 of 120 ms all afternoon, but customer-side synthetic checks report 900 ms at the 99th percentile. The pods receive very different traffic: 8 hot pods carry about 70 percent of requests, while the other 42 handle the rest. The on-call engineer wants to know whether the dashboard or the customers are wrong.",
    "question": "What is the correct way to compute a fleet-wide p99 from per-pod latency histograms?",
    "options": [
      "Sum the bucket rates across all pods by le, then apply histogram_quantile(0.99, sum by (le) (rate(http_request_duration_seconds_bucket[5m]))), because percentiles cannot be averaged and the merged bucket counts describe the full distribution.",
      "Average the per-pod p99 values, because the pods are homogeneous replicas and the mean of similar distributions approximates the fleet percentile closely enough for dashboards. Publish the averaged value as a recording rule named fleet:latency_p99:avg and alert when it exceeds 300 ms for 10 minutes.",
      "Take the maximum of the 50 per-pod p99 values, because the worst pod sets the fleet tail and so the maximum equals the global 99th percentile.",
      "Increase the scrape frequency so that the sample count per pod grows, because a larger number of samples makes the average of per-pod p99 values converge to the true global p99. Set the scrape_interval to 1s on every target so the per-pod histograms converge faster."
    ],
    "answer": 0,
    "why": [
      "Correct: histogram buckets are additive counters, so summing them across pods before the quantile gives the true merged distribution; this is the correct aggregation.",
      "Wrong: a mean of percentiles is not a percentile of the combined data, and the 8 hot pods carry most traffic, so their slow tail is diluted by the 42 cold pods; the misconception is that averaging is safe for similar replicas.",
      "Wrong: for exact per-pod p99 values the maximum is only an upper bound on the merged p99, not the fleet p99 itself (histogram estimation is a separate caveat); the misconception is that a worst-case bound equals the quantile.",
      "Wrong: more samples reduce noise in each pod's estimate but do not make an average of percentiles equal the percentile of the merged data; the misconception is that sample count fixes an aggregation error."
    ],
    "commands": [
      "histogram_quantile(0.99, sum by (le) (rate(http_request_duration_seconds_bucket[5m])))",
      "avg(histogram_quantile(0.99, rate(http_request_duration_seconds_bucket[5m])))",
      "histogram_quantile(0.99, sum by (le, pod) (rate(http_request_duration_seconds_bucket[5m])))",
      "curl -s 'http://prometheus:9090/api/v1/query' --data-urlencode 'query=histogram_quantile(0.99, sum by (le) (rate(http_request_duration_seconds_bucket[5m])))' | jq '.data.result'"
    ],
    "tags": [
      "latency",
      "percentiles",
      "histograms",
      "prometheus",
      "observability"
    ],
    "explanation": "A percentile is a statement about a distribution: the value below which 99 percent of observations fall. Percentiles are not additive. The p99 of pod A and the p99 of pod B do not tell you the p99 of A plus B, because that depends on the full shape of both distributions and on how much traffic each carries. Averaging p99 values gives a number with no defined meaning for the fleet.\n\nWorked example: pod A serves 10,000 requests per minute, of which 9,950 finish within 120 ms and 50 take 5,000 ms, so its p99 is 120 ms. Pod B serves 500 requests per minute, all at 900 ms, so its p99 is 900 ms. The average of the two p99 values is 510 ms, which is neither the fleet p99 nor a value any customer experienced. The true fleet p99 is found by merging the two histograms: add the counts in every bucket, then find the bucket where the cumulative count reaches 99 percent. The merged set has 10,500 requests, so the 99th percentile is the 10,395th request. The 9,950 fast requests from pod A occupy the first positions, and the 500 requests from pod B occupy positions 9,951 to 10,450, all at 900 ms or below, so the merged p99 is 900 ms. Pod A carries most of the traffic, yet the merged p99 is set by pod B; the simple average (510 ms) matches the true figure only by chance, so hot-pod skew can push the two far apart.\n\nHow to apply it: export a cumulative histogram with a stable set of le buckets from every instance, then aggregate with sum by (le) before histogram_quantile. Keep the bucket boundaries identical across services or the merge is invalid. When you need per-pod comparison, keep the pod label on the aggregated series for diagnosis, but never average the quantile across pods for an SLO.\n\nPitfalls: buckets that are too coarse near the target latency make the estimate imprecise, so place a boundary close to the SLO threshold. Mergeable sketches such as t-digest or DDSketch are an alternative when exact bucket boundaries are unknown. Taking the max of p99 values or raising the scrape rate does not correct the aggregation error.",
    "flow": {
      "title": "Diagnosing the disagreeing p99 numbers",
      "steps": [
        {
          "t": "Dashboard shows 120 ms p99",
          "d": "The panel averages per-pod p99 values and shows a healthy number.",
          "k": "check"
        },
        {
          "t": "Synthetic checks show 900 ms",
          "d": "Customer-side measurements disagree with the dashboard by almost an order of magnitude.",
          "k": "bad"
        },
        {
          "t": "Inspect the panel query",
          "d": "The avg over histogram_quantile per pod is an averaged percentile, which has no defined meaning for the fleet.",
          "k": "check"
        },
        {
          "t": "Sum buckets by le across pods",
          "d": "Replace the query with sum by (le) of the rate of each bucket so the distributions merge.",
          "k": "cmd"
        },
        {
          "t": "Apply histogram_quantile once",
          "d": "Compute the 0.99 quantile on the merged buckets, which matches what customers experience.",
          "k": "cmd"
        },
        {
          "t": "Dashboard matches reality",
          "d": "The corrected panel agrees with synthetic checks and the SLO is evaluated on the right number.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S03",
    "cat": "sre",
    "difficulty": "hard",
    "company": "General",
    "title": "First action in a Sev1 after a bad deploy",
    "scenario": "At 09:12 a deploy of checkout-service went out, and at 09:22 the error rate on the payment call rose from 0.05 percent to 38 percent. The incident channel has 30 people and the discussion is about whether the cause is the new retry library, a database index change, or a certificate rotation. Nobody has been assigned as incident commander, and the status page has not been updated for 25 minutes. The deploy has a feature flag named new_payment_client that can be turned off in under a minute.",
    "question": "As incident commander, what should be done first to stop the customer impact?",
    "options": [
      "Keep the bridge open and let the engineers debate in the channel until the root cause is agreed, because a fix applied before the cause is known might only hide the symptoms and make the postmortem harder. Treat any mention of rolling back in the channel as premature, since it would be recorded as a missed root cause.",
      "Scale checkout to three times its replica count and restart every pod, since clearing state across the fleet usually removes a bad deployment and avoids having to find the root cause. Hold the rollback in reserve, because a restart is faster to repeat and the new pods will show whether the failure has cleared.",
      "Ask the author of the deploy to write a hotfix forward, since rolling back risks data inconsistency in the payment table and a fix-forward keeps the release history clean. The hotfix can be merged through the normal review queue within the same afternoon, which avoids any rollback-related downtime.",
      "Assign roles (incident command, operations, communications), post a status update, and disable the new_payment_client flag or roll back the deploy to restore service; root cause analysis starts once impact has stopped."
    ],
    "answer": 3,
    "why": [
      "Wrong: debating the root cause first extends customer impact; the misconception is that the cause must be known before mitigation begins.",
      "Wrong: restarting everything adds disruption and can mask evidence without fixing a faulty release; the misconception is that more capacity or restarts substitute for reverting the change.",
      "Wrong: a fix-forward takes longer than a flag change or rollback under a 38 percent error rate; the misconception is that rollback is always the more dangerous option.",
      "Correct: mitigation comes first. Roles give clear ownership, a status update informs customers and stakeholders, and disabling the flag or rolling back restores service quickly, after which the investigation proceeds."
    ],
    "commands": [
      "kubectl -n checkout rollout history deployment/checkout-service",
      "kubectl -n checkout rollout undo deployment/checkout-service",
      "curl -s -X POST https://flags.internal/api/v1/flags/new_payment_client/disable",
      "sum(rate(payment_requests_total{outcome='error'}[1m])) / sum(rate(payment_requests_total[1m]))"
    ],
    "tags": [
      "incident-response",
      "mitigation",
      "rollback",
      "incident-command",
      "sev1"
    ],
    "explanation": "Incident response separates two goals that are often conflated: stopping customer impact and determining the cause. During a severe incident the first goal has priority, because every minute of a 38 percent error rate costs customers and revenue. Root cause analysis is important, but it is done once the bleeding stops, when the evidence is not being changed by ongoing mitigation attempts.\n\nWorked example: the deploy at 09:12 is the only change in the window, and the error rate rose at 09:22. The fastest safe mitigation is to turn off new_payment_client, which is a reversible action that restores the previous code path. If the flag does not exist or does not help, the rollback command reverts the Deployment to the prior ReplicaSet. Either action can be checked within a few minutes against the error ratio query, and the incident commander declares mitigation once the rate returns to baseline.\n\nHow to apply it: assign an incident commander who owns decisions, an operations lead who executes changes, and a communications lead who updates the status page and stakeholders on a fixed cadence. Record every action with a timestamp. Prefer reversible mitigations such as flags, rollbacks and traffic shifts over irreversible ones such as data migrations.\n\nPitfalls: restarting pods discards logs and can cause a new wave of cold-start load; adding capacity does not help when the release itself is faulty; leaving the status page stale for 25 minutes erodes trust. Once impact has stopped, run the root cause analysis separately, preserve the evidence (logs, dashboards, the diff of the release), and schedule a blameless postmortem.",
    "flow": {
      "title": "Sev1 response from alert to recovery",
      "steps": [
        {
          "t": "Deploy at 09:12 precedes errors",
          "d": "The only change in the window is the checkout release at 09:12.",
          "k": "check"
        },
        {
          "t": "Payment errors reach 38 percent",
          "d": "The error ratio jumps from 0.05 percent at 09:22, which is customer-visible.",
          "k": "bad"
        },
        {
          "t": "Assign IC, ops and comms roles",
          "d": "One person owns decisions, one executes changes and one updates stakeholders.",
          "k": "cmd"
        },
        {
          "t": "Disable new_payment_client flag",
          "d": "Turn off the suspect code path, which is reversible and takes under a minute.",
          "k": "cmd"
        },
        {
          "t": "Error ratio returns to baseline",
          "d": "The 1-minute error ratio drops toward 0.05 percent, confirming mitigation.",
          "k": "ok"
        },
        {
          "t": "Root cause analysis afterwards",
          "d": "With impact stopped, the team investigates the retry library and index change using preserved evidence.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S04",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Reducing non-actionable on-call pages",
    "scenario": "The infrastructure on-call rotation receives about 300 pages a week, and an audit shows roughly 90 percent of them are non-actionable: most fire when a single host's CPU is above 80 percent for 5 minutes, and the engineer acknowledges and goes back to sleep. Meanwhile the checkout SLO has burned no budget that week and no customer-facing symptom alert fired. Engineers report alert fatigue and two have stopped answering pages at night. Management proposes adding two more people to the rotation.",
    "question": "Which change best reduces the non-actionable pages while keeping customers protected?",
    "options": [
      "Lower the single-host CPU threshold from 80 percent to 60 percent, so engineers are warned earlier and the pages become more useful as a leading indicator of saturation. Pair the new threshold with a for duration of two minutes and route it to the same on-call channel as the symptom pages.",
      "Page only on user-facing symptoms such as SLO burn rate, error ratio and latency, and move single-host CPU to dashboards or tickets; each page must be urgent, actionable and need a human.",
      "Mute all alerts between 22:00 and 07:00 so engineers can sleep, and review the accumulated alerts once each week during working hours.",
      "Add two more people to the rotation so each engineer carries fewer pages, since the paging load is simply too high for the current headcount."
    ],
    "answer": 1,
    "why": [
      "Wrong: lowering the CPU threshold creates more cause-based pages, which increases the non-actionable volume; the misconception is that earlier warning on a cause metric improves paging quality.",
      "Correct: pages should reflect symptoms users feel and require a human to act immediately. Causes such as one host at high CPU belong in dashboards or tickets, because the platform can absorb them.",
      "Wrong: muting at night hides real customer impact that happens to occur overnight; the misconception is that quiet hours are a substitute for correct alert design.",
      "Wrong: more headcount spreads the noise but does not remove it, and the cost grows while the non-actionable pages continue; the misconception is that paging load is a staffing problem."
    ],
    "commands": [
      "sum(rate(http_requests_total{code=~'5..'}[5m])) / sum(rate(http_requests_total[5m])) > 0.001",
      "avg by (instance) (rate(node_cpu_seconds_total{mode!='idle'}[5m]))",
      "amtool alert query --active",
      "kubectl -n monitoring get prometheusrules -o name"
    ],
    "tags": [
      "alerting",
      "on-call",
      "alert-fatigue",
      "symptoms",
      "toil"
    ],
    "explanation": "Alerting exists to get a human to take an action that cannot be automated away. A good page is urgent (it needs action soon), actionable (the responder can do something specific), and requires a human (automation cannot fix it). Cause-based alerts, such as one host at 80 percent CPU, usually fail these tests: the scheduler will move work, autoscaling may add capacity, and the page carries no user impact.\n\nWorked example: suppose 270 of the 300 weekly pages are host CPU alerts. Changing the rule to a symptom alert such as error ratio above the SLO burn threshold would page only when customers are affected. In this case the checkout SLO did not burn, so the weekly pages could drop to a handful, each of which represents a real customer risk. The CPU signal stays on a dashboard, where it helps capacity planning and diagnosis during an incident.\n\nHow to apply it: audit the last month of pages and classify each as actionable or not; for each non-actionable class, either delete it, convert it into a ticket, or move it to a dashboard. For the remaining symptom pages, use multi-window burn-rate rules and add a runbook link to every page. Track the ratio of actionable pages as an on-call health metric.\n\nPitfalls: lowering thresholds on cause metrics often increases noise. Muting alerts at night removes protection for real incidents. Adding people reduces the per-person load but preserves a broken alert design. Page reviews should be part of every postmortem, so that new noisy rules do not accumulate silently.",
    "flow": {
      "title": "Triaging the page storm",
      "steps": [
        {
          "t": "300 pages a week reported",
          "d": "On-call is saturated and engineers have begun to ignore night-time pages.",
          "k": "bad"
        },
        {
          "t": "Classify each page by action",
          "d": "Tag every page as urgent and actionable, or not, using the last month of history.",
          "k": "check"
        },
        {
          "t": "Check SLO burn for the same week",
          "d": "The checkout SLO did not burn, so the CPU pages were not reflecting customer impact.",
          "k": "check"
        },
        {
          "t": "Move cause alerts to dashboards",
          "d": "Single-host CPU rules become dashboard panels or tickets so they do not wake people.",
          "k": "cmd"
        },
        {
          "t": "Keep symptom burn-rate pages",
          "d": "Page on error ratio and latency burn rates, each with a runbook link.",
          "k": "cmd"
        },
        {
          "t": "Pages are rare and actionable",
          "d": "Weekly pages drop sharply and each one leads to a concrete action.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S05",
    "cat": "sre",
    "difficulty": "hard",
    "company": "General",
    "title": "Choosing RED versus USE for a new service",
    "scenario": "A team is instrumenting two things this sprint: a user-facing payments API that receives requests over HTTP, and the PostgreSQL primary host that backs it. The current dashboards show only CPU graphs for both, and when the API slowed down last month the team had no request-level view at all. A reviewer suggests using a single framework for all of it. The team lead wants each signal set to match the kind of component being observed.",
    "question": "Which pairing of monitoring frameworks should the team use for the API and the database host?",
    "options": [
      "RED for the database host because hosts are measured by request throughput, and USE for the payments API because a user-facing service has utilization, saturation and errors like any machine. The same routing choice is repeated for every dashboard panel built on those frameworks.",
      "RED (Rate, Errors, Duration) for the payments API because it is request-driven, and USE (Utilization, Saturation, Errors) for the PostgreSQL host because it is a resource with finite capacity.",
      "USE (Utilization, Saturation, Errors) for the payments API because it is user-facing, and RED for the database host since its CPU and memory are the only useful request-style measurements. The API USE panel is also reviewed weekly by the platform team.",
      "Structured logs only for both, because a log line per request and per resource event captures every rate, error and duration, so metrics frameworks add nothing beyond what logs already provide."
    ],
    "answer": 1,
    "why": [
      "Wrong: this reverses the frameworks; the misconception is that RED and USE are interchangeable labels for any component.",
      "Correct: RED measures what a request-driven service delivers to clients, and USE measures a resource's utilization, saturation and errors, which fits a database host with finite CPU, memory and I/O capacity.",
      "Wrong: USE is a resource method, and a user-facing API is a service whose behaviour is best described by request rate, errors and duration; the misconception is that user-facing automatically means USE.",
      "Wrong: logs can be aggregated into metrics, but they do not replace the continuously sampled rate, error and latency series that alerting and dashboards need; the misconception is that more raw data equals better observability."
    ],
    "commands": [
      "sum(rate(http_requests_total{service='payments'}[5m])) by (route)",
      "histogram_quantile(0.99, sum by (le) (rate(http_request_duration_seconds_bucket{service='payments'}[5m])))",
      "node_load1 / count without (cpu, mode) (node_cpu_seconds_total{mode='idle'})",
      "rate(node_disk_io_time_weighted_seconds_total[5m])"
    ],
    "tags": [
      "red",
      "use",
      "observability",
      "monitoring-frameworks",
      "golden-signals"
    ],
    "explanation": "Monitoring frameworks give a checklist of what to measure so that coverage is systematic rather than a collection of ad hoc graphs. RED, from Tom Wilkie, is for request-driven services: Rate of requests, Errors among those requests, and Duration distribution. It describes what callers experience. USE, from Brendan Gregg, is for resources such as CPUs, disks, memory and network links: Utilization of the resource, Saturation where work queues, and Errors. Google's four golden signals of latency, traffic, errors and saturation overlap both and are a useful summary.\n\nWorked example: the payments API should expose request rate per route, error ratio, and p99 latency from a histogram, which answers whether customers are being served. The PostgreSQL host should expose CPU utilization, run queue length or I/O wait as saturation, and disk or network errors; these answer whether the resource is the bottleneck. When the API's p99 rises, RED shows which route moved and USE shows whether the database host is saturated.\n\nHow to apply it: for every service, start with RED on each endpoint; for every host or database, start with USE on each resource. Add the golden signals as the top-level dashboard. Keep cardinality of the route label bounded so that the metrics stay affordable.\n\nPitfalls: applying USE to a service hides the request view that customers feel. Relying on CPU alone misses queueing and errors. Logs are essential for diagnosis, but they are a poor substitute for metrics used in alerting, because aggregating them at query time is slow and costly. Use the frameworks as a checklist and revisit them after incidents to find blind spots.",
    "flow": {
      "title": "Picking a monitoring framework per component",
      "steps": [
        {
          "t": "Identify the component type",
          "d": "Decide whether the thing is a request-driven service or a finite resource.",
          "k": "check"
        },
        {
          "t": "Payments API is a request service",
          "d": "Customers send requests, so the relevant view is what they experience.",
          "k": "check"
        },
        {
          "t": "Apply RED to the API",
          "d": "Track request rate, error ratio and duration histograms per route.",
          "k": "cmd"
        },
        {
          "t": "Database host is a resource",
          "d": "The PostgreSQL host has finite CPU, memory and I/O capacity that can saturate.",
          "k": "check"
        },
        {
          "t": "Apply USE to the host",
          "d": "Track utilization, saturation such as run queue or I/O wait, and resource errors.",
          "k": "cmd"
        },
        {
          "t": "Dashboards localise the bottleneck",
          "d": "A slow API route can be traced to a saturated database resource in one view.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S06",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Retry amplification during a dependency slowdown",
    "scenario": "The recommendation service calls a profile dependency with a 30-second timeout and up to 3 retries on timeouts and errors. After a schema migration the dependency latency rose from 50 ms to 5 seconds, and some calls stall until the 30-second timeout. When healthy, 3,000 user requests per second at 50 ms occupy about 150 of the 200 pooled threads. Degraded, a call that completes in 5 seconds holds its thread for 5 seconds and a stalled call holds it for 30 seconds; with a third of calls stalled the mean hold is about 13.33 seconds, so the pool admits only about 15 profile calls per second. Each user request can produce up to four attempts, so the offered attempt demand at the recommendation service reaches about 12,000 per second; its admission queue grows while actual profile-call starts stay near 15 per second, queued callers hit their deadlines, and the upstream API begins returning 504s within minutes.",
    "question": "Which set of changes most directly prevents this cascade from recurring?",
    "options": [
      "Raise the retry count from 3 to 5 and enlarge the thread pool from 200 to 800, so transient slowness during the migration is absorbed without visible failures.",
      "Remove the per-call timeouts so slow calls eventually complete instead of being cut and retried, which avoids sending additional attempts that add load to the struggling dependency.",
      "Put the profile dependency behind a larger load balancer and double the number of replicas, so the 12,000 offered calls per second spread out and each replica waits less per call.",
      "Set each call timeout from a chosen high percentile of healthy downstream latency plus a margin, within the caller deadline; retry only transient failures such as timeouts and 503 responses, with bounded attempts, exponential backoff with jitter and a retry budget; add a circuit breaker and shed load when the pool is saturated."
    ],
    "answer": 3,
    "why": [
      "Wrong: more retries and bigger pools multiply the load on an already failing dependency and hold more threads blocked; the misconception is that retries and capacity fix slow dependencies.",
      "Wrong: without timeouts threads stay blocked for the full call duration, so the pool is exhausted faster; the misconception is that removing a timeout avoids retries and therefore helps.",
      "Wrong: scaling the dependency does not address the retry amplification, and it costs capacity during a migration; the misconception is that horizontal scale always absorbs overload.",
      "Correct: timeouts taken from healthy latency free threads at the deadline, bounded retries with jittered backoff and a retry budget limit the amplification, circuit breakers stop calls to a failing dependency, and load shedding protects the service itself."
    ],
    "commands": [
      "sum(rate(profile_requests_total[1m])) by (client)",
      "sum(rate(http_client_retries_total{upstream='profile'}[1m]))",
      "kubectl -n recs get deploy recommendation-service -o yaml | grep -i timeout",
      "curl -s http://recs:8080/debug/circuit-breakers | jq '.profile'"
    ],
    "tags": [
      "resilience",
      "retries",
      "timeouts",
      "circuit-breaker",
      "cascading-failure"
    ],
    "explanation": "A cascading failure happens when one slow dependency causes the callers to consume their own resources, and those callers then fail in turn. Retries make this worse because each retry adds load to a service that is already short of capacity. The math is multiplicative: with 3 retries and a failing dependency, each user request can produce up to 4 attempts, so offered attempt demand grows by up to 4x exactly when the dependency has the least capacity; that is demand at the caller, not the number of calls the dependency admits.\n\nWorked example: when healthy, 3,000 calls per second at 50 ms need 3,000 x 0.05 = 150 threads, so about 150 of the 200 threads are occupied. Under degradation, a call that completes in 5 seconds holds its thread for 5 seconds, and a call that stalls holds it until the 30-second deadline. If a third of calls stall, the mean hold is (2 x 5 + 30) / 3 = 13.33 seconds, so the 200-thread pool admits 200 / 13.33 = 15 profile calls per second. Each user request can produce up to four attempts, so offered attempt demand is up to 12,000 per second; this is demand queued behind the pool at the caller, not calls the dependency receives. A 500 ms timeout, chosen from a healthy p99 of about 150 ms plus margin, caps every hold at 0.5 seconds, so the same pool can admit up to 200 / 0.5 = 400 calls per second, an upper bound that fails fast and visibly. A thread is released when the call completes or the deadline expires, whichever comes first. Combined with 2 retries using jittered exponential backoff, a retry budget that caps retries at a small percentage of traffic prevents the amplification.\n\nHow to apply it: choose timeouts from a chosen percentile of healthy downstream latency plus a margin, sized so that the false-timeout rate you accept stays small, keep the total within the upstream deadline, and do not base them on the worst case; cap retries and only retry idempotent operations; use a circuit breaker that opens on error ratio and half-opens to probe recovery; bulkhead pools per dependency so one slow dependency cannot exhaust shared threads; shed low-priority load when queues grow.\n\nPitfalls: retries on non-idempotent writes can duplicate effects. A timeout that is longer than the upstream client timeout only produces wasted work. Circuit breakers need sensible thresholds, or they flap. Test these behaviours with fault injection before the next migration.",
    "flow": {
      "title": "Retry storm from slow profile dependency",
      "steps": [
        {
          "t": "Profile latency rises to 5 s",
          "d": "A schema migration pushes the dependency from 50 ms to 5 seconds per call.",
          "k": "bad"
        },
        {
          "t": "Threads block on 30 s timeout",
          "d": "Stalled calls hold a thread until the 30 second deadline, so the pool of 200 serves only about 15 calls per second.",
          "k": "bad"
        },
        {
          "t": "Retries multiply offered demand",
          "d": "Three retries per request make offered attempt demand about 12,000 per second, while admitted profile calls stay near 15 per second.",
          "k": "check"
        },
        {
          "t": "Add short timeouts and budgets",
          "d": "Set the timeout from healthy p99 plus margin, for example 500 ms, and cap retries with a budget and jittered backoff.",
          "k": "cmd"
        },
        {
          "t": "Circuit breaker opens",
          "d": "Calls to the failing dependency fail fast, which releases threads and gives profile room to recover.",
          "k": "cmd"
        },
        {
          "t": "Service degrades gracefully",
          "d": "Recommendations fall back to cached results while profile recovers.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S07",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Cache stampede on an expiring hot key",
    "scenario": "A product catalogue endpoint serves 10,000 requests per second, and nearly all of them read the key catalog:home from a shared cache with a fixed TTL of 60 seconds. When the key expires, about 10,000 concurrent requests miss the cache within a few milliseconds and each issues the same expensive query against the database. The database normally runs at 15 percent CPU and 400 queries per second, and during the stampede it reaches 2,000 queries per second, its connection limit is hit, and the cache is repopulated only after the database responds, which takes 8 seconds.",
    "question": "Which mitigation addresses the root mechanism of this stampede rather than only its symptoms?",
    "options": [
      "Coalesce concurrent misses for the same key so one request rebuilds the value while the others wait or receive stale data, and combine this with jittered TTLs or stale-while-revalidate.",
      "Lower the TTL of hot keys to one second, so the value refreshes frequently and no single expiry ever triggers a large burst against the database. Combine it with a nightly warm-up job that reloads every hot key at 00:00, so the cache never starts a cycle cold.",
      "Double the database read replicas and the connection pool size, so the backend can absorb around 10,000 concurrent misses without reaching its connection limit.",
      "Keep the 60-second TTL unchanged but switch memory-pressure eviction to LRU; frequently accessed keys will then ignore their TTL and never expire."
    ],
    "answer": 0,
    "why": [
      "Correct: single-flight coalescing prevents many identical rebuilds, stale-while-revalidate serves the old value during refresh, and jittered TTLs stop many hot keys expiring together.",
      "Wrong: a one-second TTL multiplies the rebuild rate by 60 and turns the stampede into a constant one; the misconception is that shorter expiry reduces load.",
      "Wrong: more database capacity raises the ceiling but the 10,000 duplicate queries still happen, which costs money and does not fix the cause; the misconception is that bigger backends solve thundering herds.",
      "Wrong: LRU eviction only chooses victims under memory pressure and does not extend a key TTL, so a hot key still expires after 60 seconds and the stampede recurs; the misconception is that eviction policy stops hot keys from expiring."
    ],
    "commands": [
      "rate(cache_misses_total{key='catalog:home'}[10s])",
      "sum(rate(db_queries_total{query='catalog_home'}[10s]))",
      "redis-cli --hotkeys",
      "redis-cli TTL catalog:home"
    ],
    "tags": [
      "caching",
      "cache-stampede",
      "thundering-herd",
      "singleflight",
      "ttl"
    ],
    "explanation": "A cache stampede, also called a thundering herd, happens when a popular key expires and many concurrent requests all find a miss. Each of them recomputes the same value, so the backend receives a burst of identical work at the exact moment the cache is empty. The cache was meant to protect the backend, but its synchronised expiry turns a steady load into a spike. TTL expiry removes a key on a timer, whereas memory-pressure eviction, such as LRU, removes keys only when the cache is full; the two are separate mechanisms, and changing the eviction policy does not stop a TTL from expiring.\n\nWorked example: 10,000 requests per second with a 60-second TTL means that when the key expires, every request that arrives in the rebuild window misses. If the rebuild takes 8 seconds, roughly 80,000 requests can each issue the query before the first result lands. Single-flight coalescing reduces this to one query per key, with the other requests either waiting on the same future or being served the previous value. Stale-while-revalidate returns the stale entry immediately and refreshes it in the background, so latency stays flat.\n\nHow to apply it: implement coalescing in the cache client or a library that provides it; set a soft TTL that triggers a background refresh and a hard TTL for eviction; add random jitter of ten to twenty percent to the TTL of each key so that keys do not expire together; for the hottest keys, refresh proactively before expiry.\n\nPitfalls: jitter must not be applied so widely that freshness requirements break. Coalescing in a single process does not protect across many instances, so use a shared lock or accept some duplication. Adding replicas or lowering the TTL only shifts the problem. Measure the miss rate and database query rate per key to confirm the fix.",
    "flow": {
      "title": "Stampede on an expiring hot key",
      "steps": [
        {
          "t": "Hot key catalog:home expires",
          "d": "The 60-second TTL runs out for a key read by almost every request.",
          "k": "bad"
        },
        {
          "t": "About 10,000 concurrent misses",
          "d": "All requests that arrive during the rebuild window miss and each queries the database.",
          "k": "check"
        },
        {
          "t": "Database connection limit reached",
          "d": "Query volume rises from 400 to 2,000 per second and connections are exhausted.",
          "k": "bad"
        },
        {
          "t": "Coalesce misses per key",
          "d": "Single-flight lets one request rebuild the value while the others wait or get stale data.",
          "k": "cmd"
        },
        {
          "t": "Jitter TTLs and refresh early",
          "d": "Spread expiry times across keys and refresh hot keys before they expire.",
          "k": "cmd"
        },
        {
          "t": "Database load stays flat",
          "d": "One rebuild per key replaces the burst and the cache is repopulated without a spike.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S08",
    "cat": "sre",
    "difficulty": "hard",
    "company": "General",
    "title": "Limiting blast radius of a fleet-wide deploy",
    "scenario": "A platform team must roll a new version of the ingress agent to 5,000 hosts across 3 regions and 9 availability zones. The previous fleet-wide rollout, done in one wave, caused a 25 minute outage because a kernel parameter change broke connection handling on one host type, and all hosts failed at once. The new change affects the same agent and needs to reach all hosts within one working day. Leadership wants a rollout that caps the impact of a bad version at a small fraction of hosts.",
    "question": "Which rollout strategy best limits the blast radius while still finishing within the day?",
    "options": [
      "Deploy to all 5,000 hosts in one wave during off-peak hours, since a fast automated rollback makes the blast radius limited to the duration of the rollback itself. Rely on the automatic rollback that runs within two minutes of the first failing health check anywhere in the fleet.",
      "Run a blue-green switch of the whole fleet at once, because keeping the old fleet running provides instant rollback and therefore a minimal blast radius. The old fleet is kept for 72 hours, and its hosts are reused for the next release without a fresh image build.",
      "Canary the new version on about 1 percent of hosts in each zone with automated comparison of metrics against the baseline, then roll out in waves across zones and regions with bake time and automatic rollback on regression.",
      "Deploy by hand to one random host per zone, then roll all remaining hosts in a single wave once one engineer has checked the main dashboard."
    ],
    "answer": 2,
    "why": [
      "Wrong: a single wave exposes every host before any signal arrives, so the blast radius is the whole fleet regardless of how fast rollback is; the misconception is that rollback speed equals containment.",
      "Wrong: blue-green switches all traffic at once, so a faulty version still affects every user at the switch point; the misconception is that keeping old capacity alone limits impact.",
      "Correct: a canary limits initial exposure, automated analysis against a baseline detects regressions, staged waves across zones and regions stop a bad version early, and bake time plus automatic rollback keep the total impact small.",
      "Wrong: one manual check is not an automated gate and the final wave is still unbounded; the misconception is that a small first step is enough without automated analysis and staged waves."
    ],
    "commands": [
      "kubectl -n ingress get ds ingress-agent -o jsonpath='{.status.updatedNumberScheduled}'",
      "kubectl -n ingress rollout status daemonset/ingress-agent",
      "sum(rate(ingress_connection_errors_total{version='canary'}[5m])) / sum(rate(ingress_connection_errors_total{version='stable'}[5m]))",
      "curl -s http://deploy-controller/api/v1/rollouts/ingress-agent | jq '.phase'"
    ],
    "tags": [
      "progressive-delivery",
      "canary",
      "rollout",
      "blast-radius",
      "deployment"
    ],
    "explanation": "Blast radius is the fraction of users or hosts affected when a change is bad. Progressive delivery limits it by exposing a change in stages and by stopping automatically when the stage shows a regression. The key ingredients are a canary, automated analysis that compares the canary against a baseline using the same metrics, staged waves that expand only after each stage passes, bake time to let slow failures appear, and an automatic rollback path.\n\nWorked example: with 5,000 hosts, a canary on 1 percent is 50 hosts. If connection errors on the canary run at 0.4 percent against a 0.01 percent baseline, analysis fails and the rollout halts after affecting 50 hosts, not 5,000. Spreading the canary across all 9 zones guards against zone-specific faults such as the kernel parameter issue, which only affected one host type. Waves of 10, 25, then 100 percent with 15 minutes of bake time each can finish inside a working day while keeping exposure bounded at each stage.\n\nHow to apply it: define success metrics such as error ratio, latency and connection resets per version; set analysis thresholds from the baseline's normal variance; include hosts of every type in the canary; hold the rollout automatically on failure and page the owner. Keep rollback tested, since an untested rollback often fails when it is needed.\n\nPitfalls: a canary that is too small or too short misses rare faults. Analysis that compares against an unrelated baseline gives false results. Blue-green is valuable for fast rollback but does not limit the first exposure by itself. Deploying during peak traffic makes regressions harder to attribute.",
    "flow": {
      "title": "Staged rollout with automated analysis",
      "steps": [
        {
          "t": "New agent build ready",
          "d": "The ingress agent version is ready for 5,000 hosts across 9 zones.",
          "k": "check"
        },
        {
          "t": "Canary on 1 percent per zone",
          "d": "About 50 hosts run the new version, spread across all zones and host types.",
          "k": "cmd"
        },
        {
          "t": "Canary errors exceed baseline",
          "d": "Connection errors on the canary reach 0.4 percent against a 0.01 percent baseline.",
          "k": "bad"
        },
        {
          "t": "Automatic analysis halts rollout",
          "d": "The controller fails the canary, stops promotion and rolls the 50 hosts back.",
          "k": "cmd"
        },
        {
          "t": "Fix and re-canary",
          "d": "The kernel parameter is corrected and the canary repeats with bake time before any wave.",
          "k": "check"
        },
        {
          "t": "Staged waves complete in the day",
          "d": "Waves of 10, 25 and 100 percent with bake time finish within the working day.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S09",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Rewriting a blame-based postmortem root cause",
    "scenario": "A draft postmortem for a production database incident says Root cause: engineer ran wrong command. During maintenance an engineer intended to drop a staging index but ran the command against the production cluster because the shell prompt looked identical and the tool had no environment indicator. The index drop locked a hot table for 14 minutes and checkout errors rose to 6 percent. The review lead wants a blameless postmortem that helps the next team avoid the same outage. The current draft has no action items.",
    "question": "What is the most useful reframing of the root cause for this blameless postmortem?",
    "options": [
      "Keep the root cause as engineer error, then retrain the engineer and add a runbook line reminding everyone to double-check the environment before running any command.",
      "Record a single root cause of human error and close the review, because any further analysis would only spread the blame across more people without changing the outcome.",
      "Treat the human action as a trigger and list systemic contributing factors, such as no environment indicator, no confirmation for destructive production DDL and no staged validation, each with an owned, prioritised and tracked action item.",
      "Identify who ran the command, document exactly what they did, and have their manager review their production access as the corrective action for this incident."
    ],
    "answer": 2,
    "why": [
      "Wrong: retraining and a reminder rely on memory under pressure, and the misconception is that people can be trained out of a systemic hazard.",
      "Wrong: a single human-error root cause ends analysis too early and produces no improvement, which is the misconception that one cause exists in complex incidents.",
      "Correct: blameless analysis treats the action as a trigger, looks for systemic gaps that let the trigger cause harm, and turns them into tracked actions. Humans err, so systems should make errors hard.",
      "Wrong: this reframes the incident as an individual's failure and calls for individual sanction, which breaks blamelessness and discourages reporting; the misconception is that the person is the root cause."
    ],
    "commands": [
      "kubectl config current-context",
      "psql -h db-prod -c 'SELECT now(), current_database();'",
      "grep -R 'drop index' /var/log/maintenance/*.log",
      "jq '.action_items[] | {owner, due, status}' postmortem-2024-incident.json"
    ],
    "tags": [
      "postmortem",
      "blameless",
      "incident-review",
      "systemic-factors",
      "action-items"
    ],
    "explanation": "A blameless postmortem asks why the system allowed an action to cause harm, not who made the mistake. People make errors under time pressure, with incomplete information and interfaces that look alike. Those conditions are predictable, so a good review treats the human action as the point where existing defences failed, then asks which defences were missing or weak.\n\nWorked example: the engineer ran a destructive statement against production because the prompt did not show the environment and the tool did not require confirmation. The contributing factors are: no visual distinction between production and staging, no confirmation or dry-run for DDL that takes locks on hot tables, no requirement for a change ticket for production index operations, and no validation in staging that would have revealed the lock duration. Each factor maps to an action: a coloured production prompt, a lock-aware confirmation that shows affected tables, a policy that requires online index builds, and a staging rehearsal step.\n\nHow to apply it: write the timeline with facts only; list contributing factors across people, process and tooling; create action items with an owner, a due date, a priority and a success measure; review the status of action items in a fixed forum. Name the mechanism, not the person, in the summary.\n\nPitfalls: a single root cause is almost always a simplification. Retraining alone is a weak control. Action items with no owner rarely get done. Discipline for individuals may be appropriate in rare cases of misconduct, but that is a separate process and should not be the postmortem's corrective action.",
    "flow": {
      "title": "From blame to systemic action items",
      "steps": [
        {
          "t": "Draft names the engineer",
          "d": "The first draft attributes the outage to one person running the wrong command.",
          "k": "bad"
        },
        {
          "t": "Build a timeline of facts",
          "d": "Record the sequence of commands, the prompt, the tool behaviour and the lock duration.",
          "k": "check"
        },
        {
          "t": "Ask why the system allowed it",
          "d": "Look for missing guardrails such as environment indicators and destructive-action confirmation.",
          "k": "check"
        },
        {
          "t": "List contributing factors",
          "d": "Group gaps across tooling, process and staging validation without naming individuals.",
          "k": "cmd"
        },
        {
          "t": "Create owned, tracked actions",
          "d": "Each factor gets an owner, a due date, a priority and a measurable success condition.",
          "k": "cmd"
        },
        {
          "t": "Similar mistake is harder to make",
          "d": "Guardrails block production destructive changes without confirmation, and the review is tracked to closure.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S10",
    "cat": "sre",
    "difficulty": "hard",
    "company": "General",
    "title": "Estimating average in-flight requests with Little's Law",
    "scenario": "A product API receives a steady 2,000 requests per second, and the load-test report says the average request takes 150 ms end to end at the current load. The capacity review needs to know how many requests are being processed concurrently on average, so the team can size its worker pools and connection limits. Each request is handled by one blocking worker thread from the pool. The team has seen pools saturate when latency grows, so it wants the number before adding headroom.",
    "question": "On average, how many requests are in flight at any moment in this service?",
    "options": [
      "About 300 requests, since Little's Law gives L = lambda x W = 2000 requests per second x 0.15 seconds, before headroom is added for latency growth under load.",
      "About 150 requests, because the average latency in milliseconds is the number of requests the system can keep concurrently in flight at any point in time. This follows from the average latency and is the figure to use for pool sizing.",
      "About 13,333 requests, computed by dividing the arrival rate of 2,000 requests per second by the 0.15 seconds of latency to get the number of concurrent slots.",
      "About 2,000 requests, because the arrival rate per second equals the number of requests in flight at any given instant, so concurrency matches throughput."
    ],
    "answer": 0,
    "why": [
      "Correct: Little's Law relates the average number in the system to arrival rate and average time in the system, and 2000 x 0.15 = 300 is the mean concurrency, which is the basis for pool sizing before headroom.",
      "Wrong: this uses latency in milliseconds as a count, which is a unit mismatch; the misconception is that latency numbers can be read as concurrency.",
      "Wrong: this divides in the wrong direction, mixing rate and time; the misconception is that concurrency is rate divided by time.",
      "Wrong: throughput is a rate and concurrency is a count, and they match only when the time in system is one second; the misconception is that arrivals per second equal requests in flight."
    ],
    "commands": [
      "sum(rate(http_requests_total{service='product-api'}[5m]))",
      "avg(rate(http_request_duration_seconds_sum[5m]) / rate(http_request_duration_seconds_count[5m]))",
      "sum(http_requests_in_flight{service='product-api'})",
      "curl -s http://product-api:9090/metrics | grep http_requests_in_flight"
    ],
    "tags": [
      "littles-law",
      "capacity",
      "concurrency",
      "queueing",
      "pool-sizing"
    ],
    "explanation": "Little's Law states that for a stable system the average number of items in the system L equals the average arrival rate lambda multiplied by the average time each item spends in the system W. It holds regardless of arrival distribution or service order, as long as the system is stable and the averages are measured over the same window. It is one of the most useful identities in capacity planning because the three quantities can be measured independently.\n\nWorked example: 2,000 requests per second with an average of 0.15 seconds per request gives L = 2000 x 0.15 = 300. On average 300 requests are in flight. A blocking, thread-per-request server therefore needs roughly that many workers to avoid queueing at this load, and the number is an average, so peaks are higher. Doubling the latency to 300 ms at the same rate doubles the in-flight count to 600, which is why a slow dependency can exhaust a pool even when the request rate is unchanged.\n\nHow to apply it: measure lambda and W from the same window, usually a 5-minute rate and a histogram-derived mean; compute L; then add headroom for burstiness and for the latency growth that accompanies load. The thread count is an implementation detail: async or event-loop servers need far fewer threads for the same concurrency, because they do not block a thread per request.\n\nPitfalls: using the arrival rate as the concurrency, or treating latency milliseconds as a count, are common errors. The law gives averages only; percentiles of concurrency need a different analysis. The formula also assumes stability, so near saturation the averages stop describing a steady state.",
    "flow": {
      "title": "Sizing concurrency with Little's Law",
      "steps": [
        {
          "t": "Measure arrival rate lambda",
          "d": "The steady request rate is 2,000 requests per second over a 5-minute window.",
          "k": "check"
        },
        {
          "t": "Measure mean time in system W",
          "d": "The average end-to-end latency per request is 0.15 seconds under the same load.",
          "k": "check"
        },
        {
          "t": "Compute L = lambda x W",
          "d": "2,000 times 0.15 gives 300 requests in flight on average.",
          "k": "cmd"
        },
        {
          "t": "Add headroom for peaks",
          "d": "Size pools above the mean to absorb bursts and the latency growth that load causes.",
          "k": "cmd"
        },
        {
          "t": "Latency rises under load",
          "d": "If W doubles to 0.3 seconds, the same rate needs about 600 concurrent slots and the pool saturates.",
          "k": "bad"
        },
        {
          "t": "Pools sized with headroom",
          "d": "Capacity covers the average and the planned peak without queue-induced timeouts.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S11",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Prometheus memory blow-up from a user_id label",
    "scenario": "A release added a user_id label to the http_requests_total counter so that support could look up a user's requests. Within a day the number of active series grew from 2 million to 180 million, Prometheus memory climbed from 20 GB to 220 GB, and it was OOM-killed three times. Queries on dashboards time out, and the team has tried increasing the scrape interval from 15 seconds to 60 seconds, which barely helped. The service has about 40 million monthly active users, each generating several request paths.",
    "question": "What is the correct explanation and fix for this memory growth?",
    "options": [
      "Increasing the scrape interval reduces the number of samples written per series, so memory falls in proportion to the new interval and the label can stay in place. The Prometheus retention can also be lowered to seven days to compensate for the extra series.",
      "Replace the counter with a histogram, since histogram buckets aggregate values across requests and so avoid the per-user series that the counter now creates, and set the histogram bucket labels to include the user identifier, so per-user latency can be read from the same series.",
      "Shard Prometheus by job so each shard holds fewer series, which spreads the memory load across instances without changing the label design. Run a dedicated Prometheus per shard with a federation layer that merges results and a 30-day retention on each.",
      "user_id is an unbounded value, so each distinct user creates new time series held in memory and the index; aggregate the counter into bounded-label series in the exporter, and use logs or traces for per-user lookups."
    ],
    "answer": 3,
    "why": [
      "Wrong: scrape interval changes the sample rate, not the number of series held in the head block, so the misconception is that sample frequency drives series memory.",
      "Wrong: a histogram multiplies series by bucket count and still keeps the user label if it is retained; the misconception is that histograms are a compression of labels.",
      "Wrong: sharding spreads the same explosion across instances without removing it, and the cost grows with the number of shards; the misconception is that distribution fixes cardinality.",
      "Correct: each unique label combination is a separate time series with its own memory and index entries, so an unbounded label multiplies series with the user count. Aggregating in the exporter, with per-user detail in logs or traces, addresses the cause."
    ],
    "commands": [
      "count({__name__=~'.+'})",
      "topk(10, count by (__name__) ({__name__=~'.+'}))",
      "topk(10, count by (user_id) (http_requests_total))",
      "curl -s http://prometheus:9090/api/v1/status/tsdb | jq '.data.seriesCountByMetricName[0:5]'"
    ],
    "tags": [
      "prometheus",
      "cardinality",
      "labels",
      "metrics",
      "memory"
    ],
    "explanation": "In Prometheus each unique combination of metric name and label values is a separate time series. Every series has an entry in the head block and in the inverted index, and recent series are kept in memory. Memory therefore scales with the number of active series, not with the request volume directly. A label whose values grow with users, URLs or request IDs produces an unbounded number of series, which is the cardinality explosion.\n\nWorked example: with about 40 million monthly active users, a user_id label on a counter with 5 paths and 3 status codes creates up to 40 million x 15 = 600 million possible series. The observed 180 million active series matches a large subset. Each series costs memory for its head chunks and index postings. Removing the label at ingestion would collapse the per-user series, but the remaining counters then share identical label sets, so samples collide as duplicates and the counts become wrong. Aggregating in the exporter avoids this and returns the series count to the original size of the metric, with memory falling toward the 20 GB baseline as old series age out. Changing the scrape interval barely moved memory because the number of series is unchanged.\n\nHow to apply it: review every new label for bounded value sets; use the TSDB status endpoint and topk queries to find high-cardinality metrics; aggregate per-user counters into bounded labels in the exporter before exposition; for emergency containment only, drop the whole offending metric or its matching samples at ingestion with metric_relabel_configs, accepting the lost coverage; keep per-user detail in logs or traces, which handle high cardinality better; use exemplars to link a metric to a trace.\n\nPitfalls: switching to a histogram adds bucket series, which multiplies cost further if it carries the same label. Sharding by job does not reduce the total series count. Changing a dashboard query does not remove series that were already ingested, and dropping a label at ingestion without re-aggregating makes samples collide.",
    "flow": {
      "title": "Diagnosing cardinality-driven OOM",
      "steps": [
        {
          "t": "Release adds user_id label",
          "d": "A counter gains an unbounded label to support per-user lookups.",
          "k": "bad"
        },
        {
          "t": "Active series jump to 180 million",
          "d": "Series count rises from 2 million, multiplying memory and index size.",
          "k": "check"
        },
        {
          "t": "Check TSDB status for top metric",
          "d": "The tsdb status endpoint shows http_requests_total as the dominant series count.",
          "k": "cmd"
        },
        {
          "t": "Scrape interval change does not help",
          "d": "Sample rate changed but the series count is still the same, so memory stays high.",
          "k": "check"
        },
        {
          "t": "Aggregate in the exporter",
          "d": "Replace the per-user counter with bounded-label counters before exposition, so no user_id series reach Prometheus.",
          "k": "cmd"
        },
        {
          "t": "Memory returns to baseline",
          "d": "Memory falls toward baseline as old series age out; dashboards query again and per-user lookups move to logs or traces.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S12",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Stale profile reads after an update",
    "scenario": "Users of a profile service report that after saving a change, reloading the page sometimes shows the old name, about one time in twenty. The write path goes to the primary PostgreSQL instance, and reads are served by two asynchronous replicas. Monitoring shows replica lag between 2 and 5 seconds during the evening peak, because the replicas are busy with analytics queries. The cache TTL on profile reads is 30 seconds, but the team confirmed the stale responses also appear with the cache bypassed.",
    "question": "What is the most accurate explanation of the stale reads, and the right remedy?",
    "options": [
      "One replica has corrupted pages from a failing disk, so reads served by it return old row versions; rebuild that replica from a base backup and the problem disappears. The replica checksum errors will appear in the server log within minutes, so compare its page checksums against the primary.",
      "Asynchronous replicas lag the primary by 2 to 5 seconds, so a read right after a write can hit a replica that has not applied it; route a user's reads to the primary or to a replica that has reached their write position for a short window, and monitor lag.",
      "Client clocks are skewed by a few seconds, so the browser sends stale timestamps and the server returns the older row; synchronising clocks with NTP fixes it.",
      "The CDN caches profile responses for up to 5 minutes, so disabling the CDN cache is the only fix needed and replica lag is not a factor in the reported behaviour."
    ],
    "answer": 1,
    "why": [
      "Wrong: corruption would produce errors and checksum failures, not consistently old but valid rows; the misconception is that any stale data means a broken replica.",
      "Correct: asynchronous replication means reads can be behind the primary by the lag, and read-your-writes needs routing or a log position check for the affected user, plus monitoring of lag.",
      "Wrong: clock skew affects time-based comparisons, not which row a replica returns; the misconception is that timestamps decide read freshness.",
      "Wrong: CDN caching is a separate cause and the report says the cache was bypassed, so the misconception is that caching explains every stale read."
    ],
    "commands": [
      "SELECT now() - pg_last_xact_replay_timestamp() AS replay_lag;",
      "SELECT client_addr, state, replay_lag FROM pg_stat_replication;",
      "curl -s http://profile-api:8080/debug/read-routing | jq '.last_write_lsn'",
      "kubectl -n profile get pods -l role=replica -o wide"
    ],
    "tags": [
      "replication",
      "replication-lag",
      "read-your-writes",
      "postgresql",
      "consistency"
    ],
    "explanation": "Asynchronous replication ships changes from the primary to replicas after they are committed, so replicas are always behind by some lag. A read served by a replica reflects the state at the replica's replay position, which can be seconds old under load. If a user writes and immediately reads, the read may land on a replica that has not yet applied the write, and the old value is returned even though the write succeeded.\n\nWorked example: a write commits on the primary at log position X. The replica is replaying position X minus 3 seconds of log. A read sent to that replica at once returns the pre-update row. Measured lag from pg_stat_replication or pg_last_xact_replay_timestamp quantifies this. A fixed window of primary reads is only a bounded-lag heuristic, not a guarantee: if replay stalls longer than the window, a read can still reach a stale replica. Guaranteed read-your-writes means either reading from the primary, or waiting until the replica replay position (an LSN or GTID) reaches the session write position before serving the read, for example by comparing pg_last_wal_replay_lsn() on the replica with the write LSN the client received from pg_current_wal_lsn() at commit.\n\nHow to apply it: measure replication lag continuously and alert on it; route reads that must be fresh to the primary; use session tokens carrying the write position; use synchronous replication only where the latency cost is acceptable. Caches and CDNs should be checked separately, because they add their own staleness.\n\nPitfalls: adding replica capacity or moving analytics queries to a separate replica can reduce replay lag, but it does not make asynchronous replication synchronous, and corrupted replicas show errors rather than consistent old data. Clock synchronisation is important for many things but is not the way a database decides which version a row has. Always confirm the cause by correlating the stale reads with replay lag at the time.",
    "flow": {
      "title": "Read-your-writes failure on lagging replicas",
      "steps": [
        {
          "t": "User saves profile change",
          "d": "The write commits on the primary and the API returns success.",
          "k": "check"
        },
        {
          "t": "Reload reads from a replica",
          "d": "The read is routed to an asynchronous replica without knowing the user's write position.",
          "k": "bad"
        },
        {
          "t": "Replica lag is 2 to 5 seconds",
          "d": "pg_stat_replication shows the replica has not replayed the latest commit yet.",
          "k": "check"
        },
        {
          "t": "Stale row returned",
          "d": "The replica returns the pre-update row, which the user sees as a failed save.",
          "k": "bad"
        },
        {
          "t": "Route fresh reads to primary",
          "d": "Reads for that user go to the primary, or to a replica whose replay position has reached the user's write position; a fixed window alone is only a heuristic.",
          "k": "cmd"
        },
        {
          "t": "Lag monitored with alerts",
          "d": "Replica lag is alerted on, and reads recover because the affected user is served fresh data.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S13",
    "cat": "sre",
    "difficulty": "hard",
    "company": "General",
    "title": "p99 spike from database connection pool exhaustion",
    "scenario": "During the afternoon peak the orders API p99 latency climbs from 200 ms to 30 seconds, but CPU on the application pods stays near 20 percent and the database CPU is also low. The application pool is configured with maxConnections 20 per pod across 12 pods, and the pool metrics show a wait queue of several hundred requests per pod. Some connections have been held for over 60 seconds by a report query that does not commit its transaction. The team wants to know where the time is going before changing anything.",
    "question": "What is the most likely mechanism behind this latency, and the correct first response?",
    "options": [
      "The application pods are CPU starved by noisy neighbours on the node, so upsizing the instance type to more vCPUs is the correct first response to the latency. Move the orders pods to a larger node pool with 8 vCPUs and raise the request limit so the scheduler packs more replicas per node.",
      "Requests queue waiting for a free connection in the application pool; check pool wait time and held connections, find the query holding them, and set an acquire timeout while sizing the pool within database limits.",
      "Long garbage collection pauses stop request threads, so p99 spikes; the first response is to switch collector and increase the heap size on every pod. Use a larger heap of 16 GB per pod and set the concurrent collector to run every 10 seconds so pauses never reach the request threads.",
      "Packet loss between the application and the database causes retransmits that stall queries, so the first response is to replace the network interface card on the pods. Also move the database to a faster 25 GbE NIC and enable jumbo frames on the pod network to remove retransmits."
    ],
    "answer": 1,
    "why": [
      "Wrong: CPU at 20 percent does not indicate starvation; the misconception is that high latency always implies CPU saturation.",
      "Correct: with 12 pods x 20 connections the pool is 240 connections, a held connection by an open transaction starves the queue, and the first response is to measure wait time and fix the leak or the query, then set acquire timeouts.",
      "Wrong: GC pauses are visible in the runtime and would not produce a wait queue on the connection pool with idle CPU; the misconception is that any latency spike is GC.",
      "Wrong: packet loss would show retransmit counters and errors across many services; the misconception is that database latency is always the network."
    ],
    "commands": [
      "sum(hikaricp_connections_pending) by (pod)",
      "avg(hikaricp_connections_acquire_seconds_sum / hikaricp_connections_acquire_seconds_count) by (pod)",
      "SELECT pid, state, now() - xact_start AS xact_age, query FROM pg_stat_activity WHERE state LIKE 'idle in transaction%' ORDER BY xact_age DESC;",
      "kubectl -n orders get pods -o wide"
    ],
    "tags": [
      "connection-pool",
      "database",
      "latency",
      "queueing",
      "postgresql"
    ],
    "explanation": "A connection pool limits how many database connections an application can use at once. When every connection is busy, new requests wait in a queue for one to be released. That wait counts toward end-to-end latency even though no CPU is being used, so an application can look idle while its requests are stuck. Pool exhaustion is therefore visible as high wait time, a growing pending count and a flat CPU profile.\n\nWorked example: 12 pods with 20 connections each allow 240 concurrent database operations. If a report query holds one connection in an open transaction for 60 seconds, each such holder removes capacity for the queue. With a steady arrival rate and a 50 ms average hold time, 240 connections can serve about 4,800 requests per second; a few leaked connections held for a minute cut the effective pool and push the wait time up sharply. Little's Law shows the relation: the number of requests waiting grows with arrival rate multiplied by wait time.\n\nHow to apply it: check the pool's pending and acquire-time metrics; query pg_stat_activity for idle-in-transaction sessions and kill or fix the offending work; set an acquire timeout so requests fail fast instead of queueing for half a minute; size the pool from Little's Law and from the database's connection limit, remembering that the sum over all pods must fit within it.\n\nPitfalls: upgrading CPU or heap does not add connections. Increasing the pool size without raising database limits moves the bottleneck to the database. Long-running reports should use a replica or a separate pool. Transactions must be closed in finally blocks so that errors do not leak connections.",
    "flow": {
      "title": "Tracing latency to pool wait time",
      "steps": [
        {
          "t": "p99 climbs to 30 seconds",
          "d": "Orders API latency rises sharply during the afternoon peak.",
          "k": "bad"
        },
        {
          "t": "CPU stays near 20 percent",
          "d": "Application and database CPU are low, so compute is not the bottleneck.",
          "k": "check"
        },
        {
          "t": "Pool wait queue has hundreds",
          "d": "Pending acquire counts show requests waiting for one of 240 connections.",
          "k": "check"
        },
        {
          "t": "Find idle-in-transaction holders",
          "d": "pg_stat_activity reveals a report query holding connections for over 60 seconds.",
          "k": "cmd"
        },
        {
          "t": "Fix the transaction and set timeout",
          "d": "Close the transaction, set an acquire timeout and move reports to a separate pool.",
          "k": "cmd"
        },
        {
          "t": "Wait time returns to milliseconds",
          "d": "Connections recycle quickly, the queue drains and p99 returns near 200 ms.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S14",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Latency spikes at the top of every hour",
    "scenario": "A content delivery origin shows p99 latency of about 180 ms most of the day, but for roughly 90 seconds starting at each hour boundary p99 rises to 3 to 4 seconds. The spikes appear at 00:00, 01:00, 02:00 and so on, on all 40 origin hosts, and error rates barely change. Network dashboards are flat and no deploy happened in the window. The on-call engineer suspects a random network blip and proposes adding read replicas.",
    "question": "What is the best approach to find the cause of this hourly pattern?",
    "options": [
      "Treat it as a random network blip and add client-side retries with jitter, since transient packet loss at the hour boundary is the most likely cause of the spikes.",
      "Add read replicas so the hourly burst is spread across more instances, because each instance is overloaded at the hour and more replicas reduce the load on each one.",
      "Replace the hardware on the host that runs the scheduler, since a failing disk on one machine is the usual cause of periodic spikes that affect a whole fleet.",
      "Correlate the 90-second window with scheduled work that starts on the hour, such as cron jobs, batch exports, log rotation, cache expiry or backups, and overlay those events as annotations on the latency graph."
    ],
    "answer": 3,
    "why": [
      "Wrong: a random blip would not align with the hour across 40 hosts for 90 seconds each time; the misconception is that any periodic event must be random noise.",
      "Wrong: replicas add capacity but the spike is a time-correlated event that also affects the origin; the misconception is that periodic load always means capacity shortage.",
      "Wrong: a failing disk on one host is local to that machine and would not line up with the clock across 40 origins for 90 seconds each hour, so the misconception is that a periodic symptom means one bad machine.",
      "Correct: a periodic pattern tied to clock boundaries points to scheduled work, and overlaying the schedule with the metric window identifies the job, after which the team can reschedule or throttle it."
    ],
    "commands": [
      "histogram_quantile(0.99, sum by (le) (rate(origin_request_duration_seconds_bucket[1m])))",
      "crontab -l",
      "kubectl -n origin get cronjobs -o wide",
      "ls -la /etc/cron.d/ && grep -R 'logrotate' /etc/cron.d/"
    ],
    "tags": [
      "periodic-latency",
      "cron",
      "scheduled-jobs",
      "debugging",
      "correlation"
    ],
    "explanation": "Periodic symptoms are one of the most useful clues in incident work, because the period usually points to a schedule. Work that runs on a clock, such as cron jobs, batch exports, log rotation, compaction, backups, garbage collection cycles, certificate or DNS refresh, and cache expiry, creates load or lock contention at predictable times. A reliable method is to list everything scheduled near the period and check whether any of it starts at the same time as the spike.\n\nWorked example: the spike lasts about 90 seconds at each hour boundary on all 40 hosts. A fleet-wide, clock-aligned pattern is much more likely to be a scheduled job than a hardware fault, which would be local to one machine, or a random network blip, which would not align with the hour. Listing cron entries shows a log rotation with a compression step set to run at minute zero. Overlaying that job's start and end times on the latency graph shows the same window, which confirms the cause before any change is made.\n\nHow to apply it: annotate dashboards with deployments and scheduled jobs; query the latency histogram over a range that covers several periods; compare the period with cron, systemd timers and batch schedules; check I/O and CPU during those windows. Once the job is identified, stagger its start with a random offset, lower its I/O priority or move it off the serving hosts.\n\nPitfalls: adding replicas or retries treats symptoms and can make the next periodic job worse. Hardware faults are local and rarely line up with the clock across a whole fleet. Confirm with the data rather than assuming the most common explanation.",
    "flow": {
      "title": "Correlating a periodic spike with the schedule",
      "steps": [
        {
          "t": "p99 spikes at each hour",
          "d": "Latency rises to 3 to 4 seconds for about 90 seconds starting on the hour across all origins.",
          "k": "bad"
        },
        {
          "t": "Rule out deploys and network",
          "d": "No deploy happened and the network graphs are flat in the window.",
          "k": "check"
        },
        {
          "t": "Align spikes with schedules",
          "d": "Compare the window with cron entries, timers and batch jobs that start at minute zero.",
          "k": "cmd"
        },
        {
          "t": "Log rotation with compression",
          "d": "A scheduled rotation that compresses logs runs at the top of each hour and loads the disks.",
          "k": "check"
        },
        {
          "t": "Stagger or throttle the job",
          "d": "Add a random start offset and lower the I/O priority of the rotation on serving hosts.",
          "k": "cmd"
        },
        {
          "t": "Hourly spike disappears",
          "d": "The p99 stays near 180 ms through every hour boundary.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S15",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Finding latency across twelve microservices",
    "scenario": "A customer checkout request crosses 12 microservices and takes 4.5 seconds at p95, while the SLO is 1 second. Each service's logs look normal, with no errors and per-service latency under 300 ms. Metrics are averaged per service, so no single average looks wrong. Engineers are considering adding debug logs to every service and running ping tests between hosts, but they have no view of how one request moves through the call graph.",
    "question": "Which observability capability most directly answers where the time goes for one slow request?",
    "options": [
      "Distributed tracing with trace-id context propagation across all 12 services, plus tail-based sampling that keeps slow and error traces, to view the span timeline and critical path of each request.",
      "Increase log verbosity to DEBUG on all 12 services and join the log lines by timestamp, since per-hop logs will show where each request spent its time. Ship every DEBUG line from the 12 services to one index with 14-day retention, so engineers can search for slow requests during incidents.",
      "Compare p50 and mean latency metrics per service on a dashboard, since the service with the highest average will reveal where the slow request spends most of its time.",
      "Ping each service from a jump host and compare round-trip times, since network latency between hosts is the most common cause of slowness in service chains."
    ],
    "answer": 0,
    "why": [
      "Correct: a trace carries one identifier across every hop, so spans show the timing of each call and the critical path, and tail-based sampling keeps the slow requests that are needed for diagnosis.",
      "Wrong: logs with timestamps can be joined manually but cannot establish causality without a shared request identifier, and volume multiplies cost; the misconception is that more logging is observability.",
      "Wrong: averages hide the tail and do not tie hops to one request; the misconception is that an average is a request-level view.",
      "Wrong: ping measures a network path and ignores application queueing and downstream calls; the misconception is that network latency explains multi-hop slowness."
    ],
    "commands": [
      "curl -s http://jaeger-query:16686/api/traces/<trace-id> | jq '.data[0].spans | length'",
      "histogram_quantile(0.95, sum by (le, service) (rate(http_request_duration_seconds_bucket[5m])))",
      "grep 'trace_id=<trace-id>' /var/log/services/*.log",
      "kubectl -n checkout get pods -l app.kubernetes.io/part-of=checkout -o name"
    ],
    "tags": [
      "distributed-tracing",
      "opentelemetry",
      "tail-sampling",
      "microservices",
      "observability"
    ],
    "explanation": "Metrics aggregate across requests and logs describe events inside one service. Neither shows a single request traversing a call graph. Distributed tracing solves this by propagating a trace identifier and span context through every call, so each service records a span with its start time, duration and parent. Assembled, the spans give a timeline and a critical path: the sequence of calls that determined the total latency.\n\nWorked example: a checkout request takes 4.5 seconds. Its trace shows the root span with 12 child spans. One downstream call to a fraud service starts after an upstream call completes and waits 3.9 seconds on a queue, which is visible as a gap between the caller's span start and the callee's span start, plus a long span in the callee. Per-service averages would never show this serial dependency, and logs would require manual correlation across 12 files. Tail-based sampling keeps all traces above the latency threshold or with errors, so a rare slow request is not discarded.\n\nHow to apply it: instrument every service with OpenTelemetry or an equivalent; propagate the W3C traceparent header through HTTP and messaging; set sampling to keep slow and error traces; link metrics to traces with exemplars; use the trace view in the first minutes of a latency investigation.\n\nPitfalls: head-based sampling can drop the rare slow trace. A trace without propagation in one service breaks the chain. Raising log level everywhere creates cost and noise without causality. Traces show where time was spent, but confirming a fix still requires metrics on the aggregate.",
    "flow": {
      "title": "Following one slow request across services",
      "steps": [
        {
          "t": "Checkout p95 is 4.5 seconds",
          "d": "The end-to-end latency breaches the 1-second SLO for the checkout path.",
          "k": "bad"
        },
        {
          "t": "Per-service logs look normal",
          "d": "Each service reports under 300 ms, so no single log line explains the delay.",
          "k": "check"
        },
        {
          "t": "Find a slow trace by tail sampling",
          "d": "Tail-based sampling keeps the slow traces that head sampling would have dropped.",
          "k": "cmd"
        },
        {
          "t": "Read the span timeline",
          "d": "The critical path shows a serial call to a fraud service that waits 3.9 seconds.",
          "k": "check"
        },
        {
          "t": "Fix the queue on the fraud path",
          "d": "Add capacity or make the call asynchronous so checkout no longer waits on it.",
          "k": "cmd"
        },
        {
          "t": "Checkout p95 under one second",
          "d": "The trace timeline confirms the critical path shortened and the SLO is met again.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S16",
    "cat": "sre",
    "difficulty": "hard",
    "company": "General",
    "title": "Investing in safer change instead of more on-call",
    "scenario": "A post-incident review of the last two quarters found that about 70 percent of customer-impacting incidents started within an hour of a change: a deploy, a configuration push or a feature flag flip. The on-call team is stretched and leadership is considering funding a larger rotation, a freeze on all changes until the end of the year, or longer postmortem documents. A reliability engineer proposes a different investment. The organisation runs about 400 services and pushes configuration several times a day.",
    "question": "Which investment most directly reduces the number of change-driven incidents?",
    "options": [
      "Hire a larger on-call rotation so that incidents following changes are detected and resolved faster, reducing the customer impact of each one. Give each new engineer a two-week pager rotation and add a secondary on-call after 10 minutes without an acknowledgement.",
      "Freeze all production changes for the rest of the year, since eliminating changes eliminates the change-driven incidents that make up most of the outages.",
      "Make changes safe: staged rollouts with automated analysis, validation of configuration before it is applied, feature flags with a kill switch, and fast automated rollback, with configuration managed as code.",
      "Write longer postmortem documents for each change-driven incident, so that reviewers can catch the same class of mistake during future change reviews. Circulate each postmortem to every team lead and require a signed acknowledgement, so the lesson is remembered in the next design review."
    ],
    "answer": 2,
    "why": [
      "Wrong: faster response reduces impact per incident but leaves the frequency unchanged; the misconception is that response capacity addresses the cause of change incidents.",
      "Wrong: a permanent freeze stops delivery and only defers risk, and the misconception is that changes are the problem rather than unsafe changes.",
      "Correct: making change safe reduces both the chance that a bad change reaches users and the time it stays in production, which directly lowers the number of change-driven incidents.",
      "Wrong: documents are useful for learning but do not stop the next change from failing; the misconception is that more writing prevents recurrence."
    ],
    "commands": [
      "sum by (change_type) (increase(incidents_total{trigger='change'}[90d]))",
      "kubectl -n payments rollout undo deployment/payments-api",
      "curl -s -X POST https://flags.internal/api/v1/flags/checkout_v2/disable",
      "git -C config-repo log --oneline -n 20 -- services/checkout/"
    ],
    "tags": [
      "change-management",
      "progressive-delivery",
      "feature-flags",
      "rollback",
      "reliability"
    ],
    "explanation": "Most production incidents in mature systems are caused by changes, because changes are the moments when the system's behaviour is most likely to shift. The lever that reduces change-driven incidents is making each change safer to apply and quicker to reverse. A good change system limits exposure through staged rollout, verifies the change against objective metrics, and gives an immediate way back through a flag or rollback.\n\nWorked example: a configuration push that changes a timeout from 2 seconds to 200 milliseconds would be caught by schema validation for the unit, by a canary that compares error ratio against baseline, and by a kill switch that restores the previous value in seconds. Without these controls the same push reaches all 400 services and causes an outage that takes an hour to unwind. The investment therefore targets the path from change to user, not the response after it.\n\nHow to apply it: treat configuration as code with review and tests; validate schemas and value ranges before rollout; roll configuration and code out through canaries with automated analysis; put a feature flag around risky behaviour with a documented kill switch; automate rollback on regression; track the change failure rate as a metric and use it to decide where to invest.\n\nPitfalls: an on-call team that is bigger but faces the same change process only handles the same incidents more quickly. A total freeze loses the ability to fix problems and accumulates risk in a large batch. Postmortems are essential for learning, but their value depends on changes to the system that they trigger.",
    "flow": {
      "title": "Making change the safer path",
      "steps": [
        {
          "t": "70 percent of incidents follow change",
          "d": "Most customer impact starts within an hour of a deploy, config push or flag flip.",
          "k": "bad"
        },
        {
          "t": "Classify change failure modes",
          "d": "Group the incidents by how the change was applied and how long it took to revert.",
          "k": "check"
        },
        {
          "t": "Validate config before rollout",
          "d": "Schema and range checks block bad values from ever reaching a service.",
          "k": "cmd"
        },
        {
          "t": "Canary with automated analysis",
          "d": "A small percentage receives the change and metrics are compared against baseline.",
          "k": "cmd"
        },
        {
          "t": "Auto rollback or kill switch",
          "d": "A regression triggers rollback or a flag disables the change in seconds.",
          "k": "cmd"
        },
        {
          "t": "Change failure rate falls",
          "d": "Fewer changes reach users broken, and the change-driven incident share drops.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S17",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Launch request against an exhausted error budget",
    "scenario": "The payments API has a 99.9 percent availability SLO over the quarter. A bad migration in week 6 consumed the entire quarterly error budget, and the SLO is now breached on the dashboard. The product team has a major launch scheduled for next week that depends on a new payment method. A director asks the SRE lead to approve the launch and suggests quietly lowering the SLO to 99.5 percent for the rest of the quarter so the numbers look better. The error budget policy document says feature launches pause when the budget is exhausted.",
    "question": "What is the correct response under the error budget policy?",
    "options": [
      "Quietly lower the SLO from 99.9 to 99.5 percent so that the budget is no longer exhausted and the launch can proceed without a visible policy exception.",
      "Ship the launch anyway, since the error budget is only a dashboard number and the SRE team has no authority over product release decisions.",
      "Enforce the error budget policy by pausing feature launches and focusing on reliability work until the budget recovers, treating the budget as a negotiated tool that balances velocity and reliability.",
      "Escalate to the CTO to remove the SRE veto on launches, since budget exhaustion is a team-level metric that should not block a company-level commitment."
    ],
    "answer": 2,
    "why": [
      "Wrong: changing the target to hide a breach defeats the purpose of the SLO and is a form of gaming; the misconception is that the SLO is a number to be managed rather than a commitment.",
      "Wrong: ignoring the budget removes its function; the misconception is that the budget has no weight without an enforcer.",
      "Correct: the policy was agreed in advance, and the budget exists to balance velocity and reliability, so pausing launches and investing in reliability is the sanctioned response until the budget recovers.",
      "Wrong: escalation bypasses the agreed process rather than applying it, and the misconception is that the error budget is a team metric with no organisational standing."
    ],
    "commands": [
      "1 - ((1 - sum(increase(http_requests_total{code!~'5..', service='payments'}[90d])) / sum(increase(http_requests_total{service='payments'}[90d]))) / 0.001)",
      "(sum(rate(http_requests_total{code=~'5..', service='payments'}[1h])) / sum(rate(http_requests_total{service='payments'}[1h]))) / 0.001",
      "curl -s http://slo-service/api/v1/slo/payments-availability | jq '.error_budget_remaining'",
      "grep -n 'launch' docs/error-budget-policy.md"
    ],
    "tags": [
      "error-budget",
      "slo",
      "release-policy",
      "velocity",
      "reliability"
    ],
    "explanation": "An SLO defines the reliability that users are promised, and the error budget is the allowed shortfall: 0.1 percent of requests over the quarter for a 99.9 percent target. Spending the budget on incidents means the service has been less reliable than promised, and an error budget policy defines what happens next. Policies typically pause risky launches and move capacity to reliability work until the budget recovers. The policy works because it was agreed in advance by product and engineering.\n\nWorked example: measure over a rolling 90-day window, which is the quarter in this example and matches the [90d] queries in the commands. With roughly 1 billion requests in those 90 days, the budget is about 1 million failed requests. A week-6 migration that produced several hundred thousand failures and then more during recovery can consume the rest. The remaining fraction, 1 minus the consumed fraction (consumed = failed ratio divided by 0.001), is then zero or below; a consumed fraction of 1.2 gives a remaining fraction of -0.2. The policy then says a major launch waits until the remaining fraction is positive again, or until the agreed exception process grants a time-limited exception with a stated risk and remediation plan. A recent burn rate of zero does not reopen launches on its own: with a consumed fraction of 1.2 and a burn rate of 0, the remaining fraction is still -0.2, so launches stay paused.\n\nHow to apply it: publish the policy and the calculation; show budget remaining on a dashboard shared with product; hold a review when the budget is low; use the budget to prioritise reliability work and to decide whether to ship. Any change to the SLO should be made transparently and for a durable reason, reviewed through the same governance, not in the middle of a breach.\n\nPitfalls: lowering an SLO to avoid a breach removes the signal and damages trust. Ignoring the budget makes it decorative. Blaming SRE for the outcome misses that the budget reflects product reliability. Use the budget as a shared negotiated tool.",
    "flow": {
      "title": "Applying the error budget policy",
      "steps": [
        {
          "t": "Quarterly budget exhausted",
          "d": "The week-6 migration consumed the full 0.1 percent error budget for the quarter.",
          "k": "bad"
        },
        {
          "t": "Compute budget remaining",
          "d": "The remaining fraction (1 minus consumed) is zero or negative, confirming the SLO is breached.",
          "k": "check"
        },
        {
          "t": "Reject quiet SLO change",
          "d": "Lowering the target mid-breach would hide the breach and is not an acceptable response.",
          "k": "check"
        },
        {
          "t": "Pause the launch under policy",
          "d": "Under the agreed policy, feature launches stop until the budget is back within limits.",
          "k": "cmd"
        },
        {
          "t": "Prioritise reliability work",
          "d": "Engineering capacity moves to fixing the causes of the burn and hardening the migration path.",
          "k": "cmd"
        },
        {
          "t": "Budget recovers, launch resumes",
          "d": "Once the remaining fraction is positive again, or an exception is approved, the launch proceeds with its risk accepted.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S18",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "RPO and RTO for a backup that was never restored",
    "scenario": "A business team requires an RPO of 5 minutes and an RTO of 30 minutes for the orders PostgreSQL database. The current setup takes a full backup every night at 02:00 to object storage, and the team says the database is therefore protected. The backup job has run successfully for two years, but nobody has ever restored one to a fresh instance. A simulated data-centre loss during the audit is the first time anyone tries a restore, and the restore takes 6 hours to finish.",
    "question": "What is the most accurate analysis of this recovery posture?",
    "options": [
      "RPO is the maximum tolerable data loss measured back in time, so nightly backups allow up to 24 hours of loss and need point-in-time recovery or continuous archiving; RTO is the time to restore service, and an untested backup is not proven.",
      "RPO is the time it takes to restore the database, so a 30-minute restore satisfies the 5-minute requirement; the nightly backup is adequate once the restore time is known.",
      "Multi-AZ deployment replaces the need for backups, because the synchronous standby holds all the data and can take over, so the nightly job is redundant and can be removed, and the standby replication lag is not monitored because the failover logic handles every type of data loss automatically.",
      "A nightly backup is a complete disaster-recovery plan once it exists, because restore procedures are the same as backup procedures and the job has never failed. Schedule the nightly job for 01:00 and verify each backup by comparing its file size with the previous night."
    ],
    "answer": 0,
    "why": [
      "Correct: RPO is a bound on data loss, and a nightly backup can lose up to 24 hours, which fails 5 minutes; RTO is the restore time and a 6 hour untested restore fails 30 minutes, so the posture needs continuous archiving and rehearsed restores.",
      "Wrong: RPO is the data-loss bound, not the restore duration; the misconception is that RPO and RTO mean the same thing.",
      "Wrong: a standby protects against instance failure but not against logical corruption or a failed deletion that replicates, so it does not replace backups; the misconception is that multi-AZ equals backup.",
      "Wrong: a backup that has never been restored has unknown validity; the misconception is that a job that succeeds means the data can be recovered."
    ],
    "commands": [
      "SELECT pg_current_wal_lsn(), now();",
      "pg_basebackup -h orders-db -D /tmp/restore-test -X stream -P",
      "pgbackrest --stanza=orders restore --target-action=promote --type=time --target='2024-05-01 10:00:00+00'",
      "pgbackrest info --stanza=orders"
    ],
    "tags": [
      "disaster-recovery",
      "rpo",
      "rto",
      "backups",
      "postgresql"
    ],
    "explanation": "Recovery objectives describe two different things. The recovery point objective (RPO) is the maximum amount of data the business can afford to lose, measured as the time between the last recoverable state and the failure. The recovery time objective (RTO) is the maximum time the service can be down while recovering. A nightly full backup gives a worst case RPO of nearly 24 hours, because a failure just before the next backup loses the whole day's writes. Its RTO is the time to fetch and restore the backup, which here is 6 hours.\n\nWorked example: with WAL archiving every few minutes, a failure at 10:04 can be recovered to 10:00 or to the most recent archived segment, giving an RPO of a few minutes. Point-in-time recovery restores a base backup and replays the archived logs up to the target time. Physical or streaming replication to a standby can lower RPO further but does not protect against logical errors that replicate. The restore must be rehearsed: the 6 hour measured duration tells you whether the 30-minute RTO is achievable and what needs to change, such as faster storage, parallel restore or a warm standby.\n\nHow to apply it: set RPO and RTO per service with the business; implement continuous archiving or replication to meet the RPO; schedule regular restore drills into a clean environment and measure the time; automate the restore and document it; check the backup catalogue regularly.\n\nPitfalls: multi-AZ replication does not protect against a bad delete that replicates within seconds. Backups that never restore may be corrupt or incomplete. Time spent restoring is RTO, not RPO. Always verify the backup by restoring it.",
    "flow": {
      "title": "Checking RPO and RTO against reality",
      "steps": [
        {
          "t": "Requirement: RPO 5m, RTO 30m",
          "d": "The business sets the maximum data loss and maximum outage for orders.",
          "k": "check"
        },
        {
          "t": "Nightly full backup at 02:00",
          "d": "The only protection is one backup per day, so data loss can approach 24 hours.",
          "k": "bad"
        },
        {
          "t": "Restore never tested before audit",
          "d": "The first restore attempt happens during the audit and nobody knows whether the backup is usable.",
          "k": "bad"
        },
        {
          "t": "Measured restore takes six hours",
          "d": "The restore time far exceeds the 30-minute RTO, so the posture fails the requirement.",
          "k": "check"
        },
        {
          "t": "Add WAL archiving and PITR",
          "d": "Continuous archiving lets recovery reach a point a few minutes before failure.",
          "k": "cmd"
        },
        {
          "t": "Rehearsed restore meets objectives",
          "d": "Regular drills confirm restore time within 30 minutes and RPO within 5 minutes.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S19",
    "cat": "sre",
    "difficulty": "hard",
    "company": "General",
    "title": "Reducing toil in an SRE team",
    "scenario": "A 12-person SRE team logs its time for a quarter and finds that about 70 percent goes to manual repetitive tickets: restarting stuck batch jobs, rotating expired certificates by hand, and granting access through a chat-based checklist. The work scales linearly with the number of services, and each new service adds about two tickets a week. Engineers say they have no time for the automation projects that would remove the tickets, and leadership proposes hiring four more operators to absorb the load.",
    "question": "How should the team classify and address this work to stop it growing?",
    "options": [
      "Treat all operational work as toil and document every ticket type as a runbook, since writing runbooks converts the repetitive work into knowledge work that no longer counts against the team. The runbook is then kept current by the team on a monthly schedule.",
      "Hire four more operators so that the 70 percent of time spent on tickets is shared across more people, which keeps engineers free for the automation projects, and add the new operators to the same on-call rotation with a shared runbook, so the ticket queue shrinks within one quarter.",
      "Classify only the night-time on-call work as toil; daytime ticket work is engineering time that should be counted as productive and needs no automation. Record it in the toil report under a separate on-call category so the figure is excluded from the toil total.",
      "Toil is manual, repetitive, automatable work with no enduring value that grows linearly with service count; cap it at about 50 percent of time and spend the rest on engineering that automates or eliminates it."
    ],
    "answer": 3,
    "why": [
      "Wrong: runbooks help responders but the work remains manual and repetitive, so it is still toil; the misconception is that documentation removes toil.",
      "Wrong: adding operators scales the toil rather than removing it, and the team still never has time to automate; the misconception is that headcount solves linear work.",
      "Wrong: repetitive manual work is toil regardless of when it happens, and calling it engineering hides the cost; the misconception is that toil is defined by the time of day.",
      "Correct: the definition is manual, repetitive, automatable, tactical and linear with growth. The guidance is to keep toil under roughly half of a team's time and invest the rest in automation that removes it."
    ],
    "commands": [
      "jq '[.tickets[] | select(.type==\"manual\")] | length' toil-report.json",
      "kubectl -n batch get jobs --field-selector status.successful=0 -o name",
      "kubectl get certificates -A -o custom-columns=NAME:.metadata.name,EXPIRY:.status.notAfter",
      "curl -s http://ticketing/api/v1/reports/toil?quarter=Q2 | jq '.percent_toil'"
    ],
    "tags": [
      "toil",
      "sre-practice",
      "automation",
      "team-health",
      "operations"
    ],
    "explanation": "Toil is a specific term in SRE practice. It is operational work that is manual, repetitive, automatable, tactical, without an enduring value, and that grows linearly with the size of the service. Not every operational task is toil: designing a system, writing a new automation or investigating a novel incident is engineering work. The distinction matters because toil consumes capacity without producing improvements, and it compounds as services are added.\n\nWorked example: a team that spends 70 percent of its time on tickets has no slack for automation, so the toil never shrinks. Each new service adds about two tickets a week, so growth of the platform directly increases the load. Hiring four operators adds headcount but keeps the same ratio, and the tickets continue to grow. Automating certificate rotation and batch job restarts removes a whole category of tickets permanently, which is an engineering outcome that reduces toil for every future service.\n\nHow to apply it: log time by category for a quarter; measure the percentage of time spent on toil; set a target to keep toil under about half of the team's time; reserve engineering capacity each sprint for automation that removes the top toil categories; track the trend. Use the toil report to justify automation work to leadership.\n\nPitfalls: documenting a manual step does not stop it being toil. Hiring to absorb toil is a linear solution to a linear problem. Excluding daytime work from the measure hides real cost. Automation must be maintained, so count its upkeep as engineering rather than toil.",
    "flow": {
      "title": "Measuring and cutting toil",
      "steps": [
        {
          "t": "Team spends 70 percent on tickets",
          "d": "Logged time shows most capacity goes to manual, repetitive work with no lasting value.",
          "k": "bad"
        },
        {
          "t": "Classify tickets against toil definition",
          "d": "Tag each ticket type as manual, repetitive, automatable and linear with service count.",
          "k": "check"
        },
        {
          "t": "Rank toil categories by time",
          "d": "Certificate rotation, batch restarts and access grants are the largest categories.",
          "k": "check"
        },
        {
          "t": "Reserve engineering time to automate",
          "d": "Cap toil near half of capacity and allocate the rest to automation projects each sprint.",
          "k": "cmd"
        },
        {
          "t": "Automate the top categories",
          "d": "Automated certificate rotation and self-healing batch jobs remove whole ticket classes.",
          "k": "cmd"
        },
        {
          "t": "Toil share falls below half",
          "d": "Ticket volume per service drops and the team regains time for reliability engineering.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S20",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Service collapses again right after recovery",
    "scenario": "An outage began when a cache node failed and the origin was overloaded for 12 minutes. The cache node was replaced and the trigger is gone, but as traffic returns the service falls over again within 90 seconds, with error rates back at 60 percent. Clients retry each failed request up to 5 times with no backoff, the queue of pending work in the workers has grown to 400,000 items, and the cache hit ratio is near 0 because the new node is empty. The team has restarted the service twice with the same result.",
    "question": "What best explains the repeated collapse, and what is the right way to recover?",
    "options": [
      "The original trigger still exists somewhere in the system, so the outage continues until the triggering bug is found and patched; the only recovery is to keep investigating the first failure. Schedule the root-cause hunt for the next sprint and roll back the most recent config change only if the trigger reappears.",
      "A feedback loop such as retry storms, a cold cache and a large backlog keeps the system overloaded after the trigger is gone; recover by shedding or limiting load, disabling or backing off retries, ramping traffic gradually and warming the cache.",
      "A restart of every instance clears the state permanently, so the service stays healthy once it is restarted from a clean slate; repeated restarts should be used until the errors stop.",
      "The clients are malicious and sending abusive traffic, so the fix is an IP block list and rate limits on all external clients, since the origin cannot tell real users from attackers."
    ],
    "answer": 1,
    "why": [
      "Wrong: the trigger is gone, and continuing to look for it is the wrong response to a self-sustaining overload; the misconception is that a metastable failure always needs its original cause present.",
      "Correct: metastable failures persist because a feedback loop keeps demand above capacity, and the remedy is to break the loop by shedding load, removing amplification such as retries, warming caches and ramping traffic back up.",
      "Wrong: restarts reset state but not the backlog or the retry pressure, so the collapse recurs as traffic returns; the misconception is that restarts are a recovery.",
      "Wrong: the traffic is caused by well-behaved retries rather than abuse, and blocking clients would block real users; the misconception is that surge always means attack."
    ],
    "commands": [
      "sum(rate(http_requests_total{code=~'5..'}[1m])) / sum(rate(http_requests_total[1m]))",
      "sum(rate(http_client_retries_total[1m])) by (client)",
      "sum(cache_hits_total) / (sum(cache_hits_total) + sum(cache_misses_total))",
      "kubectl -n worker get deploy order-worker -o jsonpath='{.spec.replicas}'"
    ],
    "tags": [
      "metastable-failure",
      "retry-storm",
      "load-shedding",
      "cache-warming",
      "recovery"
    ],
    "explanation": "A metastable failure is an outage that persists after its original trigger has been removed. It needs a sustaining feedback loop: a mechanism in which the system's response to overload increases the load that caused the overload. Retry storms are the classic example, because clients resend failed requests and multiply demand. Cold caches, backlogs that must be drained before new work is handled, and connection pools that must refill also keep the system in the overloaded state even when the original problem is fixed.\n\nWorked example: the origin's capacity might handle normal traffic, but after the cache node failed, each request missed and the origin ran hot. Clients retrying five times without backoff amplified demand six-fold, and the backlog of 400,000 items kept the workers busy. When the cache node returned empty, the hit ratio stayed at zero, so the origin kept receiving every request. Restarting the service only clears in-process state; the backlog and the retry pressure remain, and the loop re-forms in about 90 seconds.\n\nHow to apply it: first break the loop. Shed or reject low-priority traffic at the edge, disable or cap client retries and add exponential backoff with jitter, and pause or drain the backlog. Then restore capacity gradually: warm the cache with the hottest keys, ramp traffic in steps while watching the error ratio, and scale the workers before readmitting full load.\n\nPitfalls: adding capacity into a retry storm can make it worse if clients keep retrying. Restarting does not drain queues. Blocking clients blocks real users. Design for metastability with admission control, bounded queues and backoff, and rehearse recovery with load tests.",
    "flow": {
      "title": "Breaking a metastable retry loop",
      "steps": [
        {
          "t": "Cache node fails, origin overloads",
          "d": "The original trigger causes a 12-minute overload on the origin.",
          "k": "bad"
        },
        {
          "t": "Trigger removed, collapse recurs",
          "d": "After replacement the service falls over again within 90 seconds with 60 percent errors.",
          "k": "bad"
        },
        {
          "t": "Retries and backlog sustain load",
          "d": "Five unbackoff retries and 400,000 queued items keep demand above capacity.",
          "k": "check"
        },
        {
          "t": "Shed load and cap retries",
          "d": "Reject low-priority traffic at the edge and disable client retries until the loop breaks.",
          "k": "cmd"
        },
        {
          "t": "Warm cache and ramp traffic",
          "d": "Load the hottest keys into the new cache and admit traffic in steps while watching errors.",
          "k": "cmd"
        },
        {
          "t": "Service stable at full load",
          "d": "Hit ratio recovers, the backlog drains and the error ratio returns to baseline.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "S21",
    "cat": "sre",
    "difficulty": "hard",
    "company": "General",
    "title": "Serial dependencies and an end-to-end availability SLO",
    "scenario": "A device-telemetry ingestion API handles each request by calling three hard serial dependencies in order: an auth gateway, a device-config service and a storage tier. Each dependency has measured 99.9 percent success over the last 90 days, and a request fails if any one of the three fails. The product lead wants a 99.9 percent SLO for the whole ingestion path and asks the SRE team to confirm it can be met by holding each dependency to its own 99.9 percent target. Assume that the three dependency outcomes are independent for a given request, and that the API code itself almost never fails. The API has no retries and no fallback path for any of the three calls.",
    "question": "What is the best reasoning about whether the 99.9 percent path SLO is achievable?",
    "options": [
      "Each dependency at 99.9 percent gives about 99.9 percent end to end, because the three failures are rare and seldom coincide, so the path SLO can copy the per-dependency target without any extra margin at all.",
      "Availability multiplies along a hard chain: 0.999 x 0.999 x 0.999 is about 0.997, or 99.70 percent end to end, so a 99.9 percent path needs each dependency near 99.967 percent.",
      "The path is only as available as its single most reliable dependency, because a healthy link keeps requests moving past the weaker ones, so the 99.9 percent path SLO holds as stated for the whole ingestion flow.",
      "Replicas inside each tier decide the chain's availability rather than the order of calls, so adding a third replica to each tier lifts the path to 99.9 percent with no change to the chain itself."
    ],
    "answer": 1,
    "why": [
      "Wrong: a rare failure in one hop still fails the request on a hard chain, so the misconception is that independent low failure rates leave the end-to-end target unchanged.",
      "Correct: with three hard serial hops the success probabilities multiply, and 0.999 cubed is about 0.99700, so the path reaches only 99.70 percent; for 99.9 end to end each hop needs the cube root of 0.999, about 99.967 percent.",
      "Wrong: the path is capped by its weakest hop, not its strongest, so the misconception is that one reliable hop can carry the others through a serial chain.",
      "Wrong: replicas raise one tier's own availability but cannot remove the hard dependency on the next call, so the misconception is that internal redundancy makes the chain independent of its order."
    ],
    "explanation": "Availability is the fraction of requests that succeed. For a request that must pass through several hard dependencies, the request succeeds only when every hop succeeds, so the success probabilities multiply. If each hop is independent with success probability p, the chain succeeds with probability p to the power n. Three hops at 0.999 give 0.999 x 0.999 x 0.999 = 0.997003, about 99.70 percent. The path therefore carries about 0.3 percent failure, three times the 0.1 percent budget of any single hop, and a flat 99.9 percent path SLO cannot be met by three components that each sit exactly at 99.9 percent. This arithmetic assumes that the three dependency outcomes are independent for a given request and that the API's own failures are negligible. Measured availability above the product can come from correlated failures, where hops fail at the same moments: perfectly coincident failures on a hard chain of 99.9 percent hops would give 99.9 percent. It can also come from measuring different populations or time windows for each hop. It does not by itself prove that a fallback exists, and it does not prove that the dependencies are non-serial.\n\nThe reverse calculation is what a designer needs. To reach 0.999 end to end across three hops, each hop needs p with p cubed equal to 0.999. The cube root of 0.999 is about 0.999667, so each dependency must reach about 99.967 percent, which leaves about 0.033 percent failure per hop. Improving only one hop does not fix the path: 0.999 x 0.999 x 0.999667 is about 99.7669 percent, still well below 99.9. All three hops must reach about 99.9667 percent, or the hops must be allocated so that their product reaches 0.999. Replication does not change the chain arithmetic. Parallel replicas inside one tier raise that tier's own availability, using 1 - (1 - a)^n for n independent replicas, but the chain still multiplies across tiers, because a request still needs one healthy replica of every tier.\n\nHow to confirm: measure success for each dependency and for the whole path over the same window, from the same request IDs, rather than trusting a per-service dashboard. If the end-to-end ratio is close to the product of the per-hop ratios, the chain behaves as serial arithmetic predicts. If measured path availability materially exceeds the product, check cross-dependency failure correlation, measurement populations and windows, and possible retries or fallbacks; this difference alone does not establish that the dependencies are not hard serial dependencies.\n\nHow to fix: choose one of three levers and state it in the SLO document. Set the path SLO to 99.7 percent if the product accepts that. Improve all three hops to about 99.967 percent, or give another allocation whose product reaches 0.999, for example two hops at 99.99 percent and one at 99.95 percent, which multiply to about 99.93 percent. Or remove a hop, or add a cache, retry or fallback that makes one hop less than fully hard, and then re-measure the dependency as it actually behaves. Prevention: keep a dependency budget table next to every path SLO, so the arithmetic is visible when a new hop is added.",
    "commands": [
      "python3 -c 'print(0.999**3, 0.999**(1/3), 0.999*0.999*0.999667)'",
      "promtool query instant http://prometheus.internal:9090 'sum(rate(ingest_dependency_errors_total[30d])) by (dependency)'",
      "kubectl -n ingest logs deploy/ingest-api --since=1h | grep -c 'dependency=auth status=error'",
      "kubectl -n ingest get deploy ingest-api -o wide"
    ],
    "tags": [
      "slo",
      "availability",
      "serial-dependencies",
      "error-budget",
      "math"
    ],
    "flow": {
      "title": "Serial hops multiply, not add",
      "steps": [
        {"t": "Path SLO set to 99.9 percent", "d": "The product asks for 99.9 percent end to end across the ingestion path.", "k": "check"},
        {"t": "Each hop measured at 99.9 percent", "d": "Auth, config and storage each show 99.9 percent over 90 days.", "k": "check"},
        {"t": "Assume the chain keeps 99.9", "d": "Teams copy the per-hop target onto the whole path with no arithmetic.", "k": "bad"},
        {"t": "Multiply: 0.999 cubed is about 99.70", "d": "A request needs all three hops, so their success probabilities multiply.", "k": "cmd"},
        {"t": "Pick a lever and budget the hops", "d": "Lower the path SLO, harden all three hops to about 99.967 percent, or give another allocation whose product reaches 0.999.", "k": "cmd"},
        {"t": "Path SLO set from the real product", "d": "The path SLO now matches the arithmetic and the dependency budget table.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "Google SRE - Defining slo: service level objective meaning", "url": "https://sre.google/sre-book/service-level-objectives/"},
      {"title": "Google SRE - Embracing risk and reliability engineering book", "url": "https://sre.google/sre-book/embracing-risk/"}
    ]
  },
  {
    "id": "S22",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Incident command roles during a sev1 mail outage",
    "scenario": "A sev1 at 02:40 has stopped outbound mail for 12 percent of users because a queue-routing change went out in the afternoon. Three engineers begin editing the queue configuration at the same time from separate terminals, and a director asks in a direct message for status. Nobody knows which edits are live, and the on-call manager has not named who is making the mitigation decision. The next shift is due to arrive in 40 minutes.",
    "question": "Which incident-command structure best restores control of this sev1?",
    "options": [
      "Let each senior engineer apply the fix they believe in as soon as it is ready, since speed matters most in a sev1, and reconcile the order of the edits in the postmortem once mail is flowing again.",
      "Keep the status in each engineer's own notes and answer the director in direct messages one by one, since a shared channel slows responders and the most senior person can decide the next step alone.",
      "Pause all changes until the postmortem is written so the root cause can be documented cleanly, and let the on-call manager announce recovery once the queue has drained by itself.",
      "Name one incident commander who owns the overall state and the mitigation call, give one operator the only hands on the queue config, assign a planning lead to log every change and handoff, and post updates to one channel on a fixed cadence."
    ],
    "answer": 3,
    "why": [
      "Wrong: uncoordinated changes made with good intent can make an incident worse, so the misconception is that the speed of individual action beats a single owner of the state.",
      "Wrong: private status keeps the incident picture away from the people who need it, so the misconception is that a senior engineer can hold the whole state alone without a shared log.",
      "Wrong: pausing all work leaves the outage running and the state undocumented, so the misconception is that the postmortem, not the live incident, should drive the response.",
      "Correct: the commander holds the high-level state and the mitigation decision, one operator avoids conflicting edits, the planning lead logs changes and handoffs so they can be reverted, and one channel on a fixed cadence keeps interested parties informed."
    ],
    "explanation": "A sev1 is a coordination problem before it is a technical one. Responders can only change a system safely when they share one picture of what has changed, who is acting and who decides. The incident command structure exists to create that picture. The incident commander holds the high-level state of the incident and makes the mitigation call. Operations work, meaning the hands-on changes to a system, is kept separate from planning, which covers filing bugs, arranging handoffs and recording how the system has diverged from normal so it can be reverted afterwards.\n\nIn this scenario three engineers edit the same queue configuration from separate terminals. Each edit may be sensible on its own, but together they leave the live state unknown, and the director's status question cannot be answered from any single place. Uncoordinated changes made with good intent are a well-known way to make an incident worse, because nobody can tell which change caused which effect. The first move is to stop the parallel edits and name one owner for the state and one operator for the edits.\n\nHow to confirm the current state before any change: read the live config, the rollout history and the recent events, and compare them with the change log. Those reads tell the commander what is live, what was changed and what the queue is doing now. Only then does the commander choose a mitigation, and one operator applies it.\n\nCommunication should run through one recognised channel that acts as the communications log, with updates at a fixed cadence, for example every 15 minutes, even when the update is that nothing has changed. Interested parties then know where to look and do not interrupt responders privately. A planning lead keeps the timeline and the reversal list, so the postmortem and any rollback work from an accurate record.\n\nHow to hand over: at shift change the incoming team takes over the commander role explicitly, reads the log, and only then starts changing anything. The incident closes only after mail is flowing and the postmortem has started. Prevention: rehearse these roles in game days, and keep the commander rota and change-freeze rules in the runbook so that a second sev1 does not start in the same confusion.",
    "commands": [
      "kubectl -n mail get configmap queue-routing -o yaml",
      "kubectl -n mail rollout history deploy/queue-router",
      "kubectl -n mail get events --sort-by=.lastTimestamp | tail -n 20",
      "kubectl -n mail rollout status deploy/queue-router --timeout=120s"
    ],
    "tags": [
      "incident-command",
      "sev1",
      "communication",
      "roles",
      "coordination"
    ],
    "flow": {
      "title": "Sev1 coordination restored",
      "steps": [
        {"t": "Mail down for 12 percent of users", "d": "A queue-routing change from the afternoon stops delivery for 12 percent of users at 02:40.", "k": "bad"},
        {"t": "Three engineers edit queue config", "d": "Separate terminals push overlapping edits to the same live configuration.", "k": "bad"},
        {"t": "Nobody knows which edits are live", "d": "The director's status question has no single answer, because no change log exists.", "k": "check"},
        {"t": "Name one commander and one operator", "d": "The commander owns the state and the mitigation call; one operator makes the edits.", "k": "cmd"},
        {"t": "Read live config, history and events", "d": "Compare the live state with the change log before any new edit is made.", "k": "cmd"},
        {"t": "One channel, fixed update cadence", "d": "Status posts at a set interval keep interested parties informed without interrupting responders.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "Google SRE - Incident Management: Key to Restore Operations", "url": "https://sre.google/sre-book/managing-incidents/"}
    ]
  },
  {
    "id": "S23",
    "cat": "sre",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Game-day experiment with blast radius and abort rule",
    "scenario": "A device-config service runs in three zones behind a load balancer, and the team wants to learn whether devices still receive config when one zone's config pods are killed. The steady-state outcome measure is the share of device check-ins that receive a valid config within 15 minutes, which has held at 99.95 percent for four weeks. Because that window lags new harm, the team also tracks check-in failure rate, config queue age and healthy capacity in each zone, and it has agreed an impact budget for affected devices. The plan is a game day on a Tuesday morning with the on-call lead present, and leadership wants no customer-visible loss beyond a short blip.",
    "question": "Which experiment design best tests the hypothesis while keeping the blast radius small?",
    "options": [
      "Keep the 15-minute delivery ratio as the outcome measure, add fast guardrails on check-in failures, queue age and zone capacity, cap the run at 30 minutes, kill an exact 10 percent cohort in one zone, and stop on any guardrail breach.",
      "Kill every config pod in all three zones at once, because a total outage is the only way to prove devices fall back to cached config, and watch the dashboards for the whole window.",
      "Run it only in staging, since production behaviour is unknown, and declare the production result safe when staging shows no failed check-ins over the same window.",
      "Inject the fault with no abort rule and let the test run for the full two hours, because stopping early biases the data and an abort threshold would hide the failure mode the team is trying to learn about from this exercise, before anyone draws a conclusion from it."
    ],
    "answer": 0,
    "why": [
      "Correct: it states an outcome measure, a falsifiable hypothesis, an exact cohort of 10 percent of pods in one zone with the other zones as control, fast guardrails, a time cap and an impact budget, which limit and monitor the risk rather than guaranteeing a bound.",
      "Wrong: killing every config pod removes the control and makes the blast radius unbounded, so the misconception is that more failure always gives more learning.",
      "Wrong: staging does not reproduce production traffic and device mix, so a clean staging run proves little, and the misconception is that a non-representative environment is safe to call production-ready.",
      "Wrong: an experiment with no abort rule can run past the point of customer harm, so the misconception is that stopping early invalidates the result rather than limiting and monitoring the fallout."
    ],
    "explanation": "A game day is an experiment, not a stunt. Its purpose is to test a hypothesis about how the system behaves under a specific fault, and the design decides whether the answer is trustworthy and whether the run is safe. Start with a measurable steady state, a number that shows the system behaving normally. Here it is the share of device check-ins that receive a valid config within 15 minutes, which has held at 99.95 percent for four weeks. The hypothesis is that the ratio stays above 99.9 percent when one zone's config pods are killed. If it does not hold, the difference between control and experiment is what you learn from.\n\nThe control group matters. The two zones that keep their pods are the control, and the zone with killed pods is the experiment, so both are compared under the same traffic and time. Without a control, a dip that coincides with a traffic change would look like a fault effect.\n\nBlast radius is the second design decision. Killing every config pod in every zone removes the control entirely and makes the fallout unbounded, which is an outage, not an experiment. The population is 30 config pods in zone A. The cohort is exactly 3 of them, 10 percent, selected by a label selector set before the run, so the deletion is precisely 10 percent of pods. This is a deliberate fraction of capacity, not a guarantee of limited harm: the remaining pods and the other zones absorb the load, and the impact is monitored with the guardrails below. Expansion should come step by step, and only after a clean result.\n\nAbort criteria must be written before the start, and they must react faster than the outcome measure. The 15-minute delivery ratio matures slowly and so lags new harm, which is why the design adds fast guardrails, each evaluated over a 1 to 2 minute window: the check-in failure rate, the config queue age, and the healthy config pods left in zone A. The thresholds for these guardrails are team choices tied to the agreed impact budget, not values taken from a published standard. The run has a maximum duration of 30 minutes and stops at that point regardless of the results. Any guardrail breach stops the injection, and the Deployment controller recreates the cohort pods, so restoration is controller-managed and the operator confirms the replica count. Before the day, agree the thresholds with the service owner and the on-call lead, watch the guardrails throughout, and rehearse the stop step with induced immediate check-in failures: the guardrails must trip and restoration must complete well before the 15-minute outcome matures.\n\nHow to confirm the result: compare the experimental zone with the control zones over the same window, check that the controller restored the replica count, and check that devices caught up on the config they missed. Prevention: once the first run has been safe, automate the experiment and repeat it on a schedule.",
    "commands": [
      "kubectl -n device-config get pods -l app=config,zone=zone-a -o name | wc -l",
      "kubectl -n device-config label pod config-zone-a-7d9f config-zone-a-2b41 config-zone-a-9c03 chaos-cohort=selected",
      "kubectl -n device-config delete pod -l chaos-cohort=selected --wait=false",
      "promtool query instant http://prometheus.internal:9090 'sum(rate(config_checkins_failed_total[2m])) / sum(rate(config_checkins_total[2m]))'",
      "promtool query instant http://prometheus.internal:9090 'max(config_queue_age_seconds)'",
      "promtool query instant http://prometheus.internal:9090 'min(config_zone_a_healthy_pods)'",
      "promtool query instant http://prometheus.internal:9090 'sum(rate(config_checkins_delivered_total[15m])) / sum(rate(config_checkins_total[15m]))'",
      "kubectl -n device-config rollout status deploy/config-service --timeout=120s"
    ],
    "tags": [
      "chaos",
      "game-day",
      "blast-radius",
      "abort-criteria",
      "experiment"
    ],
    "flow": {
      "title": "Guarded game-day fault with fast abort",
      "steps": [
        {"t": "Steady state: 99.95 percent in 15 min", "d": "Device check-ins receive valid config within 15 minutes at a stable ratio.", "k": "check"},
        {"t": "Hypothesis: ratio stays above 99.9", "d": "Killing config pods in one zone should not pull the ratio below 99.9 percent.", "k": "check"},
        {"t": "Label 3 of 30 zone A pods, delete them", "d": "An exact 10 percent cohort is deleted, and zones B and C remain as control.", "k": "cmd"},
        {"t": "Fast guardrail breached within 2 minutes", "d": "Check-in failure rate, queue age or healthy pods cross a team-set threshold.", "k": "bad"},
        {"t": "Stop injection; controller restores", "d": "Operators stop the run; the controller recreates the cohort and the replica count is verified.", "k": "cmd"},
        {"t": "Ratio back to steady state", "d": "The ratio recovers, and the learning and the abort decision are recorded.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "PRINCIPLES OF CHAOS ENGINEERING - Principles of chaos engineering", "url": "https://principlesofchaos.org/"}
    ]
  },
  {
    "id": "S24",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Walmart-style",
    "title": "Canary with too little evidence to promote",
    "scenario": "A pricing-rules service is canaried to 5 percent of checkout traffic in one region. After 10 minutes the canary has served 1,200 requests with 5 server errors, which is 0.42 percent, while the concurrent control served 22,800 requests with 68 errors, which is 0.30 percent. The team's baseline from last week was 0.10 percent, and the release manager wants to promote because the canary is within 0.2 percentage points of control, proposing to check the interval every few minutes and promote as soon as the gap clears that margin.",
    "question": "What is the best next step for this canary?",
    "options": [
      "Roll back the canary now, because any rise in errors over the week-old baseline is a regression, and a release should never be promoted with a higher error ratio than the previous release had, in any region, at any time of day, whatever the release schedule says.",
      "Promote the release, because the gap is under 0.2 percentage points and the canary stayed quiet for ten minutes, so waiting further only delays the rollout to the other regions.",
      "Keep the canary at 5 percent against the concurrent control until a predefined sample size and endpoint are reached, analysed with a sequentially valid method, and promote only on those criteria with stated rollback and exposure limits.",
      "Compare the canary with the full fleet average over the past day, because a larger denominator reduces noise, and promote if the fleet error ratio stays flat during the same ten minutes of traffic, which is what matters for the decision."
    ],
    "answer": 2,
    "why": [
      "Wrong: a week-old baseline is a before-and-after comparison confounded by traffic differences, so the misconception is that any rise over last week is proof of a regression.",
      "Wrong: a 0.12 point gap over 1,200 requests is within noise, and a gap under an arbitrary margin is not a promotion criterion, so the misconception is that a short quiet window proves safety.",
      "Correct: a concurrent control removes the traffic confound, a predefined sample size and endpoint with a sequentially valid method stops repeated looks from manufacturing a promotion, and rollback and exposure limits are fixed in advance.",
      "Wrong: a fleet-wide average mixes the canary into its own control and dilutes the signal, so the misconception is that a bigger denominator is the same as a concurrent comparison."
    ],
    "explanation": "A canary is a controlled comparison. The subset that runs the new release is compared with a control running the old one, at the same time, under the same traffic mix. That concurrency separates a real signal from normal variation. Comparing today's canary with last week's baseline mixes the release effect with weekday patterns, load and upstream changes, so a difference can appear or vanish for reasons that have nothing to do with the code.\n\nLook at the counts before the rates. The canary served 1,200 requests with 5 errors, a rate of 0.42 percent. The control served 22,800 requests with 68 errors, a rate of 0.30 percent. The gap is 0.12 percentage points. A pooled-null two-proportion approximation, which assumes both groups share one error rate, puts the standard error of that difference at roughly 0.16 percentage points. The gap is less than one such standard error, so it cannot separate a real regression from chance. That figure is only an approximation for a single fixed-sample look. A short quiet window does not prove safety either.\n\nWhat should happen next is a decision rule written before the test. The team fixes the margin, the maximum sample size or evaluation endpoint, the maximum exposure of traffic to the canary, and the rollback criterion. Repeatedly inspecting an ordinary fixed-sample interval every few minutes and promoting when it first clears the margin inflates false promotions, so the check must either run to the predefined endpoint or use a sequentially valid method that accounts for repeated looks. Any increase in canary share is decided in advance, within the exposure limit. The release is promoted only when the predefined criteria are met, and it is rolled back if they show a clear regression.\n\nHow to confirm: compare canary and control in the same time window, look at error counts as well as rates, and check that both groups saw a similar request mix. Prevention: keep the decision criteria in the rollout definition, so every release is judged the same way.",
    "commands": [
      "kubectl -n pricing get deploy -l track=canary -o wide",
      "promtool query instant http://prometheus.internal:9090 'sum by (track) (rate(http_requests_total{code=~\"5..\"}[10m])) / sum by (track) (rate(http_requests_total[10m]))'",
      "kubectl -n pricing rollout status deploy/pricing-rules-canary --timeout=120s",
      "kubectl -n pricing get events --sort-by=.lastTimestamp | tail -n 20"
    ],
    "tags": [
      "canary",
      "statistics",
      "release",
      "promotion",
      "control-group"
    ],
    "flow": {
      "title": "Canary judged against a concurrent control",
      "steps": [
        {"t": "Canary at 5 percent of checkout", "d": "The new pricing rules serve 5 percent of checkout traffic in one region.", "k": "check"},
        {"t": "Canary 0.42 percent, control 0.30", "d": "Ten minutes of counts show a 0.12 point gap on small canary volume.", "k": "check"},
        {"t": "Compare with last week's 0.10 percent", "d": "A before-and-after baseline mixes release effects with weekday traffic.", "k": "bad"},
        {"t": "Gap is under one standard error", "d": "The 0.12 point gap is smaller than the roughly 0.16 point standard error.", "k": "cmd"},
        {"t": "Run to predefined endpoint, within exposure", "d": "Collect the agreed sample against the concurrent control inside the maximum exposure.", "k": "cmd"},
        {"t": "Promote only on predefined criteria", "d": "The release moves on when the margin written in advance is met.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "Google SRE - Canary Release: Deployment Safety and Efficiency", "url": "https://sre.google/workbook/canarying-releases/"}
    ]
  },
  {
    "id": "S25",
    "cat": "sre",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "N+2 sizing with zone failure domains",
    "scenario": "A product search cluster must serve a peak of 14,000 queries per second, and load tests show each cluster starts to fail at about 4,000 queries per second. The service runs in three availability zones with four clusters in total, two of them in zone A, so the peak is served with headroom only when every cluster is healthy. A recent maintenance took zone A down for 20 minutes, and the two surviving clusters each carried about 7,000 queries per second against a tested limit of 4,000.",
    "question": "Which capacity plan meets N+2 for this peak while tolerating the loss of a zone?",
    "options": [
      "Four clusters with one per zone plus one extra, since 14,000 divided by 4,000 rounds up to four and the breaking point was measured under test, so the extra headroom is unnecessary.",
      "Five clusters sized from the average of 9,000 queries per second, because averages are what capacity models should use and the autoscaler handles the peaks as they arrive.",
      "Six clusters spread over three zones with two per zone, so that losing one zone leaves four clusters carrying 3,500 queries per second each, below the 4,000 tested limit, and the plan still covers two failures.",
      "Six clusters placed in one zone for simpler peering, since two spare clusters cover any single host failure and zone outages are rare enough that they can be ignored for a tier of this size."
    ],
    "answer": 2,
    "why": [
      "Wrong: four clusters is N, which leaves no spare for a single cluster failure, let alone a zone loss, so the misconception is that the failure-free breaking point is the sizing target.",
      "Wrong: sizing from the average hides the peak and assumes the autoscaler reacts before the peak arrives, so the misconception is that scaling on demand replaces headroom.",
      "Correct: N is 14,000 divided by 4,000, which is 3.5, rounded up to 4; N+2 gives 6. Two per zone means a zone loss removes two clusters, leaving four at 3,500 queries per second each, which is 87.5 percent of the 4,000 limit.",
      "Wrong: placing every spare in one zone makes that zone a single failure domain for the whole service, so the misconception is that spare count alone is the same as zone-level headroom."
    ],
    "explanation": "Capacity planning for a service counts failure domains, not just machines. Start with the load one unit can carry before it fails. Here the breaking point is 4,000 queries per second, measured in a load test. Divide the peak by that number to get the minimum unit count N: 14,000 divided by 4,000 is 3.5, rounded up to 4. N assumes every unit is healthy, which is the least likely condition during an incident. N+2 adds two units so the service keeps headroom when two units are lost.\n\nWhere the units sit matters as much as how many there are. The current plan has four clusters with two in zone A. Losing zone A removes half the capacity, so the two survivors each take 14,000 divided by 2, which is 7,000 queries per second, 175 percent of the tested limit. Overload on survivors can then spread across the service, as crashing units push more load onto the rest. A plan of six clusters, two per zone, makes a zone loss remove two of six units. The four survivors carry 14,000 divided by 4, which is 3,500 queries per second each, 87.5 percent of the limit, so no survivor passes its tested breaking point.\n\nThe incident is the case a plan like this must survive. Capacity planning lowers the chance of a cascading failure but cannot guarantee protection against unexpected traffic, so it should be paired with load tests of the breaking point and with graceful shedding at the edge.\n\nHow to confirm: count clusters per zone, read the per-zone query rate, and compute the per-survivor load for each zone-loss case. Prevention: rerun the arithmetic whenever the peak or the tested limit changes, and treat the loss of each zone as a required test.",
    "commands": [
      "kubectl get nodes -L topology.kubernetes.io/zone",
      "kubectl -n search get pods -o wide",
      "promtool query instant http://prometheus.internal:9090 'sum by (zone) (rate(search_queries_total[5m]))'",
      "kubectl -n search describe hpa search-cluster"
    ],
    "tags": [
      "capacity",
      "n-plus-two",
      "failure-domain",
      "zones",
      "cascading-failure"
    ],
    "flow": {
      "title": "Zone loss removes two of four clusters",
      "steps": [
        {"t": "Peak 14,000 QPS, limit 4,000 each", "d": "Load tests set the per-cluster breaking point and the peak sets the demand.", "k": "check"},
        {"t": "Four clusters, two in zone A", "d": "The current layout puts half the capacity in one failure domain.", "k": "check"},
        {"t": "Zone A maintenance removes two", "d": "Taking zone A down for 20 minutes removes both clusters that sat there.", "k": "bad"},
        {"t": "Two survivors take 7,000 QPS each", "d": "Each survivor runs at 175 percent of its tested limit for 20 minutes.", "k": "bad"},
        {"t": "Size to N+2: six, two per zone", "d": "Six clusters spread evenly keep each zone loss within the tested limit.", "k": "cmd"},
        {"t": "Zone loss leaves 3,500 QPS each", "d": "Four survivors carry 87.5 percent of the limit, which is within tested headroom.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "Google SRE - Cascading Failures: Reducing System Outage", "url": "https://sre.google/sre-book/addressing-cascading-failures/"}
    ]
  },
  {
    "id": "S26",
    "cat": "sre",
    "difficulty": "hard",
    "company": "General",
    "title": "Postmortem action items that prevent a repeat",
    "scenario": "The third cache eviction outage in six months took product detail pages down for 47 minutes after a config push set an eviction limit that the nodes could not satisfy. The postmortem draft lists three action items, 'improve monitoring', 'be more careful with config pushes' and 'the platform team to review cache settings', all at equal priority with one tracking bug for the whole group. Two earlier postmortems had similar items, and both were closed without any change to the config path.",
    "question": "Which rewrite of the action items most likely prevents a fourth repeat?",
    "options": [
      "Give each item one named owner, a measurable done condition and a tracked high-priority bug, and make the top item systemic: a CI gate that rejects eviction settings above a safe share of node memory, plus an alert on eviction rate.",
      "Ask the platform team to take ownership as a group, raise all three items to high priority and close them when the sprint review agrees they are done.",
      "Write a longer narrative of the timeline and circulate it to every service team, because the outage repeated mainly because later engineers had not read the earlier postmortems, and wider awareness closes that gap for good across every team.",
      "Add a client-side retry budget to the product detail service and a dashboard panel for cache hit ratio, then review both items at the next incident review, since a stronger client is what turns each cache outage into a non-event for users."
    ],
    "answer": 0,
    "why": [
      "Correct: each item has one owner, a measure and a tracked high-priority bug, and the top fix is systemic, a gate that rejects the unsafe setting, so a repeat is caught before deploy rather than remembered after the fact.",
      "Wrong: a group owner means nobody is accountable and sprint review is not verification, so the misconception is that collective ownership and a closure vote are enough follow-up.",
      "Wrong: documentation spreads knowledge but leaves the unsafe config path open, so the misconception is that people reading a postmortem will prevent the same failure.",
      "Wrong: a client retry budget and a dashboard treat the symptoms and leave the config path unchanged, so the misconception is that a symptom fix is the same as a systemic one."
    ],
    "explanation": "Postmortem action items are the part of an incident review that changes future behaviour, so their quality decides whether the next outage is different. A useful item has one owner, the single point of contact accountable for follow-up. It has a priority, so it is not buried among equal-weight items. It uses measurable wording, so a reviewer can tell when it is done. And it has a tracked bug, because an item without a ticket is effectively not an action.\n\nThe items in this scenario fail each test. Improve monitoring has no measure. Be more careful is a reminder, not a change. The platform team to review names a group, which means nobody is accountable. All three sit at equal priority with one bug for the group. Two earlier incidents closed with similar items, and the outage repeated, which is the warning sign: the follow-up was closed while the config path that allowed the bad setting stayed open.\n\nTest each fix for whether it is symptomatic or systemic. A symptomatic fix repairs this instance, such as reverting one setting or adding a client retry budget, and leaves the path open. A systemic fix changes the path. Here that means a validation gate in the config pipeline that rejects an eviction limit above a safe share of node memory before it reaches production, plus an alert on eviction rate, so a setting that slips through is seen within minutes. The gate is the priority item, and the alert is the backstop.\n\nHow to confirm an item works: after it lands, test it. Feed the gate a known-bad setting in CI and check that it fails, and check in a staging drill that the alert fires. Reopen the item if the same class of incident returns. Keep the review blameless: the question is which design gap let the setting reach production, not who typed it.\n\nPrevention: review open action items at each incident review, and escalate any item past its due date, so follow-up is tracked rather than assumed.",
    "commands": [
      "kubectl -n catalog get configmap cache-tuning -o yaml",
      "git -C catalog-config log --oneline -n 10 -- cache-tuning.yaml",
      "kubectl -n catalog get events --field-selector reason=Evicted --sort-by=.lastTimestamp",
      "grep -rn 'eviction' ci/validate/ | head -n 5"
    ],
    "tags": [
      "postmortem",
      "action-items",
      "systemic-fix",
      "cache",
      "follow-up"
    ],
    "flow": {
      "title": "Vague items recur; a systemic gate closes the path",
      "steps": [
        {"t": "Third cache eviction outage in 6 months", "d": "Product detail pages are down for 47 minutes after a config push.", "k": "bad"},
        {"t": "Action items at equal priority, one bug", "d": "The draft lists three items with no owner per item and one shared bug.", "k": "check"},
        {"t": "Items say improve, careful, review", "d": "None of the three items has a measure or changes the config path.", "k": "bad"},
        {"t": "Rewrite: owner, measure, priority, bug", "d": "Each item gets one owner, a done condition and a high-priority tracked bug.", "k": "cmd"},
        {"t": "Add CI gate on eviction settings", "d": "The validation step rejects an eviction limit above a safe share of node memory.", "k": "cmd"},
        {"t": "Gate rejects unsafe setting pre-deploy", "d": "The bad setting is caught in CI, and the eviction alert covers anything that slips through.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "Google SRE - Postmortem Practices for Incident Management", "url": "https://sre.google/workbook/postmortem-culture/"}
    ]
  },
  {
    "id": "S27",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Walmart-style",
    "title": "Load shedding by criticality, not a flat rate limit",
    "scenario": "During a holiday peak, a product-search and checkout gateway runs at 130 percent of tested capacity, with queues growing and p99 latency above 10 seconds. The team added an edge rule of 100 requests per second per client IP, which reduced load but also rejected checkout calls from busy store clients, who share an IP. Browse and batch-export calls carry a sheddable tag in the request headers, while checkout calls carry a critical tag.",
    "question": "Which overload strategy best protects checkout while the service is over capacity?",
    "options": [
      "Keep the flat 100 requests per second per client rule at the edge, since a uniform cap is fair to every caller, treats checkout the same as any other request, and keeps the policy simple to explain to partners.",
      "Let the queue grow in FIFO order with a 30 second client timeout, because fewer rejected requests means fewer lost sales and the autoscaler will eventually add the capacity needed to clear the backlog.",
      "Turn off all shedding during the peak so every request gets a full answer, and add capacity after the event, because a user who sees a 503 on any path is a lost customer regardless of which call failed.",
      "Shed by criticality: reject sheddable browse and export calls with HTTP 503 once in-flight requests pass a limit, reserve enough capacity for checkout, and drop queued work that has waited too long."
    ],
    "answer": 3,
    "why": [
      "Wrong: a flat per-client cap ignores what each request is worth and rejects checkout from shared client IPs, so the misconception is that fairness across callers is the goal during overload.",
      "Wrong: queueing without shedding raises latency for every request and serves work after clients have given up, so the misconception is that a deeper queue is free capacity.",
      "Wrong: removing shedding lets the service run past its limits and fail more broadly, so the misconception is that a full answer for every request beats serving critical requests reliably.",
      "Correct: sheddable traffic is rejected early with 503 when in-flight work passes a limit, capacity is kept for critical checkout, and stale queued work is dropped, so shedding lands on the lower tiers first."
    ],
    "explanation": "Overload is a question of what to refuse, not whether to refuse. A service past its capacity will drop work; the choice is whether it drops the work that matters least. A flat per-client rate limit answers a different question, how much each caller may send, and it cannot see what a request is worth. Here the cap was applied per client IP, and busy store clients share IPs, so checkout calls were rejected along with browse traffic. The rule reduced load but chose the wrong victims.\n\nThe better approach tags each request with a criticality. Checkout is critical and must be served. Browse and batch exports are sheddable: they can be retried later or shown with partial data. When in-flight requests pass a limit, the server rejects sheddable requests with HTTP 503 early, before they consume memory or threads, and it keeps enough capacity for critical traffic, so shedding lands on the lower tiers first. Queued work that has already waited too long is dropped as well, because nobody is still waiting for it.\n\nCapacity has to exist for the critical tier. Shedding does not create capacity for checkout; it protects capacity that is already provisioned. If the critical tier alone exceeds what the service can serve, shedding will not save it, and the answer is more capacity or a degraded checkout path.\n\nHow to confirm: break the 503 count down by criticality. Sheddable rejections should rise while critical rejections stay near zero, and queue wait for the critical tier should stay flat. Prevention: keep the criticality tags in the client libraries, load-test the shedding path before the peak, and document which tiers are shed first. The tier names here are generic; use whatever names your platform defines.",
    "commands": [
      "kubectl -n gateway top pods",
      "promtool query instant http://prometheus.internal:9090 'sum by (criticality, code) (rate(gateway_requests_total[1m]))'",
      "kubectl -n gateway get configmap shedding-policy -o yaml",
      "kubectl -n gateway describe hpa gateway"
    ],
    "tags": [
      "load-shedding",
      "criticality",
      "overload",
      "rate-limiting",
      "graceful-degradation"
    ],
    "flow": {
      "title": "Shed sheddable traffic, keep checkout",
      "steps": [
        {"t": "Gateway at 130 percent of capacity", "d": "Queues grow and p99 latency exceeds 10 seconds during the holiday peak.", "k": "bad"},
        {"t": "Flat 100 rps per client IP", "d": "The edge rule rejects checkout from store clients that share an IP.", "k": "bad"},
        {"t": "Break 503s down by criticality", "d": "Count rejections per tier to see which traffic is being refused.", "k": "check"},
        {"t": "Sheddable tiers return 503 at limit", "d": "Browse and export requests are rejected early once in-flight work passes the limit.", "k": "cmd"},
        {"t": "Reserve capacity for critical checkout", "d": "Capacity is kept for critical tags, and stale queued work is dropped.", "k": "cmd"},
        {"t": "Critical 503s near zero, checkout healthy", "d": "Sheddable rejections rise while checkout latency and errors stay in bounds.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "Google SRE - Cascading Failures: Reducing System Outage", "url": "https://sre.google/sre-book/addressing-cascading-failures/"},
      {"title": "Google SRE: Load Balancing with Client Side Throttling", "url": "https://sre.google/sre-book/handling-overload/"}
    ]
  },
  {
    "id": "S28",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Prioritising automation from a toil measurement",
    "scenario": "A four-person SRE team for a device-firmware fleet logged its operational time for two weeks. Certificate rotation for new device regions is done by hand and takes about 14 hours a week, growing with each region added. Ticket triage takes 5 hours a week, and weekly planning and design meetings take 6 hours a week. Each engineer works 40 hours a week, so the team has 160 hours in total.",
    "question": "Which automation should the team build first, and how should it measure toil?",
    "options": [
      "Automate the planning meetings first, because they consume 6 hours a week and are the largest non-engineering block; removing them frees more time than the rotation work would, so meetings count as the top toil target.",
      "Automate the certificate rotation first: it is manual, repetitive, grows with every new region and uses 14 of the 19 toil hours, giving a toil share of 11.9 percent of 160 hours, below the 50 percent goal.",
      "Automate ticket triage first, since it is the only interrupt-driven work and therefore the only true toil; the rotation is scheduled work the team plans for, so it counts as engineering.",
      "Stop measuring locally and adopt the industry survey figure of about one third of time as the target, since averages across many teams are the most reliable guide to team health."
    ],
    "answer": 1,
    "why": [
      "Wrong: planning meetings are administrative overhead, not toil, because they do not repeat a manual production task, so the misconception is that any hours away from engineering count as toil.",
      "Correct: rotation is manual, repetitive and scales with the fleet, it is the largest toil item, and the total toil share of 19 out of 160 hours is 11.9 percent, well under the 50 percent goal.",
      "Wrong: scheduled manual work that repeats and scales with the service is still toil, so the misconception is that only interrupts count as toil.",
      "Wrong: a survey average hides per-team outliers and replaces the team's own measurement, so the misconception is that an industry figure can substitute for measuring your own toil."
    ],
    "explanation": "Toil is operational work that is manual, repetitive, automatable and tactical, has no enduring value, and grows with the size of the service. The growth test is the key one: work that scales linearly with the fleet is toil even when each instance is quick. Admin overhead such as meetings is not toil, because it does not repeat a manual production task. Measuring comes first, because averages across teams hide the outliers that matter for a given team.\n\nIn this scenario the team logged two weeks of time. Certificate rotation takes 14 hours a week, is done by hand, repeats for every new device region and grows with the fleet, so it is toil and the largest item. Ticket triage takes 5 hours a week and is also toil. The planning and design meetings take 6 hours a week, but they are administrative overhead, so they are excluded from the toil total. The toil total is 14 + 5 = 19 hours. Across four engineers at 40 hours each, the team has 160 hours, so the toil share is 19 / 160 = 11.9 percent.\n\nThat share is below the 50 percent goal, which leaves room for engineering work. The priority order follows the size of each toil item and whether it scales. Rotation is the largest, scales with regions and can be automated, so it comes first. Triage is smaller and comes after it. The meetings do not count and are not a candidate for automation.\n\nHow to confirm the measurement: record each task with its category, hours and whether it is repeat work, then total it per person as well as for the team. The first command below assumes a CSV with a header row, the task name in column 2 and hours in column 3.\n\nPrevention: review the toil share each quarter, and add a rule that any new manual production task of more than a few hours a week gets an automation ticket.",
    "commands": [
      "awk -F, 'NR>1 {hours[$2]+=$3} END {for (t in hours) print t, hours[t]}' toil-log.csv",
      "sort -t, -k3 -nr toil-log.csv | head -n 5",
      "gh issue list --label toil --state all --limit 100",
      "openssl x509 -enddate -noout -in device-region-ca.pem"
    ],
    "tags": [
      "toil",
      "automation",
      "measurement",
      "prioritisation",
      "sre-practice"
    ],
    "flow": {
      "title": "Measure toil, then automate the biggest item",
      "steps": [
        {"t": "Two weeks of logged time, 4 engineers", "d": "The team records each operational task with its hours for two weeks.", "k": "check"},
        {"t": "Rotation 14 hours a week, grows per region", "d": "Manual certificate rotation repeats for every new device region.", "k": "bad"},
        {"t": "Meetings counted as toil by mistake", "d": "Planning and design meetings are admin overhead and are not toil.", "k": "bad"},
        {"t": "Total toil 19 of 160 hours, 11.9 percent", "d": "Rotation and triage add to 19 hours; the team has 160 hours in total.", "k": "cmd"},
        {"t": "Automate certificate rotation first", "d": "The largest, scaling toil item is automated before the smaller triage work.", "k": "cmd"},
        {"t": "Toil share tracked quarterly vs 50 percent", "d": "The team reviews its toil share each quarter against the 50 percent goal.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "Google SRE - What is Toil in SRE: Understanding Its Impact", "url": "https://sre.google/sre-book/eliminating-toil/"}
    ]
  },
  {
    "id": "S29",
    "cat": "sre",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "Roll back first or fix forward during a bad release",
    "scenario": "At 10:00 the mail-ranking service error ratio rises from 0.2 percent to 9 percent. The spike began 9 minutes after release 4.18 reached all regions, and that release changed a shared cache key. A root-cause analysis would take about 2 hours. The previous release 4.17 is still in the artifact store, the rollback procedure has been rehearsed in staging, 4.17 remains compatible with the cache state written by 4.18, and no irreversible migration ran during 4.18.",
    "question": "What is the best first response?",
    "options": [
      "Ship a forward fix before rolling back, because a rollback would discard the cache-key work in 4.18 and count as a second change, so the fix path keeps the release history cleaner for the audit trail.",
      "Roll back to 4.17 now, since the spike correlates with a release that is nine minutes old, and investigate the cache-key change afterwards, checking the rollback for side effects.",
      "Wait for the root cause before acting, because mitigating without knowing the cause can hide evidence, and a rollback chosen in the dark might make the postmortem less accurate and leave the true bug in place.",
      "Patch the ranking code by hand on each host with a copied build, because a hot patch avoids the deployment pipeline and is faster than either a rollback or a full forward release cycle through review."
    ],
    "answer": 1,
    "why": [
      "Wrong: holding a known-bad release in place to keep the history tidy extends the outage, so the misconception is that a clean release record matters more than user impact.",
      "Correct: a generic mitigation such as rolling back a recent release when the outage tracks it stops the damage without the root cause; once compatibility and the target revision are verified, the cause is found afterwards.",
      "Wrong: the root cause is not required before mitigation, and waiting two hours keeps errors high, so the misconception is that mitigation must follow full diagnosis.",
      "Wrong: manual hand patches bypass review and tests and can leave hosts on different builds, so the misconception is that a faster change is safer than a tested rollback."
    ],
    "explanation": "During a bad release the first question is how to stop the damage, not why it happened. Rolling back a recent release when an outage correlates with it is a generic mitigation: it is applied before the root cause is known, and it needs only a rough idea of where the cause lies, not the full root cause. Here the spike began nine minutes after release 4.18 reached all regions, and 4.18 changed a shared cache key. That correlation justifies the rollback.\n\nThe cost of waiting is measurable. At 9 percent errors against a 0.2 percent baseline, the error ratio is 45 times the baseline. Waiting about two hours for root-cause analysis means two hours at that rate. A rollback is blunt and can cause side effects, such as cache state that the older release reads differently, so the rollback has to be checked. Here the prerequisites are checked, not assumed: the rehearsed procedure exists, 4.17 remains compatible with the cache state written by 4.18, and no irreversible migration ran, so the rollback is expected to be safe. A prior canary does not bound the risk of rolling back; it only showed that 4.17 was safe earlier.\n\nSequence: verify compatibility, then confirm the target revision really contains 4.17 before any undo, roll back, watch the error ratio return to the 0.2 percent baseline, and only then investigate the cache-key change in a non-emergency setting. Prevention: build and test the rollback path before an incident, because responders in an emergency rarely have time to build it. The forward fix then goes through the normal canary, and the postmortem records why the rollback was chosen.\n\nHow to confirm: the error ratio should fall within minutes of the rollback completing. If it does not, the release was not the only cause, and the team moves on to the other hypotheses without treating the rollback as a failed fix.\n\nThis is an established practice rather than a universal rule: rollback first is the sensible default when a release correlates with an outage and the rollback path has been tested.",
    "commands": [
      "kubectl -n mail rollout history deploy/ranking",
      "kubectl -n mail rollout history deploy/ranking --revision=41",
      "kubectl -n mail rollout undo deploy/ranking --to-revision=41",
      "kubectl -n mail rollout status deploy/ranking --timeout=180s",
      "promtool query instant http://prometheus.internal:9090 'sum(rate(ranking_requests_total{code=~\"5..\"}[5m])) / sum(rate(ranking_requests_total[5m]))'"
    ],
    "tags": [
      "rollback",
      "fix-forward",
      "bad-release",
      "mitigation",
      "deployment"
    ],
    "flow": {
      "title": "Roll back the release, then find the cause",
      "steps": [
        {"t": "Error ratio 0.2 to 9 percent at 10:00", "d": "The mail-ranking error ratio jumps forty-five times above its baseline.", "k": "bad"},
        {"t": "Spike starts 9 minutes after 4.18", "d": "The timing correlates with the release that reached all regions.", "k": "check"},
        {"t": "Root cause estimated at two hours", "d": "Full analysis would leave users on the bad release for about two hours.", "k": "check"},
        {"t": "Verify revision 41 is 4.17, roll back", "d": "Confirm the target revision contains 4.17 and compatibility holds, then undo.", "k": "cmd"},
        {"t": "Error ratio returns to 0.2 percent", "d": "Watching the ratio confirms that the rollback stopped the damage.", "k": "ok"},
        {"t": "Investigate cache-key change later", "d": "The root cause is found in a non-emergency setting and fixed through canary.", "k": "cmd"}
      ]
    },
    "sources": [
      {"title": "Google SRE - Root Cause Analysis for Probing Incident", "url": "https://sre.google/workbook/incident-response/"},
      {"title": "Google SRE - Canary Release: Deployment Safety and Efficiency", "url": "https://sre.google/workbook/canarying-releases/"}
    ]
  },
  {
    "id": "S30",
    "cat": "sre",
    "difficulty": "hard",
    "company": "Walmart-style",
    "title": "SLOs for a nightly inventory pipeline",
    "scenario": "A nightly job copies store inventory and price changes from the merchandising system into the store-facing price cache. The job has succeeded on 99.9 percent of nights, and its only SLO is run success. On Tuesday the job exited 0 but skipped one of eight partitions, so 12.5 percent of SKUs kept Monday's prices for 30 hours, and no alert fired. An authoritative expected snapshot lists the eight partitions, with each record's source version and content hash. The team now wants SLOs that describe the data stores actually read.",
    "question": "Which SLO set would have caught this pipeline failure?",
    "options": [
      "Keep the job-success SLO at 99.9 percent, since a run that exits 0 means the pipeline is healthy, and add an alert on job runtime so that slow nights are investigated before stores open.",
      "Replace the SLO with CPU and memory targets on the workers, because resource saturation is the leading cause of stale data and an alert on utilisation fires before any record is lost.",
      "Set a 300 ms p99 request-latency SLO on the store price API, because stores only see the API and the nightly pipeline is an internal detail that does not need targets of its own.",
      "Define a per-partition freshness SLI against source-change watermarks, and a completeness and record-level correctness SLI that reconciles each partition against an authoritative expected manifest, with alerts when any partition misses target."
    ],
    "answer": 3,
    "why": [
      "Wrong: a zero exit code shows the process finished, not that every partition was processed, so the misconception is that job success equals data success.",
      "Wrong: worker utilisation describes how busy the machines are, not how many records reached the cache, so the misconception is that resource metrics measure output correctness.",
      "Wrong: store API latency can be excellent while the data behind it is a day old, so the misconception is that a user-facing target covers an offline pipeline.",
      "Correct: per-partition freshness against the source cutoff flags the stale partition, manifest completeness flags a missing one, and record-level reconciliation fails a partition whose rows are mostly stale, so alerts fire even though the job exits 0."
    ],
    "explanation": "A pipeline is judged by its output, not by whether its process finished. A pipeline takes records as input, transforms them and writes them elsewhere, and a run that exits with status 0 only shows that the process ended. This incident is the textbook case: one of eight partitions was silently skipped, so 12.5 percent of SKUs kept Monday's prices for 30 hours while the job reported success. The SLO set was measuring the wrong thing.\n\nThe right SLIs describe the output. Freshness is measured per partition against source versions: a partition is fresh when its separately maintained validated watermark has reached the latest source version expected for that partition. The threshold must match the schedule, for example the feed fully validated within two hours of the scheduled source cutoff, rather than two hours after any single source change. Completeness is measured against an authoritative expected snapshot of partitions and records, so a missing partition counts against it. Correctness is measured at record level, comparing source version and content hash with that snapshot. Availability and latency are the common first SLIs for services, but they do not describe a nightly pipeline that can be perfectly available and still stale.\n\nA global maximum of timestamps is the trap: it reports the freshest row in the table, so one current partition hides seven stale or missing ones. Row-write time is also not source freshness. An unchanged, valid price may carry an old write timestamp and still be fresh, while stale content rewritten today gets a new timestamp and is still stale. So the checks compare source versions and content hashes, never write times. The schema is illustrative, and these table and column names are not a standard: source_snapshot(partition_id, record_id, source_version, content_hash) is the authoritative expected snapshot; price_current(partition_id, record_id, source_version, content_hash) is what stores read; and partition_watermark(partition_id, validated_through_version, validated_at) is maintained separately and advanced only after validation. Query 1 lists partitions whose watermark is missing or behind the latest expected source version. Query 2 full-outer-joins the snapshot to the current prices and reports missing, extra, version and content mismatches at record level. A partition with one new row and many stale rows has full count coverage but still fails query 2.\n\nThe first SLO need not be perfect. Start with freshness and coverage, measure them for a few weeks, and tighten the targets as the data shows what is achievable. Test the checks on fixtures before trusting them. Unchanged, verified records must pass. Seven current partitions with one missing partition must fail query 1. One new row among many stale rows must fail query 2. Stale content rewritten with a recent timestamp must fail query 2, because its source version or content hash differs from the snapshot. Alerts should fire on the SLO burning and on the reconciliation check failing, not on the job exit code.\n\nPrevention: make the job fail when coverage falls below target, not only when it crashes, and keep a per-partition row count in the run summary.",
    "commands": [
      "psql -d pricing -c \"with expected as (select partition_id, max(source_version) as latest_version from source_snapshot group by partition_id) select e.partition_id, e.latest_version, w.validated_through_version from expected e left join partition_watermark w on w.partition_id = e.partition_id where w.partition_id is null or w.validated_through_version < e.latest_version order by 1\"",
      "psql -d pricing -c \"select coalesce(s.partition_id, c.partition_id) as partition_id, coalesce(s.record_id, c.record_id) as record_id, case when s.record_id is null then 'extra' when c.record_id is null then 'missing' when c.source_version <> s.source_version then 'version' when c.content_hash <> s.content_hash then 'content' end as mismatch from source_snapshot s full outer join price_current c on c.partition_id = s.partition_id and c.record_id = s.record_id where s.record_id is null or c.record_id is null or c.source_version <> s.source_version or c.content_hash <> s.content_hash order by 1, 2\"",
      "kubectl -n pricing logs job/inventory-sync-2026-11-24 --tail=50",
      "kubectl -n pricing get cronjob inventory-sync",
      "promtool query instant http://prometheus.internal:9090 'time() - max by (partition) (partition_watermark_validated_at_seconds)'"
    ],
    "tags": [
      "slo",
      "data-pipeline",
      "freshness",
      "coverage",
      "batch"
    ],
    "flow": {
      "title": "Job exits 0 but output is stale",
      "steps": [
        {"t": "Job reports success every night", "d": "The only SLO tracks run success, and Tuesday's run exited 0.", "k": "check"},
        {"t": "Partition 7 of 8 silently skipped", "d": "One partition of eight is never written, so 12.5 percent of SKUs are not updated.", "k": "bad"},
        {"t": "Stores show Monday prices for 30 hours", "d": "Stale prices stay on the shelves for 30 hours with no alert.", "k": "bad"},
        {"t": "Find partitions behind the snapshot", "d": "Query 1 lists partitions with no validated watermark or one behind the expected version.", "k": "cmd"},
        {"t": "Record-level mismatch query runs", "d": "Query 2 reports missing, extra, version and content hash mismatches for each record.", "k": "cmd"},
        {"t": "Stale partition caught in the window", "d": "The stale or missing partition fails query 1 or 2 by two hours after the scheduled cutoff.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "Google SRE - Continuous Improvement To Get Reliability", "url": "https://sre.google/workbook/implementing-slos/"}
    ]
  }
]);
