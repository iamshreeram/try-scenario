Public-source evidence ledger for lessons WD01-WD04; sources are public pages only.
# Public-source ledger: Yahoo, Apple, Walmart (S3, lessons-r1)

Access date for all rows: 2026-11-27 (UTC, from `date -u`). Method: `curl` through the sandbox proxy. Pages were read by extracting text; no employee-review sites (Glassdoor, Blind, Reddit) were used. Every claim below was read in the fetched text. Quotes are verbatim or close paraphrase, max 25 words.

Kinds: deployment-report = company or its engineers describe running it; project-description = open-source project docs/README; historical = dated past account; job-requirement = public job posting wording.

## Yahoo (Yahoo / Yahoo Engineering / Oath / Verizon Media era)

ID | claim | URL | locator | quote | pub date | access | kind | scope notes
---|---|---|---|---|---|---|---|---
Y-01 | Screwdriver CI began as a tool to simplify interfacing with Jenkins at Yahoo, in 2012. | https://github.com/screwdriver-cd/screwdriver | "## Background" | "Screwdriver began as a hack for simplified interfacing with Jenkins at Yahoo in 2012." | undated (text gives 2012) | 2026-11-27 | historical | Project-authored history. Says nothing about Yahoo's SRE or on-call practice.
Y-02 | The Screwdriver authors say Jenkins was not stable or feasible at Yahoo's build volume, and that they rebuilt the tool in 2016. | https://github.com/screwdriver-cd/screwdriver | "## Background" | "Jenkins was not stable or feasible to use at the scale we were running builds." | undated (text gives 2016) | 2026-11-27 | historical | The 2016 rebuild text is truncated in the fetched page; only the Jenkins sentence was read in full. No Yahoo-owned source.
Y-03 | The CMAK project (formerly Kafka Manager) is a tool for managing Apache Kafka clusters. | https://github.com/yahoo/CMAK | top of README | "CMAK (previously known as Kafka Manager) is a tool for managing Apache Kafka clusters." | undated | 2026-11-27 | project-description | README does not say Yahoo currently runs it. Rename is explained in a later section.
Y-04 | The CMAK rename was made, and the project says it is offered to support the needs of the Kafka community. | https://github.com/yahoo/CMAK | section on name change (near line 243) | "CMAK is designed to be used with Apache Kafka and is offered to support the needs of the Kafka community." | undated | 2026-11-27 | project-description | Text is truncated; the "managed by" sentence was not fully read, so it is not cited.
Y-05 | Athenz is an open-source platform for X.509 certificate-based service authentication and fine-grained access control in dynamic infrastructures. | https://github.com/yahoo/athenz | top blockquote | "Athenz is an open source platform for X.509 certificate based service authentication and fine-grained access control in dynamic infrastructures." | undated | 2026-11-27 | project-description | README does not state Yahoo's internal deployment scale. athenz.io was not reachable (see blocked list).
Y-06 | The Athenz README includes setup sections for local, development and AWS production environments. | https://github.com/yahoo/athenz | section headings "Local/Development/Production Environment Setup", "AWS Production Environment Setup" | heading text only | undated | 2026-11-27 | project-description | Shows setup docs exist. Does not describe any Yahoo production run.
Y-07 | Vespa is said to be used on several large internet services that serve hundreds of thousands of queries per second. | https://github.com/yahoo/vespa (README, fetched via raw README) | intro paragraph under the "Vespa is a platform" sentence | "is used on several large internet services and apps which serve hundreds of thousands of queries from Vespa per second." | undated | 2026-11-27 | project-description | README names no company in its text. Yahoo origin is not stated in the fetched text (only a Maven group badge). vespa.ai was blocked.
Y-08 | The Vespa README says the project has been in development for many years. | https://github.com/yahoo/vespa (README) | same intro paragraph as Y-07 | "It has been in development for many years" | undated | 2026-11-27 | project-description | Development-age claim only; no Yahoo operating data.

Yahoo counts: 8 entries. historical 2 (Y-01, Y-02), deployment-report 0, project-description 6 (Y-03..Y-08).
Yahoo gaps: no Yahoo Engineering blog post was reachable (see blocked list), so no on-call, capacity or operations deployment-report was found. The Apache Traffic Server, Hadoop and Pulsar READMEs were read or checked and contain no Yahoo origin statement (Hadoop repo page had no "yahoo" string; Pulsar and ATS READMEs had no Yahoo text). Those origin claims are not recorded.

