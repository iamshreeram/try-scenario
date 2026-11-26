(window.SRE_Q = window.SRE_Q || []).push(...[
  {
    "id": "N01",
    "cat": "network",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Handshakes stall during a traffic spike on the edge",
    "scenario": "At 09:14 a public HTTPS edge starts timing out for roughly 20 percent of new clients, right when a marketing push doubles traffic. Established connections keep working, the load balancer health checks pass, and the application logs show no errors because the requests never reach the application. On the edge host dmesg prints: TCP: request_sock_TCP: Possible SYN flooding on port 443. Sending cookies. Running ss -ant state syn-recv | wc -l returns 4312, while ss -lnt shows Recv-Q 0 on the port 443 listener.",
    "question": "Which kernel queue is overflowing, and which knob should be tuned first?",
    "options": [
      "The accept queue is full because the application calls accept() too slowly, so the kernel drops completed connections; raise the listen() backlog and net.core.somaxconn and recheck TcpExtListenOverflows.",
      "TIME_WAIT sockets have exhausted the ephemeral port range on the edge, so new handshakes cannot get a source port; enable net.ipv4.tcp_tw_reuse and widen net.ipv4.ip_local_port_range.",
      "The SYN (half-open request) queue overflowed under SYN load, so the kernel answers with SYN cookies to stay stateless; keep net.ipv4.tcp_syncookies enabled, raise net.ipv4.tcp_max_syn_backlog and rate-limit SYNs at the edge.",
      "A path MTU black hole is dropping the large TLS ClientHello packets during the spike, so the handshake never completes; lower the interface MTU and enable MSS clamping on the load balancer."
    ],
    "answer": 2,
    "why": [
      "Wrong: the accept queue holds handshakes that already completed, and its overflow shows as TcpExtListenOverflows, which is separate from the SYN cookie log line. The misconception is treating the accept backlog and the SYN queue as one queue.",
      "Wrong: TIME_WAIT is a state after a local close and does not block inbound SYNs on a listener. Confusing outbound port pressure with inbound half-open state is the trap here.",
      "Correct: the dmesg message and the syn-recv count describe the SYN queue overflowing, so the kernel falls back to SYN cookies; tcp_syncookies, tcp_max_syn_backlog and edge rate limiting are the correct levers.",
      "Wrong: an MTU black hole affects large data packets after the handshake and does not print a cookie message; the SYN packets themselves are small. The misconception is that every stalled connection is an MTU problem."
    ],
    "explanation": "A TCP three-way handshake on a listener works in two stages. The client sends SYN, and the server moves the request into the SYN queue (the SYN_RECV state, stored as a small request structure) and replies with SYN-ACK. The connection only moves to the accept queue after the client's final ACK arrives, and the application later removes it with accept(). These are two different queues with different limits, and each has its own failure signature.\n\nWhen SYNs arrive faster than half-open requests can complete, the SYN queue fills. Linux then uses SYN cookies: instead of storing state, it encodes the connection parameters into the initial sequence number of the SYN-ACK and allocates nothing until a valid ACK returns. Legitimate clients still connect, but some TCP options negotiated in the SYN may be lost, and the kernel logs the 'Possible SYN flooding' message. Thousands of syn-recv sockets in ss output are the visible evidence.\n\nTo confirm, run dmesg | grep -i syn to see the cookie message, ss -ant state syn-recv | wc -l to count half-open requests, and ss -lnt to check that the listener's Recv-Q (accept queue depth) is near zero. Then nstat -az TcpExtListenOverflows TcpExtListenDrops should be flat if the accept queue is not the problem.\n\nThe fix is to keep tcp_syncookies enabled, raise tcp_max_syn_backlog if the half-open queue is sized too small for the legitimate peak, and rate-limit SYNs at the load balancer or edge so that the flood never reaches the host. Prevention means alerting on the syn-recv count and on the kernel message, and load-testing the handshake rate before traffic campaigns.",
    "commands": [
      "dmesg | grep -i syn",
      "ss -ant state syn-recv | wc -l",
      "ss -lnt",
      "nstat -az TcpExtListenOverflows TcpExtListenDrops",
      "sysctl net.ipv4.tcp_syncookies net.ipv4.tcp_max_syn_backlog"
    ],
    "tags": [
      "tcp",
      "syn-flood",
      "syncookies",
      "backlog",
      "handshake"
    ],
    "flow": {
      "title": "SYN flood on an edge listener",
      "steps": [
        {
          "t": "Symptom: 20% of new clients time out",
          "d": "Established connections survive while new handshakes stall during the traffic spike.",
          "k": "check"
        },
        {
          "t": "ss shows thousands of syn-recv sockets",
          "d": "Half-open requests pile up in the SYN queue waiting for the final ACK.",
          "k": "check"
        },
        {
          "t": "SYN queue overflows, dmesg logs cookies",
          "d": "The kernel reports possible SYN flooding and falls back to SYN cookies.",
          "k": "bad"
        },
        {
          "t": "Check the accept queue and listen counters",
          "d": "A near-zero Recv-Q on the listener and flat ListenOverflows rule out the accept queue.",
          "k": "cmd"
        },
        {
          "t": "Tune syncookies, backlog and edge limits",
          "d": "Keep tcp_syncookies on, raise tcp_max_syn_backlog and rate-limit SYNs at the edge.",
          "k": "cmd"
        },
        {
          "t": "New handshakes succeed under load",
          "d": "New clients connect while the edge absorbs the flood without exhausting kernel state.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N02",
    "cat": "network",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "Forty thousand TIME_WAIT sockets on a proxy",
    "scenario": "A reverse proxy host shows 40,112 sockets in TIME_WAIT, and a developer insists the proxy has a socket leak and asks for a restart schedule. Running ss -tan state time-wait | wc -l returns 40112, while ss -tan state established | wc -l returns only 1870. The proxy handles about 3,000 requests per second and opens a fresh upstream connection for each request because the upstream responses carry Connection: close.",
    "question": "What is the correct reading of this TIME_WAIT count and the right fix?",
    "options": [
      "TIME_WAIT is normal here: the side that closes first holds the socket for 2*MSL (60 seconds on Linux) to absorb stray segments and to resend a lost final ACK, so the count is not a leak; reduce it by reusing connections with keep-alive or pooling.",
      "The proxy has a socket leak because it never calls close() on upstream responses, so the sockets never leave TIME_WAIT; find the leak with a heap dump, set net.ipv4.tcp_fin_timeout to 15 seconds so the lingering sockets are released sooner, and restart the process on a schedule until the code is fixed.",
      "Enable net.ipv4.tcp_tw_recycle so TIME_WAIT sockets are reclaimed at once, which removes the 60-second hold on the proxy host and eliminates the count without changing the application; after enabling it, confirm with sysctl net.ipv4.tcp_tw_recycle that the value is 1 and watch the ss count fall to zero within a minute.",
      "TIME_WAIT is caused by the backend failing to close its side, so tune net.ipv4.tcp_fin_timeout down to 5 seconds on the proxy and the sockets will be dropped much sooner."
    ],
    "answer": 0,
    "why": [
      "Correct: TIME_WAIT is the normal, bounded state of the active closer, and the real lever is to close fewer connections by reusing them through keep-alive or pooling.",
      "Wrong: a leak shows up as growing memory or CLOSE_WAIT sockets, while TIME_WAIT is held by the kernel and bounded by the connection rate times the 60-second timer. The misconception is that any large socket count is a leak, and that tuning tcp_fin_timeout releases TIME_WAIT sockets.",
      "Wrong: tcp_tw_recycle was removed from modern Linux kernels and broke clients behind NAT. The misconception is that TIME_WAIT is a bug to delete, and that a falling count after a sysctl change proves the fix.",
      "Wrong: tcp_fin_timeout governs FIN-WAIT-2 on the side that closes, not the TIME_WAIT hold, and the backend's behaviour does not decide who enters TIME_WAIT. The misconception is mixing up the FIN states."
    ],
    "explanation": "TCP closes a connection in a four-segment exchange. The side that sends the first FIN is the active closer; it moves through FIN-WAIT-1 and FIN-WAIT-2 and finally enters TIME_WAIT after the peer's FIN is acknowledged. TIME_WAIT lasts 2*MSL, which is 60 seconds on Linux. It exists for two reasons: a late duplicate segment from the old connection must not corrupt a new connection that reuses the same four-tuple, and the final ACK must be retransmittable if it is lost.\n\nBecause TIME_WAIT is held by whichever side closes first, a proxy that closes every upstream connection itself accumulates it. The count is therefore driven by connection rate multiplied by 60 seconds: 3,000 new connections per second produces about 180,000 sockets in steady state if every request opens a new connection. The 40,112 in this incident is consistent with a lower or bursty rate, and it is not evidence of a leak.\n\nTo confirm, run ss -tan state time-wait | wc -l to count the sockets, then group them by peer with ss -tan state time-wait | awk '{print $5}' | sort | uniq -c | sort -rn | head to see which upstream receives the most short-lived connections. Compare the rate with the established count from ss -tan state established | wc -l.\n\nThe fix is to stop creating connections per request. Enable keep-alive between the proxy and the upstream, use connection pooling with a sensible per-host limit, and ask upstreams to keep connections open rather than sending Connection: close. On the client side of a proxy, tcp_tw_reuse can help outgoing connections when timestamps are enabled, but it does not reduce the work of opening connections and should be treated as a secondary tool.\n\nPrevention means graphing socket states per host, setting alerts on the rate of new connections, and load testing the proxy with keep-alive enabled so that regressions to per-request connections are caught before they reach production.",
    "commands": [
      "ss -tan state time-wait | wc -l",
      "ss -tan state time-wait | awk '{print $5}' | sort | uniq -c | sort -rn | head",
      "ss -tan state established | wc -l",
      "sysctl net.ipv4.tcp_tw_reuse",
      "ss -s"
    ],
    "tags": [
      "tcp",
      "time-wait",
      "keepalive",
      "connection-pooling",
      "proxy"
    ],
    "flow": {
      "title": "TIME_WAIT pile-up on a reverse proxy",
      "steps": [
        {
          "t": "Symptom: 40k TIME_WAIT on the proxy",
          "d": "The socket count is high while established connections are far fewer.",
          "k": "check"
        },
        {
          "t": "Find which side closes first",
          "d": "The active closer holds TIME_WAIT for 2*MSL, here the proxy closing each upstream connection.",
          "k": "check"
        },
        {
          "t": "Each request opens a new upstream TCP",
          "d": "Connection: close responses force a new connection per request at about 3,000 per second.",
          "k": "bad"
        },
        {
          "t": "Group TIME_WAIT by peer and rate",
          "d": "ss with awk and uniq shows which upstream receives the bulk of the short-lived connections.",
          "k": "cmd"
        },
        {
          "t": "Enable keep-alive and pooling upstream",
          "d": "Reuse pooled connections so the proxy stops creating and closing a socket per request.",
          "k": "cmd"
        },
        {
          "t": "TIME_WAIT count falls with the rate",
          "d": "Fewer closes mean fewer sockets held for 60 seconds, and the counter stays bounded.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N03",
    "cat": "network",
    "difficulty": "hard",
    "company": "General",
    "title": "Eight thousand CLOSE_WAIT sockets until file descriptors run out",
    "scenario": "A Java order service has been running for three days, and its logs now end with java.net.SocketException: Too many open files. Running ss -tan state close-wait dst 10.20.5.14 | wc -l returns 8012 sockets, all pointing at the same upstream payment API on port 443. A jstack dump shows about 300 threads waiting in a connection pool acquire call, and the process has a file descriptor limit that the open count has reached.",
    "question": "What does the CLOSE_WAIT pile-up tell you, and where does the fix belong?",
    "options": [
      "The upstream is buggy and keeps sending FIN too early, so tune net.ipv4.tcp_fin_timeout on the Java host so that CLOSE_WAIT sockets are reaped after the timeout; set the value to 60 seconds, restart the Java service, and confirm with ss -tan state close-wait that the count drops after the first timeout.",
      "A network middlebox is dropping the final ACK, so the Java side never finishes the close; check the firewall idle timeout and lower the MTU on the path to the payment API, and a firewall idle timeout of 30 seconds would explain the CLOSE_WAIT sockets, so raise it to 300 seconds on the middlebox and restart the Java service.",
      "The kernel failed to clean up closed sockets under memory pressure, so raise net.core.somaxconn and restart the service nightly until the kernel frees them; also set net.ipv4.tcp_orphan_retries to 0 so the kernel abandons half-closed sockets faster.",
      "The peer has sent FIN and the local application has not called close() on its socket, so the local side stays in CLOSE_WAIT; find the unclosed responses or connections in the code and fix the resource handling."
    ],
    "answer": 3,
    "why": [
      "Wrong: tcp_fin_timeout applies to the FIN-WAIT-2 side of the closer, and the kernel cannot reap a CLOSE_WAIT socket because the application still owns it. The misconception is that the kernel cleans up half-closed sockets on its own and that the upstream's FIN timing can be tuned away.",
      "Wrong: a dropped ACK produces retransmissions and LAST_ACK rather than a long-lived CLOSE_WAIT on the receiving side. CLOSE_WAIT means the local application still owes the close, and the misconception here is that the network path holds it.",
      "Wrong: net.core.somaxconn sizes the accept queue of listening sockets and has no effect on sockets this client opened, and tcp_orphan_retries only governs orphaned sockets the application has already released. The misconception is that a restart or kernel tuning clears an application-owned leak.",
      "Correct: CLOSE_WAIT is the local application's state after receiving FIN; it stays until the application calls close(), so the leak is in the application's resource handling."
    ],
    "explanation": "When the remote peer closes its side of a TCP connection, it sends a FIN. The local kernel acknowledges it and moves the socket to CLOSE_WAIT, meaning the peer has finished sending but the local application has not yet closed its side. The socket stays in CLOSE_WAIT until the application calls close(), which sends its own FIN and moves the socket through LAST_ACK to CLOSED. Nothing in the kernel can do this step on the application's behalf.\n\nThat is why a growing CLOSE_WAIT count is almost always an application bug: a response body that is never consumed or closed, a connection that is taken from a pool and never returned, or an exception path that skips the close. Each stuck socket holds a file descriptor and kernel buffers, so the process eventually hits its descriptor limit and every new socket fails with EMFILE.\n\nTo confirm, run ss -tanp state close-wait to see the socket list with the owning process, count open descriptors with ls /proc/<pid>/fd | wc -l, compare them with the limit in cat /proc/<pid>/limits, and take a thread dump with jstack <pid> to find threads blocked on pool acquisition or stuck in response handling. The blocked pool threads are a symptom: the pool is empty because connections are never returned.\n\nThe fix belongs in the application: always close or fully consume response bodies (try-with-resources in Java), return pooled connections in a finally block, and set read timeouts so that a stuck call eventually releases its socket. Prevention means alerting on the CLOSE_WAIT count and on descriptor usage, and writing tests where the upstream closes early to exercise the close path.",
    "commands": [
      "ss -tanp state close-wait",
      "ls /proc/<pid>/fd | wc -l",
      "cat /proc/<pid>/limits",
      "jstack <pid> | grep -c BLOCKED"
    ],
    "tags": [
      "tcp",
      "close-wait",
      "file-descriptors",
      "connection-leak",
      "java"
    ],
    "flow": {
      "title": "CLOSE_WAIT leak in an application",
      "steps": [
        {
          "t": "Symptom: Too many open files in logs",
          "d": "The service cannot open new sockets after days of uptime.",
          "k": "check"
        },
        {
          "t": "ss shows 8k sockets in CLOSE_WAIT",
          "d": "The peer has sent FIN and the local side has not closed its socket.",
          "k": "check"
        },
        {
          "t": "Pool threads blocked on acquire",
          "d": "Connections are taken from the pool and never returned, so the pool drains.",
          "k": "bad"
        },
        {
          "t": "Compare descriptors with the limit",
          "d": "The fd count approaches the process limit read from /proc/<pid>/limits.",
          "k": "cmd"
        },
        {
          "t": "Close bodies and return pooled connections",
          "d": "Use try-with-resources and finally blocks so every response and connection is released.",
          "k": "cmd"
        },
        {
          "t": "CLOSE_WAIT count stays flat",
          "d": "Sockets are closed promptly after each call and the descriptor count holds steady.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N04",
    "cat": "network",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Cannot assign requested address at 4k requests per second",
    "scenario": "A service sends about 4,000 requests per second to a single backend at 203.0.113.40:443, opening a new TCP connection for each request. Calls start failing with Cannot assign requested address, and the error rate is roughly proportional to load. Running ss -tan state time-wait dst 203.0.113.40 | wc -l returns 27914, and sysctl net.ipv4.ip_local_port_range returns 32768 60999.",
    "question": "What is the actual constraint, and which fix addresses it?",
    "options": [
      "The process has hit its file descriptor limit of 1024, so the kernel cannot create new sockets; raise the ulimit for open files and the fs.file-max sysctl, then the Cannot assign requested address error goes away.",
      "Each connection to one destination IP and port is limited by the source ports, which is about 28,000 in the default range, and TIME_WAIT holds each one for 60 seconds, so reuse connections with keep-alive or pooling; widening the range or adding source IPs only adds headroom.",
      "The listen backlog on the backend is full, so connect() is refused by the kernel before a SYN is sent; raise net.core.somaxconn on the client host to clear the backlog, also raise net.ipv4.tcp_max_syn_backlog on the client and retry with a jittered backoff so the refusals spread out over time.",
      "Conntrack has filled up on the client host, so new flows are dropped at the netfilter layer; raise nf_conntrack_max and exempt port 443 from connection tracking to stop the address errors."
    ],
    "answer": 1,
    "why": [
      "Wrong: a descriptor limit produces EMFILE with the text Too many open files, not EADDRNOTAVAIL, and the count of descriptors in this process is far below 1024. The misconception is mapping every socket error to the file limit.",
      "Correct: with a fixed destination, the only free variable in the four-tuple is the source port, and TIME_WAIT keeps each used tuple reserved for 60 seconds, so the pool of ports is the bottleneck. Reusing connections reduces the demand.",
      "Wrong: a full backend listen backlog does not produce an address error on the client; the backend drops or cookies SYNs, and somaxconn and tcp_max_syn_backlog are server-side settings. The misconception is blaming the wrong host and treating backoff as a fix for a capacity limit.",
      "Wrong: conntrack exhaustion is logged as nf_conntrack table full in dmesg and it drops packets, it does not return an address error from connect(). The misconception is that any netfilter symptom looks like a socket error."
    ],
    "explanation": "A TCP connection is identified by the four-tuple of source IP, source port, destination IP and destination port. When a client connects to one fixed destination, the source IP is usually fixed too, so the only value the kernel can choose is the source port. The kernel picks a free port from net.ipv4.ip_local_port_range, skipping any port already in use. When no port in the range is free for that destination, connect() fails with EADDRNOTAVAIL, which the application shows as Cannot assign requested address.\n\nA closed connection does not free its port immediately. The side that closed first keeps the tuple in TIME_WAIT for 2*MSL, about 60 seconds on Linux. At 4,000 new connections per second, the steady-state demand is about 240,000 tuples, far beyond a range of roughly 28,000 ports. The count of 27,914 TIME_WAIT sockets to one destination matches the range almost exactly.\n\nTo confirm, run ss -tan state time-wait dst 203.0.113.40 | wc -l, read the range with sysctl net.ipv4.ip_local_port_range, and check overall socket usage with ss -s. If the TIME_WAIT count is close to the range size, port exhaustion is the cause.\n\nThe real fix is to stop opening a connection per request: enable keep-alive, use a connection pool with a bounded size per destination, and let requests share sockets. Widening the port range, or adding source IP addresses or more destinations, only raises the ceiling. On the client side, net.ipv4.tcp_tw_reuse can allow reuse of outgoing TIME_WAIT sockets when timestamps are enabled, but it is a supplement to pooling.\n\nPrevention means capacity arithmetic for ports per destination, dashboards for TIME_WAIT grouped by destination, and load tests that run at the target request rate with the production client library.",
    "commands": [
      "ss -s",
      "sysctl net.ipv4.ip_local_port_range",
      "ss -tan state time-wait dst 203.0.113.40 | wc -l",
      "sysctl net.ipv4.tcp_tw_reuse",
      "ss -tan | awk 'NR>1 {print $1}' | sort | uniq -c"
    ],
    "tags": [
      "tcp",
      "ephemeral-ports",
      "time-wait",
      "connection-pooling",
      "port-exhaustion"
    ],
    "flow": {
      "title": "Ephemeral port exhaustion to one backend",
      "steps": [
        {
          "t": "Symptom: Cannot assign requested address",
          "d": "connect() fails under load while the error rate scales with request rate.",
          "k": "check"
        },
        {
          "t": "Count TIME_WAIT to the single destination",
          "d": "27,914 sockets to 203.0.113.40 are held in TIME_WAIT for 60 seconds each.",
          "k": "check"
        },
        {
          "t": "Source port range is nearly all reserved",
          "d": "The range 32768-60999 offers about 28k tuples to a single destination.",
          "k": "bad"
        },
        {
          "t": "Compare demand with the port budget",
          "d": "4,000 new connections per second times 60 seconds exceeds the range.",
          "k": "cmd"
        },
        {
          "t": "Enable keep-alive and a bounded pool",
          "d": "Requests share a small set of long-lived connections instead of opening one each.",
          "k": "cmd"
        },
        {
          "t": "Port usage stays far below the range",
          "d": "New connections are rare, so TIME_WAIT no longer exhausts the source ports.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N05",
    "cat": "network",
    "difficulty": "hard",
    "company": "General",
    "title": "Refused in one second, timed out after two minutes",
    "scenario": "Two clients call the same internal API on port 8443. Client A gets Connection refused within a few milliseconds, while client B hangs for about two minutes and then reports a connection timeout. Running nc -vz -w 5 10.0.8.21 8443 from A prints nc: connect to 10.0.8.21 port 8443 (tcp) failed: Connection refused, and running the same command from B produces no reply until its own timeout expires.",
    "question": "Which conclusion about these two failures is correct?",
    "options": [
      "Refused means a firewall DROP rule is silently discarding the SYN, while a timeout means the server actively rejected the connection with a reset, so client B is the one whose path is allowed through; the reset is generated by the load balancer's health checker, so add the client B subnet to the health check allow list and lower net.ipv4.tcp_syn_retries on client A to 1.",
      "Refused means an active rejection came back, most often because nothing listens on that port, although a firewall REJECT rule can also cause it; a timeout means the SYNs were silently dropped and retransmitted until the connect timeout, so check the rules and routes on client B's path.",
      "Both errors come from DNS resolution: refused is a stale negative cache entry and timeout is an NXDOMAIN retry loop, so flush the resolver cache on each client and retry the call; run dig +short api.internal on each client, and set the timeout in resolv.conf to 2 seconds so the NXDOMAIN loop fails faster.",
      "Refused means the TLS handshake failed on the server, and timeout means the certificate chain was too long, so compare the certificates presented to each client with openssl s_client; if the chain checks out, raise the client's TLS handshake timeout to 30 seconds, since a long chain is the usual reason for a stalled connection."
    ],
    "answer": 1,
    "why": [
      "Wrong: this reverses the meaning. A DROP rule produces silence and therefore a timeout, while a reset or ICMP unreachable produces an immediate refusal. The misconception is that a refusal is always a firewall action, and that a health checker generates the resets client A sees.",
      "Correct: a refusal is an active rejection (RST or ICMP port unreachable for UDP), and a timeout is silence, so the investigation differs for each; here nothing may be listening or a REJECT rule answered, and the drop lies on B's path.",
      "Wrong: both addresses are literal IPs, so no name resolution happens at all, and a resolv.conf timeout does not change a connect to an address. The misconception is that every connection error belongs to DNS.",
      "Wrong: nc -vz stops after the TCP connect, so no TLS handshake occurs and TLS cannot produce either message. The misconception is that every connection error belongs to the secure layer, and that a longer handshake timeout fixes a timeout."
    ],
    "explanation": "A TCP connect begins with a SYN. Three outcomes are possible. If the host is up and a socket is listening on the port, it answers with SYN-ACK. If the host is up but nothing listens, or a firewall rejects the packet, it answers with a RST, and the client fails immediately with Connection refused. If the packet is silently dropped by a DROP rule, a security group, a black-holed route, or a dead host, no reply comes back, so the client retransmits the SYN with growing intervals until its connect timeout or the kernel retry limit ends the attempt.\n\nFor UDP the same distinction appears as an ICMP port unreachable message, which is the refusal analogue. Because refusal is a positive reply from somewhere, it tells you the path to the host works up to the point of rejection. Silence tells you almost nothing about where the packet died.\n\nTo confirm, run nc -vz -w 5 10.0.8.21 8443 from both clients. Capture the traffic with tcpdump -ni any 'host 10.0.8.21 and tcp port 8443' on client B to see whether a RST or nothing returns. Run traceroute -T -p 8443 10.0.8.21 to find where replies stop. On the target, check whether the port is listening with ss -ltn and list the filtering rules with sudo iptables -S or the nftables ruleset.\n\nThe fix depends on the evidence: start or reconfigure the listener if nothing is bound, correct a REJECT rule that should be an allow, or repair the route or security group that silently drops the SYN from client B. Prevention means documenting the intended behaviour of each filter (DROP versus REJECT) and monitoring connection failures by error type so that refusals and timeouts are alerted separately.",
    "commands": [
      "nc -vz -w 5 10.0.8.21 8443",
      "tcpdump -ni any 'host 10.0.8.21 and tcp port 8443'",
      "traceroute -T -p 8443 10.0.8.21",
      "ss -ltn sport = :8443",
      "sudo iptables -S | grep 8443"
    ],
    "tags": [
      "tcp",
      "connection-refused",
      "timeout",
      "firewall",
      "troubleshooting"
    ],
    "flow": {
      "title": "Refused versus timed out on connect",
      "steps": [
        {
          "t": "Symptom: refused on A, timeout on B",
          "d": "Two clients get different connect errors to the same port on one address.",
          "k": "check"
        },
        {
          "t": "Classify the error with nc -vz",
          "d": "A refusal is an active reply, while a timeout means silence after the SYN.",
          "k": "cmd"
        },
        {
          "t": "Capture SYN and replies on B",
          "d": "tcpdump shows SYN retransmissions with no RST or SYN-ACK coming back.",
          "k": "check"
        },
        {
          "t": "Silent DROP on the path to B",
          "d": "A firewall rule, security group or black-holed route discards the SYN from client B.",
          "k": "bad"
        },
        {
          "t": "Fix the rule or route for client B",
          "d": "Correct the DROP or route so the SYN reaches the listener and the handshake completes.",
          "k": "cmd"
        },
        {
          "t": "Both clients connect",
          "d": "The listener answers SYN-ACK for every client and the refusal is the expected result only where nothing listens.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N06",
    "cat": "network",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "Small API calls work over the VPN but uploads hang",
    "scenario": "Developers on a site-to-site VPN report that small API calls succeed, but uploads of 200 KB and large JSON responses stall after the first few kilobytes. Running ping -M do -s 1372 10.30.1.10 succeeds, while ping -M do -s 1472 10.30.1.10 gets no reply at all. A tcpdump on the server side shows it repeatedly sending 1448-byte segments with the DF bit set, and nothing reaches the client after the stall.",
    "question": "What is the most likely cause, and what is the correct fix?",
    "options": [
      "DNS responses over the VPN are truncated for large answers, so the client fails on big responses; set the resolver to TCP only and raise the EDNS buffer size on both ends.",
      "The upstream TLS certificate is larger than the record size the VPN allows, so the handshake stalls on large messages; reissue the certificate with a shorter chain and retry the uploads.",
      "The VPN tunnel is bandwidth-limited and drops packets when its queue fills, so large transfers time out; increase the tunnel bandwidth or enable QoS on the gateway to stop the drops.",
      "Packets with DF set that exceed the tunnel MTU are dropped while the ICMP fragmentation-needed replies are blocked, so path MTU discovery never lowers the sender's size; clamp TCP MSS to the path MTU on the tunnel and allow ICMP type 3 code 4."
    ],
    "answer": 3,
    "why": [
      "Wrong: DNS over UDP with small answers works fine, and the stall happens on large TCP data segments after the connection is established, so a DNS fix does not touch the uploads.",
      "Wrong: TLS record sizes are negotiated inside the encrypted stream, and a certificate chain does not create a path MTU failure; the real trigger is large DF packets that exceed the tunnel MTU. The misconception is that certificate size is the cause.",
      "Wrong: bandwidth shortage causes slow transfers and queueing loss, not a total stall above a fixed packet size that ping -M do reproduces. The misconception is that a stalled transfer always means congestion.",
      "Correct: the size threshold reproduced by ping with the DF bit is the signature of a path MTU black hole, and MSS clamping plus allowing ICMP type 3 code 4 restores the path."
    ],
    "explanation": "Path MTU discovery depends on the sender setting the DF (don't fragment) bit and on routers returning ICMP type 3 code 4 (fragmentation needed) with the next-hop MTU when a packet is too large. A tunnel such as IPsec, GRE or WireGuard adds encapsulation overhead, so its effective MTU is smaller than the 1500 bytes the endpoints assume. Small packets pass, which is why handshakes and small API calls work, while large segments are dropped at the tunnel.\n\nWhen the ICMP reply is filtered by a firewall, the sender never learns the smaller MTU. It keeps retransmitting the same large segment and the connection stalls. This is a path MTU black hole. The 1472-byte ping plus 28 bytes of headers is 1500 bytes, and the 1372-byte ping fits a tunnel with about 100 bytes of overhead, which is why the size threshold is so telling.\n\nTo confirm, bisect with ping -M do -s <size> 10.30.1.10 to find the largest passing payload, check the tunnel interface with ip link show tun0 for its MTU, run tracepath 10.30.1.10 to see the discovered MTU per hop, and capture with tcpdump -ni eth0 'icmp and icmp[0] == 3' to confirm whether fragmentation-needed replies are arriving or being blocked.\n\nThe fix is to clamp the TCP MSS on the tunnel so that endpoints send segments that fit, for example with iptables -t mangle -A FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --clamp-mss-to-pmtu, and to allow ICMP type 3 code 4 through all firewalls. Setting the tunnel MTU explicitly to a value that accounts for overhead is the other standard fix. Prevention means testing large DF pings in every tunnel deployment check and never blocking all ICMP.",
    "commands": [
      "ping -M do -s 1372 10.30.1.10",
      "tracepath 10.30.1.10",
      "ip link show tun0",
      "sudo iptables -t mangle -A FORWARD -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --clamp-mss-to-pmtu",
      "tcpdump -ni eth0 'icmp and icmp[0] == 3'"
    ],
    "tags": [
      "mtu",
      "pmtud",
      "vpn",
      "mss-clamping",
      "icmp"
    ],
    "flow": {
      "title": "Path MTU black hole over a VPN",
      "steps": [
        {
          "t": "Symptom: uploads stall, small calls work",
          "d": "Only large packets fail, which points at size-dependent loss on the path.",
          "k": "check"
        },
        {
          "t": "Bisect with DF pings",
          "d": "ping -M do passes at 1372 bytes of payload and fails at 1472 bytes.",
          "k": "cmd"
        },
        {
          "t": "Large DF segments dropped at the tunnel",
          "d": "Packets above the tunnel MTU are discarded because the DF bit forbids fragmentation.",
          "k": "bad"
        },
        {
          "t": "ICMP fragmentation-needed is blocked",
          "d": "The router's type 3 code 4 reply never reaches the sender, so the MTU is not learned.",
          "k": "bad"
        },
        {
          "t": "Clamp MSS and allow ICMP type 3",
          "d": "TCP advertises a smaller MSS for the tunnel and PMTUD replies are permitted again.",
          "k": "cmd"
        },
        {
          "t": "Uploads complete over the VPN",
          "d": "Segments fit the tunnel and the transfers finish without stalls.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N07",
    "cat": "network",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "mtr shows 60 percent loss at one hop",
    "scenario": "An on-call engineer runs mtr -rwzbc 100 203.0.113.50 and sees a loss column that reads 60.0 percent at hop 5, while hops 6 to 10 and the final destination show 0.0 percent loss. Users report no problems: curl -o /dev/null -s -w '%{time_total}' https://203.0.113.50/ returns steady timings around 0.12 seconds. The first report is pushing the engineer to request a router reboot in the middle of the business day.",
    "question": "What is the most accurate interpretation of this report, and what should be verified next?",
    "options": [
      "Hop 5 most likely rate-limits the ICMP time-exceeded replies it generates for mtr; hops 6 onward forward user traffic normally, so the real test is end-to-end, meaning TCP retransmits, curl timing and the return path.",
      "Hop 5 is dropping transit traffic, so every flow through that router loses about 60 percent; open a ticket with the carrier to replace the failing line card as soon as possible.",
      "The destination is intermittently returning ICMP unreachable replies, which mtr counts as loss at hop 5; ignore the report entirely and trust only the final hop when deciding anything, and if the trace ever shows loss on the final hop, the destination needs a firewall exception for ICMP type 3 before any further testing.",
      "Hop 5 is overloaded and will recover only after a router reboot, so schedule the maintenance window now and reboot the device to clear its forwarding queues."
    ],
    "answer": 0,
    "why": [
      "Correct: mtr uses separate TTL-limited probes for each hop, so a loss figure confined to one intermediate row usually reflects how that router handles ICMP replies; end-to-end TCP and application measurements must confirm whether forwarding loss exists.",
      "Wrong: a router dropping 60 percent of transit traffic would ordinarily cause measurable downstream or end-to-end impairment, but this isolated row does not establish that. Separate probes and differing paths require confirmation with application and TCP evidence before blaming the line card.",
      "Wrong: a hop row cannot show destination unreachable replies from hop 5, and the final hop shows 0 percent, so the trace itself refutes this. The misconception is that ICMP reply behaviour is a destination firewall problem.",
      "Wrong: nothing in the trace shows overload, since later hops forward normally, and a reboot would not be justified by ICMP loss alone. The misconception is that every number in mtr is a forwarding fault."
    ],
    "explanation": "traceroute and mtr send probes with increasing TTL values, and every probe is a separate packet sent with a different TTL, so each hop row is built from its own probes rather than from the same packets. A router whose TTL expires answers with an ICMP time-exceeded message. On many routers that reply is generated by the control plane, which is slower and is often rate-limited, while transit packets are forwarded by the data plane. A loss figure in one hop row therefore measures how that router handles probe replies, and it does not by itself show whether user traffic is forwarded.\n\nBecause each row comes from separate probes, persistent loss that continues at later hops is stronger evidence of real forwarding loss, but it is still not proof on its own. Equal-cost paths can send different probes along different routes, some routers treat ICMP differently from transit traffic, and the destination itself may rate-limit its replies. Isolated loss at one intermediate hop usually reflects ICMP reply handling. The final-hop caveat applies in the same way: loss shown at the destination is only a hint and must be checked at the application level.\n\nTo confirm, run mtr -rwzbc 100 203.0.113.50 for several minutes to see whether the pattern is stable, check the user-visible path with curl -o /dev/null -s -w '%{time_total}' https://203.0.113.50/, and measure TCP behaviour on a live connection with ss -ti dst 203.0.113.50 and nstat -az TcpRetransSegs. traceroute -I 203.0.113.50 shows whether a different probe type changes which replies are rate-limited. If retransmits or request timings are poor end to end, the investigation moves to forwarding loss or the reverse path.\n\nThe fix is usually no change to the router. If application metrics and retransmit counters are clean, document the rate-limited hop as expected and move on; if they are not, engage the carrier with precise end-to-end evidence. Prevention means alerting on end-to-end symptoms such as retransmits and request latency rather than on single-hop ICMP loss.",
    "commands": [
      "mtr -rwzbc 100 203.0.113.50",
      "curl -o /dev/null -s -w '%{time_total}' https://203.0.113.50/",
      "ss -ti dst 203.0.113.50",
      "nstat -az TcpRetransSegs",
      "traceroute -I 203.0.113.50"
    ],
    "tags": [
      "mtr",
      "packet-loss",
      "icmp",
      "rate-limiting",
      "traceroute"
    ],
    "flow": {
      "title": "Interpreting loss in an mtr report",
      "steps": [
        {
          "t": "Symptom: 60% loss shown at hop 5",
          "d": "mtr reports loss in one hop row while the trace looks clean beyond it.",
          "k": "check"
        },
        {
          "t": "Check whether later hops also lose",
          "d": "Loss confined to one row is a hint about ICMP handling, not proof of forwarding loss.",
          "k": "check"
        },
        {
          "t": "Hop 5 likely rate-limits ICMP replies",
          "d": "The router probably deprioritises the time-exceeded replies it generates for probes.",
          "k": "bad"
        },
        {
          "t": "Measure end to end with curl and ss",
          "d": "curl timing and TCP retransmit counters show what users actually experience.",
          "k": "cmd"
        },
        {
          "t": "Keep the router, document the hop",
          "d": "No reboot is needed when application-level metrics are healthy.",
          "k": "cmd"
        },
        {
          "t": "Alert on end-to-end symptoms only",
          "d": "Retransmits and request latency become the signal, not single-hop ICMP loss.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N08",
    "cat": "network",
    "difficulty": "expert",
    "company": "General",
    "title": "Intermittent SERVFAIL for a customer domain",
    "scenario": "Users see intermittent SERVFAIL errors for shop.example.com, and roughly one request in four fails from the corporate resolver 10.0.0.2. Running dig @10.0.0.2 shop.example.com A returns status: SERVFAIL on some attempts and a valid answer on others. Running dig example.com NS +short shows ns1.example.net and ns2.example.net, but a direct query with dig @ns2.example.net shop.example.com A times out.",
    "question": "What does SERVFAIL mean here, and how should you use dig to find the broken step?",
    "options": [
      "SERVFAIL means the name does not exist in the zone, so the fix is to create the missing record at the authoritative server; use dig +trace only to confirm that the record is absent, and if dig +trace shows a clean answer from the root, the record was never published, so re-upload the zone file at the registrar with the missing A record.",
      "The local resolver cache is stale, so nslookup on the laptop still returns old data; run nslookup to read the system cache and compare the answer with the zone file, and after flushing the cache with the operating system's cache service, rerun the query against the same server and compare the TTL with the zone file.",
      "SERVFAIL means the resolver could not obtain a valid answer, for example from a lame or unreachable delegated name server or from a DNSSEC validation failure; dig +trace walks root, TLD and authoritative servers to show which step breaks.",
      "Ping resolves the name, so DNS is healthy; the SERVFAIL is caused by a hosts-file override pointing at a dead address, so remove that line from /etc/hosts on each client."
    ],
    "answer": 2,
    "why": [
      "Wrong: NXDOMAIN is the code for a name that does not exist; SERVFAIL is the resolver reporting that it failed to get a valid answer. The misconception is treating every DNS error as missing data, and that a clean root answer proves a record is unpublished.",
      "Wrong: nslookup can read the local cache, but a stale entry returns a stale answer rather than a SERVFAIL. The misconception is that a cache flush or a comparison with the zone file explains an intermittent resolution failure.",
      "Correct: SERVFAIL is a resolver-side failure, and the delegation walk plus repeated enabled-versus-disabled validation queries against the same resolver, 10.0.0.2, show whether a dead name server or a DNSSEC problem causes the intermittent errors.",
      "Wrong: ping resolves through the same resolver and may hit a cached answer, and a hosts-file override returns a fixed address rather than SERVFAIL. The misconception is that a successful ping proves DNS is working for every query."
    ],
    "explanation": "A recursive resolver answers a query by walking the delegation tree. It starts from the root servers, follows NS records from the root to the .com servers, and then follows the NS records in the parent zone to the authoritative servers for example.com. Along the way it caches answers and NS records, so one client may see an older delegation than another, and when an authority does not answer, the resolver retries other listed servers according to its own, implementation-specific server selection policy. SERVFAIL is what the resolver returns when it cannot obtain a valid answer, for example because the authorities it tried failed, returned a lame or invalid response, or returned data that failed DNSSEC validation. NXDOMAIN is different: it is a valid statement that the name does not exist.\n\nIntermittent SERVFAIL is consistent with one listed name server being broken, but that observation is a lead rather than a sufficient diagnosis. The resolver may reach the healthy server most of the time and fall back only after a timeout, and caching or a validation failure that only some answers trigger can produce the same pattern. Here ns2.example.net timed out on a direct query, which is an observed authority fault that warrants investigation and must be confirmed against every authority before it is blamed.\n\nTo confirm, run dig +trace shop.example.com to watch each delegation step, then query every authoritative endpoint directly with dig @ns1.example.net shop.example.com A and dig @ns2.example.net shop.example.com A, comparing their answers and SOA serials with the NS set the parent publishes, which dig example.com NS +short shows. Then test validation against the failing resolver itself with dig @10.0.0.2 +dnssec shop.example.com A and dig @10.0.0.2 +cd +dnssec shop.example.com A. Validation is implicated only when repeated, comparable queries to that same resolver, 10.0.0.2, fail with checking enabled but succeed with checking disabled; a single pair proves nothing, because intermittent results need repeated comparison before any conclusion. Distinguish an unreachable authority (timeouts, no reply) from a confirmed SERVFAIL cause (an authority returns invalid data, or validation fails through 10.0.0.2).\n\nThe fix follows the confirmed cause: remove or repair a dead or lame name server at the registrar or parent, make the NS sets match, and repair DNSSEC signing or the DS record if validation is the cause. Prevention means monitoring every authoritative server with synthetic queries, keeping parent and child NS sets consistent, and following a staged procedure for DNSSEC key rollovers.",
    "commands": [
      "dig +trace shop.example.com",
      "dig @ns1.example.net shop.example.com A",
      "dig @ns2.example.net shop.example.com A",
      "dig @10.0.0.2 +dnssec shop.example.com A",
      "dig @10.0.0.2 +cd +dnssec shop.example.com A",
      "dig example.com NS +short",
      "dig @10.0.0.2 shop.example.com A"
    ],
    "tags": [
      "dns",
      "servfail",
      "delegation",
      "dnssec",
      "dig"
    ],
    "flow": {
      "title": "Tracing an intermittent SERVFAIL",
      "steps": [
        {
          "t": "Symptom: SERVFAIL on about 1 in 4 queries",
          "d": "The resolver returns SERVFAIL on some attempts and a valid answer on others.",
          "k": "check"
        },
        {
          "t": "Walk the delegation with dig +trace",
          "d": "The trace shows root, TLD and authoritative referrals and where they stop.",
          "k": "cmd"
        },
        {
          "t": "ns2.example.net times out directly",
          "d": "An observed authority fault that must be checked against every server before it is blamed.",
          "k": "bad"
        },
        {
          "t": "Query every authority and compare",
          "d": "dig against ns1 and ns2, and against the parent NS set, shows whether the fault is consistent.",
          "k": "cmd"
        },
        {
          "t": "Compare validation through 10.0.0.2",
          "d": "Repeated dig queries to 10.0.0.2 with and without +cd; validation is implicated only if enabled queries fail while disabled ones succeed.",
          "k": "cmd"
        },
        {
          "t": "Correct the confirmed cause",
          "d": "Repair the NS set or signing record that the evidence points to.",
          "k": "cmd"
        },
        {
          "t": "Every query returns a valid answer",
          "d": "All authorities respond consistently and the resolver no longer returns SERVFAIL.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N09",
    "cat": "network",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "PKIX path building fails only in the Java client",
    "scenario": "curl https://api.internal works from a laptop, but a Java batch client throws sun.security.validator.ValidatorException: PKIX path building failed when it calls the same host. Running openssl s_client -connect api.internal:443 -servername api.internal -showcerts shows a single certificate in the chain, the leaf with subject CN = api.internal and issuer CN = Example Issuing CA 2, and the output ends with Verify return code: 21 (unable to verify the first certificate). The Java client uses the default cacerts truststore on its image, which holds the unexpired Example Root CA G1 but not Example Issuing CA 2, so the intermediate the leaf chains to is missing from both the server presentation and the truststore.",
    "question": "What is the root cause, and what is the correct fix?",
    "options": [
      "Java's bundled TLS stack is too old to accept the server's ECDSA certificate, so upgrade the JDK to a newer update that supports TLS 1.3 and the path error disappears.",
      "The root CA certificate has expired in the Java host's truststore, so import the newer root CA into the default cacerts file and restart the service to clear the error.",
      "The server sends only its leaf certificate and not the intermediate CA, so Java cannot build a path to a trusted root; configure the server to send the full chain, leaf plus intermediates.",
      "The client does not send SNI, so the server returns its default certificate, which does not match the hostname; enable SNI in the client configuration to get the correct certificate."
    ],
    "answer": 2,
    "why": [
      "Wrong: TLS version support produces a protocol negotiation error, not an unknown-issuer path failure, and the certificate chain here is fully readable. The misconception is that any Java TLS error means an old JDK.",
      "Wrong: the scenario rules out root expiry, because Example Root CA G1 is unexpired and already in the Java truststore, and the missing piece is Example Issuing CA 2, which a newer root cannot supply. The misconception is that the client truststore is the defect.",
      "Correct: the chain contains only the leaf, so Java has no intermediate to link to a trusted root; browsers can fetch it through AIA while Java does not by default, so the server must send the full chain.",
      "Wrong: SNI problems show up as a name mismatch on a certificate that is otherwise valid, and here the presented CN matches the host. The misconception is that every certificate complaint is about the hostname."
    ],
    "explanation": "During a TLS handshake the server presents a certificate chain. The client must build a path from the leaf certificate through zero or more intermediate CAs up to a root that is in its own trust store, verifying each signature and validity period. A chain that stops short of a trusted root fails. Browsers often repair a missing intermediate by fetching it from the caIssuers URL in the Authority Information Access extension, but Java's PKIX implementation does not do this by default, so it fails with PKIX path building failed.\n\nThe evidence in this incident identifies the gap. The leaf is issued by Example Issuing CA 2, that intermediate is not in the chain the server sent, and it is not in the Java truststore; its issuing root, Example Root CA G1, is unexpired and already trusted, so root expiry is ruled out. openssl reports Verify return code: 21 (unable to verify the first certificate) because the issuer of the leaf cannot be found among the presented certificates or the truststore.\n\nTo confirm, run openssl s_client -connect api.internal:443 -servername api.internal -showcerts </dev/null and count the certificate blocks, then read the leaf issuer with openssl x509 -in leaf.pem -noout -issuer. Check the Java side with keytool -list -cacerts | head, and confirm that the expected chain validates with openssl verify -CAfile root.pem -untrusted intermediate.pem leaf.pem. A healthy server shows Verify return code: 0 (ok) with the intermediate included.\n\nThe fix is on the server: concatenate the leaf certificate with Example Issuing CA 2, and with any other intermediate in its path, in the order the server expects, install the bundle as the server's certificate chain file, and reload the TLS service. The Java truststore is not modified, and the root normally is not sent. Prevention means a CI or monitoring check that runs openssl s_client and requires Verify return code: 0, scanning with tools such as testssl.sh, and a renewal pipeline that always ships the full chain.",
    "commands": [
      "openssl s_client -connect api.internal:443 -servername api.internal -showcerts </dev/null",
      "openssl x509 -in leaf.pem -noout -issuer",
      "openssl verify -CAfile root.pem -untrusted intermediate.pem leaf.pem",
      "openssl s_client -connect api.internal:443 -servername api.internal </dev/null 2>/dev/null | grep 'Verify return code'",
      "keytool -list -cacerts | head",
      "curl -v https://api.internal"
    ],
    "tags": [
      "tls",
      "certificate-chain",
      "pkix",
      "java",
      "openssl"
    ],
    "flow": {
      "title": "Missing intermediate certificate in TLS",
      "steps": [
        {
          "t": "Symptom: PKIX path building failed in Java",
          "d": "The Java client rejects a host that a browser or curl accepts.",
          "k": "check"
        },
        {
          "t": "openssl shows the leaf only",
          "d": "The chain sent by the server contains the leaf, issued by an intermediate the server did not send.",
          "k": "bad"
        },
        {
          "t": "Verify code 21: issuer not found",
          "d": "The client cannot link the leaf to a trusted root, although the root itself is valid and trusted.",
          "k": "check"
        },
        {
          "t": "Read the leaf issuer",
          "d": "openssl x509 shows Example Issuing CA 2 as the issuer, the intermediate that is missing.",
          "k": "cmd"
        },
        {
          "t": "Serve leaf plus intermediates",
          "d": "Configure the server to present the full chain and reload the TLS service.",
          "k": "cmd"
        },
        {
          "t": "Verify code 0 and Java connects",
          "d": "openssl shows a complete chain and the Java client builds the path without touching cacerts.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N10",
    "cat": "network",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "The same segment sent three times, then throughput collapses",
    "scenario": "A tcpdump on a client host shows the same TCP segment, sequence 1001 to 2449, sent at t=0, t=0.2 seconds and t=0.6 seconds, and then again at t=1.4 seconds. The receiver sends no duplicate ACKs during this period, and throughput for the bulk transfer drops from 900 Mbit/s to under 40 Mbit/s. ethtool -S eth0 | grep -i err on the same host shows rx_errors rising on the switch-facing port during the incident.",
    "question": "What is happening, and what should you check first?",
    "options": [
      "These are retransmission timeouts: the segment or the ACKs for it were lost, no ACK arrived before the RTO expired, and the RTO doubled after each attempt. Because no duplicate ACKs arrived, fast retransmit could not trigger, so check the loss path with ss -ti, nstat and NIC error counters.",
      "The receiver is advertising a zero window, so the sender is in persist mode and probing; increase the receive buffer with net.ipv4.tcp_rmem to let the sender continue. Check ss -tn on the receiver for Recv-Q, set net.core.rmem_max to 16777216, and restart the sender so the persist timer resets to zero; also confirm with tcpdump that the window field returns to a nonzero value after each restart.",
      "Nagle's algorithm is delaying small segments until earlier data is acknowledged; set TCP_NODELAY on the sender so that each segment leaves immediately.",
      "The path MTU is too small, so each 1448-byte segment is fragmented and reassembled on the way; lower the MSS on the client so that the fragments disappear, confirm with ip link show eth0 that the MTU is 1500, set net.ipv4.tcp_mtu_probing to 0 so the kernel stops probing, and run ping -M do -s 1472 on the same route to confirm fragmentation before concluding."
    ],
    "answer": 0,
    "why": [
      "Correct: spacing that doubles (0.2, 0.4, 0.8 seconds) with the identical segment resent is the RTO backoff signature, and the loss sits on the path or NIC, which the error counters can confirm.",
      "Wrong: a zero window produces window probes from the sender, not byte-identical retransmissions spaced by doubling intervals. The misconception is that any stall with a loss-like pattern is a receive-buffer problem.",
      "Wrong: Nagle holds small new data until earlier data is ACKed; it does not resend the same segment at doubling times. The misconception is that every delay on a sender is Nagle.",
      "Wrong: fragmentation does not repeat the same TCP segment at doubling intervals, and packets with the DF bit set are dropped rather than fragmented, so a DF ping cannot show fragmentation here. The misconception is that an MTU problem looks like loss."
    ],
    "explanation": "TCP is reliable because every transmitted segment stays in the send buffer until it is acknowledged. The sender runs a retransmission timer, the RTO, derived from measured round-trip times. If the timer expires before an ACK covering the segment arrives, the sender retransmits it and doubles the RTO for the next attempt, which is exponential backoff. The gaps of 0.2, 0.4 and 0.8 seconds in this capture are exactly that doubling, so the sender believes its data or the ACKs were lost.\n\nFast retransmit is the faster route: three duplicate ACKs from the receiver indicate a hole in the stream, and the sender retransmits immediately without waiting for the timer. No duplicate ACKs here means the receiver is not seeing later segments at all, which points to loss before the receiver or in the return direction, not reordering.\n\nTo confirm, run tcpdump -nn -i eth0 'host 10.1.2.3 and port 443' and check for repeated sequence numbers. Use ss -tni dst 10.1.2.3 to read the retrans and rto fields on the live socket, and nstat -az TcpRetransSegs TcpExtTCPTimeouts for system counters. ethtool -S eth0 | grep -i err shows whether the NIC or the link is dropping frames. Wireshark's tcp.analysis.retransmission filter gives the same view graphically.\n\nThe fix is physical or path-level: replace a bad cable, SFP or NIC, correct a duplex or speed mismatch, and relieve any congested queue that is dropping packets. Prevention means alerting on the retransmission rate per host and on NIC error counters, so that loss is caught before throughput collapses.",
    "commands": [
      "ss -tni dst 10.1.2.3",
      "nstat -az TcpRetransSegs TcpExtTCPTimeouts",
      "ethtool -S eth0 | grep -i err",
      "tcpdump -nn -i eth0 'host 10.1.2.3 and port 443'"
    ],
    "tags": [
      "tcp",
      "retransmission",
      "rto",
      "packet-loss",
      "nic-errors"
    ],
    "flow": {
      "title": "RTO retransmissions and loss on the path",
      "steps": [
        {
          "t": "Symptom: throughput collapses to 40 Mbit/s",
          "d": "A bulk transfer slows sharply during the incident window.",
          "k": "check"
        },
        {
          "t": "Same segment resent at doubling gaps",
          "d": "tcpdump shows the segment at 0, 0.2, 0.6 and 1.4 seconds, which is RTO backoff.",
          "k": "bad"
        },
        {
          "t": "No duplicate ACKs, so no fast retransmit",
          "d": "The receiver is not seeing later data, which means loss before it or on the return path.",
          "k": "check"
        },
        {
          "t": "Read socket and NIC counters",
          "d": "ss -ti shows retrans and rto values while ethtool reports rising rx errors on the port.",
          "k": "cmd"
        },
        {
          "t": "Replace the faulty cable or port",
          "d": "Swap the physical link or fix the duplex mismatch on the switch-facing port.",
          "k": "cmd"
        },
        {
          "t": "Retransmits stop, throughput recovers",
          "d": "The segments are acknowledged normally and the bulk transfer returns to 900 Mbit/s.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N11",
    "cat": "network",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "Every RPC call takes an extra 40 milliseconds",
    "scenario": "A small request/response RPC protocol adds a fixed delay of about 40 milliseconds to every call since a client release that writes the header and the body in two separate write() calls. Median latency went from 5 milliseconds to 45 milliseconds, and the server's handler time is unchanged. A tcpdump on loopback shows the second small segment waiting roughly 40 milliseconds after the first one was sent, until the receiver's ACK arrives.",
    "question": "What explains the consistent 40-millisecond delay, and what is the correct fix?",
    "options": [
      "TCP congestion window is still in slow start on each call, so the second write waits for cwnd to grow; enable TCP Fast Open and raise the initial congestion window to remove the delay. Also set net.ipv4.tcp_slow_start_after_idle to 0 on the client so the congestion window stays small between calls.",
      "TLS record framing adds a full extra round trip for each separate write, so switch to session resumption to avoid the second record and the delay with it; also disable TLS compression and enable 0-RTT early data on the client so the record boundary no longer costs a round trip.",
      "The server's garbage collector pauses for about 40 milliseconds after each request, and the client waits for the response; tune the JVM heap so the collector stops pausing on every call. Enable -Xlog:gc on the server and set the heap minimum equal to the maximum so pauses stop occurring on every call.",
      "Nagle's algorithm holds the small second write until the first segment is acknowledged, while the receiver's delayed ACK waits about 40 milliseconds before sending it; set TCP_NODELAY on the socket or send header and body in one write or writev."
    ],
    "answer": 3,
    "why": [
      "Wrong: slow start affects only the first few round trips of a new connection, and tcp_slow_start_after_idle governs the window after an idle period, not a delay on each write. The misconception is that every new message is a new connection.",
      "Wrong: TLS framing adds bytes but does not make a write wait, and 0-RTT or resumption changes handshake cost, not per-write delay. The misconception is blaming the security layer for a transport timer.",
      "Wrong: GC pauses vary with allocation and would not produce a constant 40 milliseconds on every call that matches a delayed-ACK timer, and the handler time is unchanged. The misconception is attributing latency to whichever component is most visible.",
      "Correct: the sender holds a small segment while an unacknowledged one is outstanding, and the receiver delays its ACK, so the two timers combine into a fixed stall that TCP_NODELAY or a single write removes."
    ],
    "explanation": "Nagle's algorithm limits how many small segments a sender may have in flight. While a previously sent segment is unacknowledged, new data smaller than a full segment is buffered rather than sent. A delayed ACK is the receiver's optimisation: it waits up to about 40 milliseconds for more data to piggyback an ACK on, so that it does not send a bare ACK for every segment. When both are active on a request/response exchange, the first small write goes out, the second waits for an ACK that the receiver will not send until its delayed-ACK timer fires, and the result is a fixed stall of roughly 40 milliseconds on each call.\n\nThe pattern is unmistakable in a capture: two small segments with a gap of about 40 milliseconds between them, and the gap is the same on every call. It does not depend on load, which is why the handler time looks normal.\n\nTo confirm, capture with tcpdump -nn -tt -i lo 'port 9000' and look for the gap, and use strace -f -e trace=setsockopt,write,sendmsg -p <pid> to see whether TCP_NODELAY is set and how many writes each request makes. A grep for TCP_NODELAY in the codebase shows whether the setting exists on both the client and the server socket.\n\nThe fix is to set TCP_NODELAY on the socket, which disables Nagle for that connection, or to make one write (a single buffer, or writev with header and body) so there is never a second small segment to hold. TCP_QUICKACK can shorten the receiver's ACK delay, but on Linux it is not permanent and is not a substitute for either fix. Prevention means latency tests that run the RPC over a real socket, and a lint or review rule that flags multiple small writes per message.",
    "commands": [
      "tcpdump -nn -tt -i lo 'port 9000'",
      "strace -f -e trace=setsockopt,write,sendmsg -p <pid>",
      "grep -rn TCP_NODELAY src/",
      "ss -ti dst 10.2.0.7"
    ],
    "tags": [
      "nagle",
      "delayed-ack",
      "tcp-nodelay",
      "latency",
      "rpc"
    ],
    "flow": {
      "title": "Nagle and delayed ACK interaction",
      "steps": [
        {
          "t": "Symptom: every RPC gains 40 ms",
          "d": "Median latency rises from 5 ms to 45 ms with unchanged handler time.",
          "k": "check"
        },
        {
          "t": "Two small writes per message",
          "d": "The header and body are sent as separate small segments in the client code.",
          "k": "bad"
        },
        {
          "t": "Second segment held by Nagle",
          "d": "The sender waits for the first segment to be acknowledged before sending more.",
          "k": "bad"
        },
        {
          "t": "Receiver delays its ACK",
          "d": "The delayed-ACK timer waits about 40 ms before acknowledging the first segment.",
          "k": "check"
        },
        {
          "t": "Set TCP_NODELAY or use one write",
          "d": "Disable Nagle on the socket or send header and body together with writev.",
          "k": "cmd"
        },
        {
          "t": "Calls return in about 5 ms",
          "d": "The second segment is no longer held and the 40 ms stall disappears.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N12",
    "cat": "network",
    "difficulty": "hard",
    "company": "General",
    "title": "Sporadic 502s when reusing idle backend connections",
    "scenario": "A load balancer with a 60-second idle timeout for its backend connections reports about 0.3 percent of requests failing with 502, with the reason backend connection reset on a reused connection. The failures happen mostly on requests that arrive after a quiet period of around 30 seconds. The backend in front of the application servers is nginx, whose configuration has keepalive_timeout 30s, so nginx closes idle connections from the load balancer after 30 seconds of silence. A tcpdump on the nginx host shows the race: 14:02:31.104212 IP 10.4.0.12.443 > 10.4.0.5.51812: Flags [F.], seq 88120, ack 1507, length 0, then 186 microseconds later 14:02:31.104398 IP 10.4.0.5.51812 > 10.4.0.12.443: Flags [P.], seq 1507:1690, ack 88121, length 183, and then 14:02:31.104411 IP 10.4.0.12.443 > 10.4.0.5.51812: Flags [R], seq 88121, length 0.",
    "question": "What is the correct explanation, and what should the timeouts look like?",
    "options": [
      "The load balancer has run out of connection slots, so it resets established flows that it is holding idle; raise its connection limit and add capacity to the pool.",
      "Nginx closes idle keep-alive connections at its 30-second keepalive_timeout while the load balancer may still hold and reuse them, so a request can race onto a socket nginx has just closed and get a reset; nginx's idle timeout must be longer than the load balancer's idle timeout.",
      "TLS session tickets expire after 30 seconds, so resumed sessions fail on reuse; disable session tickets on the load balancer so every connection performs a full handshake.",
      "The DNS TTL on the backend hostname is too short, so the load balancer resolves to a dead address on some lookups; raise the TTL to 300 seconds to keep the address stable, and the 502 bursts match TTL expiry, so also add a second A record for the backend and set the load balancer's resolver cache to 300 seconds."
    ],
    "answer": 1,
    "why": [
      "Wrong: connection-limit exhaustion produces refused or queued new connections, not resets of pooled idle sockets at a fixed age. The misconception is treating every reset as a capacity problem.",
      "Correct: the window is the moment nginx closes an idle connection that the load balancer is about to reuse; the load balancer drops the socket only after it reads the FIN, so a request sent first meets a closed peer and is answered with RST. Making nginx's keepalive_timeout longer than the load balancer's idle timeout makes the load balancer close first.",
      "Wrong: session ticket expiry causes a fall back to a full handshake, not a reset of a request on an established TCP connection. The misconception is mixing up TLS resumption and TCP keep-alive.",
      "Wrong: the DNS TTL governs how long an address is cached, and the backend IP is stable here; a second A record would not change which pooled socket is reset. The misconception is that stale DNS causes random reset errors on live connections."
    ],
    "explanation": "Keep-alive lets a proxy reuse one TCP connection for several requests, which avoids a handshake per request. Each side applies its own idle timer to the connections it holds. Here the load balancer keeps pooled connections to nginx, and nginx closes an idle connection after keepalive_timeout, here 30 seconds, by sending a FIN. Until the load balancer reads that FIN, its pool still lists the socket as usable.\n\nThe race is at the moment of closure. If the load balancer picks a pooled socket just as nginx's FIN is in flight, the request reaches a socket that is closed on the nginx side, and nginx answers with a RST. The load balancer reports the failure as a 502 with a backend connection reset. The tcpdump snippet in the scenario shows the sequence: a FIN from nginx, a request from the load balancer 186 microseconds later, and a RST from nginx. Failures cluster after about 30 seconds of idle time because that is when nginx starts closing.\n\nTo confirm, check nginx's effective keepalive_timeout with nginx -T | grep keepalive_timeout, and capture on the nginx host with sudo tcpdump -nn -i eth0 'host 10.4.0.5 and tcp port 443 and (tcp[tcpflags] & (tcp-fin|tcp-rst) != 0)' to see FINs and resets on the load balancer leg. Compare the load balancer's own idle timeout with the timing of the failing requests, and list the sockets nginx holds with ss -tan sport = :443.\n\nThe fix is an ordering rule: the component that receives requests, here nginx, must hold idle connections longer than the component that sends them, the load balancer. Set nginx's keepalive_timeout above the load balancer's idle timeout, for example 75s against 60s, and make the load balancer retry an idempotent request once when it sees a reset on a reused connection. Prevention means documenting the timeout chain for the whole path in one place, testing it, and alerting on 502 rates that correlate with idle time.",
    "commands": [
      "nginx -T | grep keepalive_timeout",
      "sudo tcpdump -nn -i eth0 'host 10.4.0.5 and tcp port 443 and (tcp[tcpflags] & (tcp-fin|tcp-rst) != 0)'",
      "ss -tan sport = :443"
    ],
    "tags": [
      "keepalive",
      "idle-timeout",
      "load-balancer",
      "nginx",
      "502"
    ],
    "flow": {
      "title": "Keep-alive timeout race at the load balancer",
      "steps": [
        {
          "t": "Symptom: 0.3% of requests return 502",
          "d": "Failures cluster on requests arriving after about 30 seconds of idle time.",
          "k": "check"
        },
        {
          "t": "nginx sends FIN on idle keep-alive",
          "d": "nginx closes a pooled load balancer connection after its 30-second keepalive_timeout.",
          "k": "bad"
        },
        {
          "t": "LB sends a request on the same socket",
          "d": "Before it reads the FIN, the load balancer reuses the pooled connection for a new request.",
          "k": "bad"
        },
        {
          "t": "nginx answers with RST",
          "d": "The closed socket resets the request and the load balancer reports 502 with a backend reset.",
          "k": "check"
        },
        {
          "t": "Confirm FIN and RST on the LB leg",
          "d": "tcpdump filtered on FIN and RST shows the close-reuse collision.",
          "k": "cmd"
        },
        {
          "t": "nginx idle timeout above the LB one",
          "d": "Raise keepalive_timeout so the load balancer always closes first.",
          "k": "cmd"
        },
        {
          "t": "No resets on idle reuse",
          "d": "The pool stays valid for the whole reuse window and the 502s stop.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N13",
    "cat": "network",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Random drops on a busy Kubernetes node",
    "scenario": "New connections from pods on one Kubernetes node fail intermittently, with DNS lookups timing out and some outbound TCP connects retried by the application. dmesg -T shows repeated lines of nf_conntrack: table full, dropping packet. Reading cat /proc/sys/net/netfilter/nf_conntrack_count gives 131066 while sysctl net.netfilter.nf_conntrack_max reports 131072, and the node runs a large number of short-lived connections from batch jobs that do not reuse sockets.",
    "question": "What is the correct remediation for this conntrack exhaustion?",
    "options": [
      "Mark every Kubernetes Service and pod flow NOTRACK in the iptables raw table so that connection tracking stops filling up, which removes the drops permanently and needs no capacity planning. The change takes effect on the next pod restart, and conntrack -L should then show zero entries for the Service ClusterIP range, which confirms the fix. Nodes that already run the workload need no further change.",
      "Compare the count with the limit, raise nf_conntrack_max with memory and hash table sizing in mind, and reduce short-lived connection churn with pooling, keep-alive or node-local DNS caching; consider shorter timeouts for specific states only after analysing the traffic, and do not blanket-NOTRACK traffic that needs NAT.",
      "The drops come from ARP cache thrashing on the node, so set net.ipv4.neigh.default.gc_thresh3 higher and flush the neighbour table to stop the new flows from being dropped. Flushing the table with ip neigh flush all on every node each hour keeps the drops from returning. Each flush also re-triggers ARP for every pod, which keeps the cache warm and the drops away.",
      "The NIC receive ring is too small so packets are dropped before reaching the stack, so raise the ring with ethtool -G to its maximum and the conntrack messages will stop appearing; also set net.core.netdev_max_backlog to 300000 so the softirq queue absorbs the burst, and after the change rerun dmesg -T to confirm the conntrack messages have stopped."
    ],
    "answer": 1,
    "why": [
      "Wrong: NOTRACK removes tracking that NAT and conntrack-based rules depend on, so applying it to Service traffic breaks DNAT and SNAT. The misconception is treating conntrack as pure overhead that can simply be switched off.",
      "Correct: the table is full at its configured maximum, so the fix is to raise the limit with proper sizing and to reduce the demand from short-lived flows; state timeouts are a narrow, analysed tuning step.",
      "Wrong: ARP problems show as neighbour table overflow messages or incomplete entries, not conntrack table full, and hourly flushes cannot change the conntrack count. The misconception is that any packet drop on a node is a layer-2 issue.",
      "Wrong: a receive ring overflow increments NIC counters such as rx_missed and does not print conntrack messages, so enlarging the ring cannot silence them. The misconception is that every drop is at the NIC."
    ],
    "explanation": "Netfilter's connection tracking keeps a state entry for each flow so that NAT and stateful firewall rules can match return traffic. Kubernetes Service load balancing depends on this through DNAT, and node SNAT depends on it too. The table has a fixed maximum, nf_conntrack_max, backed by a hash table. When the count reaches the maximum, the kernel cannot create an entry for a new flow, so it drops the first packet of that flow and logs nf_conntrack: table full, dropping packet. Established flows keep working, which is why the failures look random.\n\nShort-lived connections are the usual cause. Each DNS query over UDP, each batch job connection that is not pooled, and each TIME_WAIT socket occupies an entry until its timeout expires. The count of 131,066 against a maximum of 131,072 shows the table is saturated.\n\nTo confirm, read cat /proc/sys/net/netfilter/nf_conntrack_count and sysctl net.netfilter.nf_conntrack_max, check the kernel log with dmesg -T | grep -i conntrack, and look at the stats with conntrack -S. conntrack -L shows the entries and their states so you can find which traffic creates most of them.\n\nThe remediation has three parts. Raise nf_conntrack_max and size the hash table for it, weighing the memory cost on the node. Reduce demand by pooling connections, enabling keep-alive, and adding node-local DNS caching so that lookups do not create a flow each time. Only after the traffic is analysed should you shorten timeouts for specific states, such as net.netfilter.nf_conntrack_tcp_timeout_time_wait, and never switch off tracking for traffic that needs NAT.\n\nPrevention means alerting when nf_conntrack_count passes about 70 percent of the maximum, sizing nodes for their connection churn, and load testing with the real batch pattern before deployment.",
    "commands": [
      "cat /proc/sys/net/netfilter/nf_conntrack_count",
      "sysctl net.netfilter.nf_conntrack_max",
      "conntrack -S",
      "dmesg -T | grep -i conntrack",
      "conntrack -L -p udp 2>/dev/null | wc -l"
    ],
    "tags": [
      "conntrack",
      "netfilter",
      "kubernetes",
      "nat",
      "connection-tracking"
    ],
    "flow": {
      "title": "Conntrack table full on a busy node",
      "steps": [
        {
          "t": "Symptom: random drops and DNS timeouts",
          "d": "New flows fail on one node while established connections keep working.",
          "k": "check"
        },
        {
          "t": "dmesg reports table full",
          "d": "The kernel logs that it is dropping packets for new flows.",
          "k": "check"
        },
        {
          "t": "Count reaches the maximum",
          "d": "nf_conntrack_count is 131066 against a maximum of 131072, so new entries are refused.",
          "k": "bad"
        },
        {
          "t": "Find the flows creating most entries",
          "d": "conntrack -L shows that short-lived UDP and TCP connections dominate the table.",
          "k": "cmd"
        },
        {
          "t": "Raise the limit and cut the churn",
          "d": "Size nf_conntrack_max, pool connections and cache DNS locally; do not NOTRACK NAT traffic.",
          "k": "cmd"
        },
        {
          "t": "New flows succeed with headroom",
          "d": "The count stays well under the maximum and the drop messages stop.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N14",
    "cat": "network",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Sender stalls behind a receiver with zero window",
    "scenario": "A producer service sends a steady stream to a consumer on port 9092, and throughput falls to almost nothing after about ten minutes. On the producer, ss -ti dst 10.5.1.20 shows rwnd_limited with almost 100 percent of the time, while the sender's congestion window is large. tcpdump on the consumer host with tcpdump -nn -i eth0 'host 10.5.1.20 and tcp[14:2] = 0' shows the consumer advertising a window of 0, and ss -tn on the consumer shows Recv-Q of about 2.1 MB on that socket.",
    "question": "What is the root cause, and what kind of fix does it need?",
    "options": [
      "Network congestion has collapsed the sender's congestion window, so the sender stops transmitting; increase the bandwidth of the link between the hosts to let the window grow again.",
      "Packet loss on the path has forced the sender into persist mode, so check the interface error counters and replace the failing cable between the two hosts.",
      "The MTU on the consumer host is too small, so the advertised window is clamped to zero; raise the MTU to 9000 on both ends and the window will reopen.",
      "The consumer application is not reading fast enough, so its receive buffer is full and it advertises a zero window; this is flow control, so fix the slow consumer and use buffer tuning only to absorb bursts."
    ],
    "answer": 3,
    "why": [
      "Wrong: the limit shown is rwnd, the receiver's advertised window, not cwnd, so bandwidth does not reopen it. The misconception is confusing flow control with congestion control.",
      "Wrong: packet loss shows as retransmissions and duplicate ACKs, while a zero window is advertised by a healthy path where the receiver's buffer is full. The misconception is that any stall means a network fault.",
      "Wrong: MTU sets segment size and does not set the advertised receive window to zero, and the tcpdump shows zero windows on a working path. The misconception is that jumbo frames fix window problems.",
      "Correct: the receiver advertises a window equal to its free buffer space, and when the application stops reading the buffer fills and the window hits zero, so the fix is in the consumer."
    ],
    "explanation": "TCP has two separate limits on how much a sender may have in flight. The congestion window (cwnd) is the sender's estimate of what the network can carry. The receive window (rwnd) is the free space the receiver advertises in each ACK, which equals its socket buffer minus data the application has not yet read. The sender may send no more than the smaller of the two. When the consumer application falls behind, its socket buffer fills, the advertised window drops to zero, and the sender stops and probes periodically with a zero-window probe whose interval backs off exponentially.\n\nThe diagnostic signature is clear: ss on the sender reports rwnd_limited for most of the time, while cwnd stays large, the receiver's tcpdump shows win 0, and the receiver's Recv-Q is large. Congestion is not the problem, so changing link bandwidth or hunting packet loss will not help.\n\nTo confirm, run ss -tn on the consumer to read Recv-Q, ss -ti dst 10.5.1.20 on the producer to see rwnd_limited, and the tcpdump filter above to catch zero windows. On the consumer, take a thread dump with jstack or equivalent to find blocked processing threads, typically waiting on a database write or a downstream call.\n\nThe fix is in the consumer: read the socket on a dedicated thread, batch or parallelise the downstream work, add consumer instances, or apply backpressure to the producer through a bounded queue. Enlarging net.ipv4.tcp_rmem only buys time for bursts; it does not fix a consumer that is slower than the producer on average. Prevention means alerting on receive queue growth and on the rwnd_limited share, and designing consumers with explicit capacity limits.",
    "commands": [
      "ss -tn",
      "ss -ti dst 10.5.1.20",
      "sysctl net.ipv4.tcp_rmem",
      "tcpdump -nn -i eth0 'host 10.5.1.20 and tcp[14:2] = 0'",
      "jstack <pid>"
    ],
    "tags": [
      "tcp",
      "flow-control",
      "zero-window",
      "receive-buffer",
      "backpressure"
    ],
    "flow": {
      "title": "Zero-window stall from a slow consumer",
      "steps": [
        {
          "t": "Symptom: throughput falls to near zero",
          "d": "The producer stops sending after about ten minutes of steady flow.",
          "k": "check"
        },
        {
          "t": "Producer shows rwnd_limited",
          "d": "ss -ti reports the receiver window as the limit while cwnd stays large.",
          "k": "check"
        },
        {
          "t": "Consumer advertises win 0",
          "d": "The receive buffer is full with about 2.1 MB unread, so the window closes.",
          "k": "bad"
        },
        {
          "t": "Find the blocked consumer threads",
          "d": "A thread dump shows the consumer blocked on slow downstream work.",
          "k": "cmd"
        },
        {
          "t": "Fix the consumer and add backpressure",
          "d": "Read on a dedicated thread, batch or parallelise the downstream work and add capacity.",
          "k": "cmd"
        },
        {
          "t": "Window reopens and flow resumes",
          "d": "The consumer drains its buffer and the producer sends at its normal rate again.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N15",
    "cat": "network",
    "difficulty": "hard",
    "company": "General",
    "title": "Which phase of an API call is slow",
    "scenario": "An API call takes 1.8 seconds from a client in another region, and the team cannot tell whether DNS, TCP, TLS or the server is responsible. Running curl -o /dev/null -s -w 'dns %{time_namelookup} tcp %{time_connect} tls %{time_appconnect} ttfb %{time_starttransfer}' https://api.example.com/ prints dns 0.012 tcp 0.046 tls 0.231 ttfb 1.742. The total reported by the same run is 1.801 seconds.",
    "question": "Which measurement isolates the slow phase fastest, and what does it show here?",
    "options": [
      "The gap between time_appconnect and time_starttransfer is about 1.5 seconds, the request-to-first-byte wait after the TLS handshake; that is the slow phase, and server processing is the likely cause to confirm with server-side timing, not DNS or TCP connect.",
      "Running ping to the host and reading the round-trip time: a 1.8-second total implies a network latency problem, so the slow phase is the path between the client and the server; running ping -c 100 with a 1-second interval for a few minutes will show whether the path, rather than the server, is slow.",
      "Running traceroute to the host: the last-hop latency of 1.7 seconds proves the server is slow to answer TCP handshakes, so the TCP layer on the server needs tuning.",
      "Running wget -v against the URL: the verbose timestamps show the connection took 1.8 seconds, so the TLS handshake is the bottleneck and the certificate chain should be shortened."
    ],
    "answer": 0,
    "why": [
      "Correct: curl's cumulative timing variables let you subtract phases; the interval from appconnect (TLS done) to starttransfer (first response byte) covers sending the request, network transit, intermediaries and server work, about 1.5 seconds here, so the slow phase is after the handshake.",
      "Wrong: ping measures an ICMP round trip to one address and cannot separate DNS, TCP, TLS and server time, and a long ping run still cannot locate the slow phase. The misconception is that round-trip time equals the total call time.",
      "Wrong: traceroute reports per-hop probe times, not application phases, and a hop's latency does not measure server processing. The misconception is reading traceroute as an application timer.",
      "Wrong: wget -v prints progress and headers without per-phase timing, so its timestamps do not separate TLS from server response. The misconception is that a verbose log is a timing breakdown."
    ],
    "explanation": "curl's -w timing variables are cumulative offsets from the start of the request. time_namelookup marks the end of DNS resolution, time_connect marks the end of the TCP three-way handshake, time_appconnect marks the end of the TLS handshake, time_pretransfer marks readiness to send the request, time_starttransfer marks the first byte of the response, and time_total marks the end of the transfer. Subtracting adjacent values gives each phase: DNS equals namelookup, TCP equals connect minus namelookup, TLS equals appconnect minus connect, the wait for the first byte equals starttransfer minus pretransfer, and the download equals total minus starttransfer.\n\nFor this run, DNS takes 0.012 seconds, TCP takes 0.034 seconds, TLS takes 0.185 seconds, and the interval from the end of TLS to the first byte is about 1.51 seconds. The download itself is about 0.06 seconds. That post-handshake interval includes sending the request, network transit, any intermediaries and server work, so it is where the time goes, but it does not by itself prove the cause.\n\nTo confirm, rerun the same curl command several times to check that the pattern is stable, then run curl -v --resolve api.example.com:443:203.0.113.10 https://api.example.com/ to remove DNS from the picture. Server processing is the likely hypothesis: compare with a tiny request to a health endpoint, check the time from pretransfer to first byte for that request, and read the server-side latency logs for the endpoint. dig api.example.com A +stats reports the resolver time separately if DNS needs a closer look.\n\nThe fix depends on the confirmed location: caching or closer resolvers for DNS, path or handshake work for TCP and TLS (for example session resumption), and profiling, query tuning or caching in the server for time to first byte. Prevention means exporting these phase timings as histograms from every client and setting service objectives per phase, so the next slow call shows which layer moved without a manual investigation.",
    "commands": [
      "curl -o /dev/null -s -w 'dns %{time_namelookup} tcp %{time_connect} tls %{time_appconnect} ttfb %{time_starttransfer}' https://api.example.com/",
      "curl -v --resolve api.example.com:443:203.0.113.10 https://api.example.com/",
      "dig api.example.com A +stats"
    ],
    "tags": [
      "curl",
      "latency",
      "dns",
      "tls",
      "time-to-first-byte"
    ],
    "flow": {
      "title": "Splitting API latency by phase",
      "steps": [
        {
          "t": "Symptom: an API call takes 1.8 seconds",
          "d": "The total is slow, but the cause could be DNS, TCP, TLS or the server.",
          "k": "check"
        },
        {
          "t": "Read curl timing variables",
          "d": "dns 0.012, tcp 0.034 and tls 0.185 seconds are all small.",
          "k": "cmd"
        },
        {
          "t": "Wait from TLS to first byte is 1.5 s",
          "d": "The interval after the handshake covers request, transit and server work, the likely slow phase.",
          "k": "bad"
        },
        {
          "t": "Bypass DNS to confirm the endpoint",
          "d": "curl --resolve tests the same address directly and shows the same wait.",
          "k": "cmd"
        },
        {
          "t": "Compare with a tiny request",
          "d": "A health endpoint on the same path shows whether server work accounts for the wait.",
          "k": "cmd"
        },
        {
          "t": "Time to first byte drops below 200 ms",
          "d": "After the confirmed fix, the per-phase histogram shows the wait falling.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N16",
    "cat": "network",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "SYNs arrive on eth0 but clients never complete",
    "scenario": "A multi-homed server has eth0 at 10.0.1.10/24 and eth1 at 10.0.2.10/24, and its default route points out through eth1. Ping works only from the directly connected management hosts on 10.0.1.0/24, while both ICMP and TCP from partner network 198.51.100.0/24 fail: TCP connections from partners hang after the SYN. A tcpdump on eth0 shows the SYN arriving, and no SYN-ACK leaves the host. nstat -az TcpExtIPReversePathFilter shows the counter rising by about 18000 per minute, and sysctl net.ipv4.conf.all.rp_filter returns 1.",
    "question": "Which explains the failures, and what is the correct fix?",
    "options": [
      "ARP flux: both NICs answer ARP for the same address, so clients cache the wrong MAC; set arp_ignore and arp_announce to 2 on both interfaces and the replies will return on the right NIC. Then run ip neigh flush all on the clients and reboot the server so the gratuitous ARP table is rebuilt from scratch; each step is needed before the SYN-ACK will leave on eth0.",
      "The path MTU between the server and the partners is too low on eth1, so the SYN-ACK is dropped as too large; set the MTU of eth1 to match eth0 and the handshake will complete, check with ping -M do -s 1472 from a partner host, and if it fails, lower eth0 to 1400 and clamp MSS on eth1 with iptables to 1360.",
      "Strict reverse path filtering drops packets whose source would not route back out the arrival interface, so these SYNs look spoofed. Fix it with policy routing (a table and ip rule per NIC) so replies leave the arrival NIC, or with loose mode, net.ipv4.conf.all.rp_filter=2, which stops the drop only.",
      "DNS reverse lookups time out on the server, which stalls the TCP stack during accept; set use-vc on the resolver and disable reverse DNS lookups to unblock the handshake."
    ],
    "answer": 2,
    "why": [
      "Wrong: ARP flux is about which interface answers ARP for an address, and flushing neighbour caches does not change which packets the kernel's source check drops. The misconception is reaching for ARP tuning on any multi-homed problem.",
      "Wrong: an MTU mismatch affects large packets only, while here the SYN-ACK is small and the counter that rises is the reverse path filter; a DF ping or an MSS clamp on eth1 would not change which packets the source check drops. The misconception is that every stalled handshake is an MTU issue.",
      "Correct: the counter TcpExtIPReversePathFilter shows the kernel discarding packets at the source check; policy routing makes replies leave the arrival NIC, while loose mode only stops the drop and may still reply via eth1.",
      "Wrong: reverse DNS does not gate TCP acceptance in the kernel, and DNS failures would not raise IPReversePathFilter. The misconception is that every server-side hang involves name lookup."
    ],
    "explanation": "When rp_filter is enabled, the kernel checks each incoming packet by looking up a route back to its source address. In strict mode (value 1), the packet is dropped unless the route back would leave through the interface on which the packet arrived. The check applies to every protocol, so ICMP from the same source would be dropped too. A multi-homed host with a single default route through eth1 can receive a SYN from a partner on eth0, while the route back to the partner leads out eth1, so the SYN is treated as spoofed and dropped before the application sees it.\n\nThe symptoms match: the SYN is visible on eth0, no SYN-ACK leaves the host, and the counter TcpExtIPReversePathFilter rises with each drop. Management clients on the directly connected subnet pass the check because their route back is eth0, which is why only the partner source fails.\n\nTo confirm, run nstat -az TcpExtIPReversePathFilter, check the filter with sysctl net.ipv4.conf.all.rp_filter and sysctl net.ipv4.conf.eth0.rp_filter, ask the kernel which route it would use with ip route get 198.51.100.77, and list policy rules with ip rule show. A tcpdump on eth0 filtered on host 198.51.100.77 confirms the SYN arrives with no reply.\n\nThe two fixes differ. Policy routing, a separate routing table per NIC selected by an ip rule on the source address with its own default route, makes replies leave through the arrival interface, which restores the handshake and keeps the design symmetric. Loose mode (rp_filter=2) accepts a packet if any interface can route back to its source, so it stops the drop, but replies may still leave through eth1; it changes the check, not the reply path. Policy routing is the cleaner design for asymmetric paths.\n\nPrevention means documenting the routing design for each interface, keeping rp_filter settings in configuration management, and testing with traffic from every partner network after any network change.",
    "commands": [
      "nstat -az TcpExtIPReversePathFilter",
      "ip route get 198.51.100.77",
      "ip rule show",
      "sysctl net.ipv4.conf.all.rp_filter",
      "tcpdump -nn -i eth0 'host 198.51.100.77 and tcp port 443'"
    ],
    "tags": [
      "rp_filter",
      "asymmetric-routing",
      "policy-routing",
      "multihoming",
      "tcp"
    ],
    "flow": {
      "title": "Reverse path filter drops asymmetric SYNs",
      "steps": [
        {
          "t": "Symptom: partner TCP hangs after SYN",
          "d": "Management hosts connect, but TCP from one partner network never completes its handshake.",
          "k": "check"
        },
        {
          "t": "SYN arrives on eth0",
          "d": "tcpdump confirms the SYN reaches the host on the expected interface.",
          "k": "check"
        },
        {
          "t": "Kernel source check drops the SYN",
          "d": "The route back to the source leaves via eth1, so strict rp_filter discards the packet.",
          "k": "bad"
        },
        {
          "t": "Read the counter and ip route",
          "d": "nstat TcpExtIPReversePathFilter rises and ip route get shows the reply would use the other NIC.",
          "k": "cmd"
        },
        {
          "t": "Add per-NIC routing or loose rp_filter",
          "d": "Use an ip rule and table per interface, or set rp_filter=2 to stop the drop.",
          "k": "cmd"
        },
        {
          "t": "Replies return via eth0 and TCP completes",
          "d": "With policy routing the SYN-ACK leaves on eth0; with loose mode alone replies may still use eth1.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N17",
    "cat": "network",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "One elephant flow fills a single ECMP link",
    "scenario": "A data replication job sends one long TCP flow between two racks, and its throughput is stuck at about 9.2 Gbit/s on a 10G uplink. The job runs on Linux routers that forward through a four-way ECMP group, and sysctl net.ipv4.fib_multipath_hash_policy reads 1, so the kernel hashes layer 3 and layer 4 fields to choose a nexthop. ip route show 10.60.0.0/16 lists four nexthop entries with equal weight, ip -s link show eth1 shows the link near line rate, and the three other uplinks sit at about 0.3 Gbit/s each.",
    "question": "Why is one link saturated while the others idle, and what change actually spreads the load?",
    "options": [
      "ECMP sends packets round-robin, so a bursty flow fills the first link; enable per-packet load balancing on the routers to spread the packets evenly across all four links.",
      "The routing table entries are stale, so traffic keeps going to an old next hop; flush the route cache and rerun the routing protocol to rebalance the four links.",
      "ECMP hashes each flow's 5-tuple to one path, so a single TCP flow always uses one link no matter how idle the others are; spread the load with many parallel flows, or use flowlet or adaptive load balancing that tolerates reordering.",
      "The MTU on the three idle links is larger, so the hash prefers the 10G link; match the MTU on all four links and the flow will spread across the group."
    ],
    "answer": 2,
    "why": [
      "Wrong: per-packet spraying causes reordering that TCP reads as loss, and it is not the default ECMP behaviour. The misconception is that more granular balancing always helps.",
      "Wrong: stale routes would send traffic to a dead or old next hop, not produce one saturated healthy path while the others carry little. The misconception is that every imbalance is a routing table error.",
      "Correct: ECMP keeps a flow on one path to avoid reordering, so a single elephant flow is bound to one link; more flows or reordering-tolerant schemes are the real ways to spread it.",
      "Wrong: the MTU does not feed the ECMP hash and does not steer flows to one link. The misconception is that link properties influence path selection."
    ],
    "explanation": "Equal-cost multipath (ECMP) forwarding hashes selected header fields to choose one of several equal-cost nexthops. On Linux the choice is controlled by net.ipv4.fib_multipath_hash_policy. The default value 0 hashes layer 3 addresses only, so every TCP connection between the same two hosts lands on one nexthop; value 1 adds layer 4 ports, so the five-tuple of each TCP connection selects the nexthop. Here the policy reads 1, so each connection is pinned to one member, because the packets of one TCP connection must not be reordered across paths.\n\nThe consequence is that ECMP balances flows, not bytes. A single elephant flow larger than one link's capacity cannot be spread without reordering, so it saturates its path while the other links carry only the small flows. Across many flows the members tend toward an even share, but that is an expected distribution, not a guarantee for any particular member; with few flows the skew can persist, which is what the 9.2 Gbit/s link against about 0.3 Gbit/s on the others shows.\n\nTo confirm, watch the per-link counters with ip -s link show eth1 or sar -n DEV 1 5, check the hash policy with the read-only command sysctl net.ipv4.fib_multipath_hash_policy, check the link speed with ethtool eth1 | grep Speed, and list the group with ip route show 10.60.0.0/16. iperf3 -c 10.60.5.10 -P 8 -t 30 opens eight streams with different source ports, so it tests whether varied ports spread the load under this policy; a single-stream run reproduces the skew.\n\nThe fixes are to increase the number of flows (parallel streams or several connections in the replication tool), to vary source ports for hash entropy, or to use flowlet switching or adaptive routing in the fabric, which moves a flow only after an idle gap so reordering is avoided. If the traffic instead crosses a fabric router configured for five-tuple hashing, the same reasoning applies there. Rebalancing workloads across racks is the operational alternative.\n\nPrevention means monitoring utilisation per member link rather than only the group total, and testing new bulk workloads with the real hash policy before they are scheduled on a shared fabric.",
    "commands": [
      "ip -s link show eth1",
      "ip route show 10.60.0.0/16",
      "sysctl net.ipv4.fib_multipath_hash_policy",
      "iperf3 -c 10.60.5.10 -P 8 -t 30",
      "sar -n DEV 1 5",
      "ethtool eth1 | grep Speed"
    ],
    "tags": [
      "ecmp",
      "load-balancing",
      "elephant-flow",
      "routing",
      "throughput"
    ],
    "flow": {
      "title": "Single flow pinned to one ECMP member",
      "steps": [
        {
          "t": "Symptom: one uplink at 9.2 Gbit/s",
          "d": "The replication job is capped by one 10G member while three links sit nearly idle.",
          "k": "check"
        },
        {
          "t": "Read per-link counters",
          "d": "ip -s link and sar show skew between the four members of the ECMP group.",
          "k": "cmd"
        },
        {
          "t": "Hash pins the single TCP flow to one link",
          "d": "With policy 1, every packet of the one connection hashes to the same nexthop to avoid reordering.",
          "k": "bad"
        },
        {
          "t": "Check the hash policy",
          "d": "sysctl net.ipv4.fib_multipath_hash_policy reads 1, so ports are part of the hash.",
          "k": "cmd"
        },
        {
          "t": "Test parallel streams with varied ports",
          "d": "iperf3 with several streams shows traffic spreading across members when ports vary.",
          "k": "cmd"
        },
        {
          "t": "Add flows or enable flowlet balancing",
          "d": "More connections or a reordering-tolerant fabric mode spreads the load.",
          "k": "cmd"
        },
        {
          "t": "Load spreads across the members",
          "d": "Members carry a share of the traffic in proportion to flow count, with no single link saturated.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N18",
    "cat": "network",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Connect fails after about two minutes to a black-holed IP",
    "scenario": "A worker process calls connect() to 10.80.3.9:9000, which sits behind a firewall that silently drops packets from the worker subnet. The call fails after about two minutes with ETIMEDOUT, and the application team has no explicit connect timeout configured. tcpdump on the worker shows SYN packets leaving at 0.0, 1.0, 3.0, 7.0, 15.0, 31.0 and 63.0 seconds, and then the error is reported at about 127 seconds.",
    "question": "What determines the roughly two-minute failure, and what should the application change?",
    "options": [
      "SYN retransmissions back off exponentially from about one second, and tcp_syn_retries=6 gives roughly 127 seconds before the kernel gives up with ETIMEDOUT; set an explicit connect timeout in the application so it fails within the time the caller can afford.",
      "The kernel uses a fixed 30-second connect timeout, so the application should retry three times to reach two minutes; increase the retry count in the application code.",
      "DNS TTL for the target is 120 seconds, so the resolver keeps retrying the black-holed address until the record expires; lower the TTL on the record to make the failure faster. Also set the resolver's negative cache to 0 seconds and disable the local stub resolver so each connect re-queries the zone.",
      "TCP keepalive holds the half-open socket for two minutes, so set net.ipv4.tcp_keepalive_time to 10 seconds to make the connect attempt give up sooner; also set net.ipv4.tcp_keepalive_intvl to 2 and net.ipv4.tcp_keepalive_probes to 3 so the sockets are reaped within about 16 seconds."
    ],
    "answer": 0,
    "why": [
      "Correct: the SYN retransmission schedule with doubling intervals and the tcp_syn_retries limit determine the total time, and an application connect timeout is what bounds it to a useful value.",
      "Wrong: there is no fixed 30-second kernel connect timeout; the duration comes from the SYN retry schedule, so extra application retries would multiply the wait. The misconception is that connect has a standard timeout.",
      "Wrong: DNS TTL governs address caching; here the IP was already resolved and the SYN itself is what is lost, so neither TTL nor negative caching changes the SYN retry schedule. The misconception is that network timeouts come from name resolution.",
      "Wrong: keepalive applies only to established connections, and a connect that never completes never gets that far; tuning the keepalive probes cannot shorten a SYN retry schedule. The misconception is that keepalive governs connection setup."
    ],
    "explanation": "A TCP connect sends a SYN and waits for a SYN-ACK. If none arrives, the kernel retransmits the SYN after the initial retransmission timeout of about one second, and each later retry waits twice as long: 1, 2, 4, 8, 16, 32 and 64 seconds. With the default tcp_syn_retries of 6 on Linux, the kernel sends the original plus six retransmissions and then reports ETIMEDOUT, which totals roughly 127 seconds. The tcpdump timestamps in this incident match that schedule exactly.\n\nNothing in the application changes this behaviour unless it sets its own timeout. Many runtimes use a socket connect call with no timeout by default, so the caller inherits the kernel's schedule and experiences a two-minute hang on every black-holed endpoint.\n\nTo confirm, run sysctl net.ipv4.tcp_syn_retries, capture the retransmissions with tcpdump -nn -tt -i eth0 'host 10.80.3.9 and tcp[tcpflags] & tcp-syn != 0' and time the failing call. A quick manual test is nc -vz -w 3 10.80.3.9 9000, which uses an explicit short timeout.\n\nThe fix is an explicit connect timeout in the client: for example socket.create_connection with a timeout argument in Python, connectTimeout in Java, Dialer timeouts in Go, or curl --connect-timeout 3 on the command line. Changing tcp_syn_retries on the host affects every connection and should be a last resort. Where possible, fail over to another endpoint once the connect timeout fires.\n\nPrevention means setting timeout budgets for every outbound call, adding circuit breakers so that a dead dependency is skipped quickly, and including connect timeouts in client library defaults reviewed by the platform team.",
    "commands": [
      "sysctl net.ipv4.tcp_syn_retries",
      "tcpdump -nn -tt -i eth0 'host 10.80.3.9 and tcp[tcpflags] & tcp-syn != 0'",
      "curl --connect-timeout 3 http://10.80.3.9:9000/",
      "nc -vz -w 3 10.80.3.9 9000"
    ],
    "tags": [
      "tcp",
      "syn-retransmission",
      "connect-timeout",
      "etimedout",
      "timeouts"
    ],
    "flow": {
      "title": "SYN retransmission schedule to ETIMEDOUT",
      "steps": [
        {
          "t": "Symptom: connect hangs about two minutes",
          "d": "The worker waits roughly 127 seconds before the call fails with ETIMEDOUT.",
          "k": "check"
        },
        {
          "t": "SYNs leave at 0, 1, 3, 7, 15, 31, 63 s",
          "d": "Each retransmission waits twice as long as the one before it.",
          "k": "check"
        },
        {
          "t": "Firewall silently drops every SYN",
          "d": "No SYN-ACK or RST ever returns, so the kernel keeps retrying until its limit.",
          "k": "bad"
        },
        {
          "t": "Check the kernel retry limit",
          "d": "sysctl tcp_syn_retries shows 6, which yields about 127 seconds in total.",
          "k": "cmd"
        },
        {
          "t": "Set an application connect timeout",
          "d": "Bound the connect to a few seconds and fail over to another endpoint.",
          "k": "cmd"
        },
        {
          "t": "Calls fail fast and recover",
          "d": "The worker gives up in seconds and the caller gets a timely error or a healthy endpoint.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N19",
    "cat": "network",
    "difficulty": "expert",
    "company": "General",
    "title": "Connections stay ESTABLISHED for hours after a crash",
    "scenario": "A database host lost power at 02:10, and clients have kept their sockets to 10.70.2.5:8443 in the ESTABLISHED state for more than five hours. ss -tn state established dst 10.70.2.5 shows several hundred sockets with Send-Q 0 and Recv-Q 0. When the application sends a request on one of these sockets, its Send-Q grows and the requests hang, and no reset or close ever reaches the clients.",
    "question": "Why do the clients still show ESTABLISHED, and what should the application do about it?",
    "options": [
      "The client kernel closes any socket whose peer stops answering within 60 seconds, so the ESTABLISHED state must be a stale ARP entry; flush the ARP cache on each client to clear the sockets. Then restart the database host's network manager, which resets the ARP table on both sides and clears all the stuck sockets.",
      "The crashed server sent a RST that the firewall dropped, so the client keeps the socket open; open the RST path on the firewall so the reset can reach the clients. After the firewall change, run ss -K on the client to kill the sockets whose peer was the crashed server, which the reset path makes possible.",
      "TIME_WAIT entries from the old connections block the new SYNs and keep the sockets alive; set net.ipv4.tcp_tw_reuse on the clients so the old entries are reused, and the 60-second TIME_WAIT timeout explains why the ESTABLISHED sockets stay for hours, so reducing it to 5 seconds on the database clients restores liveness.",
      "No FIN or RST ever reached the client, so an idle connection stays ESTABLISHED until keepalive probes fail (the default tcp_keepalive_time is 7200 seconds) or a data retransmission times out; set application-level timeouts and heartbeats and enable SO_KEEPALIVE with tuned values."
    ],
    "answer": 3,
    "why": [
      "Wrong: a kernel does not close an established socket merely because the peer is silent, and ARP cache state does not decide TCP state. The misconception is that ARP staleness governs TCP state, and that restarting a network manager clears sockets.",
      "Wrong: a crashed host sends nothing at all, so there is no RST to drop, and a reset exists only if the peer's kernel is up to send it. The misconception is that a crash always produces a reset, and that killing sockets from the client is a fix.",
      "Wrong: TIME_WAIT is created only after a close handshake, so it cannot keep ESTABLISHED sockets alive; the 60-second timer ends in TIME_WAIT and does not extend an established connection. The misconception is blaming unrelated kernel state.",
      "Correct: TCP has no heartbeat, so a silent peer is detected only when keepalive probes or data retransmissions fail, and the application must add its own liveness checks."
    ],
    "explanation": "TCP has no built-in liveness signal. A connection that is idle and whose peer has vanished without sending FIN or RST stays in ESTABLISHED indefinitely unless something sends traffic. Two mechanisms can detect the dead peer. If SO_KEEPALIVE is set, the kernel sends keepalive probes after an idle period; on Linux the default tcp_keepalive_time is 7200 seconds, followed by probes at tcp_keepalive_intvl (75 seconds by default) up to tcp_keepalive_probes (9 by default). If the application sends data instead, the retransmission timer runs, and the connection is aborted only after the retransmission limit tcp_retries2 is reached, which is about fifteen minutes by default.\n\nThis explains the five-hour ESTABLISHED state: without keepalive, nothing sends traffic on idle sockets, and the client sees no error until it writes. When the application does write, each request is retransmitted until the retry limit, which is why requests hang rather than fail quickly.\n\nTo confirm, run ss -tano state established dst 10.70.2.5 to see the timer column for each socket, sysctl net.ipv4.tcp_keepalive_time net.ipv4.tcp_retries2 for the kernel defaults, and ss -tn state established | wc -l to count the sockets. A ping -c 3 10.70.2.5 shows whether the host is reachable, and that is independent of the sockets.\n\nThe fix belongs in the application and client library: set read timeouts on every socket, send heartbeats or use protocol-level pings (for example HTTP/2 PING or gRPC keepalive), validate pooled connections before reuse, and enable SO_KEEPALIVE with values tuned per socket through TCP_KEEPIDLE, TCP_KEEPINTVL and TCP_KEEPCNT rather than changing the host default for everyone.\n\nPrevention means setting timeouts on all remote calls, configuring idle and keepalive timers consistently across load balancers and pools, and testing failure modes by cutting power to a dependency in a staging environment.",
    "commands": [
      "ss -tano state established dst 10.70.2.5",
      "sysctl net.ipv4.tcp_keepalive_time net.ipv4.tcp_retries2",
      "ss -tn state established | wc -l",
      "ping -c 3 10.70.2.5"
    ],
    "tags": [
      "tcp",
      "keepalive",
      "half-open",
      "crash-recovery",
      "timeouts"
    ],
    "flow": {
      "title": "Half-open connections after a silent crash",
      "steps": [
        {
          "t": "Symptom: ESTABLISHED for five hours",
          "d": "Clients hold sockets to a host that lost power and never sent a FIN or RST.",
          "k": "check"
        },
        {
          "t": "Idle sockets send nothing",
          "d": "Without keepalive or traffic, TCP never detects that the peer has vanished.",
          "k": "bad"
        },
        {
          "t": "Writes retransmit until the limit",
          "d": "A request on a dead socket is retransmitted for minutes before it finally fails.",
          "k": "check"
        },
        {
          "t": "Inspect timers and kernel defaults",
          "d": "ss -o shows the timer state and sysctl shows keepalive and retry settings.",
          "k": "cmd"
        },
        {
          "t": "Add app timeouts, heartbeats, SO_KEEPALIVE",
          "d": "Set read timeouts, send pings and enable tuned keepalive per socket.",
          "k": "cmd"
        },
        {
          "t": "Dead peers detected in seconds",
          "d": "Clients fail fast on silence and reconnect to a healthy server.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N20",
    "cat": "network",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Intermittent connectivity from two MACs on one IP",
    "scenario": "Hosts on subnet 10.0.4.0/24 see intermittent timeouts to 10.0.4.17, which should be a single database host. arping -D -I eth0 -c 3 10.0.4.17 prints Reply from 3c:52:82:11:4e:a0 and then Reply from 00:0c:29:7b:12:9f for the same address. ip neigh show 10.0.4.17 flips between two lladdr values over a few minutes, and the switch MAC table shows the two MAC addresses stable on two different access ports.",
    "question": "What is the most likely cause, and what is the correct fix?",
    "options": [
      "A switching loop is flooding frames because spanning tree is disabled on the access ports; enable STP with BPDU guard and the loop will stop, which also clears the flapping neighbour entries.",
      "Two hosts are configured with the same IP address 10.0.4.17, so their ARP replies alternate and the neighbour cache flips; find both MACs with arping and ip neigh, remove or re-address the duplicate, and keep static addresses outside the DHCP range.",
      "An MTU mismatch on the switch uplink is dropping ARP replies, so the hosts see only some of them; set the MTU to 1500 on all hosts and rerun arping to confirm, and if the replies still alternate, reboot the switch uplink module and raise net.ipv4.neigh.default.gc_thresh3 to 4096.",
      "Stale DNS cache entries point the hostname at the wrong machine, so clients reach a different host intermittently; flush the resolver cache and make the name resolve to 10.0.4.17 only."
    ],
    "answer": 1,
    "why": [
      "Wrong: a loop would flood every port and affect many hosts, not two MACs answering for one IP. The misconception is that any flapping in a switch MAC table is a loop.",
      "Correct: two devices answering ARP for the same address make the host's IP-to-MAC neighbour entry flip between the two MACs; each MAC stays learned on its own stable port, so identifying and fixing one owner resolves it.",
      "Wrong: ARP is a link-layer exchange that carries no IP payload beyond the address pair, and raising a neighbour table limit cannot change which host answers. The misconception is that MTU affects every frame on the segment.",
      "Wrong: DNS caches do not affect ARP, which maps an IP to a MAC on the local segment. The misconception is that a flapping address must be a naming issue."
    ],
    "explanation": "ARP maps an IPv4 address to a MAC address on the local layer-2 segment. Each host keeps a neighbour cache entry for the addresses it talks to, refreshed by ARP requests and replies. If two hosts both own 10.0.4.17, each one answers ARP requests for it. Whichever reply arrives last updates the neighbour entry, so the cache alternates between the two MACs and traffic goes to one host, then the other, which looks random to the application.\n\nThe switch side is simpler than it may look. Each MAC address is learned on the port where its frames arrive and stays there, so the switch keeps the two MACs on their two stable ports. This is not a MAC flap, where one MAC moves between ports; that pattern is a different symptom, usually a loop or a moved VM. Two stable MACs on two ports with one IP is the signature of a duplicate address.\n\nDuplicates usually come from a static address that overlaps the DHCP pool, from a VM or container that was cloned with its address, or from a manual change that was never recorded. Duplicate Address Detection finds them: arping -D sends probes for the address and reports any reply.\n\nTo confirm, run arping -D -I eth0 -c 3 10.0.4.17 to see both MACs, ip neigh show 10.0.4.17 to watch the neighbour entry alternate, and ip -s neigh show dev eth0 for churn counters. On the switch, look up each MAC in its MAC address table to find its port, then check the DHCP lease database and the asset inventory for the address owner.\n\nThe fix is to identify both owners, shut down or re-address the duplicate, and clear stale entries with ip neigh flush 10.0.4.17 dev eth0 on the hosts that cached the wrong MAC. Keep static assignments outside the DHCP range or reserve them in DHCP, and make the address owner explicit in the inventory. Prevention means IP address management as the source of truth, alerts from duplicate address detection, and a policy that every new host announces its address with a gratuitous ARP at boot.",
    "commands": [
      "arping -D -I eth0 -c 3 10.0.4.17",
      "ip neigh show 10.0.4.17",
      "ip neigh flush 10.0.4.17 dev eth0",
      "ip -s neigh show dev eth0"
    ],
    "tags": [
      "arp",
      "duplicate-ip",
      "neighbour-cache",
      "dhcp",
      "layer2"
    ],
    "flow": {
      "title": "Duplicate IP address on a subnet",
      "steps": [
        {
          "t": "Symptom: intermittent timeouts to 10.0.4.17",
          "d": "Connections to one database address work sometimes and fail at others.",
          "k": "check"
        },
        {
          "t": "arping shows two MACs for one IP",
          "d": "Two hosts answer ARP for 10.0.4.17, so the reply order decides the destination.",
          "k": "bad"
        },
        {
          "t": "Neighbour entry alternates between MACs",
          "d": "ip neigh alternates between two lladdr values while the switch keeps each MAC on its own port.",
          "k": "check"
        },
        {
          "t": "Identify both owners and remove one",
          "d": "Use the switch MAC table and DHCP leases to find the duplicate and reassign it.",
          "k": "cmd"
        },
        {
          "t": "Flush stale neighbour entries",
          "d": "ip neigh flush clears the cached wrong MAC on the affected hosts.",
          "k": "cmd"
        },
        {
          "t": "Single owner, stable connectivity",
          "d": "Only one MAC answers for 10.0.4.17 and the timeouts stop.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "N21",
    "cat": "network",
    "difficulty": "hard",
    "company": "General",
    "title": "Large requests stall through the VPN tunnel",
    "scenario": "A branch office reaches the billing API in the data centre over a site-to-site VPN, and only large transfers hang. Health checks and small JSON calls succeed, but uploads of 50 KB files stop after the first few packets and clients time out after 30 seconds. From a branch host, ping -M do -s 1200 succeeds (a 1228-byte IP packet) while ping -M do -s 1472 (a 1500-byte IP packet) gets no replies at all. The tunnel adds encapsulation overhead, and an upstream firewall silently drops ICMP type 3 code 4 (fragmentation needed) messages.",
    "question": "What is the most likely cause of the stall, and what is the safest first fix?",
    "options": [
      "The receive window on the billing API hosts is too small for the tunnel's bandwidth-delay product, so senders pause for window updates; raise tcp_rmem and tcp_wmem on the data centre hosts before touching the VPN configuration.",
      "Encapsulation overhead pushes full-size packets above the tunnel MTU and filtered ICMP fragmentation-needed replies stop TCP shrinking its segments; clamp MSS to the tunnel edge and retest a large transfer.",
      "Nagle's algorithm holds the final partial segment of each upload until the previous one is acknowledged, so enable TCP_NODELAY on the branch clients and the stall should disappear without any network change at all.",
      "IPsec anti-replay windows reject large encrypted packets when the two gateway clocks drift apart, so synchronise NTP on both gateways and rekey the tunnel before retrying the uploads from the branch network, and confirm the gateway clock offset with chronyc tracking on each gateway first."
    ],
    "answer": 1,
    "why": [
      "Wrong: a small receive window would throttle throughput but would not stop a specific packet size while small packets succeed, and the DF probe result points at the path MTU. The misconception is that every stall is a window problem.",
      "Correct: the DF probe passes at 1200 bytes and fails at 1472, which characterises the IP path, and filtered ICMP fragmentation-needed replies leave TCP unable to learn the smaller MTU. Clamping MSS to the tunnel's effective MTU, then checking a capture and a new large transfer, is the safe fix.",
      "Wrong: Nagle delays small writes until earlier data is acknowledged, so it adds latency to many small sends, not a total stop on full-size packets. The misconception is that any stalled TCP transfer is Nagle's fault.",
      "Wrong: anti-replay checks use sequence numbers per packet and do not depend on packet size, so small requests would fail too. The misconception is that clock skew selectively breaks large packets."
    ],
    "explanation": "Path MTU discovery is the process by which a sender learns the largest packet a path can carry without fragmentation. Classical PMTUD relies on ICMP Packet Too Big messages, so if a firewall drops them, a connection can hang as soon as it sends a packet larger than the real limit. A VPN or tunnel makes this worse, because it wraps every packet in extra headers. A full-size packet from a branch host becomes too large for the tunnel, the tunnel cannot pass it, and the only signal back to the sender is an ICMP message that never arrives. This is a black hole: small packets pass and large packets vanish.\n\nTo confirm, probe with the Don't Fragment bit set and bisect the size. A DF ping tests only the IP path: the IPv4 packet size is the ping payload plus 28 bytes (20 for IP, 8 for ICMP), so -s 1200 is a 1228-byte packet and -s 1472 is a 1500-byte packet. Passing at 1200 and failing at 1472 bounds the path MTU somewhere between 1228 and 1500 bytes, and tracepath reports the discovered pmtu. A tcpdump filter on ICMP type 3 code 4 shows whether fragmentation-needed messages arrive at all. If none arrive while large probes fail, the filter is the cause and the sender is not the problem.\n\nThe safest first fix is to make TCP segments fit the tunnel without relying on ICMP. Clamping rewrites the MSS option in SYN segments so that both ends size their segments for the tunnel, and TCP MSS is the MTU minus 40 bytes (20 IP and 20 TCP headers without options), so an effective tunnel MTU of 1420 bytes gives 1380. The --clamp-mss-to-pmtu option uses the gateway's known route MTU and cannot discover a hidden downstream restriction, so do not rely on it. The rules run on the branch tunnel gateway, which forwards the client's traffic into tun0. Apply --set-mss 1380 only after confirming an effective IPv4 path MTU of 1420 bytes with tracepath and the tunnel configuration; for any other confirmed MTU the value is that MTU minus 40. Rewrite MSS in both directions of forwarded tunnel traffic: the rule on -o tun0 covers the client's SYN, and the rule on -i tun0 covers the server's SYN-ACK, which sets the MSS the branch client uses for its upload segments. Verify by capturing both SYN directions, checking that the SYN-ACK the branch client receives advertises MSS 1380 or less, and confirming that a new branch-to-datacentre upload completes while ICMP is still filtered. This helps TCP only; UDP and other protocols without an MSS need a lower interface MTU or fixed sizing. Oversized DF pings may still fail afterwards, because the ICMP filter is unchanged. Opening ICMP type 3 code 4 at the firewall is the cleaner long-term fix, and tcp_mtu_probing can help TCP recover from a black hole, but both come after verifying the path.",
    "commands": [
      "ping -M do -s 1200 -c 3 10.20.0.15",
      "ping -M do -s 1472 -c 3 10.20.0.15",
      "tracepath -n 10.20.0.15",
      "sudo tcpdump -ni any 'icmp[0] == 3 and icmp[1] == 4'",
      "ip link show tun0",
      "sysctl net.ipv4.tcp_mtu_probing",
      "sudo iptables -t mangle -A FORWARD -o tun0 -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss 1380",
      "sudo iptables -t mangle -A FORWARD -i tun0 -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss 1380",
      "sudo tcpdump -ni any -v 'tcp[tcpflags] & tcp-syn != 0 and host 10.20.0.15'",
      "curl -sS -o /dev/null -w 'uploaded=%{size_upload} http=%{http_code}' --upload-file /tmp/sample-50k.bin https://billing.example.internal/upload"
    ],
    "tags": ["tcp", "mtu", "vpn", "pmtud", "mss-clamping", "icmp"],
    "flow": {
      "title": "Black-holed large packets across the tunnel",
      "steps": [
        {"t": "Only large transfers stall on the tunnel", "d": "Health checks pass while uploads hang after the first few packets.", "k": "check"},
        {"t": "DF pings: 1200 bytes pass, 1472 fail", "d": "A size sweep with the Don't Fragment bit set characterises the IP path, and payload plus 28 bytes gives the packet size.", "k": "cmd"},
        {"t": "Full-size packets exceed the path MTU", "d": "Encapsulation shrinks the usable MTU, so full-size packets cannot cross the tunnel.", "k": "bad"},
        {"t": "Fragmentation-needed ICMP is filtered", "d": "The firewall drops ICMP type 3 code 4, so TCP never learns the smaller MTU.", "k": "bad"},
        {"t": "Clamp MSS at the tunnel edge", "d": "The tunnel gateway rewrites MSS to 1380 on SYN and SYN-ACK in both directions of tun0 traffic, once the 1420 path MTU is confirmed.", "k": "cmd"},
        {"t": "Uploads complete through the tunnel", "d": "A new branch-to-datacentre upload completes, and the SYN-ACK the branch client receives advertises MSS 1380 or less.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "RFC 4821: Packetization Layer Path MTU Discovery | RFC Editor", "url": "https://www.rfc-editor.org/info/rfc4821/"},
      {"title": "RFC 4459: MTU and Fragmentation Issues with In-the-Network Tunneling | RFC Editor", "url": "https://www.rfc-editor.org/info/rfc4459/"}
    ]
  },
  {
    "id": "N22",
    "cat": "network",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Accept queue drops while the SYN queue looks quiet",
    "scenario": "An order-intake service listens on port 8080 with a backlog of 1024 in its code, yet clients see connect timeouts during a lunchtime peak. On the host, nstat shows TcpExtListenOverflows and TcpExtListenDrops both rising by about 900 per minute, while the number of SYN_RECV sockets from ss stays under 30. The kernel log has no SYN flooding message, and sysctl net.core.somaxconn returns 128. The accept loop is a single thread that makes a synchronous database call for each new connection.",
    "question": "Which explanation best fits this evidence, and what is the right first step?",
    "options": [
      "The SYN queue is overflowing under flood-like load, so the kernel is dropping half-open requests; enable tcp_syncookies, raise tcp_max_syn_backlog and rate-limit SYNs at the load balancer for the port.",
      "Client-side ephemeral port exhaustion on the load balancer is refusing new connections, so widen net.ipv4.ip_local_port_range on the clients and enable tcp_tw_reuse for outbound sockets.",
      "The application backlog of 1024 is rejected by listen() as too large, so the call silently falls back to a backlog of 1; lower the code's backlog to 128 and restart the service in a quiet window.",
      "The accept queue is saturated: the effective backlog is capped at net.core.somaxconn (128), not the 1024 requested, and the single accept thread is too slow to drain it, so the kernel drops inbound SYNs and ACKs. Confirm with the rising nstat counters, find the slow per-connection call, and raise somaxconn only after the accept rate is fixed."
    ],
    "answer": 3,
    "why": [
      "Wrong: the SYN_RECV count stays under 30 and the kernel prints no flooding message, so the half-open queue is not the bottleneck. The misconception is treating any dropped handshake as a SYN flood.",
      "Wrong: ephemeral port exhaustion is a client-side symptom on the machine that opens connections, and the overflow counters here sit on the listening server. The misconception is mixing outbound port pressure with inbound listener drops.",
      "Wrong: listen() does not fail when the requested backlog exceeds the cap; the kernel silently limits the queue to somaxconn and never drops it to a backlog of 1. The misconception is that an oversized backlog breaks the listener.",
      "Correct: the overflow counters rise while SYN_RECV stays low, which points at the accept queue. The effective limit is min(1024, 128) = 128, and a thread that runs a database call per connection cannot drain it, so raising somaxconn alone would only hide the slow path."
    ],
    "explanation": "A listening TCP socket has two queues. The SYN queue holds half-open requests that have received a SYN and sent a SYN-ACK but are still waiting for the client's final ACK. Once that ACK arrives, the connection moves to the accept queue, where it waits for the application to call accept(). The backlog argument to listen() bounds the accept queue, but Linux also caps it at net.core.somaxconn, so a larger application backlog is silently truncated. Here the code asks for 1024 and the effective limit is 128.\n\nThe evidence points at the accept queue. When it is full, the kernel drops inbound SYNs and ACKs, and TcpExtListenOverflows counts SYNs dropped for that reason. TcpExtListenDrops also rises, because it counts other drops on the listener too. The SYN_RECV count stays under 30 and dmesg has no flooding message, so the half-open queue is not under pressure, and SYN cookies answer a half-open problem that is absent here. The accept loop is the cause: each new connection waits for a synchronous database call, so accept() runs far less often than connections arrive.\n\nTo confirm, watch the nstat counters over an interval, count SYN_RECV sockets, and read the somaxconn value. Then find where the accept loop spends its time, for example with strace on the accept call or by timing the handler. The fix is to move the database work off the accept thread, add workers so accept() is called promptly, and only then raise net.core.somaxconn and the application backlog together. Prevention is an alert on increments of TcpExtListenOverflows and a load test at the peak connection rate.",
    "commands": [
      "nstat -az TcpExtListenOverflows TcpExtListenDrops",
      "ss -ant state syn-recv | wc -l",
      "ss -lnt '( sport = :8080 )'",
      "sysctl net.core.somaxconn",
      "dmesg | grep -i 'syn flooding'"
    ],
    "tags": ["tcp", "listen", "accept-queue", "backlog", "somaxconn"],
    "flow": {
      "title": "Accept queue overflow on a busy listener",
      "steps": [
        {"t": "Clients see connect timeouts at peak", "d": "Handshakes stall for some clients while the service itself shows no errors.", "k": "check"},
        {"t": "ss shows few SYN_RECV sockets", "d": "The half-open queue is quiet, so the SYN queue is not the bottleneck.", "k": "check"},
        {"t": "nstat shows ListenOverflows rising", "d": "Completed connections are dropped because the accept queue has no room.", "k": "cmd"},
        {"t": "Accept loop blocks on a DB call", "d": "The single accept thread is too slow, so the queue never drains at arrival rate.", "k": "bad"},
        {"t": "Compare somaxconn with app backlog", "d": "The effective backlog is the smaller of the two values, here 128.", "k": "cmd"},
        {"t": "Accept rate fixed, then queue sized", "d": "Work moves off the accept thread, and the backlog is raised only after the drain rate is fixed.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "listen(2) - Linux manual page", "url": "https://man7.org/linux/man-pages/man2/listen.2.html"},
      {"title": "SYN packet handling in the wild | Cloudflare Blog", "url": "https://blog.cloudflare.com/syn-packet-handling-in-the-wild/"},
      {"title": "tcp(7) - Linux manual page", "url": "https://man7.org/linux/man-pages/man7/tcp.7.html"}
    ]
  },
  {
    "id": "N23",
    "cat": "network",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "Every small write costs forty milliseconds",
    "scenario": "A pricing service sends each request to a backend on another rack as two small writes, a 180-byte header and a 40-byte body, and the backend replies with a single small response. Round-trip time on the rack link is 0.4 ms, yet each request takes about 41 ms, and the same payload sent in one write takes 1 ms. A tcpdump capture shows the body segment waiting roughly 40 ms after the header before it leaves the host. The client socket is created without any setsockopt call.",
    "question": "Which mechanism explains the 40 ms pause, and what is the correct fix?",
    "options": [
      "Nagle holds the small body until the header is acknowledged, and the backend's delayed ACK waits for more data before acknowledging, so each request stalls; set TCP_NODELAY on the socket or send header and body in one write.",
      "The backend's TCP receive window is closed by the small header, so the sender waits for a window update; raise tcp_rmem on the backend and the 40 ms pause should go away.",
      "A path MTU black hole drops the second segment, so the sender retransmits after a timeout; enable MSS clamping on the rack switch and lower the interface MTU to 1400 on both hosts.",
      "The pricing service runs a DNS lookup for the backend again before the second write, adding a resolver timeout of about 40 ms on every request, since the write path re-resolves the hostname each time; cache the address with a longer TTL and reuse one resolver."
    ],
    "answer": 0,
    "why": [
      "Correct: Nagle holds the body pending acknowledgment, while the receiver's delayed-ACK timer postpones that acknowledgment, producing approximately one delayed-ACK interval of delay. TCP_NODELAY or a single write removes the wait.",
      "Wrong: the capture shows the header is accepted and the window is not closed. The misconception is that every stall must be flow control.",
      "Wrong: a retransmission would appear as a repeated segment in the capture, and the capture shows one copy of each segment that waits. The misconception is that every delay is loss.",
      "Wrong: the connection is already established and reused, so no name lookup happens between the two writes. The misconception is that a socket write triggers DNS."
    ],
    "explanation": "Nagle's rule, from the original proposal, holds back small segments. While unacknowledged data is outstanding, a sender holds a small segment and sends it only when a full-sized segment is available or the outstanding data is acknowledged. Here the header goes out as one small segment and is unacknowledged, so the 40-byte body is held back.\n\nThe receiver's delayed acknowledgment is the second half of the stall. A receiver may acknowledge fewer segments than it receives, waiting briefly for data to piggyback the ACK on. The backend therefore holds the ACK for the header while it waits for the body, and the body is held by the client's Nagle rule until that ACK arrives. Each side waits on the other, and the stall is roughly one delayed-ACK interval, here about 40 ms, which matches the measured 41 ms per request.\n\nTo confirm, capture the packets and check that the body segment is sent only after an ACK from the backend, and use strace to check that the service issues two write calls. The fix is in the application: send header and body together with a single write or writev, or set TCP_NODELAY on the socket so Nagle does not hold the small segment. Verify with the same capture and a timing test. Prevention is to buffer request bytes before sending and to flag small-write patterns in code review.",
    "commands": [
      "sudo tcpdump -ni eth0 'tcp and host 10.0.5.20' -c 20",
      "strace -f -tt -e trace=write,sendto -p 2214",
      "ss -tin dst 10.0.5.20",
      "grep -rn 'TCP_NODELAY' /opt/pricing/src"
    ],
    "tags": ["tcp", "nagle", "delayed-ack", "tcp-nodelay", "latency"],
    "flow": {
      "title": "Nagle and delayed ACK stall a request",
      "steps": [
        {"t": "Each request takes about 41 ms", "d": "A 0.4 ms link should give about 1 ms per request, so a fixed stall is present.", "k": "check"},
        {"t": "strace shows two small writes", "d": "The header and body leave the application as separate write calls.", "k": "cmd"},
        {"t": "tcpdump shows the body waiting", "d": "The 40-byte segment leaves only after the header is acknowledged, about 40 ms later.", "k": "check"},
        {"t": "Nagle holds small data while ACK pends", "d": "The sender holds the body because earlier data is unacknowledged.", "k": "bad"},
        {"t": "Delayed ACK holds the acknowledgment", "d": "The backend waits for more data before acknowledging, so neither side moves.", "k": "bad"},
        {"t": "Set TCP_NODELAY or send one write", "d": "The socket stops holding small segments, or the header and body go out together.", "k": "cmd"},
        {"t": "Request time falls to about 1 ms", "d": "The same payload completes in one round trip on the rack link.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "RFC 9293: Transmission Control Protocol (TCP) | RFC Editor", "url": "https://www.rfc-editor.org/info/rfc9293/"},
      {"title": "RFC 896: Congestion Control in IP/TCP Internetworks | RFC Editor", "url": "https://www.rfc-editor.org/info/rfc896/"}
    ]
  },
  {
    "id": "N24",
    "cat": "network",
    "difficulty": "hard",
    "company": "Walmart-style",
    "title": "Cross-region copy capped near 12 Mbit per second",
    "scenario": "A nightly backup job copies 4 GB of archive files from a us-east host to an eu-west host over a 1 Gbit/s link with an 85 ms round-trip time. A single stream reaches only about 12 Mbit/s, while parallel copies scale almost linearly. Packet capture shows no retransmissions and a receive window that never grows past 131072 bytes. Sysctl on both hosts reports net.ipv4.tcp_rmem = 4096 87380 131072 and net.ipv4.tcp_window_scaling = 1.",
    "question": "What limits the single-stream throughput, and what is the safest fix?",
    "options": [
      "The link is saturated by the parallel copies, so congestion control is cutting the window; switch the sender to a different congestion control algorithm such as BBR and rerun the single stream.",
      "The MTU of 1500 splits each window into too many small packets, so raise the interface MTU to 9000 on both hosts; every extra packet in flight per round trip adds throughput, so the single stream should scale with the number of packets the path can carry.",
      "The receive buffer maximum caps the window at 128 KB, far below the bandwidth-delay product of about 10.6 MB, so throughput is window divided by RTT; raise the tcp_rmem and tcp_wmem maxima and keep window scaling on.",
      "Nagle's algorithm is delaying the bulk writes, so each chunk waits for ACKs; set TCP_NODELAY on every socket the copy job opens, including the control connection, the retry path, the checksum step and the final verification pass."
    ],
    "answer": 2,
    "why": [
      "Wrong: the capture shows no retransmissions, so the path is not signalling loss, and the window stops at the buffer limit before congestion control matters. The misconception is blaming congestion control first.",
      "Wrong: MTU changes the packet size, not how much data may be unacknowledged, so the per-stream ceiling stays near window divided by RTT. The misconception is treating jumbo frames as a bandwidth multiplier.",
      "Correct: with a 131072-byte window and an 85 ms RTT, throughput is capped near 12.3 Mbit/s, while the 1 Gbit/s by 85 ms product needs about 10.6 MB in flight. Raising the tcp_rmem and tcp_wmem maxima lets the window grow to match, with window scaling already enabled.",
      "Wrong: Nagle holds back small segments while earlier data is unacknowledged, and a bulk transfer sends full-sized segments, so it is not the limit. The misconception is applying a small-write fix to bulk copies."
    ],
    "explanation": "TCP lets a sender have at most one receive window of unacknowledged data in flight. The receiver advertises the window, and its socket receive buffer limits it. The classic 16-bit window field would cap the window at 64 KB, and the window scale option, negotiated in SYN segments, extends it so that large windows fit paths with a large bandwidth-delay product. Per stream, throughput is bounded by window divided by round-trip time, whatever the link speed.\n\nThe arithmetic explains the numbers. A 131072-byte window over an 85 ms round trip allows 131072 times 8 bits per 0.085 s, which is about 12.3 Mbit/s. The bandwidth-delay product of the link is 1 Gbit/s times 0.085 s, which is 85 Mbit, or about 10.6 MB. The window has to hold that much data to keep the link full. Parallel copies work because each stream gets its own buffer, so the aggregate scales until the link saturates.\n\nTo confirm, check that window scaling is on, read the tcp_rmem and tcp_wmem maxima, use ss -tmi on an active connection to see the buffer in use, and run a single-stream iperf3 test. The fix is to raise the maxima so auto-tuning can grow the receive buffer toward the bandwidth-delay product, roughly 16 MiB here, and then retest. Keep the change within the memory budget on busy hosts, because each socket can grow to the maximum, and roll it out after verifying it.",
    "commands": [
      "ping -c 5 eu-host.example.internal",
      "sysctl net.ipv4.tcp_rmem net.ipv4.tcp_wmem net.ipv4.tcp_window_scaling",
      "ss -tmi dst 10.40.8.12",
      "iperf3 -c 10.40.8.12 -t 10",
      "sudo sysctl -w net.ipv4.tcp_rmem='4096 87380 16777216' net.ipv4.tcp_wmem='4096 65536 16777216'"
    ],
    "tags": ["tcp", "bandwidth-delay-product", "window-scaling", "tcp-buffers", "throughput"],
    "flow": {
      "title": "Window cap limits a single cross-region stream",
      "steps": [
        {"t": "Single stream tops out near 12 Mbit/s", "d": "One copy is far below the 1 Gbit/s link while parallel copies scale.", "k": "check"},
        {"t": "Read the RTT and TCP buffer limits", "d": "ping gives the 85 ms round trip and sysctl gives the tcp_rmem maximum of 131072.", "k": "cmd"},
        {"t": "ss shows the window stuck at 128 KB", "d": "The receive buffer never grows past its configured maximum.", "k": "check"},
        {"t": "Window divided by RTT caps the stream", "d": "131072 bytes over 0.085 s is about 12.3 Mbit/s, the observed ceiling.", "k": "bad"},
        {"t": "Compare with the 10.6 MB product", "d": "The window needed to fill the link is about 85 Mbit, or 10.6 MB.", "k": "cmd"},
        {"t": "Raise tcp_rmem and tcp_wmem maxima", "d": "Auto-tuning can then grow the window toward the bandwidth-delay product.", "k": "cmd"},
        {"t": "Single stream rises well above 12 Mbit/s", "d": "One stream now fills far more of the 1 Gbit/s path, within the memory budget.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "RFC 7323: TCP Extensions for High Performance | RFC Editor", "url": "https://www.rfc-editor.org/info/rfc7323/"},
      {"title": "tcp(7) - Linux manual page", "url": "https://man7.org/linux/man-pages/man7/tcp.7.html"}
    ]
  },
  {
    "id": "N25",
    "cat": "network",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Connections to one partner fail behind NAT",
    "scenario": "Batch workers in a private subnet call a partner's HTTPS endpoint at 203.0.113.40:443 through a single NAT gateway with one Elastic IP. Other destinations on the same gateway still work, including a second partner endpoint on a different IP address, but calls to the partner fail with connection timeouts for about a quarter of the workers. The gateway's IdleTimeoutCount metric rises sharply in the same window, and ss on a failing worker shows many idle established sockets to the partner. The workers open one connection per request and never reuse them, and the gateway peaks at 55,000 concurrent connections toward the partner.",
    "question": "What is the most likely cause, and what should be changed first?",
    "options": [
      "The partner's API rate limiter is returning HTTP 429 to the workers, so the gateway is only the messenger; ask the partner to raise the per-key quota and add exponential backoff in the workers.",
      "The private subnet route table has lost its default route to the gateway, so only the partner subnet fails; restore the 0.0.0.0/0 route to the NAT gateway and redeploy the workers.",
      "The gateway's source port capacity toward that one destination is exhausted: each assigned public IPv4 address supports up to 55,000 simultaneous connections to each unique destination, and the workers hold about 55,000 flows to the partner. Add secondary IPv4 addresses to the gateway, pool and reuse connections to the partner, and cap per-destination concurrency.",
      "The worker security group drops return traffic on ephemeral ports for the partner's address range, so add an inbound rule for ports 1024 to 65535 from 203.0.113.40 and retry the failing workers."
    ],
    "answer": 2,
    "why": [
      "Wrong: the failures are TCP connection timeouts with no HTTP response, so no 429 is ever sent. The misconception is that a timeout at the connect stage comes from the application's quota.",
      "Wrong: the same gateway serves other destinations successfully, so the default route and the gateway itself are working. The misconception is that a failure to one destination means the route is missing.",
      "Correct: about 55,000 concurrent flows to one partner destination is at the documented per-destination limit for an assigned IPv4 address; the idle churn corroborates that pressure without proving it alone. Adding IPv4 addresses, reusing connections and capping per-destination concurrency address the cause.",
      "Wrong: security groups are stateful, so return traffic for an outbound connection is allowed without an inbound rule, and other destinations work. The misconception is that every connect timeout is an inbound firewall rule."
    ],
    "explanation": "A NAT gateway translates many private source addresses onto one or a few public IPv4 addresses. Each outbound connection needs its own source port on the public address, so simultaneous connections are bounded. The documented ceiling is about 55,000 simultaneous connections per assigned IPv4 address to each unique destination, meaning the destination IP, port and protocol. The limit applies per destination, so 55,000 connections to each of two distinct destinations is not a combined 110,000 breach of one limit. When a destination's capacity is used up, existing connections continue, but new ones to that destination cannot be opened, which shows up as connect timeouts rather than errors from the partner.\n\nThe evidence is consistent with this. The failures go to one destination, while the gateway and route work for other destinations, which rules out routing and a global outage. The principal evidence is the partner-specific concurrency: the gateway peaks at 55,000 connections toward that endpoint. Workers open a new connection per request and never reuse one, so idle sockets accumulate. A rising IdleTimeoutCount corroborates that idle churn, but on its own it is not proof of current allocation pressure.\n\nTo confirm, read the gateway's addresses and state, count established sockets to 203.0.113.40 on a worker and across the fleet, and compare the peak with the per-destination ceiling. Read IdleTimeoutCount over the failure window with CloudWatch as corroboration. The remedies are the documented ones: add secondary IPv4 addresses to the gateway to raise per-destination capacity, spread workers across more NAT gateways in separate subnets or one per Availability Zone, reuse and pool connections to the partner, and cap concurrency per destination so no single endpoint can use the whole pool. Close idle connections earlier in the client, and alert on the gateway's connection metrics.",
    "commands": [
      "aws ec2 describe-nat-gateways --nat-gateway-ids nat-0abc1234 --query 'NatGateways[0].NatGatewayAddresses'",
      "aws cloudwatch get-metric-statistics --namespace AWS/NATGateway --metric-name IdleTimeoutCount --dimensions Name=NatGatewayId,Value=nat-0abc1234 --statistics Sum --period 300 --start-time 2026-11-26T09:00:00Z --end-time 2026-11-26T10:00:00Z",
      "ss -tan state established dst 203.0.113.40 | wc -l",
      "ss -tan state established dst 203.0.113.40 | awk '{print $5}' | sort | uniq -c | head"
    ],
    "tags": ["nat", "snat", "port-exhaustion", "aws-vpc", "connection-pooling"],
    "flow": {
      "title": "Partner-only failures from NAT port pressure",
      "steps": [
        {"t": "Only calls to the partner time out", "d": "Other destinations on the same NAT gateway still succeed.", "k": "check"},
        {"t": "Describe the gateway and its addresses", "d": "Confirm the single Elastic IP and the gateway's state before reading metrics.", "k": "cmd"},
        {"t": "IdleTimeoutCount rises in the window", "d": "IdleTimeoutCount corroborates idle churn; it does not by itself prove allocation pressure.", "k": "check"},
        {"t": "Flows to one destination reach 55,000", "d": "The gateway peaks at 55,000 simultaneous connections to that destination, the documented ceiling.", "k": "bad"},
        {"t": "Count established sockets per worker", "d": "Workers open one connection per request and never reuse them, so idle sockets accumulate.", "k": "cmd"},
        {"t": "Add IPv4 addresses and pool connections", "d": "Per-destination capacity rises with secondary addresses, and reuse lowers the flows to the partner.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "Troubleshoot NAT gateways - Amazon Virtual Private Cloud", "url": "https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateway-troubleshooting.html"}
    ]
  },
  {
    "id": "N26",
    "cat": "network",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "Microbursts drop frames before the kernel sees them",
    "scenario": "A log ingest host with a 10 GbE NIC loses about 0.3 percent of frames during two-second microbursts from a batch shipper, though average utilisation is 25 percent. ethtool -g eth0 reports Current RX ring 512 and Maximum RX ring 4096. ethtool -S eth0 shows the rx_missed_errors counter growing during the bursts, while TCP retransmits stay flat because the shipper sends UDP syslog. The host runs RSS across 4 queues.",
    "question": "Where are the frames being lost, and what is the first safe change?",
    "options": [
      "The NIC receive ring fills during the burst before the CPU drains it, so hardware drops frames; confirm with ethtool -S and ethtool -g, then raise the RX ring toward its maximum and keep RSS spreading flows across queues.",
      "The socket receive buffer is too small, so the kernel drops the UDP datagrams; raise net.core.rmem_max and the application SO_RCVBUF and look for UDP receive errors in nstat, then keep raising the buffer until the counter stays flat during each burst.",
      "The MTU is set too high for the switch, so the NIC silently discards jumbo frames; set the MTU back to 1500 on every interface and confirm with ip link show eth0, and check whether the switch port accepts frames above 1500 bytes since most ingest traffic is small.",
      "The softirq budget is too large, so the CPU spends too long in NAPI polling and starves the application; lower net.core.netdev_budget to 1 so the ring empties faster."
    ],
    "answer": 0,
    "why": [
      "Correct: rx_missed_errors rising while TCP is fine points at the NIC ring overflowing during bursts, before packets reach the socket layer. Checking ethtool -S and -g, then growing the ring toward its maximum with RSS across queues, addresses it.",
      "Wrong: rx_missed_errors is incremented in the driver before packets reach a socket, so socket buffers are not where these frames vanish. The misconception is that every UDP loss is a socket buffer problem.",
      "Wrong: the scenario shows no oversized frames or MTU errors, and the drop pattern follows microbursts, not frame size. The misconception is that every silent NIC drop is a jumbo-frame mismatch.",
      "Wrong: lowering netdev_budget means less work per softirq pass, so the ring drains more slowly during a burst, not faster. The misconception is that tuning poll budgets can absorb a larger burst."
    ],
    "explanation": "A network card receives frames by DMA into a receive ring, a set of descriptors that the driver refills. Each interrupt or NAPI poll takes packets off the ring and hands them to the kernel's network stack. If a microburst delivers frames faster than the poll can empty the ring, the descriptors run out and the NIC drops frames in hardware. These drops never reach the socket layer, so TCP and UDP counters do not show them. The statistics live in the driver.\n\nDiagnosis follows that path. ethtool -g shows the current and maximum ring sizes, so a current value well below the maximum leaves room to grow. ethtool -S dumps driver counters, and the names differ by driver, so look for names containing miss or drop, such as rx_missed_errors on some drivers, rather than trusting one name. ethtool -l shows how many receive queues RSS uses. A rising miss counter with flat TCP retransmits and a bursty pattern matches a ring too small for the peak, or too few queues to share the load.\n\nThe first safe change is to raise the RX ring toward its reported maximum with ethtool -G, which consumes memory, and to confirm that RSS spreads flows across the queues. A larger ring adds buffering, so latency during a burst can rise, and the change should be made and verified one host at a time. Prevention is to alert on NIC miss counters, not only on TCP retransmits, and to size ingest hosts for burst rate rather than average utilisation.",
    "commands": [
      "ethtool -g eth0",
      "ethtool -S eth0 | grep -i miss",
      "ethtool -l eth0",
      "cat /proc/net/softnet_stat",
      "sudo ethtool -G eth0 rx 4096"
    ],
    "tags": ["nic", "ring-buffer", "ethtool", "rss", "microburst"],
    "flow": {
      "title": "Microbursts overflow a NIC receive ring",
      "steps": [
        {"t": "About 0.3 percent of frames vanish in bursts", "d": "Loss appears during two-second bursts while average utilisation stays at 25 percent.", "k": "check"},
        {"t": "ethtool -g shows the RX ring sizes", "d": "Current RX is 512 against a maximum of 4096, so there is headroom to grow.", "k": "cmd"},
        {"t": "ethtool -S shows the miss counter rising", "d": "The driver counts frames it could not place on the ring, before any socket sees them.", "k": "cmd"},
        {"t": "Ring drains slower than the burst arrives", "d": "The current ring of 512 descriptors fills during the burst before polling empties it.", "k": "bad"},
        {"t": "TCP retransmits stay flat", "d": "The shipper uses UDP syslog, so the loss is invisible to TCP counters.", "k": "check"},
        {"t": "Raise the RX ring toward its maximum", "d": "A larger ring absorbs bursts at the cost of memory and some latency.", "k": "cmd"},
        {"t": "Miss counter stops rising during bursts", "d": "The ring absorbs the microbursts and frames are no longer dropped at the NIC.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "ethtool(8) - Linux manual page", "url": "https://man7.org/linux/man-pages/man8/ethtool.8.html"}
    ]
  },
  {
    "id": "N27",
    "cat": "network",
    "difficulty": "hard",
    "company": "Walmart-style",
    "title": "Anycast node withdraws its whole prefix on one fault",
    "scenario": "A DNS anycast address 192.0.2.53 is announced from twelve points of presence, and each node also hosts a metrics endpoint in the same /24. When the metrics endpoint fails on the Frankfurt node, the health script withdraws the whole 192.0.2.0/24 announcement from that node, although its DNS service is still answering. Traffic from central Europe moves to a Paris node about 9 ms farther away, and the flap repeats every 30 seconds because the health check re-announces at once.",
    "question": "What is the correct design fix for this flap, and why?",
    "options": [
      "Raise the BGP hold timer and keep the route announced; the withdrawal is a convergence bug, and a longer timer hides the failure from the routers while the metrics endpoint recovers.",
      "Enable BGP graceful restart with all peers, so the routers keep forwarding to Frankfurt during the withdrawal and the traffic never moves to Paris; no health change is needed.",
      "Lower the DNS TTL of the anycast record to 5 seconds, so resolvers move to Paris faster; anycast failover is handled by DNS caches rather than by routing, and clients will re-query the record every few seconds during an incident.",
      "Scope each withdrawal to the failing service's own prefix rather than the node's whole /24, and add a hold-down before re-announcing so the route does not oscillate."
    ],
    "answer": 3,
    "why": [
      "Wrong: a hold timer governs BGP session liveness, not whether the service behind the prefix is healthy, so keeping a failing service announced sends users to a broken node. The misconception is that BGP flapping is a timer bug.",
      "Wrong: graceful restart preserves forwarding across a control-plane restart; a deliberate withdrawal is not a restart, so it does not stop traffic moving. The misconception is treating a health-driven withdrawal as a session failure.",
      "Wrong: an anycast address is chosen by routing, and resolvers do not pick a POP for a fixed IP by TTL; lowering the TTL changes caching, not which node answers. The misconception is that DNS controls anycast failover.",
      "Correct: RFC 4786 advises tying announcements to service health, and a node carrying several services should not withdraw everything for one failure. A hold-down before re-announcing damps oscillation, so the scope and timing fixes address both symptoms."
    ],
    "explanation": "Anycast gives one address to several nodes, and routing sends each client toward the nearest announcing node. The node's announcement is therefore its only signal to the network: while it advertises the prefix, traffic comes to it, and when it withdraws, traffic moves elsewhere. A health check that withdraws a prefix is a deliberate decision, so the question is what the prefix should represent. RFC 4786 suggests tying route advertisement to service health, and it warns that when one node carries several services, withdrawing the route for one failed service can be wrong.\n\nThe evidence fits that warning. The DNS service on Frankfurt is healthy, yet the metrics endpoint shares its /24, so a fault in one service removes the healthy DNS service from the network. Clients move to Paris about 9 ms farther away, which is a real cost. The 30-second flap comes from a second problem: the health check re-announces immediately after a withdrawal, so advertise and withdraw cycles repeat. RFC 4786 also recommends a minimum delay after withdrawal before re-advertising to avoid this kind of flapping.\n\nTo confirm, inspect the announced route on the node, check the logs for the withdraw and announce cycle, and test DNS against the anycast address from a central European vantage point. The fix has two parts. Give the metrics endpoint its own prefix, or otherwise scope each withdrawal to the failing service, so DNS stays announced while its own health is good. Add a hold-down timer before re-announcing so the route stops oscillating. Verify the change by failing the metrics endpoint in a test window and watching that the DNS prefix stays announced.",
    "commands": [
      "sudo birdc show route 192.0.2.0/24 all",
      "sudo birdc show protocols",
      "dig @192.0.2.53 example.com A +short",
      "journalctl -u bird --since '30 min ago' | tail -n 40"
    ],
    "tags": ["anycast", "bgp", "health-check", "route-withdrawal", "dns"],
    "flow": {
      "title": "Anycast node withdraws its whole prefix on one fault",
      "steps": [
        {"t": "Traffic shifts to a farther POP", "d": "Central European clients move to Paris, about 9 ms farther away.", "k": "check"},
        {"t": "Announcements flap every 30 seconds", "d": "Withdraw and re-announce cycles in the node logs point at the health script.", "k": "check"},
        {"t": "Metrics fault withdraws the whole /24", "d": "The health script ties the entire prefix to one service, so healthy DNS goes too.", "k": "bad"},
        {"t": "Inspect the announced route", "d": "birdc shows whether 192.0.2.0/24 is still exported from the node.", "k": "cmd"},
        {"t": "Scope withdrawal to the failing service", "d": "The DNS prefix stays announced while DNS itself is healthy.", "k": "ok"},
        {"t": "Add a hold-down before re-announcing", "d": "A minimum delay after withdrawal damps oscillation between advertise and withdraw.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "RFC 4786: Operation of Anycast Services | RFC Editor", "url": "https://www.rfc-editor.org/info/rfc4786/"}
    ]
  },
  {
    "id": "N28",
    "cat": "network",
    "difficulty": "hard",
    "company": "General",
    "title": "Handshake median equals three round trips",
    "scenario": "Mobile clients reach a checkout API whose origin is 180 ms away on the round-trip path. A client trace from one device shows a TCP connect of about 180 ms, a TLS 1.3 handshake of about 180 ms with no HelloRetryRequest, and then a separate OCSP validation step of about 180 ms against the CA's responder, which is not overlapped with the handshake. The responder was measured separately at about 170 ms round trip. The client's stated policy validates OCSP status for each new connection before sending the request, the median setup is 540 ms, the p95 is 1.4 s, and openssl s_client -status against the origin returns no OCSP response.",
    "question": "What accounts for the 540 ms median, and what is the best change?",
    "options": [
      "Upgrading the clients from TLS 1.2 to TLS 1.3 removes the 540 ms, because the 1.3 handshake has no certificate exchange and no revocation lookup; roll out the upgrade to every mobile client in the next app release, and measure the median again once the rollout reaches most of the fleet.",
      "The median is three 180 ms steps in the client trace: TCP, the TLS handshake and a separate OCSP validation. Enabling OCSP stapling lets the server send the status inside the handshake, which should remove that step; the p95 tail is a hypothesis to verify.",
      "The 1.4 s p95 shows the origin is CPU-bound on RSA signatures, so move the certificate to an ECDSA key and add origin instances before changing the TLS setup.",
      "Disable TLS session tickets so each connection stores less state on the server, which shortens the handshake; resumption adds lookups that slow the median."
    ],
    "answer": 1,
    "why": [
      "Wrong: TLS 1.3 still sends the server certificate, and the revocation check is a separate client policy, so a version upgrade alone does not remove the 540 ms. The misconception is that the protocol version controls certificate lookups.",
      "Correct: the trace has three steps of about 180 ms, TCP, TLS and OCSP validation, which sum to the 540 ms median, and stapling lets the server deliver the status inside the handshake. Whether the responder explains the p95 is a hypothesis to verify, not shown by this trace.",
      "Wrong: 540 ms equals a count of 180 ms round trips, not a CPU cost, and an RSA signature on the server does not add a network round trip for the client. The misconception is that every slow handshake is a server CPU problem.",
      "Wrong: resumption skips the full handshake for returning clients, so disabling tickets forces the costly path again. The misconception is that less server-side state always means faster connection setup."
    ],
    "explanation": "A new HTTPS connection costs round trips before the first request can be sent. The TCP three-way handshake takes one round trip. A TLS 1.3 full handshake takes one more, because the client sends its key share and the server answers with its certificate and finished message; the trace shows no HelloRetryRequest, so no extra retry round trip is paid. At 180 ms per round trip, those two steps give 360 ms, which is the floor for a new connection on this path.\n\nThe client's stated policy adds a third step. Before it sends the request, it validates the certificate's OCSP status against the CA's responder, and the trace times that step at about 180 ms. The responder was measured separately at about 170 ms round trip, so the step is one responder round trip plus a little processing, and it runs after the handshake rather than alongside it. The three steps of about 180 ms sum to the 540 ms median. The 1.4 s p95 is not explained by this trace: a slow or retrying responder on some connections is a hypothesis to test by timing the OCSP step across the tail, not a proven cause.\n\nThe probes differ in what they measure. curl's time_appconnect is cumulative from the start of the transfer, so for a direct connection the TLS phase is time_appconnect minus time_connect. curl is only a baseline TCP and TLS timing probe: it does not run the mobile client's OCSP validation policy, so it cannot show that step. openssl s_client -status shows whether the origin sends a stapled OCSP response. No staple means the origin is not stapling, but it does not by itself force an online fetch; here the online fetch happens only because this client's stated policy makes it. The fix is to enable OCSP stapling on the origin, so that the signed status arrives inside the handshake, which should remove the validation step for this client. Verify by instrumenting that client's OCSP step before and after the change, confirming the staple with openssl s_client -status, and comparing the median and the p95 of the step.",
    "commands": [
      "ping -c 5 ocsp.example-ca.net",
      "curl -o /dev/null -s -w 'tcp=%{time_connect} tls_done=%{time_appconnect} total=%{time_total}' https://checkout.example.internal/health",
      "openssl s_client -connect checkout.example.internal:443 -status -servername checkout.example.internal </dev/null 2>/dev/null | grep -i 'ocsp response'",
      "sudo tcpdump -ni any -c 50 'tcp port 80 and host 198.51.100.80'"
    ],
    "tags": ["tls", "ocsp", "stapling", "handshake-latency", "round-trip"],
    "flow": {
      "title": "Three round trips before the first request",
      "steps": [
        {"t": "Median handshake is 540 ms, p95 1.4 s", "d": "The median equals three 180 ms steps in the client trace; the p95 is still unexplained.", "k": "check"},
        {"t": "curl baseline splits connect and TLS", "d": "time_appconnect is cumulative, so TLS time is time_appconnect minus time_connect.", "k": "cmd"},
        {"t": "No OCSP staple from the origin", "d": "openssl s_client reports no OCSP response, so the origin is not stapling.", "k": "check"},
        {"t": "Client validates OCSP per new connection", "d": "This client's stated policy adds a separate 180 ms validation step before each request.", "k": "bad"},
        {"t": "Enable OCSP stapling on the origin", "d": "The origin attaches a status response to the handshake; instrument the step before and after.", "k": "cmd"},
        {"t": "Median falls to about 360 ms", "d": "Verify with the instrumented step; the median should fall toward 360 ms, and the p95 is checked separately.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "RFC 8446: The Transport Layer Security (TLS) Protocol Version 1.3 | RFC Editor", "url": "https://www.rfc-editor.org/info/rfc8446/"},
      {"title": "RFC 6066: Transport Layer Security (TLS) Extensions: Extension Definitions | RFC Editor", "url": "https://www.rfc-editor.org/info/rfc6066/"}
    ]
  },
  {
    "id": "N29",
    "cat": "network",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Streams refused after the client multiplexes too much",
    "scenario": "A service mesh client sends API calls through a shared HTTP/2 proxy and runs 400 concurrent requests over one connection to save sockets. The proxy advertises SETTINGS_MAX_CONCURRENT_STREAMS of 100, and its logs show stream errors for the streams above that count while the connection stays up. Every few minutes the proxy sends GOAWAY during a config reload, and the client retries all in-flight requests on new connections, which causes duplicate writes on the order service.",
    "question": "Which explanation and remediation fit this evidence?",
    "options": [
      "Nothing is wrong with the client; the proxy's concurrency limit is too low for a mesh, so raise SETTINGS_MAX_CONCURRENT_STREAMS on the proxy to 1000 across all listeners, and the duplicate writes will be less likely because fewer requests queue behind each connection.",
      "The client opens more concurrent streams than the proxy's limit of 100 on one connection. Cap streams per connection at the advertised value, open extra connections, and on GOAWAY retry only streams above the last-stream-id.",
      "The duplicate writes come from TCP retransmission on the mesh link, so enable tcp_tw_reuse and lower tcp_fin_timeout on the client hosts to stop old segments arriving late, and confirm with netstat -s that retransmissions rise on the mesh link during each reload window.",
      "HPACK header table exhaustion on the proxy is forcing GOAWAY, so raise SETTINGS_HEADER_TABLE_SIZE to 65536 and disable header compression for the order service on every route, since the header table is shared across all streams on the connection."
    ],
    "answer": 1,
    "why": [
      "Wrong: raising the limit only lets more streams run, and it does not stop the client retrying requests the proxy already processed. The misconception is that a bigger limit fixes duplicate writes.",
      "Correct: the client exceeds the advertised 100 concurrent streams, which RFC 9113 treats as a stream error, and GOAWAY's last-stream-id tells the client which requests were processed. Limiting per-connection concurrency and retrying only later streams removes both symptoms.",
      "Wrong: TCP retransmission and TIME_WAIT tuning do not change how HTTP/2 streams are numbered or retried, and the logs show stream errors, not segment loss. The misconception is that any duplicate is a transport problem.",
      "Wrong: HPACK header table size changes header compression, not the number of concurrent streams or GOAWAY behaviour. The misconception is that header tables control connection concurrency."
    ],
    "explanation": "HTTP/2 multiplexes many streams over one TCP connection. Each endpoint advertises SETTINGS_MAX_CONCURRENT_STREAMS, which limits how many streams the peer may open at once. Streams in the open or half-closed states count toward that limit, and reserved streams do not. Opening more streams than the peer allows is a stream error, so the excess requests fail while the connection itself stays up. That matches the logs, which show errors for streams above 100 with the connection still established.\n\nGOAWAY is a separate mechanism. A server sends it to stop accepting new streams on a connection, and its last-stream-id field reports the highest stream that might have been processed. Requests on higher-numbered streams were not processed and are safe to retry on a new connection. A client that retries every in-flight request on GOAWAY ignores this boundary, so requests the proxy already handled are sent again, which explains the duplicate writes on the order service.\n\nTo confirm, check the advertised limit with a client that prints SETTINGS frames, count established connections to the proxy, and look for GOAWAY and stream errors in the proxy logs. The remediation has two parts. The client should cap concurrent streams per connection at the advertised value and open additional connections when it needs more parallelism. On GOAWAY, it should drain the old connection and retry only requests above last-stream-id, and it should treat requests at or below that id as possibly processed. Verify by replaying a reload in staging and counting duplicate writes.",
    "commands": [
      "nghttp -nv https://api.internal.example/healthz",
      "curl -sI --http2 https://api.internal.example/healthz",
      "ss -tn state established '( dport = :443 )' | wc -l",
      "sudo journalctl -u envoy --since '10 min ago' | grep -i goaway"
    ],
    "tags": ["http2", "goaway", "max-concurrent-streams", "proxy", "retries"],
    "flow": {
      "title": "Stream limit and GOAWAY retries on a shared proxy",
      "steps": [
        {"t": "Stream errors above 100 streams", "d": "Requests beyond the proxy limit fail while the connection stays open.", "k": "check"},
        {"t": "nghttp shows the advertised limit", "d": "The proxy advertises a limit of 100 concurrent streams for this connection.", "k": "cmd"},
        {"t": "Client opens 400 streams on one connection", "d": "The client exceeds the advertised limit, which is a stream error for the excess streams.", "k": "bad"},
        {"t": "GOAWAY on reload triggers blanket retry", "d": "The client retries all in-flight requests, including ones the proxy had processed.", "k": "bad"},
        {"t": "Cap streams per connection, open more", "d": "Concurrency per connection stays within the advertised limit, using a connection pool.", "k": "cmd"},
        {"t": "Retry only streams above last-stream-id", "d": "Streams the proxy never processed can be sent again without duplicate writes.", "k": "cmd"},
        {"t": "No stream errors, no duplicate writes", "d": "Reloads drain cleanly and each order is written once.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "RFC 9113: HTTP/2 | RFC Editor", "url": "https://www.rfc-editor.org/info/rfc9113/"}
    ]
  },
  {
    "id": "N30",
    "cat": "network",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "Dual-stack client waits 21 seconds on broken IPv6",
    "scenario": "A batch job fetches files from files.example.internal, which has both AAAA and A records. Its HTTP client tries addresses in order, and the IPv6 address 2001:db8:1::10 is blackholed by a broken route at the data centre edge, so each attempt waits for the 21-second connect timeout. getent ahosts lists the IPv6 address first, and curl -4 completes in 0.08 seconds over IPv4. The job runs 300 fetches per hour, and its runtime has grown by about 21 seconds per file.",
    "question": "Why does each fetch stall, and what is the best fix?",
    "options": [
      "The AAAA record points to a stale address, so the resolver returns it first; delete the AAAA record and wait for the TTL to expire in every cache.",
      "The IPv4 path is slow, so the 0.08 s measurement is misleading; increase the TCP keepalive timers on the job host to keep the IPv6 attempt alive.",
      "The IPv6 default route is missing on the job host, so the kernel returns an error immediately; add a default IPv6 route and the first attempt will fail fast over to IPv4.",
      "The client tries IPv6 first and waits its full connect timeout before trying IPv4, because it does not race the families; fix the route, or race families per RFC 8305 with its 250 ms default attempt delay, and verify with curl -6 and ip -6 route get."
    ],
    "answer": 3,
    "why": [
      "Wrong: AAAA records are valid DNS data, and deleting one to avoid a broken path would break IPv6 for every client. The misconception is that a DNS record must be wrong when a connection fails.",
      "Wrong: the 0.08 s curl result is an IPv4 measurement that proves the IPv4 path is healthy, and no keepalive setting shortens a connect that never completes. The misconception is that TCP keepalive governs the connect phase.",
      "Wrong: a missing IPv6 route usually fails fast with an unreachable error, not a 21-second stall, and the scenario shows a blackholed path. The misconception is that every IPv6 problem is a missing default route.",
      "Correct: a client that does not race families waits the full connect timeout on each blackholed address before trying IPv4. RFC 8305 starts the next family after a fixed Connection Attempt Delay, recommended at 250 ms, so the user-visible delay would be far shorter."
    ],
    "explanation": "Dual-stack hosts publish both AAAA and A records, and a client that connects to whichever address comes first depends on that address working. If the IPv6 path is blackholed, a TCP SYN to the IPv6 address receives no answer, so the connect call sits until the client's connect timeout expires. A client that tries addresses strictly in order then pays the full 21 seconds before it tries IPv4, which matches the growth of about 21 seconds per file.\n\nThe evidence points at the client's connection strategy rather than DNS. getent ahosts shows that the IPv6 address is returned first, which is normal. curl -4 succeeds in 0.08 seconds, so the IPv4 path is healthy and fast. The failing attempt is the IPv6 connect, and the broken element is a route at the data centre edge, which is outside the job's control.\n\nRFC 8305 describes Happy Eyeballs Version 2, which lets a client race the two address families. It starts the next attempt after a Connection Attempt Delay, with 250 ms as the recommended default, so a blackholed family adds roughly that delay rather than its full timeout. To confirm, probe the IPv6 address with curl -6 and ping -6, and check the route with ip -6 route get. The best fix is to repair the edge route, and in the meantime to make the job's client race the families or use a library that does. Verify by timing the same fetch with the blackhole in place and checking that the delay falls to about the attempt delay.",
    "commands": [
      "getent ahosts files.example.internal",
      "curl -6 -sS -o /dev/null --connect-timeout 5 https://files.example.internal/",
      "curl -4 -o /dev/null -s -w 'connect=%{time_connect} total=%{time_total}' https://files.example.internal/",
      "ip -6 route get 2001:db8:1::10",
      "ping -6 -c 3 2001:db8:1::10"
    ],
    "tags": ["ipv6", "happy-eyeballs", "dual-stack", "connect-timeout", "dns"],
    "flow": {
      "title": "Dual-stack client waits on a blackholed IPv6 path",
      "steps": [
        {"t": "Each fetch takes about 21 s longer", "d": "Runtime grew by about 21 seconds per file, which matches one connect timeout.", "k": "check"},
        {"t": "getent lists the IPv6 address first", "d": "The resolver returns AAAA before A, so the client tries IPv6 first.", "k": "cmd"},
        {"t": "curl -4 completes in 0.08 s", "d": "The IPv4 path is healthy and fast, which isolates the problem to IPv6.", "k": "cmd"},
        {"t": "IPv6 SYNs to 2001:db8:1::10 blackholed", "d": "The connect never completes, so the client waits for its full timeout.", "k": "bad"},
        {"t": "Client does not race address families", "d": "The client tries the IPv6 address to completion before attempting IPv4.", "k": "bad"},
        {"t": "Verify the IPv6 path", "d": "Confirm the route and probe the address with curl -6 and ping -6.", "k": "cmd"},
        {"t": "Fix the path, or race per RFC 8305", "d": "Routing is repaired, and a racing client would move to IPv4 after about 250 ms.", "k": "ok"}
      ]
    },
    "sources": [
      {"title": "RFC 8305: Happy Eyeballs Version 2: Better Connectivity Using Concurrency | RFC Editor", "url": "https://www.rfc-editor.org/info/rfc8305/"}
    ]
  }
]);
