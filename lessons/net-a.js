/* Packet City lessons: netx module, net-a track group (NX01-NX04). ASCII only. */
(window.SRE_LESSONS = window.SRE_LESSONS || []).push(...[
  {
    id: "NX01",
    module: "netx",
    track: "netx",
    order: 1,
    title: "TCP queues: doorbell line and waiting-room chairs",
    level: "starter",
    minutes: 7,
    hook: "03:12 pager: checkout clients see connect timeouts and SYN retries. App CPU is 20 percent and its error log is quiet.",
    analogy: {
      uses: ["synqueue", "acceptqueue", "handshake", "socket", "tcp", "kernel", "process"],
      story: "A business keeps its front door open to visitors. A visitor who rings the bell waits in the Doorbell line while the Knock, answer, confirm handshake finishes. A fully connected visitor then sits in the Waiting-room chairs until the business calls them in. City Hall, the kernel, keeps both lists for every business in the city.",
      limits: "Real queues are counters in kernel memory, not chairs, and the kernel never loses its place. The picture also hides one key fact: a dropped visitor is silent, so the client only notices after its own timeout."
    },
    bigIdea: "A listening socket has two queues: half-open handshakes wait in the SYN queue, and finished connections wait in the accept queue until accept() runs. A full accept queue delays or drops visitors, often with no app log.",
    diagram: {
      title: "Two queues before accept()",
      alt: "Four boxes left to right: a client sends SYN to the SYN queue, the finished handshake moves the connection to the accept queue, and the app calls accept() to take it.",
      spec: {
        w: 840,
        h: 200,
        nodes: [
          { id: "c", x: 20, y: 70, w: 140, h: 56, label: "Client", sub: "a visitor", kind: "actor" },
          { id: "syn", x: 240, y: 70, w: 140, h: 56, label: "SYN queue", sub: "Doorbell line", kind: "store" },
          { id: "acc", x: 460, y: 70, w: 140, h: 56, label: "Accept queue", sub: "Waiting-room chairs", kind: "store" },
          { id: "app", x: 680, y: 70, w: 140, h: 56, label: "App accept()", sub: "a business", kind: "core" }
        ],
        edges: [
          { from: "c", to: "syn", label: "SYN" },
          { from: "syn", to: "acc", label: "ACK done" },
          { from: "acc", to: "app", label: "accept()" }
        ]
      }
    },
    diagram2: {
      title: "When the accept queue is full",
      alt: "Four boxes left to right: a client sends SYN, the SYN queue passes the visitor on by a dashed arrow because the accept queue is full and marked as a warning, and a slow app reads from it.",
      spec: {
        w: 840,
        h: 200,
        nodes: [
          { id: "c", x: 20, y: 70, w: 140, h: 56, label: "Client", sub: "retries SYN", kind: "actor" },
          { id: "syn", x: 240, y: 70, w: 140, h: 56, label: "SYN queue", sub: "Doorbell line", kind: "store" },
          { id: "acc", x: 460, y: 70, w: 140, h: 56, label: "Accept queue", sub: "full, no chairs", kind: "warn" },
          { id: "app", x: 680, y: 70, w: 140, h: 56, label: "App accept()", sub: "slow loop", kind: "core" }
        ],
        edges: [
          { from: "c", to: "syn", label: "SYN" },
          { from: "syn", to: "acc", label: "no room", style: "dashed" },
          { from: "acc", to: "app", label: "slow" }
        ]
      }
    },
    flow: [
      { t: "A visitor rings the bell", d: "The client sends SYN. The kernel puts a half-open entry in the SYN queue, the Doorbell line." },
      { t: "The handshake finishes", d: "The client's ACK completes the three-step handshake. The connection moves to the accept queue, the Waiting-room chairs." },
      { t: "The business calls visitors in", d: "accept() takes one finished connection off the accept queue. A busy business calls people in late, so chairs fill up." },
      { t: "The chairs run out", d: "When the accept queue is full, the kernel drops new handshakes. The client sees a delay, not an error page from the app." },
      { t: "The client retries", d: "The client resends SYN after about 1 second, then again about 2 seconds later, which is about 3 seconds after the first try." },
      { t: "Fix the business first", d: "Find why accept() is slow, then review the limits. A bigger queue only hides a slow app for a while." }
    ],
    useCase: {
      title: "Timeouts with a quiet app",
      scenario: "A checkout service on a 4 core host calls listen() with backlog 511. The kernel setting net.core.somaxconn is 128, so the accept queue can hold about 128 connections. At 03:12 the counter TcpExtListenOverflows rises by 1,840 in one minute (30.7 per second), app CPU is 20 percent, and the error log is quiet.",
      walkthrough: [
        {
          say: "Look at listening sockets. On a LISTEN row, Recv-Q is the number of connections waiting for accept() and Send-Q is the queue limit.",
          cmd: { c: "ss -ltn", d: "Lists listening TCP sockets, numeric, with their queue lengths.", priv: "none", effect: "read-only" },
          expect: "Expect: illustrative LISTEN 128 128 0.0.0.0:8080 line. Equal Recv-Q and Send-Q means the queue is full."
        },
        {
          say: "Read the drop counters twice, one minute apart. They are totals since boot, so the difference is the answer, not the total.",
          cmd: { c: "nstat -az TcpExtListenOverflows TcpExtListenDrops", d: "Prints kernel network counters, including zero ones, as absolute totals.", priv: "none", effect: "read-only" },
          expect: "Expect: illustrative totals. In this scenario the overflow total rose by 1,840 in 60 seconds."
        },
        {
          say: "Check the two limits. The accept queue is capped by the smaller of the app backlog and somaxconn, so 511 becomes about 128 here.",
          cmd: { c: "sysctl net.core.somaxconn net.ipv4.tcp_max_syn_backlog", d: "Reads two kernel settings: the accept queue cap and the SYN queue size.", priv: "none", effect: "read-only" },
          expect: "Expect: illustrative net.core.somaxconn = 128."
        },
        {
          say: "Find the process that owns the listener. The app behind port 8080 is the one whose accept loop is slow; check its own metrics next.",
          cmd: { c: "ss -ltnp", d: "Lists listening TCP sockets with the owning process name and id, when the kernel shows them to you.", priv: "none", effect: "read-only" },
          expect: "Expect: illustrative users:((\"app\",pid=1234,fd=3)) on the 8080 row."
        }
      ]
    },
    commands: [
      { c: "ss -ltn", d: "Listening sockets with Recv-Q (waiting) and Send-Q (limit).", priv: "none", effect: "read-only" },
      { c: "nstat -az TcpExtListenOverflows TcpExtListenDrops", d: "Overflow and drop totals since boot. Read twice and subtract.", priv: "none", effect: "read-only" },
      { c: "sysctl net.core.somaxconn net.ipv4.tcp_max_syn_backlog", d: "The accept queue cap and the SYN queue size.", priv: "none", effect: "read-only" },
      { c: "ss -ltnp", d: "Shows which process owns each listening socket, so you know which app's accept loop to check.", priv: "none", effect: "read-only" }
    ],
    pitfalls: [
      "Raising somaxconn first. A bigger queue hides a slow accept() loop for a while; find the slow app before changing limits.",
      "Reading TcpExtListenOverflows as a rate. It is a running total since boot, so subtract two readings and divide by the seconds between them.",
      "Blaming the network. A full accept queue looks like packet loss from the client side, but the drops happen on the server host."
    ],
    recap: [
      "A listening socket has a SYN queue (half-open) and an accept queue (fully connected).",
      "The accept queue cap is about the smaller of the app backlog and net.core.somaxconn.",
      "On LISTEN rows, Recv-Q is the current queue length and Send-Q is its limit. Fix a slow accept() before raising limits."
    ],
    practice: [],
    sources: [
      { title: "listen(2): backlog and somaxconn", url: "https://man7.org/linux/man-pages/man2/listen.2.html" },
      { title: "ss(8): socket statistics", url: "https://man7.org/linux/man-pages/man8/ss.8.html" }
    ],
    tags: ["tcp", "listen", "backlog", "queues"],
    check: [
      {
        q: "Clients time out connecting during a deploy spike. ss shows a LISTEN row with Recv-Q 128 and Send-Q 128, and the app logs are quiet. What is the best next step?",
        options: [
          "Restart the network card on the server right away.",
          "Lower the client timeout so failures show up sooner.",
          "Check why accept() is slow, then compare the backlog and somaxconn limits.",
          "Raise net.core.somaxconn to a huge number now, then stop investigating and wait for the next alert."
        ],
        answer: 2,
        why: "Recv-Q equal to Send-Q means the accept queue is full. A slow accept() is the usual cause, so look there first and then check the limits. Restarting the card fixes nothing shown here, a shorter timeout hides the symptom, and a huge limit only delays the queue filling up."
      },
      {
        q: "TcpExtListenOverflows reads 40,210 at 03:10 and 42,050 at 03:11 on the same host. What is the rate, and what does it tell you?",
        options: [
          "About 1,840 per second, so the server is overloaded all day.",
          "About 31 per second: the queue overflowed, so check it now.",
          "Zero, because the counter is cumulative and never rises.",
          "About 2 per second, which is normal background noise on any host."
        ],
        answer: 1,
        why: "The counter is a running total, so the change is 42,050 minus 40,210, which is 1,840 in 60 seconds, about 31 per second. A rise while the queue is full is a second signal. Reading the total as a per-second rate would overstate it sixty times."
      },
      {
        q: "A teammate wants to raise the app's listen backlog from 511 to 4096 as the first fix. The host has net.core.somaxconn = 128 and a slow accept loop. What is the best reply?",
        options: [
          "Agree, the app backlog is the only limit that matters.",
          "Agree, because a bigger number always means fewer timeouts.",
          "Disagree, because the kernel ignores listen backlog values entirely and only counts connections.",
          "Disagree for now: somaxconn caps the queue, so the app value alone changes little."
        ],
        answer: 3,
        why: "The accept queue cap is roughly the smaller of the app backlog and somaxconn, so with somaxconn at 128 a bigger app value stays at 128. A slow accept() fills any queue, so it must be fixed too. The other replies either trust a bigger number blindly or deny that the backlog is used at all."
      }
    ]
  },
  {
    id: "NX02",
    module: "netx",
    track: "netx",
    order: 2,
    title: "TCP states: CLOSE_WAIT and TIME_WAIT",
    level: "core",
    minutes: 8,
    hook: "03:12 pager: worker calls to the payments API fail with Cannot assign requested address. The payments API answers fine in a browser.",
    analogy: {
      uses: ["timewait", "port", "socket", "fd", "ip"],
      story: "A business that hangs up a call first must sit out the Cooling-off period after a call before the same Door number can be reused. Each outgoing call takes a free Door number on the sender side, while the Street address of the payments office stays the same. A Claim ticket marks each call still open, and a Mailbox at a door belongs to one call only.",
      limits: "Real TCP state is kept by the kernel per connection, and the cooling-off is a timer, not a waiting room. A real CLOSE_WAIT leak holds memory and file descriptors too, which the picture only hints at."
    },
    bigIdea: "A TCP connection is four values: client address and port, server address and port. The side that closes first keeps TIME_WAIT for about 60 seconds on Linux. CLOSE_WAIT means the local app has not called close() yet.",
    diagram: {
      title: "The side that closes first",
      alt: "Four boxes left to right: your app calls close, the FIN is sent and the peer acknowledges it, the socket waits in TIME_WAIT for about 60 seconds, then the port is free again.",
      spec: {
        w: 840,
        h: 200,
        nodes: [
          { id: "a", x: 20, y: 70, w: 140, h: 56, label: "Your app", sub: "calls close()", kind: "actor" },
          { id: "f", x: 240, y: 70, w: 140, h: 56, label: "FIN sent", sub: "FIN_WAIT_2", kind: "net" },
          { id: "tw", x: 460, y: 70, w: 140, h: 56, label: "TIME_WAIT", sub: "about 60 s", kind: "store" },
          { id: "free", x: 680, y: 70, w: 140, h: 56, label: "Port free", sub: "CLOSED", kind: "good" }
        ],
        edges: [
          { from: "a", to: "f", label: "close" },
          { from: "f", to: "tw", label: "ACK" },
          { from: "tw", to: "free", label: "timer" }
        ]
      }
    },
    diagram2: {
      title: "The side that never closes",
      alt: "Four boxes left to right: the peer sends FIN, the local socket sits in CLOSE_WAIT as a warning because the app never calls close, the socket leaks and still holds its port.",
      spec: {
        w: 840,
        h: 200,
        nodes: [
          { id: "p", x: 20, y: 70, w: 140, h: 56, label: "Peer", sub: "sends FIN", kind: "actor" },
          { id: "cw", x: 240, y: 70, w: 140, h: 56, label: "CLOSE_WAIT", sub: "app has not closed", kind: "warn" },
          { id: "leak", x: 460, y: 70, w: 140, h: 56, label: "Leaked socket", sub: "fd still open", kind: "warn" },
          { id: "ports", x: 680, y: 70, w: 140, h: 56, label: "Port held", sub: "fewer free ports", kind: "warn" }
        ],
        edges: [
          { from: "p", to: "cw", label: "FIN" },
          { from: "cw", to: "leak", label: "no close", style: "dashed" },
          { from: "leak", to: "ports", label: "holds" }
        ]
      }
    },
    flow: [
      { t: "Either side can hang up", d: "A TCP close is a small exchange of FIN and ACK packets. Either side may start it." },
      { t: "The first closer waits", d: "On Linux, the side that closes first keeps TIME_WAIT for about 60 seconds. Its port stays reserved so late packets cannot confuse a new call." },
      { t: "The other side must close too", d: "When the peer closes, the local socket moves to CLOSE_WAIT until the local app calls close()." },
      { t: "Stuck CLOSE_WAIT is an app bug", d: "If the app never calls close(), for example on an error path, CLOSE_WAIT rises and file descriptors leak." },
      { t: "Short connections use up ports", d: "A client that opens many new connections to one destination can run out of free local ports while they sit in TIME_WAIT." },
      { t: "Reuse connections", d: "Keep-alive and connection pools mean fewer close handshakes, so fewer ports are parked in TIME_WAIT." }
    ],
    useCase: {
      title: "Port exhaustion from short connections",
      scenario: "A worker fleet opens a new HTTPS connection for every payment call and sends 900 calls per second to one payments address and port. Each connection the client closes stays in TIME_WAIT for about 60 seconds. The default ephemeral range 32768 to 60999 holds 28,232 ports, so 900 calls per second need about 54,000 ports in steady state. At 03:12 new connects fail.",
      walkthrough: [
        {
          say: "Get the totals per state. This is the cheap first look at the whole host.",
          cmd: { c: "ss -s", d: "Prints a summary of socket counts, including the TIME_WAIT total.", priv: "none", effect: "read-only" },
          expect: "Expect: illustrative TCP summary with a timewait count near 54,000."
        },
        {
          say: "Check the local port range. Every new connection to one destination needs a free port from this range.",
          cmd: { c: "cat /proc/sys/net/ipv4/ip_local_port_range", d: "Prints the lowest and highest ephemeral ports the kernel may use for outgoing connections.", priv: "none", effect: "read-only" },
          expect: "Expect: 32768 60999 in the default range, which is 28,232 ports."
        },
        {
          say: "Count the TIME_WAIT sockets. Many of them to the same payments address and port is the pattern to look for.",
          cmd: { c: "ss -tan state time-wait", d: "Lists TCP sockets in TIME_WAIT, numeric, with their addresses.", priv: "none", effect: "read-only" },
          expect: "Expect: illustrative rows that all point at the same payments address and port."
        },
        {
          say: "Now check CLOSE_WAIT. A count that stays near zero means the app closes its sockets. A count that keeps rising points to an app bug.",
          cmd: { c: "ss -tan state close-wait", d: "Lists TCP sockets in CLOSE_WAIT, numeric.", priv: "none", effect: "read-only" },
          expect: "Expect: no rows in this scenario, so the app is not the problem here."
        }
      ]
    },
    commands: [
      { c: "ss -s", d: "Socket totals per state, including timewait.", priv: "none", effect: "read-only" },
      { c: "ss -tan state time-wait", d: "TIME_WAIT sockets with their addresses.", priv: "none", effect: "read-only" },
      { c: "ss -tan state close-wait", d: "CLOSE_WAIT sockets. Rows that keep growing point at the app.", priv: "none", effect: "read-only" },
      { c: "cat /proc/sys/net/ipv4/ip_local_port_range", d: "The ephemeral port range for outgoing connections.", priv: "none", effect: "read-only" }
    ],
    pitfalls: [
      "Calling TIME_WAIT a leak. It is normal for the side that closed first, and it clears by itself after about 60 seconds.",
      "Reaching for old kernel tricks. The tcp_tw_recycle option was removed from current kernels and broke clients behind NAT. Prefer keep-alive and connection reuse.",
      "Ignoring CLOSE_WAIT growth. It does not clear by itself, because only the app can call close()."
    ],
    recap: [
      "The side that closes first keeps TIME_WAIT for about 60 seconds on Linux.",
      "A growing CLOSE_WAIT count means the local app has not called close() on sockets the peer already closed.",
      "28,232 ports divided by 60 seconds is about 470 new short connections per second to one destination, the ceiling before exhaustion."
    ],
    practice: [],
    sources: [
      { title: "ss(8): socket statistics and state filters", url: "https://man7.org/linux/man-pages/man8/ss.8.html" },
      { title: "ip(7): ip_local_port_range", url: "https://man7.org/linux/man-pages/man7/ip.7.html" },
      { title: "RFC 9293: Transmission Control Protocol", url: "https://www.rfc-editor.org/rfc/rfc9293" }
    ],
    tags: ["tcp", "time-wait", "close-wait", "ports"],
    check: [
      {
        q: "Workers log Cannot assign requested address on connect. ss -s shows about 54,000 timewait sockets and few established connections. What is the most likely cause and the best first fix?",
        options: [
          "Reuse connections with keep-alive so fewer short connections close.",
          "The payments API is down and refusing connections, so restart its service and page its owners.",
          "The disk is full, so clear the logs.",
          "A CLOSE_WAIT leak in the payments API, so restart its pods."
        ],
        answer: 0,
        why: "TIME_WAIT is held on the client side and uses up the ephemeral ports when calls are short and frequent. Keep-alive removes most close handshakes. An API outage or a full disk would show different symptoms, and CLOSE_WAIT is about the side that did not close first, so it cannot explain a TIME_WAIT count."
      },
      {
        q: "ss -tan state close-wait shows 2,300 rows at 03:10 and 2,950 rows at 03:12 on one app host. What does this suggest?",
        options: [
          "Normal TIME_WAIT cleanup, so nothing to do.",
          "The kernel ran out of memory on the host, so reboot it now and check the memory graphs later.",
          "The peer is slow to send its ACK, so wait it out.",
          "The app is not calling close() on sockets the peer closed, so inspect its close path."
        ],
        answer: 3,
        why: "CLOSE_WAIT is the state after the peer has closed. Growth from 2,300 to 2,950 in two minutes, about 5 per second, means the local app keeps those sockets open. Confirm with a second signal such as the open file descriptor count, since a snapshot alone does not name the cause."
      },
      {
        q: "A teammate proposes setting net.ipv4.tcp_tw_recycle to 1 to clear TIME_WAIT faster. What is the best answer?",
        options: [
          "Good idea, it is the standard fix on modern kernels.",
          "Set it in the app code instead of the kernel, which has the same effect.",
          "Do not: that option was removed, so reuse connections with keep-alive.",
          "Set net.ipv4.tcp_fin_timeout to zero instead, which is the same thing."
        ],
        answer: 2,
        why: "tcp_tw_recycle was removed from Linux and setting it does nothing useful on current kernels; its old behaviour broke clients behind NAT. Fewer short connections is the fix that works. Changing tcp_fin_timeout does not shorten the fixed 60 second TIME_WAIT on Linux."
      }
    ]
  }
  ,{
    id: "NX03",
    module: "netx",
    track: "netx",
    order: 3,
    title: "Congestion control and retransmits",
    level: "core",
    minutes: 8,
    hook: "02:40 pager: nightly backup upload to the remote site runs at 1.2 MB/s on a 1 Gbit/s link. Nothing changed on the sending hosts since Monday.",
    analogy: {
      uses: ["cwnd", "retransmit", "tcp", "latency", "network"],
      story: "Trucks allowed on the road unconfirmed are the sender's allowance. It starts small and grows while receipts come back on time. Registered mail carries a receipt for each parcel. When a Resend after a missing receipt happens, the sender shrinks its allowance, because a lost parcel is a sign that the Roads and post office are crowded. The Travel time over a long road matters as much as the road itself.",
      limits: "Real congestion control works on numbers in the kernel, and receipts arrive in microseconds, not by a clerk walking the road. Loss is also not always congestion: a bad cable or a noisy Wi-Fi link can lose trucks even on an empty road."
    },
    bigIdea: "TCP limits how much unconfirmed data it sends using the congestion window. Loss is read as congestion, so the window shrinks and throughput falls. On a lossy long path, even a fast link gives a slow single transfer.",
    diagram: {
      title: "Window grows, receipts return",
      alt: "Four boxes left to right: the sender writes data, the congestion window sends it onto a long road, the road delivers it to the receiver, which returns receipts.",
      spec: {
        w: 840,
        h: 200,
        nodes: [
          { id: "s", x: 20, y: 70, w: 140, h: 56, label: "Sender", sub: "writes data", kind: "actor" },
          { id: "cw", x: 240, y: 70, w: 140, h: 56, label: "cwnd grows", sub: "trucks on road", kind: "core" },
          { id: "rd", x: 460, y: 70, w: 140, h: 56, label: "Long road", sub: "RTT 60 ms", kind: "net" },
          { id: "rv", x: 680, y: 70, w: 140, h: 56, label: "Receiver", sub: "sends ACKs", kind: "good" }
        ],
        edges: [
          { from: "s", to: "cw", label: "write" },
          { from: "cw", to: "rd", label: "send" },
          { from: "rd", to: "rv", label: "deliver" }
        ]
      }
    },
    diagram2: {
      title: "A lost truck halves the allowance",
      alt: "Four boxes left to right: the sender writes data, the congestion window is marked as a warning because it is cut after three duplicate ACKs, the road marked as a warning loses a packet by a dashed arrow, and the receiver sends duplicate ACKs.",
      spec: {
        w: 840,
        h: 200,
        nodes: [
          { id: "s", x: 20, y: 70, w: 140, h: 56, label: "Sender", sub: "still sending", kind: "actor" },
          { id: "cw", x: 240, y: 70, w: 140, h: 56, label: "cwnd halved", sub: "after 3 dup ACKs", kind: "warn" },
          { id: "rd", x: 460, y: 70, w: 140, h: 56, label: "Packet lost", sub: "dropped on the road", kind: "warn" },
          { id: "rv", x: 680, y: 70, w: 140, h: 56, label: "Receiver", sub: "dup ACK sent", kind: "core" }
        ],
        edges: [
          { from: "s", to: "cw", label: "write" },
          { from: "cw", to: "rd", label: "resend" },
          { from: "rd", to: "rv", label: "lost", style: "dashed" }
        ]
      }
    },
    flow: [
      { t: "Start small", d: "A new connection starts with a small congestion window and grows while receipts come back on time." },
      { t: "Growth is fast at first", d: "During slow start the window roughly doubles each round trip until it reaches a limit, then it grows more slowly." },
      { t: "A missing receipt is a loss signal", d: "The sender treats loss as congestion. Three duplicate ACKs trigger a fast retransmit, and the window is cut." },
      { t: "A timeout is worse", d: "If no receipt arrives before the retransmission timeout, the window drops hard and sending restarts slowly." },
      { t: "Throughput follows the window", d: "Single-flow speed is roughly window divided by round-trip time, so loss on a long road hurts a lot." },
      { t: "Measure, do not guess", d: "Retransmission rate is retransmitted segments divided by segments sent, taken as the difference between two readings." }
    ],
    useCase: {
      title: "A backup that crawls on a clean link",
      scenario: "A backup host sends a 500 GB archive over one TCP flow to a remote site. The round trip is about 60 ms and the link is 1 Gbit/s. The job runs at about 1.2 MB/s, which would take about 4.8 days. Ping shows no obvious drops, so the on-call must find out whether the path loses packets.",
      walkthrough: [
        {
          say: "Read the retransmit and out-segment totals twice, one minute apart. Both are running totals since boot, so subtract.",
          cmd: { c: "nstat -az TcpRetransSegs TcpOutSegs", d: "Prints kernel TCP counters as absolute totals, including zero ones.", priv: "none", effect: "read-only" },
          expect: "Expect: illustrative totals. In this scenario TcpRetransSegs rises by 630 and TcpOutSegs by 50,000 in 60 seconds."
        },
        {
          say: "Divide the deltas: 630 divided by 50,000 is 0.0126, about 1.3 percent. Check that 50,000 segments of about 1,448 bytes is about 72 MB a minute, which matches 1.2 MB/s."
        },
        {
          say: "Look at one flow. The socket shows its congestion window, round-trip time and retransmit fields. 203.0.113.10 is a documentation address: replace it with the real peer.",
          cmd: { c: "ss -ti dst 203.0.113.10", d: "Shows TCP internals such as cwnd, rtt and retransmit counts for sockets to that peer.", priv: "none", effect: "read-only" },
          expect: "Expect: illustrative cubic, rtt around 61 ms, cwnd around 12 and a retrans counter that keeps rising."
        },
        {
          say: "Check the path. Loss that starts at one middle hop and disappears at later hops is often a router limiting its own replies. Loss that carries on to the final hop is real.",
          cmd: { c: "mtr -rwc 20 203.0.113.10", d: "Runs 20 probe rounds and prints loss and latency for each hop in a report.", priv: "none", effect: "read-only" },
          expect: "Expect: illustrative loss of about 1.3 percent at the final hop."
        },
        {
          say: "Check the sending card for its own errors and drops before blaming the road. eth0 is the sending interface here; check yours with ip -brief link.",
          cmd: { c: "ip -s link show eth0", d: "Shows per-interface packet counters, including RX and TX errors and drops.", priv: "none", effect: "read-only" },
          expect: "Expect: illustrative error counters that stay flat. If the card is clean and the path shows loss, escalate with the mtr report."
        }
      ]
    },
    commands: [
      { c: "nstat -az TcpRetransSegs TcpOutSegs", d: "Retransmit and out-segment totals. Subtract two readings for the rate.", priv: "none", effect: "read-only" },
      { c: "ss -ti dst 203.0.113.10", d: "Per-socket cwnd, rtt and retransmit fields for one peer.", priv: "none", effect: "read-only" },
      { c: "sysctl net.ipv4.tcp_congestion_control", d: "The congestion control algorithm in use, for example cubic.", priv: "none", effect: "read-only" },
      { c: "mtr -rwc 20 203.0.113.10", d: "Per-hop loss and latency over 20 probe rounds.", priv: "none", effect: "read-only" },
      { c: "ip -s link show eth0", d: "NIC error and drop counters for the sending interface.", priv: "none", effect: "read-only" }
    ],
    pitfalls: [
      "Reading TcpRetransSegs as this minute's count. It is a running total since boot, so subtract two readings.",
      "Blaming a path for loss at one middle hop. Routers often limit replies to probes, so look for loss that continues to the final hop.",
      "Tuning buffers before measuring loss. Bigger buffers do not fix a path that drops packets."
    ],
    recap: [
      "The congestion window limits how much unconfirmed data is on the road, and loss shrinks it.",
      "Retransmission rate is retransmits divided by segments sent, taken from two readings.",
      "Even about 1 percent loss can cut the speed of one long flow a lot, so measure before tuning."
    ],
    practice: [],
    sources: [
      { title: "RFC 5681: TCP congestion control", url: "https://www.rfc-editor.org/rfc/rfc5681" },
      { title: "ss(8): socket statistics", url: "https://man7.org/linux/man-pages/man8/ss.8.html" }
    ],
    tags: ["tcp", "congestion", "retransmit", "loss"],
    check: [
      {
        q: "Two readings one minute apart: TcpRetransSegs rose by 630 and TcpOutSegs by 50,000. What is the retransmit rate and what is the best next step?",
        options: [
          "About 0.13 percent, which is negligible for any backup, so retune the socket buffers and move on.",
          "About 1.3 percent, enough to matter, so check the path for loss with mtr and the NIC counters.",
          "About 12.6 percent, so restart the sending host.",
          "About 0.0 percent, because the counter is cumulative."
        ],
        answer: 1,
        why: "630 divided by 50,000 is 0.0126, about 1.3 percent. The next step is to find where loss happens: mtr shows the path and the NIC counters rule out the local card. Retuning buffers or restarting are guesses, and a cumulative counter must be read as a difference, not a total."
      },
      {
        q: "ss -ti shows cwnd around 12 and a retransmit counter that keeps rising on a 60 ms path. A teammate says the link is 1 Gbit, so the app must be slow. What is the most defensible reply?",
        options: [
          "The link speed is not the limit; loss keeps the window small, so measure the loss first.",
          "Agree: the app is the bottleneck, so rewrite it.",
          "Disable congestion control so the window stays large, which is the fastest way to finish the backup.",
          "cwnd is the link speed, so a value of 12 must be a bug in ss."
        ],
        answer: 0,
        why: "A 1 Gbit link does not make one flow fast: loss keeps cwnd small and each lost packet is resent, so the rising retransmit counter is the signal. Blaming the app or disabling congestion control skips the evidence, and cwnd is a per-flow window, not the link speed."
      },
      {
        q: "mtr shows 8 percent loss at hop 4, but 0 percent at hops 5 to 7 and at the final hop. What does this most likely mean?",
        options: [
          "Hop 4 is dropping 8 percent of forwarded traffic for every destination that passes through it.",
          "The final host's NIC is failing and needs replacing.",
          "Hop 4 limits its own replies; later hops show no loss, so real traffic is probably fine.",
          "The application is closing sockets too early."
        ],
        answer: 2,
        why: "Loss that disappears again at later hops is usually a router deprioritising probe replies, not dropped traffic. Loss that carries into the final hop would be real. The NIC and socket claims are not supported by a middle-hop report."
      }
    ]
  }
  ,{
    id: "NX04",
    module: "netx",
    track: "netx",
    order: 4,
    title: "Flow control, windows and the bandwidth-delay product",
    level: "core",
    minutes: 8,
    hook: "03:12 pager: a 2 GB export to the partner data center crawls at about 650 kB/s. The 1 Gbit link is almost idle and the NIC shows no errors.",
    analogy: {
      uses: ["rwnd", "bdp", "latency", "tcp", "network"],
      story: "The receiving dock posts a sign showing Free space on the receiving dock, and the sender may only send that much before waiting. On a long trip the Travel time is 100 ms, so Trucks that fill the road can be many at once. Each Registered mail receipt updates the sign, while the Roads and post office carry the trucks in between.",
      limits: "A real window is a byte count that the kernel updates for you, and buffers grow and shrink on their own. Trucks are not all the same size, and a picture of trucks cannot show window scaling or memory pressure."
    },
    bigIdea: "A sender keeps only as much unconfirmed data in flight as the receiver window allows. On a long path, filling the road takes a bandwidth-delay product, so a small window caps speed however fast the link is.",
    diagram: {
      title: "A window that fills the road",
      alt: "Five boxes left to right: the sender app writes data, the send buffer holds it, the long road carries it, the receive buffer holds it, and the receiver app reads it.",
      spec: {
        w: 860,
        h: 200,
        nodes: [
          { id: "s", x: 20, y: 70, w: 120, h: 56, label: "Sender app", sub: "writes data", kind: "actor" },
          { id: "sb", x: 195, y: 70, w: 120, h: 56, label: "Send buffer", sub: "wmem", kind: "core" },
          { id: "rd", x: 370, y: 70, w: 120, h: 56, label: "Long road", sub: "100 ms RTT", kind: "net" },
          { id: "rb", x: 545, y: 70, w: 120, h: 56, label: "Receive buffer", sub: "rmem, rwnd", kind: "store" },
          { id: "ra", x: 720, y: 70, w: 120, h: 56, label: "Receiver app", sub: "reads data", kind: "good" }
        ],
        edges: [
          { from: "s", to: "sb", label: "write" },
          { from: "sb", to: "rd", label: "send" },
          { from: "rd", to: "rb", label: "carry" },
          { from: "rb", to: "ra", label: "read" }
        ]
      }
    },
    diagram2: {
      title: "The reader stops, the road stalls",
      alt: "Four boxes left to right: the sender keeps sending on the long road, the receive buffer is full and marked as a warning, and the receiver app is marked as a warning because it is not reading. A dashed arrow shows the stall.",
      spec: {
        w: 860,
        h: 200,
        nodes: [
          { id: "p", x: 20, y: 70, w: 140, h: 56, label: "Sender", sub: "keeps sending", kind: "actor" },
          { id: "rd", x: 240, y: 70, w: 140, h: 56, label: "Long road", sub: "100 ms RTT", kind: "net" },
          { id: "rb", x: 460, y: 70, w: 140, h: 56, label: "Receive buffer", sub: "full, window 0", kind: "warn" },
          { id: "ra", x: 680, y: 70, w: 140, h: 56, label: "Receiver app", sub: "not reading", kind: "warn" }
        ],
        edges: [
          { from: "p", to: "rd", label: "data" },
          { from: "rd", to: "rb", label: "data" },
          { from: "rb", to: "ra", label: "stalled", style: "dashed" }
        ]
      }
    },
    flow: [
      { t: "The receiver posts a sign", d: "Each ACK tells the sender how much room is free on the receiving dock, the receive window (rwnd)." },
      { t: "The sender stays inside the sign", d: "The sender keeps unconfirmed data within the smaller of rwnd and its own congestion window." },
      { t: "One flow has a speed cap", d: "Speed is about window divided by round-trip time. A 64 KB window at 100 ms caps one flow near 655 kB/s." },
      { t: "Window scaling lifts the cap", d: "Window scaling lets the advertised window grow past 65,535 bytes. Linux autotunes buffers within the limits in tcp_rmem and tcp_wmem." },
      { t: "Fill the road", d: "1 Gbit/s times 100 ms is 100 Mbit, which is 12.5 MB in flight to fill the road. That product is the bandwidth-delay product." },
      { t: "A zero window means a slow reader", d: "A full receive buffer advertises a zero window and the sender pauses. The fix is usually in the reading app, not the network." }
    ],
    useCase: {
      title: "One big transfer on a fast link",
      scenario: "A 2 GB export runs as one TCP flow from a host on a 1 Gbit/s link to a partner data center with a 100 ms round trip. At 650 kB/s it takes about 51 minutes, while the raw link speed would need about 16 seconds. Link use is about 0.5 percent (5.2 Mbit/s of 1,000 Mbit/s), and the NIC shows no errors.",
      walkthrough: [
        {
          say: "Read the socket buffers on the sending host. The skmem fields show receive (rb) and send (tb) buffer sizes in bytes.",
          cmd: { c: "ss -tmi dst 203.0.113.10", d: "Shows TCP internals and socket memory for sockets to that peer. 203.0.113.10 is a documentation address: replace it with the real peer.", priv: "none", effect: "read-only" },
          expect: "Expect: illustrative skmem values with a small rb, and a window that never grows past about 64 KB."
        },
        {
          say: "Measure the real download rate, bounded to 60 seconds so the 2 GB file does not run for an hour.",
          cmd: { c: "curl -o /dev/null -sS --max-time 60 -w '%{speed_download}' https://partner.example.com/export.bin", d: "Downloads for at most 60 seconds, discards the body and prints the average speed in bytes per second.", priv: "none", effect: "read-only" },
          expect: "Expect: illustrative 650000, which is about 650 kB/s."
        },
        {
          say: "Check the kernel buffer limits and whether window scaling is on. Each buffer setting has three numbers: min, default and max bytes.",
          cmd: { c: "sysctl net.ipv4.tcp_rmem net.ipv4.tcp_wmem net.ipv4.tcp_window_scaling", d: "Reads the receive and send buffer triples and the window scaling switch.", priv: "none", effect: "read-only" },
          expect: "Expect: illustrative three numbers per buffer setting, and tcp_window_scaling = 1 on a modern host."
        },
        {
          say: "Run this on the receiving host. A large Recv-Q on the flow means the app has not read bytes that already arrived.",
          cmd: { c: "ss -tn dst 203.0.113.10", d: "Lists TCP sockets to that peer with Recv-Q (unread bytes) and Send-Q. Replace the documentation address with the sender.", priv: "none", effect: "read-only" },
          expect: "Expect: illustrative Recv-Q near 0 on a healthy reader. A Recv-Q near the buffer size points at a slow reader."
        }
      ]
    },
    commands: [
      { c: "ss -tmi dst 203.0.113.10", d: "TCP internals and socket memory for one peer.", priv: "none", effect: "read-only" },
      { c: "curl -o /dev/null -sS --max-time 60 -w '%{speed_download}' https://partner.example.com/export.bin", d: "Bounded download speed test in bytes per second.", priv: "none", effect: "read-only" },
      { c: "sysctl net.ipv4.tcp_rmem net.ipv4.tcp_wmem net.ipv4.tcp_window_scaling", d: "Buffer limits and the window scaling switch.", priv: "none", effect: "read-only" },
      { c: "ss -tn dst 203.0.113.10", d: "Unread (Recv-Q) and unacknowledged (Send-Q) bytes per socket.", priv: "none", effect: "read-only" }
    ],
    pitfalls: [
      "Blaming the link speed. A 1 Gbit/s link does not make one flow fast when the window is small and the round trip is long.",
      "Setting huge buffers everywhere. Buffers cost memory per socket and help only when the window is the limit, so measure first.",
      "Mixing units. Bits and bytes differ by eight, and a MB can mean 1,000,000 or 1,048,576 bytes depending on the tool."
    ],
    recap: [
      "The sender keeps unconfirmed data within the smaller of rwnd and cwnd.",
      "One flow runs at about window divided by RTT: 64 KB at 100 ms is about 655 kB/s.",
      "Bandwidth-delay product: 1 Gbit/s times 100 ms is 12.5 MB, which window scaling and autotuning must allow."
    ],
    practice: [],
    sources: [
      { title: "RFC 7323: TCP extensions for high performance (window scaling)", url: "https://www.rfc-editor.org/rfc/rfc7323" },
      { title: "tcp(7): tcp_rmem and tcp_wmem", url: "https://man7.org/linux/man-pages/man7/tcp.7.html" },
      { title: "curl manual: write-out variables", url: "https://curl.se/docs/manpage.html" }
    ],
    tags: ["tcp", "window", "bandwidth-delay", "flow-control"],
    check: [
      {
        q: "A single flow across a 100 ms path runs at 650 kB/s on a 1 Gbit link. ss -tmi shows small receive buffers and the window never grows past 65,535 bytes. What is the most likely limit?",
        options: [
          "No window scaling: the window stays at 65,535 bytes, so one flow tops out near 655 kB/s.",
          "The 1 Gbit link itself is saturated.",
          "The sender disk is too slow to read the file, so faster storage on the sending host is the fix.",
          "Each packet waits on a DNS lookup."
        ],
        answer: 0,
        why: "With window scaling off, the advertised window cannot exceed 65,535 bytes. Divided by a 0.1 second round trip that is about 655 kB/s, whatever the link speed. Link use of 0.5 percent rules out a saturated link, and a slow disk or DNS would show other symptoms."
      },
      {
        q: "On the receiving host, ss -tn shows 2,000,000 bytes of Recv-Q on the export flow, and the app's CPU is idle. What does this suggest?",
        options: [
          "Buy a faster link, because the 1 Gbit one is full.",
          "Add CPU to the sender, which is the slow side.",
          "The receiving app is not reading fast enough, so check the reader.",
          "The switch in the middle dropped packets on the path, so replace it and check its vendor logs first."
        ],
        answer: 2,
        why: "Recv-Q on a receiver socket counts bytes that arrived but the app has not read yet. A large value with an idle app points at a reader that is blocked elsewhere. Link use is 0.5 percent, so the link is not full, and sender CPU cannot fill the receiver's buffer."
      },
      {
        q: "A 2 GB file must cross a path with a 100 ms round trip, and you want one flow to fill a 1 Gbit/s link. About how much data must be unconfirmed in flight?",
        options: [
          "About 1.25 MB, so a 64 KB window is plenty.",
          "About 100 MB, so buffers must hold the whole 2 GB file at once for the transfer to finish.",
          "About 1 KB, because round-trip time is negligible.",
          "About 12.5 MB in flight, so the window and buffers must allow it."
        ],
        answer: 3,
        why: "1 Gbit/s is 125 MB per second, and 125 MB times 0.1 s is 12.5 MB. A 64 KB window holds well under 1 percent of that. Reading 1 Gbit/s as 1 GB per second gives the 100 MB option, and ignoring the round trip gives the 1 KB option."
      }
    ]
  }
]);