## Apple

ID | claim | URL | locator | quote | pub date | access | kind | scope notes
---|---|---|---|---|---|---|---|---
A-01 | FoundationDB is a distributed database designed to handle large volumes of structured data across clusters of commodity servers. | https://github.com/apple/foundationdb | README intro paragraph | "designed to handle large volumes of structured data across clusters of commodity servers" | undated | 2026-11-27 | project-description | Project description only. Not about Apple's internal fleet size.
A-02 | The FoundationDB README states its stable releases are used in Apple's production environment after simulation and real-cluster validation. | https://github.com/apple/foundationdb | "### Latest Stable Releases" | "used in our production environment" | undated | 2026-11-27 | project-description | Only Apple-authored statement of production use found. Does not name the service, team, or scale. Treat as project claim.
A-03 | FoundationDB publishes a release-branch table with status labels (Supported, Bug Fixes) per branch. | https://github.com/apple/foundationdb | "Latest Production Release" table | "| 7.3 | 7.3.77 | Bug Fixes |" (branch 8.0 and 7.4 marked Supported) | undated | 2026-11-27 | project-description | Release-policy fact only.
A-04 | Apple's job posting for "Site Reliability Engineer - Kafka" (Apple Service Engineering, Data Streaming SRE) asks for engineers who build processes, tools and automation for managing distributed systems in production. | https://jobs.apple.com/en-us/details/200674028-3337/site-reliability-engineer-kafka?team=SFTWR | jobSummary field | "looking for Site Reliability Engineers with experience developing processes, tools, and automation for managing distributed systems in production environments." | page date field 2026-07-24 (field name not confirmed) | 2026-11-27 | job-requirement | Posting wording only. Says nothing about Apple's actual Kafka scale or tooling.
A-05 | The same Kafka SRE posting lists 5+ years of operating internet-facing production services, with deployments, on-call and incident management, as a minimum qualification. | https://jobs.apple.com/en-us/details/200674028-3337/site-reliability-engineer-kafka?team=SFTWR | minimumQualifications field | "5 or more years of experience in support of internet-facing production services and distributed systems via deployments, On Call and Incident Management." | page date field 2026-07-24 | 2026-11-27 | job-requirement | Requirement text is truncated in the page extract; only the quoted clause was read in full.
A-06 | Apple's Media Platforms Senior SRE posting says the team will help move services to modern cloud infrastructure and Kubernetes microservices, with observability tools. | https://jobs.apple.com/en-us/details/200685081-0836/senior-site-reliability-engineer?team=SFTWR | jobSummary field | "help transition to modern Cloud infrastructure and Kubernetes micro-services and work with state of the art observability tools" | page date field 2026-09-23 | 2026-11-27 | job-requirement | Posting intent, not an account of running Kubernetes at Apple.
A-07 | The same Senior SRE posting lists familiarity with container orchestration with Kubernetes as a preferred qualification. | https://jobs.apple.com/en-us/details/200685081-0836/senior-site-reliability-engineer?team=SFTWR | preferredQualifications field | "Familiarity with microservices architecture and container orchestration with Kubernetes" | page date field 2026-09-23 | 2026-11-27 | job-requirement | Preferred-qualification wording only.
A-08 | Apple's SRE posting for a cloud-infrastructure team (Site Reliability Engineer, on-prem and public cloud) requires having deployed and operated Kubernetes, ECS or EKS. | https://jobs.apple.com/en-us/details/200636310-3543/site-reliability-engineer-sre?team=SFTWR | minimumQualifications field | "Have deployed and operated schedulers such as Kubernetes, AWS ECS or EKS" | page date field 2025-12-11 | 2026-11-27 | job-requirement | Requirement wording. Other text in the same posting is truncated.
A-09 | Apple's Customer Systems SRE posting describes designing and running reliable, secure cloud infrastructure for customer-facing services, using infrastructure as code and monitoring. | https://jobs.apple.com/en-us/details/200647012-1052/site-reliability-engineer?team=SFTWR | description field | "design, build and deliver highly scalable, reliable, secure cloud infrastructure which powers the applications and services used by Apple's customers every day." | page date field 2026-09-01 | 2026-11-27 | job-requirement | Posting wording only.
A-10 | The same Customer Systems SRE posting lists troubleshooting production issues during on-call rotations as a preferred qualification. | https://jobs.apple.com/en-us/details/200647012-1052/site-reliability-engineer?team=SFTWR | preferredQualifications field | "Troubleshooting of application specific, network, system & performance issues in production during on-call rotations" | page date field 2026-09-01 | 2026-11-27 | job-requirement | Preferred-qualification wording only.

