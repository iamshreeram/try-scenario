/* Wild track lessons WD01-WD04: public sources only, not insider information.
   ASCII only. Every company fact is backed by an entry in the wild research ledger. */
(window.SRE_LESSONS = window.SRE_LESSONS || []).push(...[
  {
    id: "WD01", module: "core", track: "wild", order: 1,
    title: "Yahoo in public: open-source tools and their history",
    level: "starter", minutes: 6,
    analogy: {
      uses: ["sre", "machine", "metric"],
      story: "City reliability engineers in The City cannot look inside a neighboring city. They can read the public notes that city chooses to post. A dated note tells a history, not what today's Dashboard gauge says.",
      limits: "A teaching device, not a model of any company. Public notes show only what a project chose to share, not the private rules, budgets or staffing behind it."
    },
    bigIdea: "Screwdriver's history describes a Yahoo origin, and CMAK and Athenz sit under the yahoo GitHub organization. Read them as project history, not as proof of how any company builds its services.",
    diagram: {
      title: "From a 2012 interface hack to a public repo",
      alt: "Four boxes left to right: Jenkins, the Screwdriver hack that began in 2012, a public GitHub repo, and a reader checking the history.",
      spec: {
        w: 920, h: 200,
        nodes: [
          { id: "a", x: 16, y: 60, w: 150, h: 56, label: "Jenkins", sub: "the existing tool", kind: "warn" },
          { id: "b", x: 256, y: 60, w: 150, h: 56, label: "Screwdriver", sub: "began in 2012", kind: "tool" },
          { id: "c", x: 496, y: 60, w: 150, h: 56, label: "Public repo", sub: "GitHub README", kind: "store" },
          { id: "d", x: 736, y: 60, w: 150, h: 56, label: "Reader", sub: "checks the history", kind: "actor" }
        ],
        edges: [
          { from: "a", to: "b", label: "hack for" },
          { from: "b", to: "c", label: "published" },
          { from: "c", to: "d", label: "read" }
        ]
      }
    },
    flow: [
      { t: "An interface hack begins", d: "The Screwdriver project history says the tool began as a hack for simplified interfacing with Jenkins at Yahoo in 2012." },
      { t: "The history is read as undated", d: "The history is undated in the fetched text, so a reader treats the 2012 date as the origin event only and nothing else." },
      { t: "The code is published", d: "The project is published in a public GitHub repository, where its README and background section can be read by anyone." },
      { t: "A reader keeps each claim sourced", d: "A reader ties each claim to its source and does not infer design reasons from the history alone." }
    ],
    useCase: {
      title: "Reading a project history with care",
      scenario: "A learner wants to know why an open-source build tool was built. They find a GitHub README with a short history section. Before trusting it, they note the year the history gives, who wrote it, and which sentences are about the project rather than about any company's current operations. They keep a list of what the README does not say, such as current scale or how the tool is used today.",
      walkthrough: [
        { say: "Open the project README and find the history or background section. Copy the year it gives into your notes." },
        { say: "Split the history into two piles: what the project says about itself, and what it says about the company it names." },
        { say: "Note any reason the page gives for a choice, and mark it as one author's account, not as a measured fact." },
        { say: "Write a not shown line: current scale, day-to-day operations, staffing and on-call practice, if the page does not give them." },
        { say: "Plain words used here: a Kafka cluster is a shared message pipeline run by several servers. Access control decides what a service may do. A certificate is a digital identity a service can show." }
      ]
    },
    commands: [],
    pitfalls: [
      "Assuming a project README shows how the named company works day to day.",
      "Treating an open-source release as proof of a company's SRE or on-call practice.",
      "Forgetting the date: 2012 is the origin event named in an undated history, not the date of any later state of the tool."
    ],
    recap: [
      "Screwdriver's history describes a Yahoo origin, while CMAK and Athenz sit under the yahoo GitHub organization.",
      "The Screwdriver history says it began as a hack for simplified interfacing with Jenkins at Yahoo in 2012.",
      "A README is a project description, not a deployment report.",
      "Keep the date and the author with every claim you write down."
    ],
    practice: [],
    sources: [
      { title: "Screwdriver project on GitHub (README, Background)", url: "https://github.com/screwdriver-cd/screwdriver" },
      { title: "CMAK project on GitHub (README)", url: "https://github.com/yahoo/CMAK" },
      { title: "Athenz project on GitHub (README)", url: "https://github.com/yahoo/athenz" }
    ],
    facts: [
      { text: "According to the Screwdriver project history (undated in the fetched text), the tool began as a hack for simplified interfacing with Jenkins at Yahoo in 2012.", src: 0, kind: "historical", ledger: "Y-01" },
      { text: "According to the same project history, Jenkins was not stable or feasible at the scale the authors were running builds.", src: 0, kind: "historical", ledger: "Y-02" },
      { text: "The CMAK README describes CMAK as a tool for managing Apache Kafka clusters, previously known as Kafka Manager.", src: 1, kind: "project-description", ledger: "Y-03" },
      { text: "The CMAK README says the project was renamed and is offered to support the needs of the Kafka community.", src: 1, kind: "project-description", ledger: "Y-04" },
      { text: "The Athenz README describes Athenz as an open-source platform for X.509 certificate-based service authentication and fine-grained access control.", src: 2, kind: "project-description", ledger: "Y-05" }
    ],
    disclaimer: "From public sources; not insider information; not interview content. This lesson covers only the three cited project pages, read on 2026-11-27.",
    tags: ["wild", "yahoo", "open source", "history"]
  }
  ,
  {
    id: "WD02", module: "core", track: "wild", order: 2,
    title: "Apple in public: SRE job posts and open docs",
    level: "core", minutes: 7,
    analogy: {
      uses: ["sre", "cluster", "oncall"],
      story: "Outside the planning office of the Region, a help-wanted sign asks for City reliability engineers who can join the Night-duty rota. The sign lists the skills wanted. It does not show how any city's roads or buildings are arranged.",
      limits: "A teaching device, not a model of any company. A posting states a hiring need. It does not reveal the real roads, buildings or staffing of any city."
    },
    bigIdea: "Apple's public job posts list what SRE candidates are expected to have done, and its FoundationDB docs describe one open-source database. Postings describe expectations, not deployed systems.",
    diagram: {
      title: "From posting to a study plan",
      alt: "Four boxes left to right: a job posting, the expectations it lists, skills to learn, and public docs used to check claims.",
      spec: {
        w: 920, h: 200,
        nodes: [
          { id: "a", x: 16, y: 60, w: 150, h: 56, label: "Job posting", sub: "Apple's posting", kind: "tool" },
          { id: "b", x: 256, y: 60, w: 150, h: 56, label: "Expectations", sub: "skills and duties", kind: "core" },
          { id: "c", x: 496, y: 60, w: 150, h: 56, label: "Skills to learn", sub: "labs and reading", kind: "good" },
          { id: "d", x: 736, y: 60, w: 150, h: 56, label: "Public docs", sub: "FoundationDB README", kind: "store" }
        ],
        edges: [
          { from: "a", to: "b", label: "reads as" },
          { from: "b", to: "c", label: "maps to" },
          { from: "c", to: "d", label: "verify with" }
        ]
      }
    },
    flow: [
      { t: "A posting is published", d: "Apple's public job posting for a Site Reliability Engineer lists the minimum and preferred qualifications the team wants." },
      { t: "Read it as expectations", d: "A posting describes what the team hopes a hire can do. It is an expectation, not a record of which systems are deployed." },
      { t: "Turn skills into practice", d: "Turn each listed skill into a small study task, such as writing a short runbook step or reading an alert and naming its likely cause." },
      { t: "Check claims against public docs", d: "Read public open-source docs, such as the FoundationDB README, to see what the project says it is and what it says about production use." }
    ],
    useCase: {
      title: "Turning a posting into a study plan",
      scenario: "A learner reads a public Site Reliability Engineer posting that asks for five or more years of on-call and incident work. The learner cannot match that history, so the plan is to learn the skills behind it: reading alerts, writing runbook steps, and drafting a short postmortem for a practice outage. The learner also notes that the posting lists what the team wants, not how its systems behave.",
      walkthrough: [
        { say: "Open one public posting and copy its minimum qualifications into a list. Mark each line as a requirement or a preference." },
        { say: "Pick two skills from the list that you can practice alone, such as reading a dashboard or writing a runbook step." },
        { say: "For each skill, write one question that public documentation can answer and one that a posting alone cannot answer." },
        { say: "Write your conclusions in two columns: what the posting asks for, and what you can show. Keep the columns separate." },
        { say: "Add a line stating what the posting does not tell you, such as the systems, scale or team structure behind the role." },
        { say: "Plain words used here: a scheduler decides which machine runs each container. Kubernetes and ECS are examples of this kind of tool." }
      ]
    },
    commands: [],
    pitfalls: [
      "Reading a job posting as a record of which systems are deployed.",
      "Assuming a required skill means the team uses that exact tool every day.",
      "Treating one posting as the view of the whole company or of every team."
    ],
    recap: [
      "Apple's public SRE postings list on-call, incident and Kubernetes or ECS experience as expectations.",
      "A public posting lists deploying and keeping schedulers running (Kubernetes, ECS, EKS) as a hiring requirement, not a deployed system.",
      "FoundationDB's README describes a distributed database for large volumes of structured data.",
      "Postings describe expectations; check claims about systems against public docs."
    ],
    practice: [],
    sources: [
      { title: "FoundationDB project on GitHub (README)", url: "https://github.com/apple/foundationdb" },
      { title: "Apple job posting: Site Reliability Engineer - Kafka", url: "https://jobs.apple.com/en-us/details/200674028-3337/site-reliability-engineer-kafka?team=SFTWR" },
      { title: "Apple job posting: Site Reliability Engineer, cloud infrastructure", url: "https://jobs.apple.com/en-us/details/200636310-3543/site-reliability-engineer-sre?team=SFTWR" }
    ],
    facts: [
      { text: "The FoundationDB README describes it as a distributed database designed to handle large volumes of structured data across clusters of commodity servers.", src: 0, kind: "project-description", ledger: "A-01" },
      { text: "The FoundationDB README describes its stable releases as used in Apple's production environment, after simulation and real-cluster validation.", src: 0, kind: "project-description", ledger: "A-02" },
      { text: "Apple's public posting for a Site Reliability Engineer - Kafka publicly lists building processes, tools and automation for managing distributed systems.", src: 1, kind: "job-requirement", ledger: "A-04" },
      { text: "The same Kafka posting publicly lists 5 or more years supporting internet-facing production services, with deployments, on-call and incident management, as a minimum qualification.", src: 1, kind: "job-requirement", ledger: "A-05" },
      { text: "Apple's cloud-infrastructure SRE posting publicly lists, as a minimum qualification, experience deploying and keeping running schedulers such as Kubernetes, AWS ECS or EKS.", src: 2, kind: "job-requirement", ledger: "A-08" }
    ],
    disclaimer: "From public sources; not insider information; not interview content. This lesson uses only the three cited pages, read on 2026-11-27. Job postings state expectations; the FoundationDB production-use statement is a project-authored claim and identifies no service, team or scale.",
    tags: ["wild", "apple", "job postings", "open source"]
  }
  ,
  {
    id: "WD03", module: "core", track: "wild", order: 3,
    title: "Walmart in public: platforms it has described",
    level: "core", minutes: 7,
    analogy: {
      uses: ["controlplane", "cluster", "sre"],
      story: "The Region has one Regional Planning Office that holds the shared plan for many cities. A public note from that office describes one board for warehouses, trucks and shops. City reliability engineers read such notes from outside, and they check what each note leaves out.",
      limits: "A teaching device, not a model of any company. Real planning platforms have data feeds and limits a city picture cannot show, and a blog post is only one author's account."
    },
    bigIdea: "Walmart publicly describes a supply-chain planning platform and has published open-source tools such as OneOps and Concord. These show design and project history, not how its stores or clusters are built.",
    diagram: {
      title: "What the planning article describes",
      alt: "A planning article dated June 24, 2026 linked by describes to three boxes: weather and logistics inputs, machine learning and simulation tools, and one platform covering centers, routes and stores.",
      spec: {
        w: 960, h: 250,
        nodes: [
          { id: "a", x: 360, y: 20, w: 240, h: 56, label: "Weather planning article", sub: "dated June 24, 2026", kind: "actor" },
          { id: "b", x: 16, y: 170, w: 280, h: 56, label: "Weather and logistics", sub: "forecast and logistics data", kind: "store" },
          { id: "c", x: 340, y: 170, w: 280, h: 56, label: "ML and simulation tools", sub: "paired with that data", kind: "tool" },
          { id: "d", x: 664, y: 170, w: 280, h: 56, label: "One platform", sub: "centers, routes, stores", kind: "core" }
        ],
        edges: [
          { from: "a", to: "b", label: "describes" },
          { from: "a", to: "c", label: "describes" },
          { from: "a", to: "d", label: "describes" }
        ]
      }
    },
    flow: [
      { t: "Inputs are described", d: "The article describes fulfillment and transport data as one of its inputs, alongside weather forecasts." },
      { t: "The platform reads forecasts", d: "The article says the system pairs machine learning and simulation tools with that data to analyze weather forecasts alongside logistics data." },
      { t: "One platform covers the chain", d: "The same article says one platform covers fulfillment centers, distribution centers, transport routes and stores, and helps teams prepare when conditions change." },
      { t: "A reader checks the limits", d: "A careful reader checks what the article does not show, such as uptime figures, incident history or deployment details, before drawing a conclusion." }
    ],
    useCase: {
      title: "Reading a planning article with care",
      scenario: "A learner reads a June 2026 article from Walmart Global Tech about a planning platform that helps teams prepare for severe weather. The learner sorts each claim into two columns: what the article describes, and what it does not show. The not shown column stays open until the learner checks for uptime figures, incident timelines and deployment details. Only then does the learner write a conclusion.",
      walkthrough: [
        { say: "Copy the article title and its date into your notes. The date tells you which moment the article describes." },
        { say: "List each system the article names, such as a planning platform or a weather forecast feed, with one sentence about what it does." },
        { say: "Under a separate heading, list what you looked for: uptime figures, incident timelines and deployment details." },
        { say: "Mark any opinion. A design essay by one author is that author's view, not a measurement." },
        { say: "Write your conclusion as the article describes, never as a claim about how the company's systems are built day to day." },
        { say: "Plain words used here: Platform as a Service is a ready-made place to run apps. Orchestration means coordinating several tasks in order. Multi-cloud means one tool spanning more than one cloud provider." }
      ]
    },
    commands: [],
    pitfalls: [
      "Reading a supply-chain article as proof of how the company's stores or clusters are built.",
      "Treating an end-of-life notice as the story of the whole company's tooling.",
      "Forgetting that a platform described in a blog post may be partly marketing."
    ],
    recap: [
      "Walmart Global Tech describes a planning platform that covers fulfillment centers, transport routes and stores.",
      "OneOps is described as a multi-cloud Platform as a Service tool, and its repository says it has reached end of life.",
      "Concord is described as a workflow server, the orchestration engine that connects tasks.",
      "A blog article is a description, not operating data."
    ],
    practice: [],
    sources: [
      { title: "OneOps project on GitHub (NOTICE and README)", url: "https://github.com/oneops/oneops" },
      { title: "Concord project on GitHub (README)", url: "https://github.com/walmartlabs/concord" },
      { title: "Walmart Global Tech: severe weather planning article", url: "https://tech.walmart.com/content/walmart-global-tech/en_us/blog/post/before-the-storm-walmart-supply-chain-technology-helps-teams-prepare-for-severe-weather.html" }
    ],
    facts: [
      { text: "The OneOps README describes OneOps as a multi-cloud Platform as a Service tool sponsored by WalmartLabs.", src: 0, kind: "project-description", ledger: "W-01" },
      { text: "The OneOps repository notice says the project has reached end of life and that Walmart no longer supports it.", src: 0, kind: "project-description", ledger: "W-02" },
      { text: "The Concord README describes Concord as a workflow server, the orchestration engine that connects tasks.", src: 1, kind: "project-description", ledger: "W-04" },
      { text: "A Walmart Global Tech article dated June 24, 2026 describes a supply-chain system in which real-time weather intelligence is integrated into core operational infrastructure.", src: 2, kind: "deployment-report", ledger: "W-05" },
      { text: "The same article says its systems pair machine learning and simulation tools with fulfillment and transport data to analyze weather forecasts alongside logistics data.", src: 2, kind: "deployment-report", ledger: "W-06" },
      { text: "The same article says one platform covers fulfillment centers, distribution centers, transport routes and stores, and helps teams prepare when conditions change.", src: 2, kind: "deployment-report", ledger: "W-07" }
    ],
    disclaimer: "From public sources; not insider information; not interview content. This lesson uses only the three cited pages, read on 2026-11-27, and no employee-review sites.",
    tags: ["wild", "walmart", "supply chain", "open source"]
  }
  ,
  {
    id: "WD04", module: "core", track: "wild", order: 4,
    title: "Reading public evidence about any company SRE",
    level: "core", minutes: 8,
    analogy: {
      uses: ["sre", "metric", "postmortem"],
      story: "City reliability engineers judging another city from outside must rely on public notes: a Dashboard gauge photo from one day, a Blameless inquiry written after one jam, and a help-wanted sign. Each shows a little. None shows the whole city.",
      limits: "A teaching device, not a model of any company. Real evidence can be checked against more sources, but a city picture cannot show how strong each piece really is."
    },
    bigIdea: "The three cited project pages (CMAK, FoundationDB and OneOps) share an open-source thread. They do not establish a shared SRE practice. Rank each piece of evidence before you trust it.",
    diagram: {
      title: "Sort, weigh, then note a claim",
      alt: "Four boxes left to right: a public claim, checking its kind, weighing its strength, and noting what the claim does not show.",
      spec: {
        w: 920, h: 200,
        nodes: [
          { id: "a", x: 16, y: 60, w: 150, h: 56, label: "Public claim", sub: "a page or post", kind: "actor" },
          { id: "b", x: 256, y: 60, w: 150, h: 56, label: "Check the kind", sub: "what type is it?", kind: "core" },
          { id: "c", x: 496, y: 60, w: 150, h: 56, label: "Weigh strength", sub: "stronger or weaker", kind: "tool" },
          { id: "d", x: 736, y: 60, w: 150, h: 56, label: "Note the limit", sub: "what is missing", kind: "good" }
        ],
        edges: [
          { from: "a", to: "b", label: "sort by" },
          { from: "b", to: "c", label: "weigh" },
          { from: "c", to: "d", label: "note" }
        ]
      }
    },
    flow: [
      { t: "Find one public claim", d: "Start with one sentence from a blog post, README, job posting or talk. Write down where it came from and when it was published." },
      { t: "Check its kind", d: "Decide whether it is a deployment report, a project description, a dated history or a job requirement. Each kind answers a different question." },
      { t: "Weigh its strength", d: "For how a system works, a first-hand deployment report usually counts for more than a README, and a README more than a job posting." },
      { t: "Note what is missing", d: "Write the limit beside the claim: which team, which year, which scale, and what the source does not say." }
    ],
    useCase: {
      title: "Judging three public sources the same way",
      scenario: "A learner collects one public source for each of three companies and asks what they share about SRE work. The first is a README for CMAK, a project under the yahoo GitHub organization, the second is Apple's FoundationDB README, and the third is the OneOps notice from Walmart. All three show open-source tools. None of them shows an on-call or Kubernetes practice shared by all three. The learner writes that gap down instead of guessing.",
      walkthrough: [
        { say: "Engineering blog: read the company's own engineering posts. Note the date and whether the post describes a real system or a design idea." },
        { say: "Conference talks: look for talks by the company's engineers. Note the year, the speakers and whether the talk gives real numbers and named systems." },
        { say: "Open-source repos: read the README, any NOTICE or archive status, and the release notes. Write down what the project says about itself." },
        { say: "Job postings: copy the minimum and preferred qualifications. Label them as expectations, not as a record of systems." },
        { say: "Employee-review sites: if you read them at all, count each review as one anecdote. Never build a fact on a single review." },
        { say: "Fill a grid with one row per topic and one column per company. Mark each cell as shown, not shown or unknown, and write what the evidence does not show." }
      ]
    },
    commands: [],
    pitfalls: [
      "Treating open-sourcing a tool as proof of the company's SRE practice.",
      "Copying a finding from one company's material into another company's column.",
      "Taking one employee review as a fact about how a company works.",
      "Reading a blog post's tone as evidence of how a team works day to day."
    ],
    recap: [
      "Yahoo's CMAK README describes a Kafka management tool that was renamed from Kafka Manager.",
      "Apple's FoundationDB README describes a distributed database, with a production-use statement that names no team or scale.",
      "Walmart's archived OneOps repository says the project has reached end of life.",
      "The three cited project pages (CMAK, FoundationDB, OneOps) share an open-source thread; they do not establish a shared SRE practice."
    ],
    practice: [],
    sources: [
      { title: "CMAK project on GitHub (README)", url: "https://github.com/yahoo/CMAK" },
      { title: "FoundationDB project on GitHub (README)", url: "https://github.com/apple/foundationdb" },
      { title: "OneOps project on GitHub (NOTICE and README)", url: "https://github.com/oneops/oneops" }
    ],
    facts: [
      { text: "The CMAK README describes CMAK as a tool for managing Apache Kafka clusters, previously known as Kafka Manager.", src: 0, kind: "project-description", ledger: "Y-03" },
      { text: "The CMAK README says the project was renamed and is offered to support the needs of the Kafka community.", src: 0, kind: "project-description", ledger: "Y-04" },
      { text: "The FoundationDB README describes it as a distributed database designed to handle large volumes of structured data across clusters of commodity servers.", src: 1, kind: "project-description", ledger: "A-01" },
      { text: "The FoundationDB README describes its stable releases as used in Apple's production environment, after simulation and real-cluster validation.", src: 1, kind: "project-description", ledger: "A-02" },
      { text: "The OneOps README describes OneOps as a multi-cloud Platform as a Service tool sponsored by WalmartLabs.", src: 2, kind: "project-description", ledger: "W-01" },
      { text: "The OneOps repository notice says the project has reached end of life and that Walmart no longer supports it.", src: 2, kind: "project-description", ledger: "W-02" }
    ],
    disclaimer: "From public sources; not insider information; not interview content. This lesson uses only the three cited project pages, read on 2026-11-27, and no employee-review sites.",
    tags: ["wild", "comparison", "evidence", "method"]
  }
]);
