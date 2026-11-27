/* Packet City lessons: net and k8s tracks (core module). ASCII only. */
(window.SRE_LESSONS = window.SRE_LESSONS || []).push(...[
  {
    id: "NW01",
    module: "core",
    track: "net",
    order: 1,
    title: "One truck's journey",
    level: "starter",
    minutes: 8,
    analogy: {
      uses: ["dns", "ip", "port", "router", "socket"],
      story: "A delivery truck wants to reach a shop in another city. First it checks the City phone book for the shop's Street address. Then it needs the right Door number. Road junctions pick each road, and the truck ends at a Mailbox at a door, where a program is listening.",
      limits: "Real packets are not trucks. They are small pieces of data that can take different roads and arrive out of order, and routers use tables, not a map on a wall."
    },
    bigIdea: "A name becomes an address, the address reaches a machine, the port picks a program, and routers move the packet across the network.",
    diagram: {
      title: "Four steps from name to socket",
      alt: "Left to right: curl asks DNS for a name, DNS gives an IP address, a router picks the road, and the packet reaches a socket listening on a port.",
      spec: {
        w: 760,
        h: 180,
        nodes: [
          { id: "app", x: 20, y: 60, w: 120, h: 56, label: "curl", sub: "the client", kind: "actor" },
          { id: "dns", x: 220, y: 60, w: 120, h: 56, label: "DNS", sub: "name to IP", kind: "tool" },
          { id: "rt", x: 420, y: 60, w: 120, h: 56, label: "Router", sub: "picks a road", kind: "net" },
          { id: "sock", x: 620, y: 60, w: 120, h: 56, label: "Socket", sub: "listening door", kind: "good" }
        ],
        edges: [
          { from: "app", to: "dns", label: "name" },
          { from: "dns", to: "rt", label: "IP" },
          { from: "rt", to: "sock", label: "port 443" }
        ]
      }
    },
    flow: [
      { t: "Name to address", d: "The truck only knows a shop name. The City phone book (DNS) turns the name into a Street address (an IP address)." },
      { t: "Pick the road", d: "Road junctions (routers) read the Street address and pick the next road. Each junction makes one simple choice." },
      { t: "Choose the door", d: "The address alone is not enough. The port, a Door number, tells the building which program should receive the truck." },
      { t: "Arrive at the socket", d: "The truck reaches the Mailbox at a door, the socket, where a program is listening. Only then does the real mail start." }
    ],
    useCase: {
      title: "curl says 'Could not resolve host'",
      scenario: "At 10:05 an on-call engineer runs curl https://example.com and gets 'Could not resolve host'. This is an illustrative case: example.com stands for the real failing hostname, which you must use in your own check. A ping to the IP address 203.0.113.10 gets replies in about 1 ms, so routing and ICMP work. The name lookup is the step to inspect.",
      walkthrough: [
        {
          say: "Ask DNS directly for the name that failed. dig queries DNS itself, so it skips the local hosts file and the name service order.",
          cmd: { c: "dig example.com +short", d: "Asks DNS for the addresses of the name and prints only the answers. Replace example.com with the failing hostname. Needs the dig tool.", priv: "none", effect: "read-only" },
          expect: "Addresses when DNS answers. If empty, run plain dig to read the status: NXDOMAIN means no such name."
        },
        {
          say: "Ask the system resolver, which is what curl uses. It follows the name service order, including the hosts file.",
          cmd: { c: "getent hosts example.com", d: "Resolves the name through the system name service and prints the address and name, or nothing. Replace example.com with the failing hostname.", priv: "none", effect: "read-only" },
          expect: "An address here while curl fails points at curl's own settings, such as a proxy. Nothing printed means the system lookup failed too."
        },
        {
          say: "Check the road map: which next road and which interface this host uses to leave.",
          cmd: { c: "ip route", d: "Shows the routing table. The line that starts with default is the way out of the city for everything else.", priv: "none", effect: "read-only" },
          expect: "A default line that names a gateway and a device."
        },
        {
          say: "Check the loading dock: each interface, its state and its address.",
          cmd: { c: "ip -brief addr", d: "Lists each interface in a short table with its state (UP or DOWN) and its IP addresses.", priv: "none", effect: "read-only" }
        },
        {
          say: "Check the doors: which ports on this host are listening. A listener is a local fact; it does not prove that a remote service is healthy.",
          cmd: { c: "ss -tuln", d: "Lists listening TCP and UDP sockets. -t TCP, -u UDP, -l listening only, -n numeric ports without name lookup.", priv: "none", effect: "read-only" },
          expect: "Rows with LISTEN or UNCONN and the port number after a colon."
        }
      ]
    },
    commands: [
      { c: "dig example.com +short", d: "Asks DNS for the addresses of a name and prints only the answers. Replace example.com with the failing hostname. dig comes from bind-utils or dnsutils.", priv: "none", effect: "read-only" },
      { c: "getent hosts example.com", d: "Resolves a name the way most programs do, through the system name service. Replace example.com with the failing hostname.", priv: "none", effect: "read-only" },
      { c: "ip route", d: "Shows the routing table: the next road for each destination, including the default route.", priv: "none", effect: "read-only" },
      { c: "ip -brief addr", d: "Lists each interface with its state and IP addresses in a short table.", priv: "none", effect: "read-only" },
      { c: "ss -tuln", d: "Lists listening TCP and UDP sockets with numeric ports. -n skips name lookups, which keeps the output fast.", priv: "none", effect: "read-only" }
    ],
    pitfalls: [
      "Blaming the network when only the name is broken. Test the name and the IP address separately to split the problem.",
      "Thinking a ping reply proves the service works. Ping uses ICMP, not HTTPS, so the application can still be broken.",
      "Trusting empty dig output without reading the status. NXDOMAIN and a missing address record are different results."
    ],
    recap: [
      "DNS turns a name into an IP address.",
      "Routers pick the next road, one hop at a time.",
      "The port picks the door, and the socket is the mailbox that receives the data."
    ],
    practice: ["N08"],
    sources: [
      { title: "RFC 1034: Domain names, concepts and facilities", url: "https://www.rfc-editor.org/rfc/rfc1034" },
      { title: "man7: getent(1) name service lookups", url: "https://man7.org/linux/man-pages/man1/getent.1.html" },
      { title: "man7: ip-route(8) routing tables", url: "https://man7.org/linux/man-pages/man8/ip-route.8.html" }
    ],
    tags: ["dns", "ip", "port", "routing"]
  },
  {
    id: "NW02",
    module: "core",
    track: "net",
    order: 2,
    title: "Registered mail",
    level: "core",
    minutes: 10,
    analogy: {
      uses: ["tcp", "handshake", "socket", "port"],
      story: "TCP is Registered mail. Before any letter goes out, the two sides do a Knock, answer, confirm handshake. Each letter gets a receipt, and lost letters are sent again. The Mailbox at a door changes its state as the mail starts, runs and ends.",
      limits: "Real TCP segments are numbered bytes, not paper letters, and the kernel writes the receipts with no clerk. Real packets can also be dropped on the road, so the picture hides timers and window sizes."
    },
    bigIdea: "TCP opens a connection with three packets, numbers every byte, and resends data that is not acknowledged in time.",
    diagram: {
      title: "Three-way handshake",
      alt: "Client sends SYN to the server, the server answers SYN-ACK, and the client sends ACK to reach an ESTABLISHED connection.",
      spec: {
        w: 480,
        h: 240,
        nodes: [
          { id: "cl", x: 20, y: 40, w: 130, h: 56, label: "Client", sub: "sends SYN", kind: "actor" },
          { id: "sv", x: 260, y: 40, w: 130, h: 56, label: "Server", sub: "port 443 open", kind: "core" },
          { id: "es", x: 260, y: 150, w: 130, h: 56, label: "ESTABLISHED", sub: "both sides ready", kind: "good" }
        ],
        edges: [
          { from: "cl", to: "sv", label: "SYN" },
          { from: "sv", to: "cl", label: "SYN-ACK" },
          { from: "cl", to: "es", label: "ACK" }
        ]
      }
    },
    flow: [
      { t: "Client knocks with SYN", d: "The client sends a SYN packet that says: I want to talk, and this is my starting number." },
      { t: "Server answers SYN-ACK", d: "The server, listening at its door, replies with its own starting number and an acknowledgement of the client's number." },
      { t: "Client confirms with ACK", d: "The client sends an ACK. Both sides now hold an ESTABLISHED connection, and the mail can start." },
      { t: "Every byte gets a receipt", d: "Each piece of data is numbered. The receiver acknowledges it, and the sender resends data that is not acknowledged in time." },
      { t: "No SYN-ACK means a connect timeout", d: "If the SYN gets no reply at all, the client resends it with growing waits and then gives up. The program sees a connect timeout. A silent firewall drop looks like this." },
      { t: "A refusal is an active answer", d: "A RST answers at once. It usually means no program listens on that port, but a firewall set to reject can send a reset even when a listener exists." },
      { t: "Silence after the connection is up", d: "If acknowledgements stop on an established connection, TCP retransmits with backoff. After the retry limit the socket fails with a timeout error, a different phase from connect." },
      { t: "States track the mail", d: "ESTABLISHED while mail flows. TIME_WAIT follows an active close and expires on its own. CLOSE_WAIT means the remote side closed and the app has not closed yet." }
    ],
    useCase: {
      title: "Connect timeout versus connection refused",
      scenario: "A batch job on a 4 core host logs 'connect timeout' to db.example.com port 5432 after 30 seconds. Its SYNs got no reply, which often means a firewall silently drops them. A second job on another host gets 'connection refused' within 2 ms. That host answered with a RST, usually because no program listens, but a rejecting firewall can do the same.",
      walkthrough: [
        {
          say: "List the TCP sockets on this host with their states. Each row is one connection.",
          cmd: { c: "ss -tan", d: "Lists TCP sockets with their state and addresses. -t TCP, -a all states, -n numeric addresses and ports.", priv: "none", effect: "read-only" },
          expect: "A table with State, Recv-Q, Send-Q, Local Address and Peer Address columns."
        },
        {
          say: "Look inside the connections to one destination. The ti flag prints TCP internals for each one.",
          cmd: { c: "ss -ti dst example.com", d: "Shows TCP internals for connections to example.com. rtt is round-trip time, cwnd the congestion window, retrans the resends.", priv: "none", effect: "read-only" },
          expect: "Two lines per connection, with fields such as rtt:, cwnd: and retrans: when the kernel reports them."
        },
        {
          say: "Watch the client side. --max-time bounds the whole operation (DNS, connect, TLS and the response), and -v shows how far it got before the deadline.",
          cmd: { c: "curl -v --max-time 5 https://example.com", d: "Prints each connection step on lines that start with an asterisk. --max-time 5 caps the whole operation at 5 seconds, not only the TCP connect.", priv: "none", effect: "read-only" },
          expect: "Read the last completed line. Before 'Connected to', a timeout points at DNS or the TCP connect. After it, TCP connected, so it is not evidence of an unanswered SYN."
        },
        {
          say: "Read the kernel counter of resent TCP segments since boot. Take two readings a few minutes apart: a climbing total means resends are happening now.",
          cmd: { c: "nstat -az TcpRetransSegs", d: "Prints the counter of retransmitted TCP segments. -a shows absolute values, -z includes counters that are zero.", priv: "none", effect: "read-only" },
          expect: "One line with TcpRetransSegs and a total. Rising totals mean ongoing loss or a slow path."
        }
      ]
    },
    commands: [
      { c: "ss -tan", d: "Lists TCP sockets with states and numeric addresses, so you can count ESTABLISHED, TIME_WAIT and CLOSE_WAIT.", priv: "none", effect: "read-only" },
      { c: "ss -ti dst example.com", d: "Shows TCP internals (rtt, cwnd, retrans) for connections to example.com. Needs the name to resolve.", priv: "none", effect: "read-only" },
      { c: "curl -v --max-time 5 https://example.com", d: "Prints each step of the connection; --max-time 5 caps the whole operation. The last completed line shows where a timeout happened.", priv: "none", effect: "read-only" },
      { c: "nstat -az TcpRetransSegs", d: "Prints the kernel counter of retransmitted TCP segments since boot. Compare two readings to see the trend.", priv: "none", effect: "read-only" },
      { c: "tcpdump -n -c 20 tcp port 443", d: "Captures 20 TCP packets on port 443 with numeric addresses, so you can see SYN, SYN-ACK and ACK directly.", priv: "root", effect: "read-only", caution: "Needs root. Captured packets can hold sensitive data such as cookies or passwords. Use it only on a host you may inspect, and keep the -c bound.", bound: "Stops after 20 packets (-c 20)." }
    ],
    pitfalls: [
      "Reading every timeout as a closed port. A silent drop, often a firewall, gives a timeout; a RST gives a fast refusal from a closed port or a reject rule.",
      "Calling a brief CLOSE_WAIT a leak. A few are normal; a growing pile means the application never closes its sockets.",
      "Counting TIME_WAIT as a leak. It follows an active close and expires on its own."
    ],
    recap: [
      "Three packets open a TCP connection: SYN, SYN-ACK, ACK.",
      "No SYN-ACK at all gives a connect timeout; a RST gives a fast refusal.",
      "A growing pile of CLOSE_WAIT means the application has not closed its sockets."
    ],
    practice: ["N02", "N03"],
    sources: [
      { title: "RFC 9293: Transmission Control Protocol", url: "https://www.rfc-editor.org/rfc/rfc9293" },
      { title: "man7: ss(8) socket statistics", url: "https://man7.org/linux/man-pages/man8/ss.8.html" },
      { title: "man7: tcp(7) TCP socket behaviour and timeout settings", url: "https://man7.org/linux/man-pages/man7/tcp.7.html" }
    ],
    tags: ["tcp", "handshake", "states", "retransmit"]
  },
  {
    id: "NW03",
    module: "core",
    track: "net",
    order: 3,
    title: "Relabeling and the logbook",
    level: "core",
    minutes: 10,
    analogy: {
      uses: ["nat", "conntrack", "loadbalancer"],
      story: "Trucks leaving the city pass the Mail-room relabeling, which swaps the return address. The Checkpoint logbook remembers each delivery in progress. A Roundabout dispatcher spreads trucks across identical buildings. When the logbook has no free line, a new delivery may be refused.",
      limits: "A real conntrack table holds kernel entries with timers, not paper lines, and NAT is applied by code, not a clerk. A real load balancer also runs health checks, which the roundabout does not do."
    },
    bigIdea: "NAT rewrites addresses so many private hosts can share one public address, conntrack remembers each rewrite, and a load balancer spreads new connections across backends.",
    diagram: {
      title: "NAT and the logbook",
      alt: "Left to right: a private host sends traffic to NAT, which relabels it and sends it to the Internet. NAT also records the flow in a conntrack table below it.",
      spec: {
        w: 680,
        h: 240,
        nodes: [
          { id: "host", x: 20, y: 50, w: 160, h: 56, label: "Private host", sub: "10.0.0.5", kind: "actor" },
          { id: "nat", x: 250, y: 50, w: 160, h: 56, label: "NAT", sub: "rewrites address", kind: "net" },
          { id: "inet", x: 480, y: 50, w: 160, h: 56, label: "Internet", sub: "public server", kind: "actor" },
          { id: "ct", x: 250, y: 160, w: 160, h: 56, label: "Conntrack table", sub: "logbook of flows", kind: "store" }
        ],
        edges: [
          { from: "host", to: "nat", label: "send" },
          { from: "nat", to: "inet", label: "relabel" },
          { from: "nat", to: "ct", label: "logs flow", style: "dashed" }
        ]
      }
    },
    flow: [
      { t: "Private address leaves", d: "A host with a private address, such as 10.0.0.5, sends a packet toward the internet. Private addresses are not routed on the public internet." },
      { t: "NAT relabels the truck", d: "The NAT box swaps the source address for its own public address and remembers the swap, like a mail room changing return addresses." },
      { t: "Conntrack writes it down", d: "The conntrack table stores each flow: the original address, the translated one, its state and a timeout. Replies are matched using this logbook." },
      { t: "Replies find the host", d: "The reply comes back to the public address. The logbook maps it to the private host that asked, and NAT sends it there." },
      { t: "A full logbook may refuse new flows", d: "At its limit the kernel first tries to reclaim an eligible old entry. If it cannot, the new packet is dropped. Flows already in use are normally reused, not guaranteed." },
      { t: "Load balancers spread new work", d: "A load balancer spreads new connections across identical backends, like the roundabout dispatcher. Its choice does not shrink the conntrack table on any one node." }
    ],
    useCase: {
      title: "Table full during a traffic spike",
      scenario: "At 18:40 a retail API handles three times normal traffic on a 4 vCPU Kubernetes node. About 20 percent of new connections fail, while long downloads keep going. dmesg shows 'nf_conntrack: table full, dropping packet'. The conntrack count is at its limit of 262144 entries, so the kernel has no room for new entries. The CPU and the network link are not the bottleneck.",
      walkthrough: [
        {
          say: "Read how many flows the logbook holds right now.",
          cmd: { c: "cat /proc/sys/net/netfilter/nf_conntrack_count", d: "Prints the number of entries in the conntrack table. The file exists only when the nf_conntrack module is loaded.", priv: "none", effect: "read-only" },
          expect: "A number at the limit during the spike, such as 262144."
        },
        {
          say: "Read the limit. Compare the count with this number.",
          cmd: { c: "cat /proc/sys/net/netfilter/nf_conntrack_max", d: "Prints the maximum number of conntrack entries the kernel allows.", priv: "none", effect: "read-only" },
          expect: "A number such as 262144."
        },
        {
          say: "Read the same limit through sysctl. Same value, different path.",
          cmd: { c: "sysctl net.netfilter.nf_conntrack_max", d: "Reads the limit by its sysctl name. Reading is safe; changing the value is a separate, deliberate step.", priv: "none", effect: "read-only" },
          expect: "net.netfilter.nf_conntrack_max = 262144"
        },
        {
          say: "Search the kernel log for the drop message. A permission error is not the same as an empty log.",
          cmd: { c: "dmesg | grep -i conntrack", d: "Searches the kernel ring buffer for conntrack messages. If dmesg is restricted, stderr shows a permission error and nothing is read.", priv: "none", effect: "read-only" },
          expect: "Lines with 'nf_conntrack: table full, dropping packet'. A 'Permission denied' or 'Operation not permitted' message means the read was blocked."
        },
        {
          say: "Read the per-CPU counters. Drops that rise while the count sits at the limit are the signal; one counter alone is not proof.",
          cmd: { c: "conntrack -S", d: "Prints conntrack statistics per CPU, including insert_failed, drop and early_drop. Read them together with count and max.", priv: "root", effect: "read-only", caution: "Needs root and the conntrack-tools package. It only reads counters, but run it only on a host you are allowed to inspect." }
        }
      ]
    },
    commands: [
      { c: "cat /proc/sys/net/netfilter/nf_conntrack_count", d: "Prints how many flows the conntrack table holds right now. Compare it with nf_conntrack_max.", priv: "none", effect: "read-only" },
      { c: "cat /proc/sys/net/netfilter/nf_conntrack_max", d: "Prints the maximum number of conntrack entries allowed on this host.", priv: "none", effect: "read-only" },
      { c: "sysctl net.netfilter.nf_conntrack_max", d: "Reads the same limit through sysctl. Reading is safe; this lesson does not change the value.", priv: "none", effect: "read-only" },
      { c: "conntrack -S", d: "Shows conntrack counters per CPU, including insert_failed, drop and early_drop. Needs root and conntrack-tools.", priv: "root", effect: "read-only", caution: "Root only and read-only. It prints kernel counters for flows; run it only on a host you are allowed to inspect." },
      { c: "iptables -t nat -L -n", d: "Lists NAT table rules with numeric addresses, read-only. On iptables-nft hosts it shows compatibility rules; native nftables rules need a separate read-only listing.", priv: "root", effect: "read-only", caution: "Root only and read-only. This command lists rules and changes nothing. Do not add any flush or delete option to it during an incident." }
    ],
    pitfalls: [
      "Thinking a full logbook means the whole network is slow. Existing flows usually keep working, but new flows can be refused or dropped.",
      "Confusing NAT with a firewall. NAT rewrites addresses; firewall rules decide what may pass.",
      "Reading a permission error from dmesg as an empty log. Check for denied messages first."
    ],
    recap: [
      "NAT relabels return addresses so private hosts can share one public address.",
      "Conntrack is the logbook; when no entry can be allocated, new packets are dropped.",
      "Watch count, max, drop and kernel messages together, not one counter alone."
    ],
    practice: ["N13"],
    sources: [
      { title: "RFC 1918: Address Allocation for Private Internets", url: "https://www.rfc-editor.org/rfc/rfc1918" },
      { title: "man7: iptables(8) rules and tables", url: "https://man7.org/linux/man-pages/man8/iptables.8.html" },
      { title: "Linux kernel: nf_conntrack sysctl settings", url: "https://docs.kernel.org/networking/nf_conntrack-sysctl.html" }
    ],
    tags: ["nat", "conntrack", "load-balancer", "netfilter"]
  },
  {
    id: "NW04",
    module: "core",
    track: "net",
    order: 4,
    title: "Truck size and travel time",
    level: "core",
    minutes: 10,
    analogy: {
      uses: ["mtu", "latency", "tls", "packet"],
      story: "The Maximum truck size is set by the narrowest road on the way. A truck that is too big must split or turn back. Travel time, which is latency, is the door-to-door trip, and the Sealed envelope exchange adds more trips before the first letter can be read.",
      limits: "Real MTU and MSS values are set per link and checked by code, and TLS costs are counted in round trips, not walking time. A real path can also drop oversized packets without any message, which a truck picture cannot show."
    },
    bigIdea: "Big packets need every link on the path to carry them, each round trip costs full travel time, and TLS adds round trips before data flows.",
    diagram: {
      title: "Path MTU black hole",
      alt: "Left to right: a sender sends a 1500 byte packet to a narrow link with MTU 1400, and the packet is lost before it reaches the receiver.",
      spec: {
        w: 680,
        h: 170,
        nodes: [
          { id: "snd", x: 20, y: 52, w: 150, h: 56, label: "Sender", sub: "sends 1500 bytes", kind: "actor" },
          { id: "nar", x: 265, y: 52, w: 150, h: 56, label: "Narrow link", sub: "MTU 1400", kind: "warn" },
          { id: "rcv", x: 510, y: 52, w: 150, h: 56, label: "Receiver", sub: "never gets it", kind: "core" }
        ],
        edges: [
          { from: "snd", to: "nar", label: "big packet" },
          { from: "nar", to: "rcv", label: "lost", style: "dashed" }
        ]
      }
    },
    flow: [
      { t: "Every link has a size limit", d: "Each link has an MTU, the largest packet it can carry. Ethernet is commonly 1500 bytes. A tunnel or VPN adds headers, so its MTU is often smaller." },
      { t: "TCP agrees on a segment size", d: "During the handshake both sides advertise an MSS, the largest TCP payload they accept. For IPv4 without options, MSS is usually the MTU minus 40 bytes of IP and TCP headers." },
      { t: "Path MTU discovery probes the road", d: "The sender sets the do-not-fragment flag. A router whose link is too small sends back an ICMP fragmentation-needed message, and the sender shrinks its packets." },
      { t: "Black hole when feedback is blocked", d: "If that ICMP message is blocked, the sender never learns the limit. Big packets vanish while small ones work. A local interface with a smaller MTU rejects the big packet at once with 'message too long'." },
      { t: "Latency is the trip time", d: "Each round trip costs the full travel time. A request over a 60 ms path waits at least one round trip before the answer can return." },
      { t: "TLS adds round trips", d: "After TCP connects, a fresh TLS handshake needs round trips before data flows: TLS 1.3 usually needs one, older versions often two. Session resumption can cut this for repeat visits." }
    ],
    useCase: {
      title: "Big downloads hang, small requests work",
      scenario: "A service reaches a partner site through a VPN tunnel. Small API replies arrive quickly, but a 2 MB JSON export sits at 0 bytes for 60 seconds. On IPv4, a ping with 1472 bytes of data gets no reply, while a 100 byte ping works. The tunnel adds headers, so its usable MTU is below 1500, and a firewall blocks the ICMP messages that would report the limit.",
      walkthrough: [
        {
          say: "Check the MTU of each interface. The mtu field is the largest packet that link will carry.",
          cmd: { c: "ip link show", d: "Lists interfaces with their state and MTU. Look for mtu 1500, or a smaller value on a tunnel.", priv: "none", effect: "read-only" },
          expect: "A tunnel line such as mtu 1400 next to an Ethernet line with mtu 1500."
        },
        {
          say: "Send a big IPv4 packet and forbid fragments. The payload is 1472 bytes, and 1472 plus 28 header bytes makes 1500.",
          cmd: { c: "ping -4 -M do -s 1472 -c 3 EXAMPLE_HOST", d: "Sends three IPv4 pings with the do-not-fragment flag. 28 header bytes (8 ICMP and 20 IP) plus 1472 makes 1500. Replace EXAMPLE_HOST with a host you may ping.", priv: "none", effect: "read-only" },
          expect: "Replies with time= values; or 'message too long' from this host if its own link is smaller; or silence or 'Frag needed' when a router on the path is too small."
        },
        {
          say: "Try a smaller size. If 1372 bytes gets replies while 1472 failed, the limit lies between them. This is evidence, not proof: filters or loss can also drop large packets.",
          cmd: { c: "ping -4 -M do -s 1372 -c 3 EXAMPLE_HOST", d: "Same IPv4 test with 1372 bytes of payload, which makes a 1400 byte packet.", priv: "none", effect: "read-only" }
        },
        {
          say: "Time each phase of one HTTPS request. The five numbers are cumulative seconds since the request started.",
          cmd: { c: "curl -o /dev/null -s -w '%{time_namelookup} %{time_connect} %{time_appconnect} %{time_starttransfer} %{time_total}\\n' https://example.com", d: "Downloads to nowhere and prints five cumulative times in seconds, in this order: time_namelookup (DNS), time_connect (TCP), time_appconnect (TLS), time_starttransfer (first byte), time_total.", priv: "none", effect: "read-only" },
          expect: "One line of five rising numbers in the order DNS, TCP, TLS, first byte, total, such as 0.021 0.052 0.110 0.135 0.240."
        },
        {
          say: "Check the TLS result on its own. The summary is printed after the handshake; the empty stdin then ends the session.",
          cmd: { c: "openssl s_client -connect example.com:443 -brief < /dev/null", d: "Opens a TLS connection to example.com port 443 and prints a short summary. Stdin is /dev/null, so the client reads end of input after the handshake and exits.", priv: "none", effect: "read-only" },
          expect: "A summary that includes a protocol version such as TLSv1.3, then the program exits."
        }
      ]
    },
    commands: [
      { c: "ip link show", d: "Lists interfaces with state and MTU. The mtu field is the largest packet that link carries.", priv: "none", effect: "read-only" },
      { c: "ping -4 -M do -s 1472 -c 3 EXAMPLE_HOST", d: "IPv4 ping with do-not-fragment set. 1472 payload plus 28 header bytes equals 1500. Use a host you may ping.", priv: "none", effect: "read-only" },
      { c: "curl -o /dev/null -s -w '%{time_namelookup} %{time_connect} %{time_appconnect} %{time_starttransfer} %{time_total}\\n' https://example.com", d: "Prints cumulative timings for DNS, TCP connect, TLS, first byte and total, using curl write-out variables.", priv: "none", effect: "read-only" },
      { c: "openssl s_client -connect example.com:443 -brief < /dev/null", d: "Shows the TLS protocol and cipher in a short summary. Stdin comes from /dev/null, so the client exits after the handshake.", priv: "none", effect: "read-only" }
    ],
    pitfalls: [
      "Assuming a ping that works proves big packets work. Small pings pass while the large ones may still vanish.",
      "Blocking all ICMP on a firewall. That hides the messages path MTU discovery needs and creates black holes.",
      "Thinking more bandwidth fixes latency. A wider road does not shorten the trip, and each round trip still costs the full travel time."
    ],
    recap: [
      "MTU is the largest packet a link carries; MSS is the largest TCP payload.",
      "A black hole: big packets vanish or fail locally, small ones work, and the feedback is missing.",
      "Each round trip costs full latency, and a fresh TLS handshake adds round trips before data flows."
    ],
    practice: ["N15"],
    sources: [
      { title: "RFC 1191: Path MTU Discovery", url: "https://www.rfc-editor.org/rfc/rfc1191" },
      { title: "RFC 8446: The Transport Layer Security (TLS) Protocol Version 1.3", url: "https://www.rfc-editor.org/rfc/rfc8446" },
      { title: "curl manual: write-out variables", url: "https://curl.se/docs/manpage.html" }
    ],
    tags: ["mtu", "mss", "latency", "tls"]
  },
  {
    id: "KB01",
    module: "core",
    track: "k8s",
    order: 1,
    title: "The Region and its Planning Office",
    level: "starter",
    minutes: 9,
    analogy: {
      uses: ["cluster", "node", "controlplane", "apiserver", "etcd", "controller", "kubelet"],
      story: "A Kubernetes cluster is The Region. Each node is a city in the Region. The Regional Planning Office keeps the plan in a Records vault, and everyone uses the Planning office front counter. An Inspector compares the plan with reality, and a Local site manager reports on each city and carries out the work there.",
      limits: "A real cluster has no paper plan, and the planning office is software that can run as several replicas. Real controllers watch the API server over the network instead of walking the streets, and nothing moves without that API call."
    },
    bigIdea: "You declare the desired state, and control loops keep comparing it with the actual state and fixing the gap, all through the API server.",
    diagram: {
      title: "Desired state and the reconcile loop",
      alt: "Top row: you run kubectl apply, and the API server stores the plan in etcd. Bottom row: a controller watches and writes through the API server, a scheduler binds pods, and a node reports back through the API server.",
      spec: {
        w: 720,
        h: 300,
        nodes: [
          { id: "you", x: 20, y: 40, w: 130, h: 56, label: "You", sub: "kubectl apply", kind: "actor" },
          { id: "api", x: 280, y: 40, w: 130, h: 56, label: "API server", sub: "front counter", kind: "net" },
          { id: "etcd", x: 540, y: 40, w: 130, h: 56, label: "etcd", sub: "records vault", kind: "store" },
          { id: "ctrl", x: 20, y: 200, w: 130, h: 56, label: "Controller", sub: "the Inspector", kind: "core" },
          { id: "sch", x: 280, y: 200, w: 130, h: 56, label: "Scheduler", sub: "picks a node", kind: "core" },
          { id: "node", x: 540, y: 200, w: 130, h: 56, label: "Node", sub: "kubelet runs pods", kind: "tool" }
        ],
        edges: [
          { from: "you", to: "api", label: "declares" },
          { from: "api", to: "etcd", label: "stores" },
          { from: "ctrl", to: "api", label: "watch, write" },
          { from: "sch", to: "api", label: "binds" },
          { from: "node", to: "api", label: "watch, report" }
        ]
      }
    },
    flow: [
      { t: "You declare the plan", d: "You send the desired state, such as three replicas of a web app, to the API server with kubectl. You say what you want, not how to do it." },
      { t: "The front counter stores the plan", d: "The API server checks the request and writes it to etcd, the records vault. Only the API server talks to etcd directly." },
      { t: "The controller creates pods", d: "A controller watches the API server. When the plan says three replicas but only two exist, it writes a new Pod object through the API server." },
      { t: "The scheduler picks a node", d: "The kube-scheduler, the Housing allocator, notices each Pod that has no node yet and binds it to a node with room. That binding is also written through the API server." },
      { t: "The kubelet starts containers", d: "The kubelet on that node, the local site manager, starts the containers and reports status back through the API server. kubectl get nodes shows NotReady for a Ready condition of False or Unknown, so the condition value must be read to tell them apart." },
      { t: "The loop never stops", d: "Reconcile loops keep comparing desired state with actual state. A failed pod is noticed later and replaced, with no one typing a command." }
    ],
    useCase: {
      title: "Is the Planning Office healthy?",
      scenario: "At 03:00 an alert fires for a 6 node cluster. Deploys have stalled, and kubectl get pods takes about 15 seconds to answer. Before the team touches anything, they need to know whether the front counter is healthy, whether all cities report in, and whether the system services are running.",
      walkthrough: [
        {
          say: "Ask where the front counter is and whether the cluster answers at all.",
          cmd: { c: "kubectl cluster-info", d: "Prints the address of the API server and the add-on services. It only reads, using your current kubeconfig context.", priv: "none", effect: "read-only" },
          expect: "Lines that say Kubernetes control plane is running at an https address."
        },
        {
          say: "List the cities. Each node should show Ready in its STATUS column.",
          cmd: { c: "kubectl get nodes -o wide", d: "Lists nodes with status, roles, version, internal IP and container runtime. -o wide adds the extra columns.", priv: "none", effect: "read-only" },
          expect: "One row per node. NotReady covers both Ready=False and Ready=Unknown, so check the condition in the next step."
        },
        {
          say: "Check the system services that run in kube-system, the Planning Office staff.",
          cmd: { c: "kubectl get pods -n kube-system", d: "Lists system pods such as coredns and kube-proxy. -n picks the namespace that holds cluster services.", priv: "none", effect: "read-only" },
          expect: "Mostly Running. On many managed clusters the control plane pods are not shown here."
        },
        {
          say: "Ask the front counter for its readiness checks, one line per check.",
          cmd: { c: "kubectl get --raw '/readyz?verbose'", d: "Asks the API server for its readiness report. Quotes stop the shell from reading the question mark. verbose lists each check.", priv: "none", effect: "read-only" },
          expect: "Lines such as [+]etcd ok, then a final line readyz check passed."
        },
        {
          say: "Read the Ready condition itself to tell False from Unknown.",
          cmd: { c: "kubectl get node my-node -o jsonpath='{.status.conditions[?(@.type==\"Ready\")]}'", d: "Prints the Ready condition of one node as JSON: status True, False or Unknown, plus reason and message. It only reads.", priv: "none", effect: "read-only" },
          expect: "Status False with reason KubeletNotReady, or status Unknown with reason NodeStatusUnknown. Both show as NotReady in the table."
        }
      ]
    },
    commands: [
      { c: "kubectl cluster-info", d: "Prints the API server address and the main add-on services for the current context.", priv: "none", effect: "read-only" },
      { c: "kubectl get nodes -o wide", d: "Lists nodes with Ready or NotReady status, roles, version, internal IP and container runtime.", priv: "none", effect: "read-only" },
      { c: "kubectl get pods -n kube-system", d: "Lists the system pods, such as coredns and kube-proxy, in the kube-system namespace.", priv: "none", effect: "read-only" },
      { c: "kubectl api-resources | head -n 20", d: "Lists resource kinds the API knows, such as pods and services. head -n 20 keeps only the first 20 lines of the table.", priv: "none", effect: "read-only" },
      { c: "kubectl get --raw '/readyz?verbose'", d: "Prints the API server readiness checks as text. verbose lists each check; the quotes protect the question mark.", priv: "none", effect: "read-only" },
      { c: "kubectl get node my-node -o jsonpath='{.status.conditions[?(@.type==\"Ready\")]}'", d: "Prints the Ready condition of one node: status True, False or Unknown, with its reason. Distinguishes NotReady from Unknown.", priv: "none", effect: "read-only" }
    ],
    pitfalls: [
      "Thinking kubectl changes machines directly. You write the desired state; controllers, the scheduler and kubelets do the work through the API server.",
      "Treating a Running pod as proof the Region is healthy. Also check node status and the readiness report.",
      "Editing a pod by hand and expecting it to stay. The change does not update the workload template, and it disappears when the pod is replaced."
    ],
    recap: [
      "The control plane holds the plan: the API server is the front counter and etcd is the vault.",
      "Controllers, the scheduler and kubelets each run a reconcile loop that moves actual state toward desired state, through the API server.",
      "Each node is a city; the kubelet is its local site manager."
    ],
    practice: ["K09"],
    sources: [
      { title: "Kubernetes: Cluster Architecture", url: "https://kubernetes.io/docs/concepts/architecture/" },
      { title: "Kubernetes: Controllers", url: "https://kubernetes.io/docs/concepts/architecture/controller/" },
      { title: "Kubernetes: Nodes (status and heartbeats)", url: "https://kubernetes.io/docs/concepts/architecture/nodes/" }
    ],
    tags: ["control-plane", "reconcile", "nodes"]
  },
  {
    id: "KB02",
    module: "core",
    track: "k8s",
    order: 2,
    title: "Apartment life",
    level: "core",
    minutes: 10,
    analogy: {
      uses: ["pod", "container", "probe", "deployment"],
      story: "A pod is an Apartment: one front door and one address shared by the Flats inside. Each Flat is a container. A Wellness check knock tells the site manager whether someone answers. The Building blueprint says how many apartments to keep open.",
      limits: "A real pod has no rent or landlord. Restarts follow a growing delay (backoff) that the picture does not show, and not every container is an equal flat: init and sidecar containers have special roles."
    },
    bigIdea: "A pod moves through phases, its containers restart when they crash, and probes decide whether it receives traffic.",
    diagram: {
      title: "Pod phases",
      alt: "Left to right: a Pending pod waits for setup, then runs. Running moves to Succeeded only when all containers have terminated with exit 0 and none will restart. It moves to Failed only when all have terminated, at least one unsuccessfully, and none will restart.",
      spec: {
        w: 680,
        h: 220,
        nodes: [
          { id: "pend", x: 20, y: 90, w: 150, h: 56, label: "Pending", sub: "waiting for setup", kind: "store" },
          { id: "run", x: 270, y: 90, w: 150, h: 56, label: "Running", sub: "containers running", kind: "core" },
          { id: "succ", x: 530, y: 30, w: 140, h: 56, label: "Succeeded", sub: "all exit 0", kind: "good" },
          { id: "fail", x: 530, y: 150, w: 140, h: 56, label: "Failed", sub: "at least one failed", kind: "warn" }
        ],
        edges: [
          { from: "pend", to: "run", label: "all created" },
          { from: "run", to: "succ", label: "all done" },
          { from: "run", to: "fail", label: "all done" }
        ]
      }
    },
    flow: [
      { t: "Pending: waiting for setup", d: "The API server accepts the pod and the scheduler binds it to a node. The pod stays Pending while the kubelet pulls images and prepares containers, even though the node is already chosen." },
      { t: "Running: a container is up", d: "The phase becomes Running once at least one container is running or restarting. A container waiting in CrashLoopBackOff does not change the phase, though kubectl shows that wait in STATUS." },
      { t: "Restarts with growing delays", d: "The kubelet restarts a failed container according to restartPolicy, which defaults to Always. Each repeated crash waits longer, starting at 10 seconds and doubling up to 5 minutes. During the wait kubectl shows CrashLoopBackOff." },
      { t: "Probes decide who gets visitors", d: "A liveness probe restarts a stuck container. A readiness probe removes the pod from Service endpoints until it is ready. Since Kubernetes 1.20 a startup probe protects slow starts." },
      { t: "Succeeded: every container done", d: "Succeeded needs every container to have terminated with exit code 0 and to stay finished. Under restartPolicy Always a container that exits 0 is restarted, so the pod does not become Succeeded." },
      { t: "Failed: not always the end", d: "Failed needs at least one container to end unsuccessfully and not be restarted. Under Never, a failed container does not make the pod terminal while another container still runs. Deployment pods use Always." }
    ],
    useCase: {
      title: "CrashLoopBackOff on a payment worker",
      scenario: "The payments-worker pod restarted 7 times in 20 minutes after a 09:12 rollout. Each run lasts about 5 seconds before the container exits with code 1. The restart delays double (10, 20, 40 seconds and so on, capped at 5 minutes), so kubectl shows CrashLoopBackOff during each wait. The pod shows 0/1 Ready on a node that has spare room. The question is why the container keeps exiting.",
      walkthrough: [
        {
          say: "See the status, ready count, restart count, IP and node of the pod.",
          cmd: { c: "kubectl get pod my-pod -o wide", d: "Lists one pod with STATUS, READY, RESTARTS, age, IP and node. -o wide adds the IP and node columns.", priv: "none", effect: "read-only" },
          expect: "STATUS shows CrashLoopBackOff during a wait, READY shows 0/1, and RESTARTS shows 7 in this scenario."
        },
        {
          say: "Read the description. Last State shows why the last run ended, and the events show the restart history.",
          cmd: { c: "kubectl describe pod my-pod", d: "Shows the full pod: containers, probes, state including Last State with reason and exit code, and recent events at the bottom.", priv: "none", effect: "read-only" },
          expect: "Last State: Terminated, Reason Error, Exit Code 1 in this scenario."
        },
        {
          say: "Read the logs of the last crashed run. Current logs can be empty right after a restart.",
          cmd: { c: "kubectl logs my-pod --previous", d: "Prints logs from the previous, terminated container instance. Add -c my-container when the pod has several containers.", priv: "none", effect: "read-only" },
          expect: "The last lines printed before the crash, such as a missing environment variable."
        },
        {
          say: "Count the restarts of each container. The JSON path prints only that number.",
          cmd: { c: "kubectl get pod my-pod -o jsonpath='{.status.containerStatuses[*].restartCount}'", d: "Prints only the restart counter of each container, using a JSONPath expression.", priv: "none", effect: "read-only" },
          expect: "A number such as 7 for the one container."
        },
        {
          say: "Read the events about this pod. Look for BackOff lines.",
          cmd: { c: "kubectl get events --field-selector involvedObject.name=my-pod", d: "Lists events whose object is named my-pod. Events expire after about an hour by default, so old ones may be gone.", priv: "none", effect: "read-only" },
          expect: "Lines such as BackOff: Back-off restarting failed container."
        }
      ]
    },
    commands: [
      { c: "kubectl get pod my-pod -o wide", d: "Lists one pod: STATUS (kubectl's display, which can show a waiting reason), READY, RESTARTS, age, IP and node.", priv: "none", effect: "read-only" },
      { c: "kubectl describe pod my-pod", d: "Shows containers, probes, Last State (reason and exit code) and the events at the bottom.", priv: "none", effect: "read-only" },
      { c: "kubectl logs my-pod --previous", d: "Prints logs from the last terminated container instance, which holds the crash output.", priv: "none", effect: "read-only" },
      { c: "kubectl get pod my-pod -o jsonpath='{.status.containerStatuses[*].restartCount}'", d: "Prints only the restart counter of each container, using a JSONPath expression.", priv: "none", effect: "read-only" },
      { c: "kubectl get events --field-selector involvedObject.name=my-pod", d: "Lists events about the object named my-pod. Events expire after about an hour by default.", priv: "none", effect: "read-only" }
    ],
    pitfalls: [
      "Reading empty current logs as no problem. After a crash the new container may have printed nothing yet, so use --previous.",
      "Calling CrashLoopBackOff a pod phase. It is a waiting reason shown in STATUS; the phase stays Running.",
      "Treating a readiness failure as a crash. Readiness removes the pod from Service endpoints; it does not restart the container."
    ],
    recap: [
      "A pod is the apartment; its containers are the flats.",
      "Pending covers scheduling and setup; Running means at least one container is up. CrashLoopBackOff is a waiting reason.",
      "Liveness restarts a stuck container, readiness routes traffic, and startup protects slow starts."
    ],
    practice: ["K01", "K06"],
    sources: [
      { title: "Kubernetes: Pod Lifecycle", url: "https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/" },
      { title: "Kubernetes: Configure Liveness, Readiness and Startup Probes", url: "https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/" }
    ],
    tags: ["pod", "lifecycle", "probes", "restarts"]
  },
  {
    id: "KB03",
    module: "core",
    track: "k8s",
    order: 3,
    title: "Front desk and main gate",
    level: "core",
    minutes: 10,
    analogy: {
      uses: ["service", "endpoints", "ingress", "dns"],
      story: "A Service is a Front desk with a permanent phone number. The List of apartments answering names the apartments that should receive visitors, and apartments that fail the wellness check are normally left off. The Main gate of the Region sends outside visitors to the right front desk. The City phone book turns the desk's name into one stable address.",
      limits: "A real Service is a virtual IP that kube-proxy turns into forwarding rules, not a desk with a person answering. The main gate also needs an ingress controller to do anything at all, and a real forwarding rule can reject or drop traffic."
    },
    bigIdea: "A Service gives a stable name and virtual IP, and its EndpointSlices record the matching pods and whether each one is ready.",
    diagram: {
      title: "Traffic path to a Service",
      alt: "Left to right: a client pod calls the Service IP and the Service forwards to a ready pod. Separately an EndpointSlice records each pod address and its ready flag.",
      spec: {
        w: 640,
        h: 230,
        nodes: [
          { id: "cli", x: 20, y: 100, w: 140, h: 56, label: "Client pod", sub: "calls my-svc", kind: "actor" },
          { id: "svc", x: 230, y: 100, w: 140, h: 56, label: "Service", sub: "stable virtual IP", kind: "net" },
          { id: "rp", x: 470, y: 30, w: 150, h: 56, label: "Ready pod", sub: "pod IP and port", kind: "good" },
          { id: "ep", x: 470, y: 170, w: 150, h: 56, label: "EndpointSlice", sub: "ready flag per pod", kind: "core" }
        ],
        edges: [
          { from: "cli", to: "svc", label: "calls IP" },
          { from: "svc", to: "rp", label: "to ready" },
          { from: "ep", to: "rp", label: "records" }
        ]
      }
    },
    flow: [
      { t: "Pods come and go", d: "A pod gets a new IP when it is replaced or rescheduled. A container restart keeps the pod IP. Clients should not depend on one pod IP, because pods are replaced." },
      { t: "The Service gives a stable name", d: "A Service has a fixed virtual IP. Cluster DNS maps its name, such as my-svc.my-ns.svc.cluster.local, to that IP. DNS and traffic are separate steps." },
      { t: "Selectors pick pods by label", d: "The Service selector lists labels such as app=web. Pods that carry matching labels become the Service's backends." },
      { t: "EndpointSlices record readiness", d: "The controller writes each matching pod address into an EndpointSlice with a ready condition. An unready address can still be listed, but forwarding normally sends traffic only to ready endpoints." },
      { t: "Ingress is the main gate", d: "An Ingress routes outside HTTP requests by host and path to Services. It does nothing until an ingress controller is installed and running." }
    ],
    useCase: {
      title: "Connection refused on a healthy-looking Service",
      scenario: "A team deploys web pods labeled app=web-v2, but the Service my-svc in namespace my-ns still selects app=web. Calls from another pod get connection refused within a millisecond. The pods show Running and Ready, yet no pod matches the selector, so the EndpointSlice is empty and the forwarding rules reject the connection.",
      walkthrough: [
        {
          say: "List the Service and its EndpointSlices in the namespace.",
          cmd: { c: "kubectl get svc,endpointslices -n my-ns", d: "Lists Services and EndpointSlices in my-ns. An EndpointSlice with an empty ENDPOINTS column means no pod is behind the Service.", priv: "none", effect: "read-only" },
          expect: "my-svc has a ClusterIP, and its EndpointSlice shows an empty ENDPOINTS column because no pod matches."
        },
        {
          say: "Read the Service selector. This is the label query that picks pods.",
          cmd: { c: "kubectl describe svc my-svc -n my-ns", d: "Shows type, ClusterIP, ports, selector and the endpoint list of one Service.", priv: "none", effect: "read-only" },
          expect: "A Selector line such as app=web and an empty Endpoints line."
        },
        {
          say: "Compare the selector with the labels on the pods. A mismatch explains the empty list.",
          cmd: { c: "kubectl get pods -n my-ns --show-labels", d: "Lists pods with their labels. --show-labels adds a LABELS column to compare with the selector.", priv: "none", effect: "read-only" },
          expect: "The pods are labeled app=web-v2, so none matches app=web."
        },
        {
          say: "If the traffic comes from outside, check the main gate rules in the namespace.",
          cmd: { c: "kubectl describe ingress -n my-ns", d: "Shows each Ingress rule with its host, path and backend Service, plus events. Shows nothing useful when no Ingress exists in my-ns.", priv: "none", effect: "read-only" },
          expect: "Rules with a host, path and backend service, or no Ingress found in my-ns."
        }
      ]
    },
    commands: [
      { c: "kubectl get svc,endpointslices -n my-ns", d: "Lists Services and EndpointSlices in my-ns. An empty ENDPOINTS column means no pod is behind the Service.", priv: "none", effect: "read-only" },
      { c: "kubectl describe svc my-svc -n my-ns", d: "Shows the Service type, ClusterIP, ports, selector and endpoint list.", priv: "none", effect: "read-only" },
      { c: "kubectl get pods -n my-ns --show-labels", d: "Lists pods with their labels so you can compare them with the Service selector.", priv: "none", effect: "read-only" },
      { c: "kubectl describe ingress -n my-ns", d: "Shows each Ingress rule with its host, path and backend Service, plus events.", priv: "none", effect: "read-only" },
      { c: "kubectl get svc my-svc -n my-ns -o jsonpath='{.spec.selector}'", d: "Prints only the selector map of the Service, for a quick comparison with the pod labels.", priv: "none", effect: "read-only" }
    ],
    pitfalls: [
      "Assuming a Service with a name and IP always works. With no usable endpoints, traffic is refused or dropped, depending on the proxy.",
      "Missing a selector difference of one letter. Labels must match exactly, including case.",
      "Thinking an Ingress alone serves traffic. Without an ingress controller, nothing reads it."
    ],
    recap: [
      "A Service gives a stable name and virtual IP for pods that change.",
      "EndpointSlices record matching pods and their ready flag; traffic goes to ready endpoints.",
      "Ingress routes outside HTTP requests, but it needs an ingress controller."
    ],
    practice: ["K21", "K22"],
    sources: [
      { title: "Kubernetes: Service", url: "https://kubernetes.io/docs/concepts/services-networking/service/" },
      { title: "Kubernetes: EndpointSlices", url: "https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/" },
      { title: "Kubernetes: Ingress", url: "https://kubernetes.io/docs/concepts/services-networking/ingress/" }
    ],
    tags: ["service", "endpoints", "ingress", "dns"]
  },
  {
    id: "KB04",
    module: "core",
    track: "k8s",
    order: 4,
    title: "Reserved desks and the fire marshal",
    level: "advanced",
    minutes: 11,
    analogy: {
      uses: ["resources", "oomkiller", "cgroup", "k8sscheduler", "node"],
      story: "Requests are Reserved desks and limits are a cap, set together for each flat. The Housing allocator uses the requests to pick a city in the Region with room. Each flat sits under a Budget cap. When a flat goes past its memory cap, the Fire marshal may close it, and a pod waits as Pending when no city has room.",
      limits: "Real scheduling scores many factors, and CPU is a rate that is slowed, not a desk that is reserved. The kernel picks the process to kill with its own rules, which the picture simplifies, and a city can have room on paper yet still be busy."
    },
    bigIdea: "Requests decide where a pod fits and limits cap what it may use; CPU over the limit is throttled, and memory over the limit can get the container killed.",
    diagram: {
      title: "Scheduling by requests",
      alt: "Left to right: a new pod asks the scheduler. The scheduler sends it to a node with room for its requests, or the pod stays Pending when no node has room.",
      spec: {
        w: 640,
        h: 230,
        nodes: [
          { id: "pod", x: 20, y: 90, w: 130, h: 56, label: "New pod", sub: "request 500m CPU", kind: "actor" },
          { id: "sch", x: 230, y: 90, w: 130, h: 56, label: "Scheduler", sub: "checks requests", kind: "core" },
          { id: "ok", x: 480, y: 30, w: 130, h: 56, label: "Node with room", sub: "fits requests", kind: "good" },
          { id: "full", x: 480, y: 150, w: 130, h: 56, label: "Node full", sub: "stays Pending", kind: "warn" }
        ],
        edges: [
          { from: "pod", to: "sch", label: "asks" },
          { from: "sch", to: "ok", label: "fits" },
          { from: "sch", to: "full", label: "no room" }
        ]
      }
    },
    flow: [
      { t: "Requests are reservations", d: "A request is the amount the scheduler reserves for the pod, such as 500m CPU or 256Mi memory. Placement uses requests, not live usage. Limits are set beside them, per container." },
      { t: "The scheduler finds a fit", d: "kube-scheduler checks each node against the requests, taints and affinity rules. If no node fits, the pod stays Pending." },
      { t: "CPU limits slow, memory limits can kill", d: "CPU over the limit is throttled, so the container waits for its quota. Memory over the limit is enforced by the kernel's OOM handling, which may kill a process in the container; the kubelet then restarts the container per restart policy." },
      { t: "OOMKilled and exit code 137", d: "The last state shows reason OOMKilled and exit code 137, which is 128 plus signal 9. Enforcement is reactive, so memory can overshoot briefly before the kill." },
      { t: "QoS class comes from the settings", d: "Guaranteed needs CPU and memory request equal to limit on every container. BestEffort sets none. The rest are Burstable. QoS also sets the kernel OOM score; node-pressure eviction ranks pods by usage above requests, then priority." },
      { t: "Events explain Pending", d: "A pod that cannot fit gets a FailedScheduling event that says why, such as insufficient cpu, insufficient memory, or a taint it does not tolerate." }
    ],
    useCase: {
      title: "OOMKilled with free node memory",
      scenario: "The order-service pods restart about every 40 minutes. Each restart shows Last State Terminated with reason OOMKilled and exit code 137. The node has 6 GB free, so the node is not out of memory. The container limit is 512Mi, and the heap grows during batch imports until it passes that cap. A new pod for another team shows Pending with insufficient cpu on the same cluster.",
      walkthrough: [
        {
          say: "Read the reason of the last termination for the first container.",
          cmd: { c: "kubectl get pod my-pod -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason}'", d: "Prints only the reason of the last termination, such as OOMKilled.", priv: "none", effect: "read-only" },
          expect: "OOMKilled"
        },
        {
          say: "Read the full picture: requests and limits, Last State, QoS class and events.",
          cmd: { c: "kubectl describe pod my-pod", d: "Shows requests, limits, QoS Class, Last State with reason and exit code, and events such as FailedScheduling.", priv: "none", effect: "read-only" },
          expect: "Limits show memory 512Mi, and Last State shows Reason OOMKilled and Exit Code 137."
        },
        {
          say: "See current CPU and memory use. This needs the metrics-server add-on in the cluster.",
          cmd: { c: "kubectl top pod my-pod", d: "Shows current CPU and memory use of the pod. Needs metrics-server; without it the command reports a metrics error.", priv: "none", effect: "read-only" },
          expect: "CPU and MEMORY columns, such as 480Mi, close to the 512Mi limit."
        },
        {
          say: "Check the node: how much of its capacity is already requested and limited.",
          cmd: { c: "kubectl describe node my-node", d: "Shows capacity and the Allocated resources table with requests and limits of all pods on the node, as totals and percentages.", priv: "none", effect: "read-only" },
          expect: "Allocated resources shows CPU and memory requests and limits as totals and percentages."
        },
        {
          say: "List recent events in the namespace, oldest first, so the newest appear last.",
          cmd: { c: "kubectl get events --sort-by=.lastTimestamp", d: "Lists recent events in the current namespace sorted by time. The newest event is at the bottom.", priv: "none", effect: "read-only" },
          expect: "FailedScheduling or BackOff lines near the bottom, if the problem is recent."
        }
      ]
    },
    commands: [
      { c: "kubectl describe pod my-pod", d: "Shows requests, limits, QoS Class, Last State (reason and exit code) and events such as FailedScheduling.", priv: "none", effect: "read-only" },
      { c: "kubectl get pod my-pod -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason}'", d: "Prints the reason of the last termination for the first container, such as OOMKilled.", priv: "none", effect: "read-only" },
      { c: "kubectl top pod my-pod", d: "Shows current CPU and memory use. Needs the metrics-server add-on; without it this command fails.", priv: "none", effect: "read-only" },
      { c: "kubectl describe node my-node", d: "Shows capacity and the Allocated resources table: total requests and limits of pods on that node.", priv: "none", effect: "read-only" },
      { c: "kubectl get events --sort-by=.lastTimestamp", d: "Lists recent events in the current namespace, oldest first, so the newest appear last.", priv: "none", effect: "read-only" }
    ],
    pitfalls: [
      "Judging by free node memory. The kernel can kill a process for exceeding the container's own memory limit, even when the node still has memory left.",
      "Setting limits far above requests on a busy node. The scheduler places pods by requests, so the node looks fine until many pods burst together.",
      "Reading exit code 137 alone as proof of a bug. It means SIGKILL; read it with reason OOMKilled, since other kills also show 137."
    ],
    recap: [
      "Requests decide placement; limits cap usage.",
      "CPU over the limit is throttled; memory over the limit can OOMKill the container (reason OOMKilled, exit code 137).",
      "Pending with FailedScheduling means no node has room for the requests or matches the taints."
    ],
    practice: ["K02", "K04", "K05"],
    sources: [
      { title: "Kubernetes: Resource Management for Pods and Containers", url: "https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/" },
      { title: "Kubernetes: Configure Quality of Service for Pods", url: "https://kubernetes.io/docs/tasks/configure-pod-container/quality-service-pod/" },
      { title: "Kubernetes: Node-pressure Eviction", url: "https://kubernetes.io/docs/concepts/scheduling-eviction/node-pressure-eviction/" }
    ],
    tags: ["requests", "limits", "oomkilled", "scheduling"]
  },
  {
    id: "KB05",
    module: "core",
    track: "k8s",
    order: 5,
    title: "The debugging walk",
    level: "core",
    minutes: 10,
    analogy: {
      uses: ["incident", "pod", "probe", "endpoints", "node", "log"],
      story: "A City emergency starts with one Apartment that will not answer. The on-call engineer checks the Apartment first, then reads its Diary entry, then looks at the Wellness check knock and the List of apartments answering. Last, the engineer checks the A city in the Region where the apartment lives.",
      limits: "The real walk is not a fixed checklist. Steps can overlap, and logs and events expire or differ by cluster setup. Also, a fault can sit in the network or in a dependency, outside the apartment entirely."
    },
    bigIdea: "Walk the same six steps every time: is it running, what do the events say, what do the logs say, is traffic routed, is the node healthy, and what else changed.",
    diagram: {
      title: "Six-step debugging walk",
      alt: "Two rows. Top row, left to right: get, describe, logs. Bottom row, right to left: endpoints, node, events. Arrows show the walk order.",
      spec: {
        w: 700,
        h: 270,
        nodes: [
          { id: "g", x: 20, y: 40, w: 160, h: 56, label: "1 Get", sub: "is it running?", kind: "actor" },
          { id: "d", x: 260, y: 40, w: 160, h: 56, label: "2 Describe", sub: "what do events say?", kind: "tool" },
          { id: "l", x: 500, y: 40, w: 160, h: 56, label: "3 Logs", sub: "current and previous", kind: "tool" },
          { id: "e", x: 500, y: 170, w: 160, h: 56, label: "4 Endpoints", sub: "is traffic routed?", kind: "net" },
          { id: "n", x: 260, y: 170, w: 160, h: 56, label: "5 Node", sub: "pressure and taints", kind: "core" },
          { id: "v", x: 20, y: 170, w: 160, h: 56, label: "6 Events", sub: "across the namespace", kind: "good" }
        ],
        edges: [
          { from: "g", to: "d", label: "next" },
          { from: "d", to: "l", label: "next" },
          { from: "l", to: "e", label: "next" },
          { from: "e", to: "n", label: "next" },
          { from: "n", to: "v", label: "next" }
        ]
      }
    },
    flow: [
      { t: "1. Get: is it running?", d: "Start with every pod in every namespace, using the wide view. Look at STATUS, READY and RESTARTS. A pod that is Running but 0/1 Ready is a suspect too." },
      { t: "2. Describe: what do events say?", d: "describe shows state, Last State, probes and the events at the bottom, such as FailedScheduling, ImagePullBackOff or Unhealthy." },
      { t: "3. Logs: now and previous", d: "Read the current container logs, then the previous ones after a crash. Name the container with -c when a pod has several." },
      { t: "4. Endpoints: is traffic routed?", d: "Check the Service and its EndpointSlices. Addresses marked not ready get no traffic, and an empty list means no ready pod is behind the Service." },
      { t: "5. Node: pressure and taints", d: "If pods are Pending or evicted, check the node: Ready should be True, pressure conditions should be False, and taints may block new pods." },
      { t: "6. Events: what changed?", d: "Read recent events across the cluster, newest last, to see rollouts and scaling. Events expire after about an hour, so older changes need deploy records." }
    ],
    useCase: {
      title: "Pod is Running but users get 503 errors",
      scenario: "After a Friday deploy, checkout users see HTTP 503 for about 20 percent of requests. The my-pod pod in namespace my-ns shows Running, but it has restarted 9 times and shows 0/1 Ready. Nobody changed the Service my-svc in my-ns. The team has 15 minutes before the next sale window, so they walk the six steps in order and stop at the first real fault.",
      walkthrough: [
        {
          say: "Step 1, get: list all pods with the wide view. Do not filter out Running rows: a Running pod with 0/1 READY is the fault here.",
          cmd: { c: "kubectl get pods -A -o wide", d: "Lists pods in all namespaces with READY, STATUS, RESTARTS, IP and node. Read every row, not only the ones that are not Running.", priv: "none", effect: "read-only" },
          expect: "my-pod in my-ns shows Running, 0/1 READY and a rising RESTARTS count."
        },
        {
          say: "Step 2, describe: read the events at the bottom of the pod.",
          cmd: { c: "kubectl describe pod my-pod -n my-ns", d: "Shows the state, probes and the events of one pod. Events often name the cause in one line.", priv: "none", effect: "read-only" },
          expect: "An event such as Unhealthy: Readiness probe failed."
        },
        {
          say: "Step 3, logs: read the last 50 lines of the failing container.",
          cmd: { c: "kubectl logs my-pod -n my-ns -c my-container --tail=50", d: "Prints the last 50 log lines of one container. --tail limits the output size.", priv: "none", effect: "read-only" },
          expect: "The last lines before the error, such as a database connection timeout."
        },
        {
          say: "Step 4, endpoints: does the Service send traffic to this pod? Read each endpoint entry as one unit: its addresses, conditions.ready and targetRef.",
          cmd: { c: "kubectl get endpointslices -n my-ns -l kubernetes.io/service-name=my-svc -o yaml", d: "Prints the EndpointSlices of Service my-svc as YAML. In each endpoint entry, addresses, conditions.ready and targetRef (the pod name) belong together.", priv: "none", effect: "read-only" },
          expect: "An endpoint entry with my-pod's address, targetRef name my-pod and conditions.ready false, so the Service sends it no traffic."
        },
        {
          say: "Step 5, node: check pressure and taints on the node that runs the pod.",
          cmd: { c: "kubectl describe node my-node", d: "Shows conditions such as Ready, MemoryPressure and DiskPressure, taints, and the Allocated resources table.", priv: "none", effect: "read-only" },
          expect: "Ready is True and MemoryPressure, DiskPressure and PIDPressure are False, so the node is not the cause here."
        },
        {
          say: "Step 6, events: sort every recent event in the cluster by time.",
          cmd: { c: "kubectl get events -A --sort-by=.lastTimestamp", d: "Lists recent events in all namespaces, sorted by time. The newest event is at the bottom.", priv: "none", effect: "read-only" },
          expect: "Lines such as ScalingReplicaSet from the Friday rollout, if they are still within the last hour."
        }
      ]
    },
    commands: [
      { c: "kubectl get pods -A -o wide", d: "Step one: lists every pod in every namespace with READY, STATUS and RESTARTS. Read all rows.", priv: "none", effect: "read-only" },
      { c: "kubectl get pods -A | grep -v Running", d: "Triage shortcut: hides rows whose status contains Running. It also hides Running pods with 0/1 READY, so run the wide list first.", priv: "none", effect: "read-only" },
      { c: "kubectl describe pod my-pod -n my-ns", d: "Step two: state, probes, Last State and the events of one pod.", priv: "none", effect: "read-only" },
      { c: "kubectl logs my-pod -n my-ns -c my-container --tail=50", d: "Step three: the last 50 log lines from one container. --tail limits the output size.", priv: "none", effect: "read-only" },
      { c: "kubectl get endpointslices -n my-ns -l kubernetes.io/service-name=my-svc -o yaml", d: "Step four: EndpointSlices of Service my-svc as YAML; each entry keeps addresses, conditions.ready and targetRef together.", priv: "none", effect: "read-only" },
      { c: "kubectl describe node my-node", d: "Step five: node conditions (Ready, pressure) and taints.", priv: "none", effect: "read-only" },
      { c: "kubectl get events -A --sort-by=.lastTimestamp", d: "Step six: every recent event in the cluster, sorted by time; the newest is at the bottom.", priv: "none", effect: "read-only" },
      { c: "kubectl auth can-i get pods -n my-ns", d: "Checks whether your user may read pods in my-ns, so you can tell an access problem from a missing answer.", priv: "none", effect: "read-only" }
    ],
    pitfalls: [
      "Jumping straight to logs. Describe shows the events first, and they often name the cause in one line.",
      "Stopping at Running. A pod can be Running with 0/1 Ready and receive no traffic, so check READY and the EndpointSlice ready flags.",
      "Reaching for kubectl exec or kubectl debug first. Both act inside or beside a running pod. Use them after the read-only walk, with approval."
    ],
    recap: [
      "Walk in order: get, describe, logs, endpoints, node, events.",
      "Stop at the first step that shows a real fault, then fix that one thing.",
      "Write down what each step ruled in or out, so the next person does not repeat it."
    ],
    practice: ["K22", "K09"],
    sources: [
      { title: "Kubernetes: Debug Pods", url: "https://kubernetes.io/docs/tasks/debug/debug-application/debug-pods/" },
      { title: "Kubernetes: kubectl quick reference", url: "https://kubernetes.io/docs/reference/kubectl/quick-reference/" }
    ],
    tags: ["debugging", "kubectl", "runbook", "triage"]
  }
]);