Apple counts: 10 entries. project-description 3 (A-01..A-03), job-requirement 7 (A-04..A-10), deployment-report 0, historical 0.
Apple gaps: no Apple-authored engineering blog, KubeCon, SREcon or Cassandra Summit talk was checked. No search tool was available, and developer.apple.com was reachable but not read. Apple's public infra evidence here is thin and mostly job postings. The apple/container repo was listed but not read, so no claim is taken from it.

## Walmart (Walmart / Walmart Global Tech / WalmartLabs)

ID | claim | URL | locator | quote | pub date | access | kind | scope notes
---|---|---|---|---|---|---|---|---
W-01 | OneOps is a multi-cloud Platform as a Service tool sponsored by WalmartLabs. | https://github.com/oneops/oneops | README, after the NOTICE block | "OneOps is a multi-cloud Platform as a Service tool sponsored by WalmartLabs." | undated | 2026-11-27 | project-description | Describes the tool, not Walmart's fleet. oneops.com was blocked.
W-02 | The OneOps repo is archived. Walmart says it owned and maintained the project and no longer supports it (end of life). | https://github.com/oneops/oneops | top "# NOTICE" block | "This project has reached its end of life and Walmart no longer supports this project." | undated | 2026-11-27 | project-description | Lifecycle notice. No reason or date given in the fetched text.
W-03 | The walmartlabs/gozer library parses X12 EDI formats, mainly for the supply-chain sector. | https://github.com/walmartlabs/gozer | README intro | "provides Java based classes that can parse various X12 file formats" | undated | 2026-11-27 | project-description | Not SRE or infrastructure. Included only as one example of a Walmart-org public repo (org listing showed 10 repos on page one; not all were read).
W-04 | Concord is described as a workflow server, the orchestration engine that connects tasks. | https://github.com/walmartlabs/concord | README intro | "Concord is a workflow server. It is the orchestration engine that connects" | undated | 2026-11-27 | project-description | The README does not say it runs at Walmart. The repo is under the walmartlabs org. This is not Looper (Looper repo returned 404).
W-05 | Walmart Global Tech describes a supply-chain platform that ingests real-time weather intelligence into core operational systems. | https://tech.walmart.com/content/walmart-global-tech/en_us/blog/post/before-the-storm-walmart-supply-chain-technology-helps-teams-prepare-for-severe-weather.html | article body, opening section | "system where real-time weather intelligence seamlessly integrates with our core operational infrastructure" | June 24, 2026 | 2026-11-27 | deployment-report | Supply-chain planning system, not compute or cloud infrastructure. Text may be partly marketing.
W-06 | The same article says the system pairs machine learning and simulation tools with fulfillment and transport data. | same URL as W-05 | body, forecasting paragraph | "By pairing machine learning with advanced simulation tools, our systems analyze fluid weather forecasts alongside logistics data" | June 24, 2026 | 2026-11-27 | deployment-report | Same scope limit as W-05. No uptime or incident data.
W-07 | The same article says one platform coordinates fulfillment centers, distribution centers, transport routes and stores, and helps teams prepare when conditions change. | same URL as W-05 | body, "same platform" paragraph | "The same platform that helps move products efficiently under normal conditions also helps teams prepare when conditions change." | June 24, 2026 | 2026-11-27 | deployment-report | Describes the planning platform only. No store-edge compute details.
W-08 | A Walmart Global Tech essay argues global platforms are more resilient when language, formatting and compliance are design inputs. | https://tech.walmart.com/content/walmart-global-tech/en_us/blog/post/designing-platforms-for-global-scale.html | essay body (author: Yoram Vardi) | "Global platforms are more resilient when language, formatting, and compliance are treated as structural concerns" | April 8, 2026 | 2026-11-27 | deployment-report | Design essay, not operations data. Use only as an opinion from a Walmart author.

