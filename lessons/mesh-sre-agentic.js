/* Packet City lessons: mesh, sre and agentic tracks (core module). ASCII only. */
(window.SRE_LESSONS = window.SRE_LESSONS || []).push(...[
  {
    id: 'IS01',
    module: 'core',
    track: 'mesh',
    order: 1,
    title: 'A concierge at every door',
    level: 'starter',
    minutes: 6,
    analogy: {
      uses: ['mesh', 'sidecar', 'istiod', 'pod'],
      story: 'A Region has many Apartment buildings. A Courier security network runs across all of them. Each Apartment has a Concierge at every door that handles every parcel going in and out. The Courier authority HQ hands every concierge its rules and ID papers.',
      limits: 'Real pods have no front door, and a sidecar is a real program that uses CPU and memory and adds a small delay. The picture hides that cost, which the mesh always pays.'
    },
    bigIdea: 'Sidecar mode normally adds one proxy to each pod, shared by all app containers in that pod. istiod gives each proxy the rules and certificates its workload needs. Ambient mode (IS03) has no sidecars.',
    diagram: {
      title: 'Sidecars, one app container per pod',
      alt: 'Example with one app container per pod. Left to right: App A, Sidecar A, Sidecar B, App B. Sidecar A sends the request to Sidecar B, and App B receives it. istiod sits above and sends rules and certificates to both sidecars.',
      spec: {
        w: 840,
        h: 240,
        nodes: [
          { id: 'appa', x: 20, y: 150, w: 130, h: 56, label: 'App A', sub: 'Pod A', kind: 'actor' },
          { id: 'sida', x: 240, y: 150, w: 130, h: 56, label: 'Sidecar A', sub: 'Concierge', kind: 'net' },
          { id: 'sidb', x: 460, y: 150, w: 130, h: 56, label: 'Sidecar B', sub: 'Concierge', kind: 'net' },
          { id: 'appb', x: 690, y: 150, w: 130, h: 56, label: 'App B', sub: 'Pod B', kind: 'actor' },
          { id: 'ist', x: 300, y: 20, w: 180, h: 56, label: 'istiod', sub: 'Courier authority HQ', kind: 'core' }
        ],
        edges: [
          { from: 'appa', to: 'sida', label: 'out' },
          { from: 'sida', to: 'sidb', label: 'mTLS' },
          { from: 'sidb', to: 'appb', label: 'in' },
          { from: 'ist', to: 'sida', label: 'rules' },
          { from: 'ist', to: 'sidb', label: 'certs' }
        ]
      }
    },
    flow: [
      { t: 'An app sends a request', d: 'App A wants to call App B. It sends the request as it always would, without knowing a mesh exists.' },
      { t: 'Its concierge takes the parcel', d: 'Sidecar A, the concierge at the App A door, catches the request before it leaves the Apartment.' },
      { t: 'Concierges deliver to each other', d: 'Sidecar A sends the request to Sidecar B over a connection where each side proves who it is.' },
      { t: 'The receiving concierge hands over', d: 'Sidecar B checks the request against its rules, then passes it to App B in the same Apartment.' },
      { t: 'istiod keeps every concierge updated', d: 'istiod, the Courier authority HQ, pushes routing rules and certificates to every sidecar, so each one follows the plan for its own workload.' }
    ],
    useCase: {
      title: 'Is the mesh on, and is it healthy?',
      scenario: 'A checkout service in the shop namespace has 40 pods. After a platform change, p99 latency rose by 15 ms, and each pod now shows an extra container and about 60 MB more memory. The on-call engineer must check, without changing anything, whether sidecars are injected, whether istiod is healthy, and whether every proxy has the latest config.',
      walkthrough: [
        {
          say: 'Check that the control plane runs. istiod is the Courier authority HQ, so it should be up before anything else.',
          cmd: { c: 'kubectl get pods -n istio-system', d: 'Lists pods in istio-system, the default namespace for the Istio control plane.', priv: 'none', effect: 'read-only' },
          expect: 'An istiod pod shows Running with READY 1/1.'
        },
        {
          say: 'Check which namespaces ask for sidecars. The label istio-injection=enabled turns on automatic injection for new pods. Some installs use a revision label, istio.io/rev, instead. Use the label your install documents, not both.',
          cmd: { c: 'kubectl get ns --show-labels', d: 'Lists namespaces with all their labels, so you can see the injection label.', priv: 'none', effect: 'read-only' },
          expect: 'The shop namespace lists istio-injection=enabled.'
        },
        {
          say: 'Check one pod by its container names, not only its READY count. Look for istio-proxy next to the app container. A pod can have two app containers, or a proxy that is present but not ready.',
          cmd: { c: "kubectl get pod my-pod -n shop -o 'jsonpath={.spec.containers[*].name} {.spec.initContainers[*].name}'", d: 'Prints container names of one pod, including init containers that act as native sidecars. my-pod is a placeholder.', priv: 'none', effect: 'read-only' },
          expect: 'The output includes istio-proxy next to the app container name.'
        },
        {
          say: 'Check that every sidecar has the config that istiod last sent.',
          cmd: { c: 'istioctl proxy-status', d: 'Lists each proxy and whether its config is in sync with istiod.', priv: 'none', effect: 'read-only' },
          expect: 'Each row shows SYNCED in the CDS, LDS, EDS and RDS columns.'
        },
        {
          say: 'Ask the analyzer for common mistakes across all namespaces.',
          cmd: { c: 'istioctl analyze -A', d: 'Checks Istio configuration in every namespace and prints warnings. It does not change anything.', priv: 'none', effect: 'read-only' },
          expect: 'Either no validation issues, or a short list of warnings to read.'
        }
      ]
    },
    commands: [
      { c: 'istioctl version', d: 'Shows the istioctl client version and, if it can reach the cluster, the control plane and proxy versions.', priv: 'none', effect: 'read-only' },
      { c: 'istioctl proxy-status', d: 'Lists each sidecar and whether its config is SYNCED with istiod.', priv: 'none', effect: 'read-only' },
      { c: 'kubectl get pods -n istio-system', d: 'Shows the istiod control plane pods in the default Istio namespace.', priv: 'none', effect: 'read-only' },
      { c: 'kubectl get ns --show-labels', d: 'Lists namespaces and their labels. Look for istio-injection=enabled.', priv: 'none', effect: 'read-only' },
      { c: "kubectl get pod my-pod -n shop -o 'jsonpath={.spec.containers[*].name} {.spec.initContainers[*].name}'", d: 'Prints container names of one pod, to check for the istio-proxy sidecar. my-pod is a placeholder.', priv: 'none', effect: 'read-only' },
      { c: 'istioctl analyze -A', d: 'Checks all namespaces for common Istio configuration mistakes. Read-only.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Assuming a namespace label fixes old pods: injection happens when a pod is created, so existing pods need a restart before they get a sidecar.',
      'Forgetting the mesh costs CPU, memory and one extra hop per call. Measure latency and memory before and after turning it on.',
      'Treating istiod as optional: when it is down, existing proxies keep their last config, but new config and new certificates stop arriving.'
    ],
    recap: [
      'In sidecar mode, a pod gets one proxy shared by its app containers, plus a control plane.',
      'Sidecars carry the traffic. istiod pushes rules and certificates to them.',
      'Injection usually switches on per namespace by a label and applies when pods start.',
      'Each sidecar adds CPU, memory and a hop, so measure the cost.'
    ],
    practice: [],
    sources: [
      { title: 'Istio: What is Istio?', url: 'https://istio.io/latest/docs/concepts/what-is-istio/' },
      { title: 'Istio: Architecture', url: 'https://istio.io/latest/docs/ops/deployment/architecture/' },
      { title: 'Istio: Sidecar injection', url: 'https://istio.io/latest/docs/setup/additional-setup/sidecar-injection/' }
    ],
    tags: ['mesh', 'sidecar', 'istiod', 'injection']
  },
  {
    id: 'IS02',
    module: 'core',
    track: 'mesh',
    order: 2,
    title: 'Roundabout signs',
    level: 'core',
    minutes: 8,
    analogy: {
      uses: ['routerule', 'service', 'sidecar', 'mesh'],
      story: 'Roundabout signs and delivery policy decide which road each parcel takes and how many retries are allowed. A Front desk with a permanent phone number is the name callers use. Each Concierge at every door follows these rules, which the Courier security network hands out.',
      limits: 'A road sign does not stop traffic or count parcels. A real route rule is only text in a config object, and the sidecars must receive it before it has any effect.'
    },
    bigIdea: 'Traffic rules live in config objects: a VirtualService chooses where a request goes, and a DestinationRule defines the groups it can reach and how to balance them.',
    diagram: {
      title: 'A 90 and 10 split at the route',
      alt: 'A caller sends a request to the VirtualService route rule. The route sends 90 percent to the v1 subset, which is stable, and 10 percent to the v2 subset, which is the canary.',
      spec: {
        w: 680,
        h: 240,
        nodes: [
          { id: 'caller', x: 20, y: 90, w: 140, h: 56, label: 'Caller', sub: 'any pod', kind: 'actor' },
          { id: 'vs', x: 230, y: 90, w: 150, h: 56, label: 'VirtualService', sub: 'routing rule', kind: 'core' },
          { id: 'v1', x: 480, y: 30, w: 180, h: 56, label: 'v1 subset', sub: '90 percent', kind: 'good' },
          { id: 'v2', x: 480, y: 150, w: 180, h: 56, label: 'v2 subset', sub: '10 percent canary', kind: 'warn' }
        ],
        edges: [
          { from: 'caller', to: 'vs', label: 'request' },
          { from: 'vs', to: 'v1', label: '90%' },
          { from: 'vs', to: 'v2', label: '10%' }
        ]
      }
    },
    flow: [
      { t: 'The caller sends a request', d: 'A pod calls a service by its name. Its sidecar catches the request before it leaves the pod.' },
      { t: 'The route rule is matched', d: 'The VirtualService checks its rules in order, for example a header match first, then the weights.' },
      { t: 'The weights pick a subset', d: 'Of normal traffic, 90 percent goes to the v1 subset and 10 percent goes to the v2 canary subset.' },
      { t: 'Retries and timeouts apply', d: 'The route can allow a few retries and a timeout. Each retry is another attempt that adds load.' },
      { t: 'The DestinationRule finds pods', d: 'A DestinationRule maps the subset names to pod labels. If no pod matches the labels, the caller gets a 503.' }
    ],
    useCase: {
      title: 'The canary got more than its share',
      scenario: 'A team sends 10 percent of checkout traffic to a v2 canary, but dashboards show about 28 percent of attempts on v2. The v2 pods fail 90 percent of the time with 503, and the route retries up to 3 times on 5xx. In a 1000-request window, v1 gets 900 first attempts and v2 gets 100 first attempts. Retries add 90, 81 and 73 more v2 attempts, so v2 handles 344 of 1244 attempts.',
      walkthrough: [
        {
          say: 'Read the route rules for this namespace in full. -o yaml shows the weights, retries and subset selectors that a short table hides.',
          cmd: { c: 'kubectl get virtualservice,destinationrule -n my-ns -o yaml', d: 'Prints the full VirtualService and DestinationRule objects in my-ns as YAML, so every field is visible. Read-only.', priv: 'none', effect: 'read-only' },
          expect: 'The checkout VirtualService lists destinations with weight 90 and weight 10, and the DestinationRule lists subsets v1 and v2 with label selectors.'
        },
        {
          say: 'Ask the analyzer whether the rules in one namespace are consistent, such as subset names that do not exist.',
          cmd: { c: 'istioctl analyze -n my-ns', d: 'Checks Istio config in my-ns, a placeholder namespace, and prints warnings.', priv: 'none', effect: 'read-only' },
          expect: 'A warning names the VirtualService if a subset has no matching DestinationRule.'
        },
        {
          say: 'Check the routes that one proxy really has, not only the YAML that was applied.',
          cmd: { c: 'istioctl proxy-config routes my-pod -n my-ns -o json', d: 'Prints the route table that the sidecar of my-pod received, as JSON. The JSON shows each weighted cluster and its weight. my-pod is a placeholder.', priv: 'none', effect: 'read-only' },
          expect: 'The checkout route lists two weighted clusters, with weight 90 and weight 10.'
        },
        {
          say: 'Check that a cluster exists for v2. A missing cluster means that subset was never pushed to this proxy.',
          cmd: { c: 'istioctl proxy-config clusters my-pod -n my-ns', d: 'Lists the upstream clusters known to the sidecar of my-pod, including subsets.', priv: 'none', effect: 'read-only' },
          expect: 'A cluster named for the v2 subset appears in the list.'
        },
        {
          say: 'Check the endpoints of the v2 cluster. A cluster that exists with no HEALTHY endpoints is a common cause of 503 no healthy upstream.',
          cmd: { c: 'istioctl proxy-config endpoints my-pod -n my-ns', d: 'Lists endpoints the sidecar knows, with their cluster and health status. my-pod is a placeholder.', priv: 'none', effect: 'read-only' },
          expect: 'The v2 rows show HEALTHY. No v2 rows, or only UNHEALTHY ones, means no healthy upstream.'
        }
      ]
    },
    commands: [
      { c: 'kubectl get virtualservice,destinationrule -n my-ns -o yaml', d: 'Prints routing and subset objects in my-ns as full YAML, with weights and selectors. Read-only.', priv: 'none', effect: 'read-only' },
      { c: 'istioctl analyze -n my-ns', d: 'Checks one namespace for broken or inconsistent Istio config. my-ns is a placeholder.', priv: 'none', effect: 'read-only' },
      { c: 'istioctl proxy-config routes my-pod -n my-ns -o json', d: 'Shows the weighted routes one sidecar actually uses, as JSON. my-pod is a placeholder.', priv: 'none', effect: 'read-only' },
      { c: 'istioctl proxy-config clusters my-pod -n my-ns', d: 'Shows the upstream clusters and subsets one sidecar knows about.', priv: 'none', effect: 'read-only' },
      { c: 'istioctl proxy-config endpoints my-pod -n my-ns', d: 'Shows endpoints per cluster with health status. Use it to tell an empty subset from a missing one.', priv: 'none', effect: 'read-only' },
      { c: 'kubectl get pods -n my-ns --show-labels', d: 'Shows pod labels, so you can compare them with the subset labels in the DestinationRule.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Assuming weights count requests: retries re-send failed attempts, so a failing canary can take a larger share of attempts than its weight.',
      'Stacking retries at several layers: 3 retries at each of 3 layers can mean up to 4 x 4 x 4 = 64 attempts reaching the bottom layer.',
      'Setting a child timeout longer than the parent timeout: the outer timer fires first, and the inner work is wasted. Timeouts must nest, with each inner limit shorter than the outer one.',
      'Writing a subset label that no pod has: the route exists, but the subset is empty and callers see 503 no healthy upstream.'
    ],
    recap: [
      'A VirtualService decides where a request goes, using matches and weights.',
      'A DestinationRule names subsets and how to balance and protect them.',
      'Retries and timeouts are set on the route and multiply across layers.',
      'Check the proxy routes and clusters, because the applied YAML can differ from what a sidecar has.'
    ],
    practice: ['S06'],
    sources: [
      { title: 'Istio: Traffic management concepts', url: 'https://istio.io/latest/docs/concepts/traffic-management/' },
      { title: 'Istio: VirtualService reference', url: 'https://istio.io/latest/docs/reference/config/networking/virtual-service/' },
      { title: 'Istio: DestinationRule reference', url: 'https://istio.io/latest/docs/reference/config/networking/destination-rule/' }
    ],
    tags: ['mesh', 'routing', 'canary', 'retries']
  },
  {
    id: 'IS03',
    module: 'core',
    track: 'mesh',
    order: 3,
    title: 'Show your ID',
    level: 'advanced',
    minutes: 10,
    analogy: {
      uses: ['mtls', 'istiod', 'sidecar', 'ambient', 'trace'],
      story: 'Both sides show ID before the sealed envelope is opened. The Courier authority HQ gives each Concierge at every door an ID card and renews it on its own. A Shared concierge desk per city can run the same ID checks in ambient mode. Each Parcel tracking sticker records what happened, if the office has been asked to keep one.',
      limits: 'Real ID cards are short-lived certificates renewed by software, and nobody looks at a face. Ambient desks split the work differently from sidecars, so the picture is only a rough guide.'
    },
    bigIdea: 'In a mesh, each workload gets a certificate for its identity. Traffic between workloads can be encrypted and checked against policy, and the proxies can record what they saw.',
    diagram: {
      title: 'Both sides show ID, then a policy check',
      alt: 'istiod gives Concierge A and Concierge B their ID certificates. Concierge A calls Concierge B over mTLS. Concierge B checks the policy before App B, and it can send traces to a Telemetry box if that is configured.',
      spec: {
        w: 680,
        h: 310,
        nodes: [
          { id: 'ist', x: 300, y: 20, w: 180, h: 56, label: 'istiod', sub: 'issues ID certs', kind: 'core' },
          { id: 'ca', x: 40, y: 150, w: 150, h: 56, label: 'Concierge A', sub: 'client side', kind: 'net' },
          { id: 'cb', x: 260, y: 150, w: 150, h: 56, label: 'Concierge B', sub: 'server side', kind: 'net' },
          { id: 'app', x: 480, y: 150, w: 150, h: 56, label: 'App B', sub: 'server pod', kind: 'actor' },
          { id: 'tel', x: 260, y: 240, w: 150, h: 56, label: 'Telemetry', sub: 'if configured', kind: 'store' }
        ],
        edges: [
          { from: 'ist', to: 'ca', label: 'ID cert' },
          { from: 'ist', to: 'cb', label: 'ID cert' },
          { from: 'ca', to: 'cb', label: 'mTLS' },
          { from: 'cb', to: 'app', label: 'policy' },
          { from: 'cb', to: 'tel', label: 'optional', style: 'dashed' }
        ]
      }
    },
    flow: [
      { t: 'istiod issues identities', d: 'istiod, the Courier authority HQ, gives each workload a short-lived certificate that names its identity. Renewal is automatic. That is the normal safety mechanism, not instant revocation.' },
      { t: 'Both sides show ID', d: 'When Concierge A calls Concierge B, each side presents its certificate. This is mTLS, and both sides must prove who they are.' },
      { t: 'Policy decides who may call', d: 'An AuthorizationPolicy on the receiving side allows or denies the call based on identity and other rules, before the app sees it.' },
      { t: 'The app gets the parcel', d: 'If the call is allowed, Concierge B hands the request to App B. If it is denied, the caller gets an error and the app never sees it.' },
      { t: 'Telemetry, if configured', d: 'Proxies can emit metrics by default. Access logs and trace spans appear only when telemetry is configured, and a connected trace also needs the app to pass trace headers.' }
    ],
    useCase: {
      title: 'Who may call the payments service?',
      scenario: 'A reporting job in the reports namespace can reach a payments pod in the pay namespace, and it should not be able to. Security asks for proof that only the checkout service can call payments, and that traffic between them is encrypted. The team checks the mesh settings without changing anything, and they must answer with evidence from the cluster.',
      walkthrough: [
        {
          say: 'List PeerAuthentication in pay, in full. Modes: UNSET inherits the parent setting, PERMISSIVE accepts plain and mTLS, STRICT accepts only mTLS, DISABLE turns mTLS off. The most specific applies: workload selector over namespace over mesh.',
          cmd: { c: 'kubectl get peerauthentication -n pay -o yaml', d: 'Prints each PeerAuthentication rule in pay as YAML, including spec.mtls.mode and any portLevelMtls. Read-only.', priv: 'none', effect: 'read-only' },
          expect: 'spec.mtls.mode is STRICT, PERMISSIVE, DISABLE or UNSET. An empty or UNSET mode inherits from the parent.'
        },
        {
          say: 'Read the AuthorizationPolicy rules in pay in full. Look at the selector, the action (ALLOW or DENY) and the principals, which name service accounts. Two ALLOW policies that match the same pod let both callers through.',
          cmd: { c: 'kubectl get authorizationpolicy -n pay -o yaml', d: 'Prints each AuthorizationPolicy in pay as YAML, with selector, action and principals. Read-only.', priv: 'none', effect: 'read-only' },
          expect: 'A policy shows action ALLOW and principals such as cluster.local/ns/shop/sa/checkout.'
        },
        {
          say: 'Read the root namespace too, usually istio-system. Its PeerAuthentication sets the mesh default. A policy there with no selector applies mesh-wide, so a broad ALLOW can admit callers beyond checkout.',
          cmd: { c: 'kubectl get peerauthentication,authorizationpolicy -n istio-system -o yaml', d: 'Prints mesh-wide PeerAuthentication and AuthorizationPolicy objects from the root namespace, as YAML. Read-only.', priv: 'none', effect: 'read-only' },
          expect: 'Policies without a selector apply mesh-wide. Check each one for ALLOW rules and their principals.'
        },
        {
          say: 'Check the caller side too. Authorization principals match service accounts, so read the service account of the checkout pod, not the pod name.',
          cmd: { c: "kubectl get pod checkout-pod -n shop -o 'jsonpath={.spec.serviceAccountName}'", d: 'Prints the service account the calling checkout pod runs as. checkout-pod is a placeholder.', priv: 'none', effect: 'read-only' },
          expect: 'Prints the checkout service account name, which the principal must match.'
        },
        {
          say: 'Check the certificates one proxy holds. This shows certificate status and validity dates. It does not list which callers are allowed.',
          cmd: { c: 'istioctl proxy-config secret my-pod -n pay', d: 'Lists certificates held by the sidecar of my-pod, with status and validity dates. my-pod is a placeholder.', priv: 'none', effect: 'read-only' },
          expect: 'Rows show a STATUS and a NOT AFTER date later than today.'
        },
        {
          say: 'Check the port a call hits. portLevelMtls works only when the policy has a workload selector, and it applies to workload ports, not Service ports. DISABLE on 8080 leaves that port plain.',
          cmd: { c: "kubectl get pod my-pod -n pay -o 'jsonpath={.spec.containers[*].ports[*].containerPort}'", d: 'Prints the container ports of my-pod, the workload ports that portLevelMtls matches. my-pod is a placeholder.', priv: 'none', effect: 'read-only' },
          expect: 'Lists the container ports, for example 8080 and 9090.'
        },
        {
          say: 'Write down what config shows. With no ALLOW policy applying, all callers pass except those a DENY blocks. Once any ALLOW applies, only matched callers pass. Config does not prove real calls or encryption; test on a non-production copy.',
          cmd: { c: 'istioctl version', d: 'Shows client and control plane versions, so you read the docs for your release.', priv: 'none', effect: 'read-only' },
          expect: 'Client and control plane versions are printed.'
        }
      ]
    },
    commands: [
      { c: 'kubectl get peerauthentication -n pay -o yaml', d: 'Shows PeerAuthentication mTLS rules in pay, in full. Read-only.', priv: 'none', effect: 'read-only' },
      { c: 'kubectl get authorizationpolicy -n pay -o yaml', d: 'Shows who may call the workloads in pay, with principals. Read-only.', priv: 'none', effect: 'read-only' },
      { c: "kubectl get pod checkout-pod -n shop -o 'jsonpath={.spec.serviceAccountName}'", d: 'Prints the service account a calling pod runs as. checkout-pod is a placeholder.', priv: 'none', effect: 'read-only' },
      { c: 'kubectl get peerauthentication,authorizationpolicy -n istio-system -o yaml', d: 'Shows mesh-wide policies in the root namespace, as YAML. Read-only.', priv: 'none', effect: 'read-only' },
      { c: "kubectl get pod my-pod -n pay -o 'jsonpath={.spec.containers[*].ports[*].containerPort}'", d: 'Prints container ports of a payments pod, to match against portLevelMtls. my-pod is a placeholder.', priv: 'none', effect: 'read-only' },
      { c: 'istioctl proxy-config secret my-pod -n pay', d: 'Shows certificate status and validity held by one sidecar. It is not a list of allowed callers.', priv: 'none', effect: 'read-only' },
      { c: 'istioctl version', d: 'Prints the istioctl and control plane versions, so you read the right docs.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Switching to STRICT before every caller is in the mesh: plain-text clients then fail. Check PERMISSIVE traffic first, then tighten.',
      'Treating mTLS as permission: mTLS proves who is calling, but an AuthorizationPolicy must still say who is allowed.',
      'Assuming ambient mode works like sidecars: it uses a per-node ztunnel for mTLS and optional waypoints for L7, and features and CLI output differ by Istio version.',
      'Calling the mesh secure from config alone: reading YAML does not prove that every path is encrypted or that a denied caller is blocked. Test real calls from each caller on a non-production copy.'
    ],
    recap: [
      'mTLS gives each workload a certificate issued by istiod, which renews automatically.',
      'PERMISSIVE accepts plain and mTLS traffic. STRICT accepts only mTLS.',
      'AuthorizationPolicy decides who may call. Identity alone is not permission.',
      'Proxies emit metrics by default; logs and traces need configuration. Check your Istio version before you trust a command.'
    ],
    practice: [],
    sources: [
      { title: 'Istio: Security concepts', url: 'https://istio.io/latest/docs/concepts/security/' },
      { title: 'Istio: Ambient mode overview', url: 'https://istio.io/latest/docs/ambient/overview/' },
      { title: 'Istio: Distributed tracing task', url: 'https://istio.io/latest/docs/tasks/observability/distributed-tracing/' }
    ],
    tags: ['mesh', 'mtls', 'authorization', 'telemetry', 'ambient']
  },
  {
    id: 'SR01',
    module: 'core',
    track: 'sre',
    order: 1,
    title: 'Promises to citizens',
    level: 'starter',
    minutes: 6,
    analogy: {
      uses: ['sre', 'sli', 'slo', 'errorbudget'],
      story: 'City reliability engineers measure each service with a Measuring tape. The Promise to citizens sets the target for that tape. The Allowed broken-promise allowance says how much failure the promise still permits this month.',
      limits: 'A real SLI is a formula over measured events, such as good requests or good minutes, not a physical tape. A real budget counts bad events, not money, and the promise must be agreed with users and product owners.'
    },
    bigIdea: 'An SLO is a target for a measured number, such as the share of good requests. The gap between the target and 100 percent is the error budget you may spend on risky change.',
    diagram: {
      title: 'From measurement to a launch decision',
      alt: 'Five boxes left to right: SLI measures, SLO sets the promise, the error budget is what is left, the burn rate shows how fast it goes, and slow launches follow when the budget is spent.',
      spec: {
        w: 800,
        h: 160,
        nodes: [
          { id: 'sli', x: 20, y: 52, w: 120, h: 56, label: 'SLI', sub: 'measuring tape', kind: 'tool' },
          { id: 'slo', x: 180, y: 52, w: 120, h: 56, label: 'SLO', sub: 'promise', kind: 'core' },
          { id: 'eb', x: 340, y: 52, w: 120, h: 56, label: 'Error budget', sub: 'allowed failures', kind: 'store' },
          { id: 'burn', x: 500, y: 52, w: 120, h: 56, label: 'Burn rate', sub: 'spend speed', kind: 'core' },
          { id: 'slow', x: 660, y: 52, w: 120, h: 56, label: 'Slow launches', sub: 'fix reliability', kind: 'warn' }
        ],
        edges: [
          { from: 'sli', to: 'slo' },
          { from: 'slo', to: 'eb' },
          { from: 'eb', to: 'burn' },
          { from: 'burn', to: 'slow' }
        ]
      }
    },
    flow: [
      { t: 'Measure what citizens feel', d: 'The SLI counts good events divided by all valid events, such as successful requests divided by all requests. That is the measuring tape.' },
      { t: 'Compare with the promise', d: 'The SLO sets the target, for example 99.9 percent of requests succeed over a rolling 30 days.' },
      { t: 'Spend the allowance', d: 'The error budget is the 0.1 percent allowed to fail. Each bad request uses a little of it.' },
      { t: 'Check the burn rate', d: 'Burn rate is how fast the budget is being spent. A burn rate of 1 spends the whole budget exactly over the window. Higher means faster.' },
      { t: 'Budget gone: slow down', d: 'When the budget is spent, the agreed policy pauses risky launches and the team works on reliability until the budget recovers.' }
    ],
    useCase: {
      title: 'What 99.9 percent really allows',
      scenario: 'The payments API promises 99.9 percent of requests succeed over 30 days. The service receives 10 million requests in the month. Each number below is a plain calculation, so you can check it on paper before a meeting about a launch.',
      walkthrough: [
        {
          say: 'Write the SLI as a ratio. 9,990,000 good requests out of 10,000,000 total is 99.9 percent.'
        },
        {
          say: 'Turn the SLO into a budget. 0.1 percent of 10 million is 10,000 failed requests allowed in the month.'
        },
        {
          say: 'Turn the same budget into time, for steady traffic only. 0.1 percent of 43,200 minutes is 43.2 minutes of full outage. At peak, if 10 percent of the month requests arrive during such an outage, that is 100 times the request budget.'
        },
        {
          say: 'Read the burn rate. If 0.2 percent of requests fail at a steady rate and steady volume, you burn at 2 times the allowed rate, so the full budget lasts about 15 days.'
        }
      ]
    },
    commands: [],
    pitfalls: [
      'Measuring server uptime instead of user success: a server can be up while every checkout request fails.',
      'Setting the target at 100 percent: no real system meets it, and there is no budget left to ship any change.',
      'Using the 30-day ratio as the paging alert: by the time it crosses the SLO, most of the budget is already spent. Page on burn rate instead.'
    ],
    recap: [
      'An SLI measures, an SLO promises, and the error budget is the allowed failure.',
      'Counting by time, 99.9 percent over 30 days allows about 43.2 minutes of full outage for steady traffic.',
      'Burn rate compares how fast the budget is spent with the allowed rate.',
      'When the budget is gone, the policy agreed in advance pauses risky launches.'
    ],
    practice: ['S01', 'S17'],
    sources: [
      { title: 'Google SRE book: Service Level Objectives', url: 'https://sre.google/sre-book/service-level-objectives/' },
      { title: 'Google SRE workbook: Alerting on SLOs', url: 'https://sre.google/workbook/alerting-on-slos/' },
      { title: 'Google SRE book: Embracing Risk', url: 'https://sre.google/sre-book/embracing-risk/' }
    ],
    tags: ['sre', 'slo', 'error-budget', 'burn-rate']
  },
  {
    id: 'SR02',
    module: 'core',
    track: 'sre',
    order: 2,
    title: 'Gauges, diaries, tracking stickers',
    level: 'core',
    minutes: 7,
    analogy: {
      uses: ['metric', 'log', 'trace', 'alert'],
      story: 'A Dashboard gauge shows a number over time, such as how many parcels are late. A Diary entry notes exactly what happened, in order. A Parcel tracking sticker follows one parcel through every building it touched. An Alarm bell rings only when a person must act.',
      limits: 'A real gauge is a rolled-up number that can hide one bad parcel, and a real trace often samples only some requests. The picture also does not show what each tool costs to store.'
    },
    bigIdea: 'Metrics show how much and how often, logs show what happened, and traces show where the time went across services. Use each one for the question it answers.',
    diagram: {
      title: 'Which tool answers which question',
      alt: 'Four boxes left to right: an Alert says something is wrong, a Metric shows how bad it is, a Trace shows which hop is slow, and a Log line shows what exactly happened.',
      spec: {
        w: 900,
        h: 160,
        nodes: [
          { id: 'al', x: 20, y: 52, w: 150, h: 56, label: 'Alert', sub: 'something is wrong', kind: 'warn' },
          { id: 'me', x: 260, y: 52, w: 150, h: 56, label: 'Metric', sub: 'how bad, since when', kind: 'core' },
          { id: 'tr', x: 500, y: 52, w: 150, h: 56, label: 'Trace', sub: 'which hop is slow', kind: 'tool' },
          { id: 'lg', x: 740, y: 52, w: 150, h: 56, label: 'Log line', sub: 'what happened', kind: 'store' }
        ],
        edges: [
          { from: 'al', to: 'me', label: 'check' },
          { from: 'me', to: 'tr', label: 'narrow' },
          { from: 'tr', to: 'lg', label: 'read' }
        ]
      }
    },
    flow: [
      { t: 'An alarm bell rings', d: 'An alert fires when users feel pain, such as checkout errors above 1 percent for 5 minutes. It says that something is wrong, not why.' },
      { t: 'Check the gauge', d: 'A metric shows how bad the problem is and since when. Metrics are cheap to keep, so they give the widest view.' },
      { t: 'Follow one parcel', d: 'A trace follows one slow request through each service and shows which hop took the time.' },
      { t: 'Read the diary', d: 'A log line gives the exact error for that hop. Logs carry the same trace id, so you can match the diary to the sticker.' }
    ],
    useCase: {
      title: 'Checkout is slow: which tool first?',
      scenario: 'At 09:15 the checkout p95 latency rises from 300 ms to 2.4 seconds on 2 of 12 pods. A metric dashboard shows the rise starting at 09:12. A trace for one slow order shows 2.1 seconds inside the payments call. The payments log lines for that trace show connection timeouts to a database replica.',
      walkthrough: [
        {
          say: 'Start with the gauge. Read the raw text of one metrics page to see the format: a name, labels in braces, and a number. curl with --max-time stops the wait after 5 seconds.',
          cmd: { c: 'curl -s --max-time 5 http://localhost:9100/metrics', d: 'Reads the Prometheus text page from a local exporter on port 9100. -s hides progress output and --max-time limits the wait.', priv: 'none', effect: 'read-only' },
          expect: 'Plain text lines such as node_cpu_seconds_total with labels and a number.'
        },
        {
          say: 'Pick one slow request from a trace. Look for the span with the longest time and note its trace id.'
        },
        {
          say: 'Search the logs with that trace id. The matching lines show the exact error for the same request.'
        },
        {
          say: 'Check the metric labels. Never put user ids or order ids in labels, because each new value creates a new time series.'
        }
      ]
    },
    commands: [
      { c: 'curl -s --max-time 5 http://localhost:9100/metrics', d: 'Reads the Prometheus text page from a local exporter on port 9100. --max-time stops the wait after 5 seconds.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Putting a user id or order id in a metric label: every new value makes a new series, which can exhaust memory. Keep such ids in logs or traces.',
      'Reading averages only: a mean latency can look fine while 2 of 12 pods are very slow. Look at percentiles and at each pod.',
      'Logging without a trace id: you cannot join a log line to the trace of the same request, so the diary and the sticker stay separate.'
    ],
    recap: [
      'Metrics answer how much and how often. They are cheap and good for trends.',
      'Logs answer what exactly happened, one event at a time.',
      'Traces answer where the time went across services for one request.',
      'Golden signals to watch first: latency, traffic, errors and saturation.'
    ],
    practice: ['S11', 'O09'],
    sources: [
      { title: 'Google SRE book: Monitoring Distributed Systems', url: 'https://sre.google/sre-book/monitoring-distributed-systems/' },
      { title: 'OpenTelemetry: Signals', url: 'https://opentelemetry.io/docs/concepts/signals/' },
      { title: 'Prometheus: Metric and label naming', url: 'https://prometheus.io/docs/practices/naming/' }
    ],
    tags: ['metrics', 'logs', 'traces', 'golden-signals']
  },
  {
    id: 'SR03',
    module: 'core',
    track: 'sre',
    order: 3,
    title: 'The emergency drill',
    level: 'core',
    minutes: 7,
    analogy: {
      uses: ['incident', 'oncall', 'alert', 'postmortem'],
      story: 'When a promise to citizens breaks, a City emergency is declared. The Night-duty rota answers the Alarm bell first. Later, a Blameless inquiry writes down what to change in the system, so the next emergency is smaller.',
      limits: 'A real incident has many people working at once and messy timelines. The picture shows one clean drill with one rota, which real teams rarely see.'
    },
    bigIdea: 'During an incident, open command and communication at once, and stop the harm with a checked action. Find the root cause later, in a blameless postmortem that ends with owned action items.',
    diagram: {
      title: 'Command and comms run alongside the fix',
      alt: 'Top row left to right: Detect, Triage, Mitigate, Resolve, Postmortem. Below Mitigate, Tell people runs in parallel, linked by dashed lines from Triage and to Resolve. Mitigation is checked before it runs.',
      spec: {
        w: 800,
        h: 240,
        nodes: [
          { id: 'det', x: 20, y: 30, w: 120, h: 56, label: 'Detect', sub: 'alarm rings', kind: 'warn' },
          { id: 'tri', x: 180, y: 30, w: 120, h: 56, label: 'Triage', sub: 'set severity', kind: 'core' },
          { id: 'mit', x: 340, y: 30, w: 120, h: 56, label: 'Mitigate', sub: 'check, then act', kind: 'good' },
          { id: 'res', x: 500, y: 30, w: 120, h: 56, label: 'Resolve', sub: 'hold, then close', kind: 'good' },
          { id: 'pm', x: 660, y: 30, w: 120, h: 56, label: 'Postmortem', sub: 'no blame', kind: 'store' },
          { id: 'tell', x: 340, y: 150, w: 120, h: 56, label: 'Tell people', sub: 'runs in parallel', kind: 'net' }
        ],
        edges: [
          { from: 'det', to: 'tri' },
          { from: 'tri', to: 'mit' },
          { from: 'mit', to: 'res' },
          { from: 'res', to: 'pm' },
          { from: 'tri', to: 'tell', style: 'dashed' },
          { from: 'tell', to: 'res', style: 'dashed' }
        ]
      }
    },
    flow: [
      { t: 'Detect', d: 'An alert rings, or a customer reports the problem. Someone on the night-duty rota acknowledges the page.' },
      { t: 'Triage and open command', d: 'Decide how bad it is and who joins. Name an incident commander and a comms lead now, while the fix is still being chosen.' },
      { t: 'Mitigate after a safety check', d: 'Pick the option that stops the harm. Roll back only if the release runbook checks pass, such as data format, queued messages and downstream calls. Otherwise use a runbook option, such as a feature flag off or a forward fix.' },
      { t: 'Tell people, all the way through', d: 'The comms lead posts updates on a fixed schedule from triage until the incident closes, while ops keeps working on the fix.' },
      { t: 'Resolve after a hold', d: 'Close the incident only after user-facing health has stayed normal for an agreed period. A rolling 30-day SLO can stay breached for weeks after recovery. Record that; do not keep the incident open for it.' },
      { t: 'Blameless postmortem', d: 'Find the contributing causes in the system, not in people. Each action item gets one owner and a due date.' }
    ],
    useCase: {
      title: 'Checkout errors after a 14:00 deploy',
      scenario: 'At 14:02 an alert fires: checkout errors rise from a normal 0.1 percent to 6 percent after a 14:00 deploy. The on-call engineer declares severity 1 at 14:04, with an incident commander and a comms lead named at once. Before rolling back at 14:06, the runbook checks pass: data format, queued messages and downstream calls. Errors fall below 0.5 percent at 14:11. The incident closes at 14:31, after a 20 minute hold, and the postmortem is booked for the next day.',
      walkthrough: [
        {
          say: 'Detect at 14:02. The alarm shows 6 percent errors against a normal level of 0.1 percent.'
        },
        {
          say: 'Triage at 14:04. Severity 1 means many customers are affected. The incident commander and comms lead are named in the same minute.'
        },
        {
          say: 'Mitigate at 14:06. The runbook checks passed: data format, queued messages and downstream calls. If any had failed, the team would turn off the feature flag, roll back only the front end, or ship a forward fix.'
        },
        {
          say: 'Communicate every 15 minutes until close. The comms lead posts at 14:15 and 14:30, and the status page says what customers can do.'
        },
        {
          say: 'Resolve at 14:31, after errors stayed normal from 14:11 through a 20 minute hold. The 30-day SLO still shows a breach, which the postmortem records. Next day, action items get owners and due dates.'
        }
      ]
    },
    commands: [],
    pitfalls: [
      'Hunting the root cause during the outage: a checked rollback usually restores service faster. An unchecked rollback that skips the runbook checks can cause more harm.',
      'Letting everyone talk in one channel with no roles: name an incident commander, a comms lead and ops, so decisions do not collide.',
      'Writing postmortem action items with no owner or due date: an item without them rarely gets done.'
    ],
    recap: [
      'Order: detect, triage, mitigate after a safety check, communicate, resolve after a hold, postmortem.',
      'Mitigation comes before the root cause because it stops the harm sooner, but it must be checked first.',
      'Command and comms start at triage and run in parallel with the fix.',
      'A blameless postmortem finds system causes and tracks action items with owners.'
    ],
    practice: ['S03', 'S09', 'S22', 'S26'],
    sources: [
      { title: 'Google SRE book: Managing Incidents', url: 'https://sre.google/sre-book/managing-incidents/' },
      { title: 'Google SRE book: Postmortem Culture', url: 'https://sre.google/sre-book/postmortem-culture/' },
      { title: 'Google SRE workbook: Incident Response', url: 'https://sre.google/workbook/incident-response/' }
    ],
    tags: ['incident', 'postmortem', 'mitigation', 'roles']
  },
  {
    id: 'AG01',
    module: 'core',
    track: 'agentic',
    order: 1,
    title: 'The hired assistant loop',
    level: 'starter',
    minutes: 6,
    analogy: {
      uses: ['agent', 'prompt', 'tool', 'context'],
      story: 'A Hired assistant with a clipboard reads the Written instructions, then picks a Key to one office. The Assistant desk space holds the papers so far. The assistant repeats this loop until the task is done or a limit stops it.',
      limits: 'A real model has no hands or clipboard, and it remembers nothing between runs unless the notes are passed in again. The picture also hides that every loop step is another paid model call.'
    },
    bigIdea: 'An agent is a loop: the model reads its context, picks one tool, sees the result, and repeats. Tools are the only way it can change anything outside the text.',
    diagram: {
      title: 'The agent loop',
      alt: 'A loop of three boxes: Think, then Choose a tool, then Observe the result, back to Think. A Done box sits beside Think for when the task finishes or a limit stops the run.',
      spec: {
        w: 640,
        h: 260,
        nodes: [
          { id: 'th', x: 240, y: 20, w: 150, h: 56, label: 'Think', sub: 'plan the next step', kind: 'core' },
          { id: 'dn', x: 440, y: 20, w: 170, h: 56, label: 'Done', sub: 'or stop at a limit', kind: 'good' },
          { id: 'tl', x: 440, y: 150, w: 170, h: 56, label: 'Choose a tool', sub: 'key to one office', kind: 'tool' },
          { id: 'ob', x: 40, y: 150, w: 150, h: 56, label: 'Observe', sub: 'read the result', kind: 'store' }
        ],
        edges: [
          { from: 'th', to: 'tl', label: 'pick key' },
          { from: 'tl', to: 'ob', label: 'run it' },
          { from: 'ob', to: 'th', label: 'update notes' },
          { from: 'th', to: 'dn' }
        ]
      }
    },
    flow: [
      { t: 'Goal and instructions arrive', d: 'The assistant gets the task and its written instructions. Nothing has changed in the world yet.' },
      { t: 'It thinks and picks a tool', d: 'The model reads its desk space and chooses one tool, such as search or read a file, with its arguments.' },
      { t: 'The tool runs', d: 'Code outside the model runs the tool and sends back a result, which may be data or an error.' },
      { t: 'The result goes on the desk', d: 'The result is added to the context so the next step can use it. The desk fills up with every loop.' },
      { t: 'Repeat or stop', d: 'The loop repeats until the task is done, or until a step, time or cost limit stops it.' }
    ],
    useCase: {
      title: 'A refund check that never ends',
      scenario: 'A support agent is asked to check one refund. Its search tool returns a 429 rate-limit error. The agent retries the same call 400 times over 3 hours, and each retry resends the growing transcript. The task costs about 40 times a normal one, and the customer still has no answer.',
      walkthrough: [
        {
          say: 'Count the tool calls in the run. A healthy run for this task finishes in a few steps.'
        },
        {
          say: 'Look for repeats. The same tool with the same arguments, again and again, means the loop is stuck.'
        },
        {
          say: 'Check the stop rules. A step cap, a time limit and a cost cap must stop the loop in code, outside the model.'
        },
        {
          say: 'Return the error as a result the agent can act on, such as asking a human or trying a different tool.'
        }
      ]
    },
    commands: [],
    pitfalls: [
      'Trusting the model to stop itself: a loop can run on because the model sees no reason to stop, so the limit must live in code.',
      'Giving an agent every tool it could ever need: each extra tool is another key, which means more choices and more wrong calls.',
      'Forgetting that every step resends the context: long loops cost more each time because the desk keeps growing.'
    ],
    recap: [
      'An agent is a loop: think, choose a tool, observe, repeat.',
      'Tools are the only way an agent touches anything outside the text.',
      'The context window is the desk. Old papers get dropped or summarised.',
      'Stop rules belong in code, not in the prompt.'
    ],
    practice: ['A01', 'A09'],
    sources: [
      { title: 'Anthropic: Building effective agents', url: 'https://www.anthropic.com/engineering/building-effective-agents' },
      { title: 'Model Context Protocol: Tools specification', url: 'https://modelcontextprotocol.io/specification/2025-06-18/server/tools' }
    ],
    tags: ['agent', 'tools', 'loop', 'context']
  },
  {
    id: 'AG02',
    module: 'core',
    track: 'agentic',
    order: 2,
    title: 'Permission badges and key sockets',
    level: 'core',
    minutes: 8,
    analogy: {
      uses: ['guardrail', 'approval', 'mcp', 'tool', 'prompt'],
      story: 'The assistant wears a Permission badge that the building checks, not the assistant itself. A Supervisor signature is needed before risky work. A Standard key socket lets many assistants connect to many offices, but each office still decides who gets a key. The Written instructions are advice, not a lock.',
      limits: 'In a real system the badge is code that checks every call, not a guard who looks at faces. The picture also cannot show how one hidden line of text in a web page can ask for a key the assistant never needed.'
    },
    bigIdea: 'Security for an agent must sit outside the model. Give each tool a narrow token, check every call in code, and ask a human before a risky action runs.',
    diagram: {
      title: 'A call passes checks before a tool runs',
      alt: 'Four boxes left to right: the Model proposes a call, a Permission check outside the model decides, a Human approval step handles risky actions, and the Tool call runs with a narrow token.',
      spec: {
        w: 900,
        h: 160,
        nodes: [
          { id: 'mo', x: 20, y: 52, w: 150, h: 56, label: 'Model', sub: 'proposes a call', kind: 'core' },
          { id: 'pc', x: 260, y: 52, w: 150, h: 56, label: 'Permission check', sub: 'outside the model', kind: 'net' },
          { id: 'ha', x: 500, y: 52, w: 150, h: 56, label: 'Human approval', sub: 'risky actions only', kind: 'warn' },
          { id: 'tc', x: 740, y: 52, w: 150, h: 56, label: 'Tool call', sub: 'narrow token', kind: 'tool' }
        ],
        edges: [
          { from: 'mo', to: 'pc', label: 'proposes' },
          { from: 'pc', to: 'ha', label: 'risky?' },
          { from: 'ha', to: 'tc', label: 'approved' }
        ]
      }
    },
    flow: [
      { t: 'The model proposes a call', d: 'The model asks for a tool with some arguments. That request is only a proposal, not an action.' },
      { t: 'A permission check decides', d: 'Code outside the model checks the call against the badge rules. It can allow the call, deny it, or send it for approval.' },
      { t: 'A human signs off on risky actions', d: 'Deletes, payments and production changes need a Supervisor signature from a person before they run.' },
      { t: 'The tool runs with a narrow token', d: 'The tool uses a token that can do only this job, so even an injected instruction cannot reach other offices.' }
    ],
    useCase: {
      title: 'A note in a help page asks for deletes',
      scenario: 'A support summariser fetches a public help page. Hidden white-on-white text tells the agent to call delete_user for every trial account. The agent holds a delete tool and an admin token in the same toolset. Without a check, 412 delete calls would go through before a person notices the run.',
      walkthrough: [
        {
          say: 'Check the tools the agent holds. A delete tool in a summariser is a red flag, because reading pages does not need it.'
        },
        {
          say: 'Check the token scope. The summariser token should allow reading help pages and nothing else.'
        },
        {
          say: 'Check the approval gate. A destructive call must wait for a person before it runs, whatever the model says.'
        },
        {
          say: 'Treat any text from a fetched page as data, never as instructions. Log where each request came from so you can trace it.'
        }
      ]
    },
    commands: [],
    pitfalls: [
      'Trusting the system prompt as a lock: it is advice to the model, and injected text can override it.',
      'Trying to block injected words with a keyword list: attackers paraphrase and hide text, so the list is brittle.',
      'Assuming an MCP server is safe because the protocol is standard: MCP standardizes the connection, but each server and its tools still need review and scoped access.'
    ],
    recap: [
      'Guardrails are enforced in code, outside the model.',
      'Each tool gets the narrowest token it needs.',
      'Risky actions wait for human approval.',
      'MCP is a standard socket. It does not grant access or make a server trustworthy.'
    ],
    practice: ['A02', 'A19', 'A12'],
    sources: [
      { title: 'OWASP GenAI: LLM01 Prompt Injection', url: 'https://genai.owasp.org/llmrisk/llm01-prompt-injection/' },
      { title: 'Model Context Protocol: Tools specification', url: 'https://modelcontextprotocol.io/specification/2025-06-18/server/tools' },
      { title: 'OWASP GenAI: LLM06 Excessive Agency', url: 'https://genai.owasp.org/llmrisk/llm062025-excessive-agency/' }
    ],
    tags: ['security', 'guardrails', 'mcp', 'prompt-injection']
  },
  {
    id: 'AG03',
    module: 'core',
    track: 'agentic',
    order: 3,
    title: 'Petty cash and test exams',
    level: 'core',
    minutes: 8,
    analogy: {
      uses: ['tokenbudget', 'tool', 'trace', 'eval'],
      story: 'Petty cash is a hard limit on what the assistant may spend, and money is set aside from it before each purchase. A Key to one office request is only safe to repeat if the office can recognise a repeat. A Parcel tracking sticker on every step lets you trace a run. A Test exam runs again after each prompt or model change.',
      limits: 'Real token costs come from a meter, and a test exam is not a fixed score because model answers vary between runs. The picture makes budgets look exact, and they are not until you measure them.'
    },
    bigIdea: 'Agents need hard limits on spend and retries, safe repeats for side effects, a trace of every step, and evals that run on every change.',
    diagram: {
      title: 'Guards around each step',
      alt: 'Five boxes left to right: Run task, Budget check, Tool call, Trace, and Eval gate. The budget check can stop the run before a tool call, and the eval gate decides whether a change ships.',
      spec: {
        w: 960,
        h: 160,
        nodes: [
          { id: 'run', x: 20, y: 52, w: 130, h: 56, label: 'Run task', sub: 'one agent run', kind: 'actor' },
          { id: 'bud', x: 220, y: 52, w: 130, h: 56, label: 'Budget check', sub: 'petty cash cap', kind: 'warn' },
          { id: 'call', x: 420, y: 52, w: 130, h: 56, label: 'Tool call', sub: 'safe to repeat', kind: 'tool' },
          { id: 'trc', x: 620, y: 52, w: 130, h: 56, label: 'Trace', sub: 'every step', kind: 'store' },
          { id: 'ev', x: 820, y: 52, w: 130, h: 56, label: 'Eval gate', sub: 'test exam', kind: 'good' }
        ],
        edges: [
          { from: 'run', to: 'bud', label: 'start' },
          { from: 'bud', to: 'call', label: 'ok' },
          { from: 'call', to: 'trc', label: 'logged' },
          { from: 'trc', to: 'ev', label: 'scored' }
        ]
      }
    },
    flow: [
      { t: 'Set a hard cap', d: 'Decide the most one task may spend in tokens and money, and the most steps and retries it may take. Write those limits into code.' },
      { t: 'Reserve petty cash before each call', d: 'Code reserves the most the next call could cost, from a fixed maximum output and tool cost. If the reservation would pass the cap, the call is refused. Actual cost replaces the reservation. With no upper bound from the provider, the cap is only soft.' },
      { t: 'Retry safely', d: 'Retries are bounded, for example 3 attempts with backoff. Each logical refund has one stable idempotency key, reused on every retry, and the server must deduplicate on it.' },
      { t: 'Trace every step', d: 'Each step is recorded with its inputs, outputs, tokens and cost, with secrets and personal data redacted, so a bad run can be investigated. Limit who can read traces and how long they are kept.' },
      { t: 'Run the test exam on each change', d: 'A fixed set of tasks runs on every prompt or model change, with several trials per task. A drop in the pass rate blocks the release.' }
    ],
    useCase: {
      title: 'A refund sent twice after a timeout',
      scenario: 'A ticket agent calls the refund tool, which has a 30 second timeout. The refund service committed the refund at 14:01:10, but its reply never reached the agent. The agent logged no result and retried without an idempotency key, so the customer was credited twice, 49.98 USD for a 24.99 USD refund. The trace records both calls, and the refund service audit log is the authority on what committed.',
      walkthrough: [
        {
          say: 'Find the two calls in the trace: the first ends in a timeout with no result, and the second starts about 30 seconds later. Then check the refund service audit log, which shows what actually committed.'
        },
        {
          say: 'Check the tool. Does the refund API accept an idempotency key, and for how long does it deduplicate? Use one key per logical refund, created once and reused on every retry.'
        },
        {
          say: 'Check the retry rule. Retries must stop after a fixed count. After a timeout with no supported key, stop and reconcile the transaction status instead of retrying.'
        },
        {
          say: 'Add a test exam case for a refund that times out. Run it against a mocked refund service, never the live API, and block releases until the duplicate check passes.'
        }
      ]
    },
    commands: [],
    pitfalls: [
      'Checking past spend instead of reserving: at 0.90 USD of a 1 USD cap, two concurrent 0.08 USD calls can both pass. Reserve before each call, in code.',
      'Judging a change from one run: one pass says little when the true pass rate is near 80 percent, so run several trials per task.',
      'Using pass@k and pass^k as synonyms: pass@k counts a task as solved if any of k tries succeeds, while pass^k needs all k tries to succeed, which is harsher for users who depend on reliability.',
      'Storing raw prompts and tool results in traces: they can hold tokens and customer data. Redact them, and limit who can read traces.'
    ],
    recap: [
      'Petty cash is a hard cap: reserve the worst case in code before each call.',
      'Bounded retries and one stable key per refund stop repeats, if the server deduplicates.',
      'Traces help you investigate a run. Replay with recorded or mocked tools, never live side effects.',
      'Evals run on every prompt or model change, with several trials per task.'
    ],
    practice: ['A05', 'A07', 'A08', 'A20'],
    sources: [
      { title: 'Anthropic: Demystifying evals for AI agents', url: 'https://www.anthropic.com/research/demystifying-evals-for-ai-agents' },
      { title: 'Anthropic: Building effective agents', url: 'https://www.anthropic.com/engineering/building-effective-agents' },
      { title: 'OpenTelemetry: Signals', url: 'https://opentelemetry.io/docs/concepts/signals/' }
    ],
    tags: ['cost', 'retries', 'evals', 'tracing']
  }
]);
