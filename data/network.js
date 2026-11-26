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
  }
]);