Walmart counts: 8 entries. project-description 4 (W-01..W-04), deployment-report 4 (W-05..W-08), historical 0 (OneOps EOL in W-02 is a lifecycle notice, not counted as historical).
Walmart gaps: medium.com/walmartglobaltech is blocked by the proxy (407). No Kubernetes, KubeCon, CNCF, Black Friday, peak-event, on-call or SRE article was found in the tech.walmart.com index (zero hits for those terms in the listing text). Looper: github.com/walmartlabs/looper returned 404 and no Looper repo appeared in the org listing; Looper is thin evidence. Store-edge infrastructure: thin. The index listed 15 articles from 2026; only W-05 and W-08 were read in full.

## Blocked or unreachable sources

- Proxy returned 407 (not on allowlist): vespa.ai, athenz.io (000 at first check, not confirmed), screwdriver.cd (000, not confirmed), hadoop.apache.org, pulsar.apache.org, trafficserver.apache.org (000, not confirmed), foundationdb.org, oneops.com, yahooeng.tumblr.com, medium.com/walmartglobaltech, cncf.io.
- engineering.yahoo.com: DNS not resolvable through the proxy (502).
- www.yahoo.com: 429 (rate limited); not read.
- kubernetes.io/case-studies: 404 at the URL tried; not read.
- Reachable and read: github.com (repos above), raw.githubusercontent.com READMEs, jobs.apple.com (search and detail pages), tech.walmart.com (index and two articles).

## Thin areas (lessons must stay narrow here)

- Yahoo operations, on-call, capacity and SRE practice: no reachable Yahoo-authored source. Only tool-origin history (Y-01, Y-02) and project READMEs.
- Apple SRE practice in its own words: none found. Apple evidence is job postings (A-04..A-10) and FoundationDB README text (A-01..A-03). No Apple KubeCon, SREcon or Cassandra talk was checked.
- Walmart Kubernetes, peak events, Looper, and store edge: no solid evidence in reachable sources.
- Cross-company practice comparisons: no source supports the same operational topic for all three companies.

## LESSON FIT

WD01 (Yahoo), safe to teach, narrowly framed as tool origin and project history:
- Y-01, Y-02 (Screwdriver origin and why Jenkins was replaced)
- Y-03, Y-04 (CMAK: Kafka management tool, renamed and open-sourced)
- Y-05 (Athenz as an open-source authorization platform)
- Y-07 (Vespa scale claim, project-authored)
Do not teach Yahoo on-call, capacity, or SRE practice; no reachable Yahoo source supports it.

WD02 (Apple), safe to teach, framed as stated requirements and project docs:
- A-01, A-02 (FoundationDB description and production-use claim, project-authored)
- A-04, A-05 (Kafka SRE role: production operations, on-call, incident management)
- A-08 (Kubernetes/ECS/EKS deployment and operation required)
- A-10 (production on-call troubleshooting as a preferred skill)
Teach these as job-posting expectations, not as descriptions of Apple's running systems.

WD03 (Walmart), safe to teach, framed as published platforms and design views:
- W-01, W-02 (OneOps: multi-cloud PaaS, later end-of-life)
- W-04 (Concord workflow server; do not claim it runs at Walmart)
- W-05, W-07 (supply-chain planning platform as described by Walmart Global Tech)
- W-08 (design essay on global platform resilience, opinion)
Do not teach Walmart Kubernetes, Looper, peak events, or store edge; no solid evidence.

WD04 (common threads), only patterns evidenced for every company compared:
- No operational pattern (on-call, Kubernetes, Kafka, CI) is evidenced for all three. Yahoo has Kafka tooling (Y-03) and CI (Y-01); Apple has Kafka and Kubernetes postings (A-04, A-08); Walmart has none for those.
- Pattern evidenced for all three: publishing infrastructure as open source with a project-authored description. Yahoo: Y-03, Y-05, Y-07. Apple: A-01. Walmart: W-01, W-04. Lesson must say this is about open-sourcing tools, not about SRE practice.
- Pattern of project lifecycle (rename or end-of-life): Yahoo (Y-04, CMAK rename) and Walmart (W-02, OneOps EOL). Apple has no evidence. So this is a two-company comparison only: Yahoo vs Walmart, using Y-04 and W-02.

## Counts summary

- Yahoo: 8 entries. historical 2, deployment-report 0, project-description 6. Target of 3 deployment-report/historical NOT met.
- Apple: 10 entries. project-description 3, job-requirement 7, deployment-report 0, historical 0. Target of 3 deployment-report/historical NOT met; no public Apple deployment account found in reachable sources.
- Walmart: 8 entries. project-description 4, deployment-report 4, historical 0. Target met for deployment-report.
