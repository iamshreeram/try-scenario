(window.SRE_Q = window.SRE_Q || []).push(...[
  {
    "id": "E01",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Regional failover that still sends users to the dead region",
    "scenario": "At 14:02 the GSLB health check marked the eu-west pool 10.20.4.0/24 unhealthy and moved api.example.com to the us-east VIP 198.51.100.20, with the record TTL set to 600 seconds. Twelve minutes later EU clients still log connection refused to 10.20.4.17, and dig +short api.example.com @8.8.8.8 still returns the EU address from a resolver cache. About 9 percent of EU requests kept failing while the US pool CPU rose from 35 to 88 percent. Some ISP resolvers were clearly holding answers well past the advertised TTL.",
    "question": "What best explains the ten minute tail of failed EU requests after the DNS failover, and what should have been in place beforehand?",
    "options": [
      "DNS changes are applied instantly once the GSLB edits the zone, since authoritative servers push each new answer to every resolver, so the ten minute tail must come from the load balancer health check interval, which should be tuned down to one second in every EU pool. Operators then only need to watch the GSLB dashboard for a green status to confirm that every resolver has picked up the change within seconds.",
      "The ten minute tail is BGP route convergence in the EU region: DNS only returns addresses and cannot steer traffic, so the fix is to announce the US prefixes more aggressively from the edge routers and disable route dampening on every upstream transit link during the next incident.",
      "Failover through DNS is bounded by the record TTL and by resolvers and clients that keep answers beyond their TTL, so the window is set by caching behavior; mitigate with a low TTL set before the incident, health-checked records, anycast or L7 front doors, and pre-warmed capacity in the surviving region. Confirm it by comparing the TTL column of dig +noall +answer api.example.com against the authoritative server with the time since the last change, and by checking every resolver the clients use.",
      "Browsers ignore DNS TTLs entirely and pin the first resolved address for the lifetime of the tab and the process, so the only real remedy is to send Connection: close on every API response, force all clients to restart after each regional failover event, and publish a new hostname for each region."
    ],
    "answer": 2,
    "why": [
      "Wrong: this assumes DNS changes take effect instantly everywhere; in reality resolvers cache answers for the TTL and some hold them longer, and a health check interval does not change resolver caches.",
      "Wrong: this is the BGP-only misconception; the failover here is a DNS answer change, so routing convergence is not the bottleneck and announcing prefixes does not move cached DNS answers.",
      "Correct: the failover window is governed by TTL plus resolver and client caching, so the real controls are a low TTL set before the event, health-checked records, global front doors, and enough pre-warmed capacity in the surviving region to absorb the shifted load.",
      "Wrong: this claims browsers ignore DNS and pin addresses; clients do re-resolve, the real issue is resolver and client caching behavior, and per-region hostnames or forced restarts are not a remedy for stale caches."
    ],
    "explanation": "DNS-based failover is only as fast as the slowest cache in the path. The GSLB changes the authoritative answer immediately, but every recursive resolver, operating system stub resolver, and some application runtimes keep the previous answer until the TTL expires, and some resolvers keep it longer than the TTL they were given. Users behind those caches keep connecting to the dead region, which is exactly the ten minute tail seen in the incident.\n\nTo confirm the mechanism, compare the authoritative answer with what public resolvers return, for example dig +short api.example.com @ns1.example.net versus dig +short api.example.com @8.8.8.8, and check the TTL column with dig api.example.com +noall +answer. If the authoritative server already returns the US VIP while some resolvers still return the EU address, the delay is cache behavior, not the control plane. Client logs with the resolved IP per request help separate ISP caching from application connection pooling.\n\nThe fix during the event is to shift capacity and accept the tail while caches expire, not to tune routing. The prevention is to design the failover before the incident: keep the TTL low enough for the recovery objective and accept the extra query load, use health-checked records or an anycast or L7 front door that does not depend on client re-resolution, and keep the surviving region sized to absorb the failed region's traffic. Game days should measure the real tail end to end.",
    "commands": [
      "dig +noall +answer api.example.com @ns1.example.net",
      "dig +noall +answer api.example.com @8.8.8.8",
      "kubectl -n edge get pods -l app=gslb-healthcheck -o wide"
    ],
    "tags": [
      "dns",
      "failover",
      "ttl",
      "gslb",
      "multi-region"
    ],
    "flow": {
      "title": "EU failover tail: from GSLB flip to cache expiry",
      "steps": [
        {
          "t": "Failed EU requests after GSLB flip",
          "d": "Clients in eu-west still see connection refused about 12 minutes after the health check failed.",
          "k": "check"
        },
        {
          "t": "Authoritative answer already changed",
          "d": "The authoritative server returns the US VIP, so the control plane is correct.",
          "k": "check"
        },
        {
          "t": "Recursive resolvers hold the old answer",
          "d": "Some ISP resolvers keep the EU address beyond the advertised TTL.",
          "k": "bad"
        },
        {
          "t": "Shift capacity and let caches expire",
          "d": "Scale the surviving region and wait out the TTL while monitoring error rate.",
          "k": "cmd"
        },
        {
          "t": "Tail ends, US pool absorbs traffic",
          "d": "Error rate returns to baseline once all caches have expired.",
          "k": "ok"
        },
        {
          "t": "Prevent: low TTL, health-checked records",
          "d": "Pre-set a low TTL and use health-checked or anycast front doors, then rehearse in game days.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E02",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Consumer group scaled to 40 but lag keeps growing",
    "scenario": "The orders-consumer group reads the orders topic, which has 12 partitions and a replication factor of 3. After Friday's deploy scaled the deployment from 12 to 40 replicas, kafka-consumer-groups.sh --describe shows total lag climbing from 2 million to 9 million messages over two hours. Per-pod throughput looks normal in the dashboards and CPU on the 40 pods is under 20 percent. The team is now debating whether the scale-out was the wrong move.",
    "question": "Why did scaling the consumer group from 12 to 40 instances fail to reduce the lag, and what is the correct lever?",
    "options": [
      "Within one consumer group a partition is read by at most one consumer, so only 12 of the 40 instances do work while the other 28 sit idle; the durable fixes are more partitions (planned around key ordering) or faster, batched per-message processing.",
      "The lag is caused by the broker retention policy truncating older segments, so consumers skip messages silently; raising retention.ms on the topic to seven days and increasing the log segment size would let the 40 instances catch up without changing any consumer code or partition layout.",
      "The producers are slowed by a full send buffer on the brokers, so the backlog grows upstream; tuning producer linger.ms and batch.size would reduce the inflow and let the group drain its lag.",
      "Each new consumer triggers a rebalance that pauses all partitions, so the lag grows whenever the group size changes; the fix is to set the session timeout to thirty minutes and pin every instance to a static group member id so rebalances never happen in production again."
    ],
    "answer": 0,
    "why": [
      "Correct: each partition is assigned to at most one consumer in a group, so parallelism is capped by partition count; 12 partitions means 12 active consumers, and the fix is more partitions or faster and batched processing.",
      "Wrong: this assumes retention is deleting messages; the lag is real unread data, and changing retention does not add consumption capacity or fix the idle consumers.",
      "Wrong: this blames the producers; the backlog is growing because the consumer side reads with only 12 active members, so tuning the producer does not drain lag.",
      "Wrong: rebalancing can pause consumption briefly, but the steady climb here comes from idle capacity, and a long session timeout only delays failure detection without adding parallelism."
    ],
    "explanation": "Kafka assigns each partition to exactly one consumer within a consumer group. A topic with 12 partitions can keep at most 12 consumers busy in that group, no matter how many pods run. The other instances join the group, receive no assignment, and show near zero CPU, which is why the dashboards looked healthy while lag grew. Scaling the replica count past the partition count is the classic misconception, and it hides the real limit behind normal-looking per-pod metrics.\n\nTo confirm, describe the group and the topic and compare the number of assigned partitions with the number of running consumers. The command kafka-consumer-groups.sh --bootstrap-server broker:9092 --describe --group orders-consumer shows one row per partition with the consumer ID that owns it, and kafka-topics.sh --describe --topic orders shows the partition count. Empty CONSUMER-ID cells for some partitions, or many consumers with no partition, confirm the cap. Also check for rebalance storms in the consumer logs and whether per-message processing exceeds max.poll.interval.ms, which would evict consumers.\n\nThe fix is to raise the ceiling or raise per-consumer speed. Increasing partitions lets more consumers work, but it changes key-to-partition mapping, so plan for ordering and for consumers that must process a key in order. Batching writes, moving slow calls off the poll loop, or processing with bounded concurrency inside each consumer increases throughput without new partitions. Prevent this by sizing partitions for the peak consumer count with headroom, alerting on lag growth together with idle consumers, and capacity-testing the group before scaling it.",
    "commands": [
      "kafka-consumer-groups.sh --bootstrap-server broker:9092 --describe --group orders-consumer",
      "kafka-topics.sh --bootstrap-server broker:9092 --describe --topic orders",
      "kubectl -n orders get pods -l app=orders-consumer"
    ],
    "tags": [
      "kafka",
      "consumer-group",
      "partitions",
      "lag",
      "parallelism"
    ],
    "flow": {
      "title": "Consumer lag despite 40 instances",
      "steps": [
        {
          "t": "Lag climbs from 2M to 9M messages",
          "d": "Total group lag grows steadily over two hours after the scale-out.",
          "k": "check"
        },
        {
          "t": "Pods look healthy at low CPU",
          "d": "Each of the 40 pods shows normal throughput and under 20 percent CPU.",
          "k": "check"
        },
        {
          "t": "Describe group: 28 consumers unassigned",
          "d": "kafka-consumer-groups.sh shows only 12 partitions have an owning consumer.",
          "k": "cmd"
        },
        {
          "t": "Partitions cap active consumers at 12",
          "d": "Each partition is read by at most one consumer, so extra instances sit idle.",
          "k": "bad"
        },
        {
          "t": "Add partitions or speed up processing",
          "d": "Increase partition count with key-ordering plans, or batch and parallelize per-message work.",
          "k": "cmd"
        },
        {
          "t": "Lag drains with all capacity in use",
          "d": "Consumers now match partitions and lag falls back to baseline.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E03",
    "cat": "scale",
    "difficulty": "hard",
    "company": "General",
    "title": "One node at 95 percent CPU while the ring idles",
    "scenario": "The orders_by_customer table uses customer_id as the partition key, and the 24-node ring normally sits near 20 percent CPU per node. At 10:30 node cass-17 hit 95 percent CPU and p99 read latency jumped from 8 ms to 410 ms, while the other 23 nodes stayed near 20 percent. One enterprise customer accounts for about 40 percent of the 60,000 writes per second. nodetool tablestats orders.orders_by_customer on cass-17 shows table-level counts and latencies that are high but do not say which key is responsible. A bounded sample from nodetool toppartitions orders orders_by_customer 10000 on cass-17 lists one customer_id as the most frequently written partition, and writes grouped by customer_id in the application confirm that customer at about 40 percent of traffic.",
    "question": "What is the most likely root cause of the single hot node, and what change actually removes it?",
    "options": [
      "The ring is undersized for the write rate, so one node carrying the load is a capacity signal; adding eight nodes spreads the token ranges so the hot customer lands on a fresh replica set, and the p99 spike clears once the new nodes finish streaming their share of data. Check nodetool status afterwards to confirm the new nodes show UN and each owns a share of the token ring.",
      "Compaction is falling behind on the busy node, so the number of SSTables grows and each read touches more files; raising concurrent_compactors and moving the node to a larger instance class with more disk throughput will restore p99 without touching the data model at all. The compaction strategy can also be switched to a time window setting, which should keep the hot node SSTables evenly sized.",
      "The instance type is too small for the write rate on that machine, so moving cass-17 to a larger 16 vCPU instance class with more memory will lower CPU per request and bring p99 back under 20 ms, while customer_id stays as the partition key for compatibility with existing queries. Verify with nodetool status that the instance class change applied on every node in the ring.",
      "The partition key customer_id is skewed: one customer produces 40 percent of traffic, so that partition and its replica set take the share no matter how many nodes exist; fix it with a higher-cardinality or salted composite key, a cache in front of the hot reads, or write sharding for that customer."
    ],
    "answer": 3,
    "why": [
      "Wrong: this treats a single hot key as a capacity problem; token ranges are fixed per partition key, so one customer's partition still lands on the same replica set and new nodes do not split it.",
      "Wrong: compaction backlog can add read cost, but the imbalance is one partition receiving 40 percent of writes, and tuning compaction does not reduce the write share of one key.",
      "Wrong: a bigger instance lowers per-node CPU only temporarily; the single partition still concentrates on one replica set, so the hot spot grows with the customer rather than going away.",
      "Correct: a skewed partition key concentrates a fixed share of traffic on one replica set regardless of cluster size, so the key design must change, through salting, a composite key, caching, or sharding the hot customer's writes."
    ],
    "explanation": "A partitioned store places data by hashing the partition key onto a token ring. All rows with the same key land on the same replica set, so the write and read load for that key is served by only those few nodes. When one customer generates 40 percent of the traffic, the replica set for that customer saturates no matter how many other nodes exist, while the rest of the ring idles. The symptom is one hot node with a p99 spike and a flat cluster average.\n\nTo confirm, separate two kinds of evidence. nodetool tablestats for the table reports table-level counters and latencies for the node, which show that the table is busy but cannot attribute that traffic to a key. A bounded nodetool toppartitions sample, for example for 10 seconds (the duration is given in milliseconds), reports the partition keys most active on that node during the sample, so it is evidence of sampled activity rather than a full count. Application metrics grouped by customer_id give the true share of writes per customer. If one key accounts for most of the sampled and application traffic, the cause is key skew, not capacity.\n\nThe fix changes the data model. Use a higher-cardinality key, a composite key that adds a time bucket or a sub-identifier, or a salt that spreads one customer across several partitions with a read fan-out. Put a cache in front of the hottest reads and rate-limit or batch the largest writer. Prevent this by reviewing key cardinality before launch, alerting on per-partition traffic share, and load testing with the top customers' real distribution.",
    "commands": [
      "nodetool tablestats orders.orders_by_customer",
      "nodetool toppartitions orders orders_by_customer 10000",
      "kubectl top pod -n data cass-17 --containers"
    ],
    "tags": [
      "hot-partition",
      "partition-key",
      "skew",
      "cassandra",
      "data-model"
    ],
    "flow": {
      "title": "Hot node: from p99 spike to key redesign",
      "steps": [
        {
          "t": "p99 read latency jumps to 410 ms",
          "d": "Reads for one table regress while the cluster average CPU stays near 20 percent.",
          "k": "check"
        },
        {
          "t": "cass-17 at 95 percent CPU alone",
          "d": "A single node runs hot while 23 peers remain near idle.",
          "k": "check"
        },
        {
          "t": "One customer_id is 40 percent of writes",
          "d": "A bounded toppartitions sample and application metrics grouped by customer_id show one key dominating.",
          "k": "bad"
        },
        {
          "t": "Adding nodes leaves the key on one set",
          "d": "Partition placement is fixed per key, so new capacity does not split the customer.",
          "k": "bad"
        },
        {
          "t": "Salt or composite-key the hot customer",
          "d": "Redesign the key with a bucket suffix and fan out reads across the buckets.",
          "k": "cmd"
        },
        {
          "t": "Load spreads, p99 back under 10 ms",
          "d": "Write share per partition drops and latency returns to baseline.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E04",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Hit rate collapses after a cache cluster upgrade",
    "scenario": "After Tuesday's rollout the cache tier was replaced with a new cluster version and every app pod was restarted against it. The hit rate on the dashboard fell from 95 percent to 20 percent within two minutes, and redis-cli info stats shows keyspace_misses rising by about 40,000 per second. Database p99 latency tripled from 30 ms to 95 ms and the connection pool hit its 200 connection cap. Requests for the same product page kept reaching the database independently of each other.",
    "question": "What is the most likely cause of the hit rate collapse and the database overload, and what rollout approach prevents it?",
    "options": [
      "The new cache version has a memory leak in its eviction path, so the cluster runs out of memory and evicts warm keys early; the fix is to roll back the binary, attach a heap profiler, and set the eviction policy to noeviction so no keys are ever dropped under memory pressure.",
      "The new cluster started empty, so every key misses until it is warmed, and if the key hashing or ring membership changed, keys also map to different nodes; roll out gradually, warm the cache, use consistent hashing, coalesce concurrent misses, and protect the database during warm-up.",
      "The TTL on cached entries was reduced in the same release, so keys expire before they can be reused, which drives the miss rate up; restoring the previous 3600 second TTL across all keyspaces and disabling the new per-key expiry jitter should bring the hit rate back within minutes.",
      "The network between the application tier and the cache is saturated, so GET requests time out and are counted as misses; upgrading the inter-zone links to a higher bandwidth class and enabling TCP keepalive on every client connection would restore the 95 percent hit rate within minutes."
    ],
    "answer": 1,
    "why": [
      "Wrong: a leak would show rising memory and evictions over time, but the collapse happens within two minutes of a restart onto an empty cluster; noeviction also would not raise hits.",
      "Correct: a new empty cluster serves only misses until it is warmed, and any change in hashing or ring membership remaps keys, so the mitigation is a gradual rollout, warming, consistent hashing, request coalescing, and database protection during warm-up.",
      "Wrong: TTL changes affect how long entries live, but the collapse follows an empty-cache restart, and restoring a longer TTL would not refill a cluster that has no keys yet.",
      "Wrong: saturated network links would show timeouts and bandwidth graphs at the ceiling, but the logs show keyspace misses from the server side, so the keys are truly absent rather than unreachable."
    ],
    "explanation": "A cache is only fast when it holds the keys the traffic asks for. When a new cache cluster comes up empty, or when a key hashing or ring change remaps keys to different nodes, almost every request misses and falls through to the database. The database then sees a flood of identical queries for hot items, and because they are not coalesced, the connection pool saturates and latency triples. The hit rate chart drops in minutes, which matches a restart rather than a slow leak.\n\nTo confirm, check the server side counters rather than the client view: redis-cli info stats reports keyspace_hits and keyspace_misses, and a sudden miss spike with a stable request rate points at an empty cache. Compare key counts per node with dbsize on each node, and check whether the ring membership or hashing configuration changed between the old and new clusters. If the miss rate recovers slowly as traffic reads keys, the cause is warm-up, not a leak.\n\nThe fix during the event is to limit database load: enable request coalescing so concurrent misses for one key become one query, shed or queue low priority traffic, and raise the connection cap only if the database has headroom. The prevention is a rollout plan: bring up the new cluster beside the old one, warm it from traffic or a snapshot, shift a percentage of pods gradually, and keep consistent hashing so membership changes move as few keys as possible.",
    "commands": [
      "redis-cli -h cache-7 info stats",
      "redis-cli -h cache-7 dbsize",
      "kubectl -n shop rollout status deployment/product-api"
    ],
    "tags": [
      "cache",
      "cold-start",
      "hit-rate",
      "rollout",
      "consistent-hashing"
    ],
    "flow": {
      "title": "Cache hit rate collapse after upgrade",
      "steps": [
        {
          "t": "Hit rate falls from 95 to 20 percent",
          "d": "The dashboard shows a sudden drop within two minutes of the rollout.",
          "k": "check"
        },
        {
          "t": "keyspace_misses jumps by 40k per second",
          "d": "Server counters confirm that keys are missing rather than unreachable.",
          "k": "check"
        },
        {
          "t": "New cluster starts empty",
          "d": "Every key misses until warmed, and any ring change remaps keys to other nodes.",
          "k": "bad"
        },
        {
          "t": "Database pool saturates at 200 conns",
          "d": "Uncoalesced misses for hot products overload the database and latency triples.",
          "k": "bad"
        },
        {
          "t": "Coalesce misses and shed low priority",
          "d": "Collapse concurrent misses into one query and queue non-critical traffic.",
          "k": "cmd"
        },
        {
          "t": "Warm cluster, shift pods gradually",
          "d": "Warm the new cluster and move traffic in stages until the hit rate is back.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E05",
    "cat": "scale",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "OOMKilled JVM at 1.7 GB heap in a 2 GiB pod",
    "scenario": "The checkout-api pod has a memory limit of 2Gi and its container starts java with the explicit flag -Xmx2g. After a traffic spike at 18:40 the pod was OOMKilled, and kubectl describe pod shows Last State Terminated with Reason OOMKilled and Exit Code 137. Application metrics show heap used peaking at 1.7 GB, and the GC log shows normal young collections with no long pauses. The team suspects a heap leak and is preparing a heap dump.",
    "question": "What best explains the OOM kill at only 1.7 GB of heap use, and what change should be made to the JVM memory settings?",
    "options": [
      "The heap has a leak, since it reads 1.7 GB and climbs with every request, so the fix is a heap dump with jmap, a profiler on the retained set, and a code fix in the cache layer; once the leak is patched the 2 GiB limit is adequate without any JVM flag changes. The heap dump can be taken with jmap -dump:live,format=b,file=heap.hprof <pid> and opened in a profiler, and the leak fix can be validated with a soak test over several days.",
      "The explicit -Xmx2g equals the 2 GiB container limit, so the heap alone can fill the container while metaspace, thread stacks, direct buffers, code cache and GC structures have no headroom; reduce -Xmx to leave measured native headroom, or remove it and size with -XX:MaxRAMPercentage, and enable -XX:NativeMemoryTracking=summary at startup to see the non-heap usage.",
      "Xmx is the total memory the JVM may use, including metaspace and thread stacks, so the 2g value already covers native usage and the OOM comes from the Kubernetes memory limit being set too low; raising the pod limit to 4 GiB while keeping -Xmx2g fixes the kill with no other changes needed. Heap sizing is then just a percentage of the container limit, so there is no separate native budget to plan or measure at all.",
      "Setting the container memory limit equal to the heap size is the root cause, so the right move is to set the pod limit to 2.5 GiB and add -XX:MaxRAMPercentage=80 alongside the explicit -Xmx2g so the JVM automatically picks the larger of the two values at startup and the kill stops. Monitor RSS on the pod with kubectl top pod and verify the container limit is set to the same value in the deployment spec."
    ],
    "answer": 1,
    "why": [
      "Wrong: a leak would show heap growth that does not return after full GC, and the GC log here shows normal collections; the kill is a native memory budget problem, not heap growth.",
      "Correct: the explicit -Xmx equal to the container limit leaves no room for non-heap memory, so the fix is to reduce -Xmx with measured native headroom or remove it for container-aware sizing, and enable NMT at startup to measure the rest.",
      "Wrong: -Xmx limits only the heap; metaspace, stacks, direct buffers and code cache are outside it, so 2g of heap does not cover native usage and raising the limit is a workaround, not a sizing rule.",
      "Wrong: an explicit -Xmx overrides MaxRAMPercentage, so adding the percentage flag while keeping -Xmx2g changes nothing, and the pod limit is still the same budget the heap already fills."
    ],
    "explanation": "The JVM's resident memory is much larger than its heap. Metaspace, thread stacks, direct and NIO buffers, the code cache, and garbage collector bookkeeping all live outside the heap and count against the container limit. When -Xmx is set equal to the container limit, the heap can use the whole budget by itself, and the native parts push the process over the limit even though the heap chart only shows 1.7 GB. The kernel then kills the container with exit code 137, which is what kubectl describe pod reports.\n\nTo confirm, enable Native Memory Tracking at startup with -XX:NativeMemoryTracking=summary, because it cannot be turned on later, then run jcmd <pid> VM.native_memory summary against the running process to see committed memory by category. Compare the total with the container limit. A flat heap with growing thread or direct buffer counts points to the native side. Also check the flags actually in effect with jcmd <pid> VM.flags, since an explicit -Xmx overrides any percentage-based setting.\n\nThe fix is to stop the heap from claiming the whole budget. Either reduce -Xmx so the measured native footprint plus the heap fits with margin, or remove the explicit -Xmx and use -XX:MaxRAMPercentage as a starting point (commonly somewhere in the 60 to 75 range, then validated under load). Prevent this by leaving native headroom in every sizing decision, keeping NMT enabled in staging, and load testing the pod with the real thread count and buffer usage before setting limits.",
    "commands": [
      "jcmd <pid> VM.native_memory summary",
      "jcmd <pid> VM.flags",
      "kubectl describe pod checkout-api-7d9f5 -n shop"
    ],
    "tags": [
      "jvm",
      "oom",
      "containers",
      "native-memory",
      "heap-sizing"
    ],
    "flow": {
      "title": "OOMKilled JVM: heap versus container budget",
      "steps": [
        {
          "t": "Pod OOMKilled, exit code 137",
          "d": "kubectl describe shows the container was killed at the 2Gi memory limit.",
          "k": "check"
        },
        {
          "t": "Heap peaks at 1.7 GB, no leak trend",
          "d": "GC logs show normal collections, so the heap is not what grows.",
          "k": "check"
        },
        {
          "t": "Explicit -Xmx2g equals the limit",
          "d": "The heap may fill the whole budget, leaving nothing for metaspace, stacks and buffers.",
          "k": "bad"
        },
        {
          "t": "Enable NMT and read native usage",
          "d": "Restart with NativeMemoryTracking and read jcmd VM.native_memory for non-heap categories.",
          "k": "cmd"
        },
        {
          "t": "Reduce -Xmx or remove it, use percent",
          "d": "Leave measured headroom, or rely on MaxRAMPercentage after removing the explicit -Xmx.",
          "k": "cmd"
        },
        {
          "t": "Load test: no OOM, stable RSS",
          "d": "The pod stays under its limit at peak traffic with native headroom intact.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E06",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Hundreds of services fail TLS at 03:00",
    "scenario": "At 03:00 UTC the payments, search and profile services started failing TLS handshakes at the same time, with clients logging 'certificate verify failed: certificate has expired' for the internal chain. openssl x509 -in intermediate.pem -noout -enddate on the bundle shows a notAfter date in the past, while the leaf certificates still have about 60 days left. Roughly 380 services share that chain and paging started across all regions at 03:04. Renewal had been a manual ticket that nobody owned after the original engineer left.",
    "question": "What is the root cause pattern behind this outage, and what engineering control prevents a repeat?",
    "options": [
      "Clients retried too rarely after the first handshake failure, so adding exponential backoff with at least five retries and a 30 second connection timeout to every service would absorb the failures, and the intermediate would then be rotated naturally by the CA within a few hours.",
      "The clocks on the affected hosts drifted by more than five minutes after the NTP daemon restarted, so certificates looked not yet valid to some clients; syncing with chronyd and disabling the time jump check in the TLS library solves the problem across the whole fleet immediately.",
      "The external load balancer has a bug where it caches the old chain after any rotation, so the fix is to restart every listener and disable session resumption on all TLS terminators, then wait for the cached chains to age out before the next renewal attempt is made by the team. The vendor ticket can be closed once the proxy has been restarted, because the expired chain is then replaced with the cached good one.",
      "An intermediate CA certificate expired, so every chain that includes it failed verification at the same moment; the durable fix is automated issuance and rotation (ACME or short-lived certificates), expiry alerts at 30, 14 and 7 days that cover intermediates as well as leaf certificates, rotation drills, and staged trust store rollout. Confirm each chain with openssl s_client -connect host:443 -showcerts and check notAfter for every certificate it returns."
    ],
    "answer": 3,
    "why": [
      "Wrong: retries cannot make an expired certificate valid, and the CA does not rotate an intermediate on its own; the failure is a fixed validity date that passed.",
      "Wrong: clock drift can cause validity errors, but the message says the certificate has expired and openssl shows a past notAfter date, which is an expiry problem rather than a clock problem.",
      "Wrong: a load balancer caching chains would not explain a date that is in the past for the certificate itself, and session resumption changes do not revive an expired certificate.",
      "Correct: the intermediate's validity ended, so every chain that includes it failed at once; automated rotation, multi-stage expiry alerts that include intermediates, rotation drills, and staged trust store updates prevent a repeat."
    ],
    "explanation": "Every TLS chain is only valid while each certificate in it is within its validity window. When an intermediate certificate expires, every leaf issued under it becomes unverifiable, even though the leaf certificates themselves still have weeks left. That is why hundreds of unrelated services failed at the same instant: they all shared one chain. The failure is deterministic and time based, so retries, load balancer tuning, or restarts cannot fix it.\n\nTo confirm, read the expiry of every certificate in the served chain, not only the leaf. openssl x509 -in intermediate.pem -noout -enddate shows the intermediate date, and openssl s_client -connect payments.internal:443 -showcerts shows the full chain the server presents. Checking every chain against a certificate inventory finds other intermediates close to expiry. The error text 'certificate has expired' points to the expired element in the chain.\n\nThe immediate fix is to issue and deploy a new intermediate and update the chain bundle everywhere it is served or trusted, which should be rolled out in stages with verification after each stage. The durable fix is to remove the manual dependency: automate issuance with ACME or short-lived certificates, alert at 30, 14 and 7 days on every certificate including intermediates, run rotation drills, and assign an owner to every trust anchor. Track expiry as a service level metric so a missing renewal shows up weeks ahead.",
    "commands": [
      "openssl x509 -in intermediate.pem -noout -enddate -subject",
      "openssl s_client -connect payments.internal:443 -showcerts",
      "kubectl get secret internal-ca-bundle -n platform -o yaml"
    ],
    "tags": [
      "tls",
      "certificates",
      "intermediate-ca",
      "expiry",
      "rotation"
    ],
    "flow": {
      "title": "TLS outage: expired intermediate in the chain",
      "steps": [
        {
          "t": "Handshakes fail across 380 services",
          "d": "Many unrelated services report certificate expired at the same time.",
          "k": "check"
        },
        {
          "t": "Leaf certs valid, chain element expired",
          "d": "Leaf certificates still have 60 days, so the expired element must be higher in the chain.",
          "k": "check"
        },
        {
          "t": "Intermediate notAfter is in the past",
          "d": "openssl shows the shared intermediate passed its validity end at 03:00.",
          "k": "bad"
        },
        {
          "t": "Issue and roll out new intermediate",
          "d": "Publish the renewed chain bundle in stages and verify each stage with s_client.",
          "k": "cmd"
        },
        {
          "t": "Handshakes succeed, services recover",
          "d": "Error rate returns to baseline once every chain serves the new intermediate.",
          "k": "ok"
        },
        {
          "t": "Automate issuance, alert at 30/14/7 days",
          "d": "Remove the manual renewal and alert on expiry for every certificate in every chain.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E07",
    "cat": "scale",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "CoreDNS is down and the registry needs DNS to recover",
    "scenario": "A zonal incident took out the in-cluster CoreDNS pods, and kubectl -n kube-system get pods -l k8s-app=kube-dns shows CrashLoopBackOff on every replica. Image pulls for the recovery job fail with 'lookup registry.internal.example.com: no such host', and the recovery tooling cannot start without that image. The registry hostname is published only in the internal DNS zone that CoreDNS serves. The engineer's VPN also resolves through that same DNS, so remote access to the cluster is failing too.",
    "question": "What is the correct way to break this circular dependency during recovery, and what design change keeps it from recurring?",
    "options": [
      "The dependency that must be repaired is also needed to resolve the registry name, so the cycle cannot be broken from inside the cluster; on each affected node add a temporary hosts mapping that keeps the registry hostname so TLS checks still pass, or preload a verified recovery image out of band, keep DNS and the registry on an independent tier, and rehearse cold start.",
      "The CoreDNS cache TTL is too short, so every lookup goes upstream and times out; raising the cache TTL in the Corefile to one hour and restarting coredns in each zone would let the registry resolve from cache while the control tooling is repaired by the on-call engineer.",
      "The registry is reachable by IP, so the only real problem is the coredns restart loop; running kubectl rollout restart deployment coredns -n kube-system repeatedly and watching the logs until the pods become ready is the quickest way back to normal service for every team.",
      "Scaling the kube-dns deployment to nine replicas with anti-affinity across zones spreads the query load so no single failed pod matters; this keeps resolution working even when the whole DNS service is down during the next event, and the registry is then reachable by name again. The autoscaler for CoreDNS should also be configured with a higher minimum so that a future outage has more pods to fall back to."
    ],
    "answer": 0,
    "why": [
      "Correct: DNS is needed to resolve the registry that holds the images needed to repair DNS, so the loop must be broken on each node with a temporary hostname mapping that keeps TLS verification, or with a verified out-of-band image, and the design fix is an independent tier with cold-start tests.",
      "Wrong: the cache TTL is not the problem; the pods are crash-looping and the registry name is absent from the service's answer path, so a longer cache cannot resolve a name that is not served.",
      "Wrong: repeated restarts treat the symptom and do not change the dependency; the registry hostname is not reachable by name from the broken service, and restarts cannot create a DNS answer that is missing.",
      "Wrong: more replicas help only when some pods are healthy; here every replica is in CrashLoopBackOff and the registry name still depends on the same DNS, so replicas do not break the cycle."
    ],
    "explanation": "A circular dependency occurs when the thing you need in order to repair a system is itself provided by that system. Here CoreDNS must be healthy to resolve the registry name, the registry must be reachable to pull the images that restart CoreDNS, and the VPN that gives the engineer access uses the same DNS. Retrying or scaling the broken component cannot succeed because the recovery path runs through the failure. Pod hostAliases do not help with this: image pulls are performed by the node's container runtime, which uses the node's resolver, so the workaround has to live on the node or be an out-of-band image load.\n\nTo confirm, map what each recovery step depends on. kubectl -n kube-system get pods -l k8s-app=kube-dns shows the broken replicas, and kubectl -n kube-system logs deploy/coredns --previous shows why they fail. On an affected node, getent hosts registry.internal.example.com shows whether the node can resolve the registry name at all, and curl -sv https://registry.internal.example.com/v2/ shows whether the registry answers with a certificate that is valid for that name. Inventory the name-resolution dependencies of the registry, the control tooling and the VPN, and check whether any of them point only at the in-cluster DNS.\n\nThe immediate fix keeps TLS verification intact: on each affected node add a temporary hosts entry that maps the registry hostname to its address, so the name still matches the certificate, pull the verified CoreDNS image, and remove the hosts entry once resolution is back. Loading a pre-verified image from an out-of-band source is the alternative. Pinning the registry by IP and skipping certificate checks is not acceptable. The durable fix is architectural: keep the registry and the bootstrap DNS on an independent tier, give recovery tooling a path that does not depend on in-cluster services, and rehearse cold start of the whole dependency graph regularly so the cycle is found before an outage.",
    "commands": [
      "kubectl -n kube-system logs deploy/coredns --previous",
      "getent hosts registry.internal.example.com",
      "curl -sv https://registry.internal.example.com/v2/"
    ],
    "tags": [
      "circular-dependency",
      "coredns",
      "bootstrap",
      "dns",
      "recovery"
    ],
    "flow": {
      "title": "Circular DNS and registry dependency",
      "steps": [
        {
          "t": "CoreDNS CrashLoopBackOff on all replicas",
          "d": "Every kube-dns pod is failing, so in-cluster name resolution is gone.",
          "k": "check"
        },
        {
          "t": "Registry name needs CoreDNS to resolve",
          "d": "Image pulls fail with no such host because the name lives only in the served zone.",
          "k": "bad"
        },
        {
          "t": "Recovery needs images, images need DNS",
          "d": "The VPN and recovery tooling depend on the same DNS, so the loop has no entry point.",
          "k": "bad"
        },
        {
          "t": "Hosts entry per node, keep registry TLS",
          "d": "Map the registry hostname on each affected node so its certificate still validates, then pull the verified CoreDNS image.",
          "k": "cmd"
        },
        {
          "t": "CoreDNS healthy, registry resolves",
          "d": "Once DNS is restored the temporary hosts entry is removed and normal resolution resumes.",
          "k": "ok"
        },
        {
          "t": "Independent DNS and registry tier",
          "d": "Move bootstrap DNS and the registry off the cluster and rehearse cold-start drills.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E08",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Kernel patch rollout across 10,000 hosts",
    "scenario": "A kernel patch must reach 10,000 hosts that serve three tiers: stateless web, a cache fleet and a sharded user database. The first plan restarts 20 percent of hosts per wave with no pause between waves, which means 2,000 hosts per wave. Replicas for database shard 14 are spread across only two racks, and the cache clients reconnect at once when their peers return, which caused a connection storm during last year's maintenance. The change is scheduled to start at 02:00.",
    "question": "How should the rolling restart be planned to keep the fleet safe during the kernel patch?",
    "options": [
      "Restart all 10,000 hosts overnight in one sweep because the patch needs a reboot and load is lowest then; the job should finish in roughly 40 minutes, and the on-call team only needs to watch the global error rate dashboard during the first hour afterwards. The change board already approved the window, so a single sweep is the simplest plan to audit and to explain afterwards.",
      "Shuffle the host list randomly and restart them one by one at fixed intervals, since random ordering spreads risk evenly across racks and zones without needing topology labels or any per-service knowledge of which replicas share a shard or a cache ring. The rollout tool already holds the host list, so no extra inventory work is needed.",
      "Group waves by failure domain in small batches, gate each wave on health checks and error budget, add jitter and rate limits so caches, databases and discovery are not hit by a synchronized cold start, keep the ability to pause or roll back, and never restart all replicas of one shard together.",
      "Sort hosts alphabetically by hostname and restart 20 percent at a time, because that matches the inventory ordering used by the patch tool and gives each wave a predictable size that auditors can verify against the change record later."
    ],
    "answer": 2,
    "why": [
      "Wrong: restarting everything at once removes all capacity and synchronizes cold starts on caches and databases, which is the storm the plan is meant to avoid.",
      "Wrong: random order ignores failure domains, so it can still take every replica of one shard at once and gives no health gate between waves.",
      "Correct: small failure-domain-aware waves with health and error budget gates, jitter, rate limits, pause and rollback, and shard-aware placement bound the blast radius and avoid synchronized cold starts.",
      "Wrong: a predictable wave size is not a safety property; alphabetical order can put replicas of one shard in the same wave, and 20 percent with no gates ignores the cache reconnection storm."
    ],
    "explanation": "A rolling restart is safe only when the next wave is allowed to start after the previous one proves healthy, and when no single failure domain carries all the replicas of one service. Restarting 20 percent per wave with no gates means that a bad kernel, or a slow recovery on a cache fleet, is replicated across thousands of hosts before anyone looks. Synchronized restarts also make every client reconnect at once, which can overload a database or a service discovery system that was healthy a minute earlier.\n\nTo confirm the plan is safe before it starts, compute the failure domains. Map each host to its rack, zone and shard or ring membership, and check that no shard has all its replicas in one wave. During the rollout, watch per-wave health checks, the error budget burn rate, connection counts to caches and databases, and reconnect rates. A wave that raises error rate or connection churn above the agreed threshold should stop the job automatically.\n\nThe fix for the plan is to set small waves per failure domain, with explicit gates and a pause or rollback command, and to add jitter and a global rate limit so reconnects are spread out. Prevent recurrence by making the host inventory carry topology and shard labels, rehearsing the procedure on a staging fleet, and treating every maintenance change as a staged rollout with a stop condition.",
    "commands": [
      "kubectl get nodes -L topology.kubernetes.io/zone,rack",
      "kubectl get pods -n userdb -l shard=14 -o wide",
      "kubectl get events -A --field-selector reason=NodeNotReady --sort-by=.lastTimestamp"
    ],
    "tags": [
      "rolling-restart",
      "failure-domain",
      "kernel-patch",
      "blast-radius",
      "maintenance"
    ],
    "flow": {
      "title": "Fleet kernel patch: staged waves with gates",
      "steps": [
        {
          "t": "Naive plan: 20 percent per wave, no gates",
          "d": "A 2,000-host wave with no pause can spread a bad kernel fast.",
          "k": "bad"
        },
        {
          "t": "Shard 14 replicas share two racks",
          "d": "A wave can remove every replica of one shard if placement is not checked.",
          "k": "check"
        },
        {
          "t": "Label hosts by zone, rack and shard",
          "d": "Build waves from failure domains so no shard loses all replicas together.",
          "k": "cmd"
        },
        {
          "t": "Jitter and rate-limit cache reconnects",
          "d": "Spread restarts so caches and databases do not see a synchronized cold start.",
          "k": "cmd"
        },
        {
          "t": "Gate each wave on health and budget",
          "d": "Continue only while error rate and burn rate stay within the agreed threshold.",
          "k": "check"
        },
        {
          "t": "Patched fleet, error budget intact",
          "d": "All waves complete with no shard unavailable and the rollback path was never needed.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E09",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Canary shows 2 percent worse p99 and rollout continues",
    "scenario": "A new kernel build reached 500 canary hosts (5 percent) at 09:00. Dashboards show p99 latency at 212 ms on canaries versus 208 ms on the control group, and error rate is flat. The rollout controller is set to advance to 25 percent at 10:00 with no manual gate. Thirty minutes of data from the rest of the fleet already show the same 2 percent gap, and the on-call engineer is asking whether to let the rollout proceed.",
    "question": "What is the correct response to a consistent 2 percent p99 regression on the kernel canary?",
    "options": [
      "The 2 percent p99 gap on 5 percent of hosts is within normal run-to-run noise of the latency benchmark, so the rollout should continue; the team should wait for another day of traffic and only then re-examine the canary with a larger sample before deciding anything at all.",
      "The regression comes from the application code deployed in the same release, not the kernel, so the rollout can continue while the application team profiles its service; the kernel should be blamed only after the application is cleared in a separate deployment that isolates the change. Canary hosts are the first to get the patch, so any change they see is normal early variance that the next stage will average out.",
      "A consistent 2 percent p99 regression on canaries is a signal, not noise: halt the rollout, compare canaries against a control group on the same hardware and workload, bisect kernel and sysctl config, collect perf profiles, and roll back if the regression holds rather than averaging across the fleet. Keep the canary hosts on the new kernel for diagnosis while the control group stays on the previous kernel, and record p99 at the same load for both.",
      "Rollouts should only be paused once the regression exceeds 10 percent, because a 2 percent difference is inside the normal p99 variance of a large fleet, and averaging the canary against all 10,000 hosts gives the statistically correct answer for the release decision."
    ],
    "answer": 2,
    "why": [
      "Wrong: a consistent gap across 500 canaries and then across the early fleet is a repeated signal, and waiting for another day lets the regression reach more hosts instead of testing it.",
      "Wrong: this assumes the application code is the cause without evidence; the rollout here changed only the kernel, and continuing while blaming the app delays the test that would confirm the kernel.",
      "Correct: a consistent regression on a canary is a stop condition; halting, comparing against a control on the same hardware, bisecting kernel and sysctl settings with profiles, and rolling back if confirmed is the disciplined response.",
      "Wrong: a fixed 10 percent threshold hides real regressions, and averaging the canary into the whole fleet dilutes the exact comparison the canary exists to make."
    ],
    "explanation": "A canary exists to detect regressions before they reach the whole fleet. A small but consistent gap on the canary, repeated across the early waves and not explained by traffic mix or hardware, is evidence of a real change. Kernel changes can shift scheduler behavior, memory reclaim, network stack timing or syscall costs, and those effects often show up first in tail latency. Treating the gap as noise, or averaging it into a large population, removes the signal the canary was built to produce.\n\nTo confirm, compare the canary against a control group running the same workload on the same hardware class, over the same time window, and check the difference with enough samples to be statistically meaningful. Collect perf profiles and flamegraphs on one canary and one control, and compare kernel and sysctl settings between them with a diff of sysctl -a output. Bisecting the kernel build or the sysctl changes narrows the cause, and keeping the application version identical rules the app in or out.\n\nThe response is to halt the rollout controller, keep the canary running for diagnosis, and roll back the affected hosts if the regression holds. Prevention means gating every advancement on an automated canary comparison with explicit thresholds, requiring a control group in every canary stage, and keeping kernel changes separate from application releases so that a regression has one clear suspect.",
    "commands": [
      "uname -r",
      "sysctl -a > /tmp/sysctl-canary.txt && diff /tmp/sysctl-control.txt /tmp/sysctl-canary.txt",
      "perf record -F 99 -g -p <pid> -- sleep 30"
    ],
    "tags": [
      "canary",
      "kernel",
      "regression",
      "p99",
      "rollout-gate"
    ],
    "flow": {
      "title": "Canary p99 regression: halt, compare, decide",
      "steps": [
        {
          "t": "Canary p99 212 ms vs control 208 ms",
          "d": "A consistent 2 percent gap on 500 canary hosts with flat error rate.",
          "k": "check"
        },
        {
          "t": "Rollout would advance to 25 percent",
          "d": "No manual gate exists, so the controller keeps expanding the change.",
          "k": "bad"
        },
        {
          "t": "Halt rollout and keep canaries",
          "d": "Pause the controller so the regression stays contained while it is investigated.",
          "k": "cmd"
        },
        {
          "t": "Compare canary vs control, bisect sysctl",
          "d": "Same hardware and workload, diff sysctl settings and collect perf profiles on both.",
          "k": "cmd"
        },
        {
          "t": "Regression confirmed, roll back canaries",
          "d": "The gap holds under controlled comparison, so the affected hosts return to the previous kernel.",
          "k": "ok"
        },
        {
          "t": "Add automated canary gate per stage",
          "d": "Require a control group and explicit thresholds before every advancement.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E10",
    "cat": "scale",
    "difficulty": "hard",
    "company": "General",
    "title": "Column rename breaks old pods during rolling deploy",
    "scenario": "A migration renamed orders.customer_ref to orders.customer_key on a table with 400 million rows, and it ran in the same pipeline stage as the new image. During the rolling deploy of 60 pods over 12 minutes, the pods still on the previous release query customer_ref and return 'column customer_ref does not exist' at about 8 percent of requests. The migration was not reversed, and the error budget burn alert fired within five minutes. The team wants to know how this should have been shipped.",
    "question": "Which migration approach allows the old and new application versions to run together safely during the rollout?",
    "options": [
      "Use expand and contract for the rollout: add the new column, deploy code that dual-writes both columns, drain pods that still write only the old column, backfill and reconcile, switch reads, keep the old column through the rollback window, and drop it in a later release, so every schema version works with both the N and N minus 1 code.",
      "Keep the column rename in one migration but run it inside a maintenance window at 03:00 with the application stopped, so no old and new code runs together; once the migration finishes the rolling deploy can resume with a clean schema and no compatibility shims needed.",
      "Take an exclusive table lock with ALTER TABLE orders RENAME COLUMN customer_ref TO customer_key before the deploy begins, so any connection on the old name fails fast; the new application then reads the renamed column and the rolling deploy completes without any dual-write logic in the code. Afterwards the pipeline can run the application deploy without any compatibility work, since no old pod ever sees the renamed column during the rollout window.",
      "Create a view named customer_ref that selects from the new customer_key column, deploy the application against the view only, and drop the view once every replica has been upgraded; this keeps one physical column and avoids any backfill work on a table of 400 million rows. The view can also be indexed later for reporting, so the old name remains usable indefinitely as a stable public contract."
    ],
    "answer": 0,
    "why": [
      "Correct: expand and contract keeps every schema version compatible with the code running during the rollout: the new column is added first, writers are moved to write both columns, old-only writers are drained before reads switch, and the old column is dropped only after the rollback window.",
      "Wrong: a maintenance window with the application stopped trades the error for downtime, and it still assumes no old and new code overlap, which rolling deploys do not guarantee.",
      "Wrong: an exclusive lock with a rename removes the old name at once, which causes the same failure for every old pod, and it blocks writes on a large table for the whole rename.",
      "Wrong: a view on the old name looks compatible, but writes through the old code path and any table change still need a plan, and the physical rename problem reappears when the view is dropped."
    ],
    "explanation": "During a rolling deploy, old and new application versions serve traffic at the same time. Any schema change that removes or renames something the old version reads will fail for the pods that have not yet been replaced. A rename is the worst case because it is a removal plus an addition in one step. In this incident the schema already has customer_key and no customer_ref, so the old pods fail at once, and new pods that write only customer_key do not satisfy them either. Safe rollout is parallel change: every intermediate schema must work with both the code before and the code after the change.\n\nTo confirm the cause, check the error text and the timing: errors begin when the migration applies and continue only on pods that run the previous image. kubectl rollout status deployment/orders-api -n shop shows which replicas are on each revision, and grepping the logs for the old column name shows which code still reads it. Check the migration history to confirm that the rename and the image update shipped in the same stage without ordering. Then count the rows where the two columns disagree once customer_ref is restored, so the reconciliation scope is known before reads move.\n\nRecovery from the stated state must be write-quiesced, because the old pods resume as soon as customer_ref exists again. Pause the rollout and hold the affected writes, or put the orders endpoints in a queued or read-only mode, before touching the schema. Re-add customer_ref as a nullable column, but first reconcile from the authoritative audit or change log every conflicting write that old-only pods accepted after the column was re-added, replaying those writes into customer_key, because a backfill from customer_key would otherwise overwrite those newer values. Then backfill customer_ref from customer_key in batches, deploy a compatible version that writes both columns, and verify that the two columns are equal for every row. Resume writes only after no old-only or new-only writers remain. An old-only update that arrives during restoration is either blocked by quiescence or preserved in the log and reconciled before writes resume; it is never silently overwritten by either column. A reverse rename or an application rollback is only safe if the code being rolled back still writes the column it reads. The rollout recipe for future changes is: add the new column, deploy dual-writing code, drain pods that write only the old column, backfill and reconcile so that every write made by an old-only pod is present in the new column, switch reads, keep the old column through the rollback window, and contract in a later release. Prevent recurrence by linting migrations for renames and drops, requiring backward-compatible changes in review, and running schema steps as their own pipeline stage before the code that depends on them.",
    "commands": [
      "kubectl rollout status deployment/orders-api -n shop",
      "kubectl logs deploy/orders-api -n shop --since=15m | grep customer_ref | head",
      "psql -d orders -c '\\d orders'",
      "psql -d orders -c 'select count(*) from orders where customer_ref is distinct from customer_key'"
    ],
    "tags": [
      "schema-migration",
      "expand-contract",
      "rolling-deploy",
      "backward-compatibility",
      "database"
    ],
    "flow": {
      "title": "Rename migration breaking N minus 1 pods",
      "steps": [
        {
          "t": "8 percent of requests fail after deploy",
          "d": "Errors say customer_ref does not exist on pods still running the old image.",
          "k": "check"
        },
        {
          "t": "Rename shipped with the image, no overlap",
          "d": "The migration removed customer_ref while N minus 1 pods still read and write it.",
          "k": "bad"
        },
        {
          "t": "Pause rollout and quiesce writers",
          "d": "Stop the rollout and hold affected writes so no old-only or new-only update lands during restoration.",
          "k": "cmd"
        },
        {
          "t": "Reconcile accepted writes from audit log",
          "d": "Replay writes accepted after customer_ref was re-added into customer_key before any backfill runs.",
          "k": "cmd"
        },
        {
          "t": "Restore customer_ref, deploy dual-write code",
          "d": "Backfill customer_ref from customer_key, deploy code that writes both columns, and verify equality.",
          "k": "cmd"
        },
        {
          "t": "Resume writes once old-only writers gone",
          "d": "Writes resume only after no old-only or new-only writers remain and both columns match.",
          "k": "ok"
        },
        {
          "t": "Contract later, after rollback window",
          "d": "Drop customer_ref in a later release once the old code is gone and the rollback window has passed.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E11",
    "cat": "scale",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "Log disk full on three hosts after copytruncate",
    "scenario": "Three log hosts reached 100 percent disk usage at 04:10 and the api service stopped writing access logs. logrotate.d/api uses copytruncate with daily rotation, yet /var/log/api/access.log had grown to 58 GB by the time the job ran, and df -h /var/log shows 0 bytes free. Auditors also found gaps in the copied archives where request lines from a few seconds of traffic never appear. The copies are compressed locally and kept with no retention limit.",
    "question": "What is the best explanation for the lost lines and the unbounded growth, and what logging design fixes both?",
    "options": [
      "Delete the oversized log file with rm and let the application recreate it on the next write, since the app opens a new file handle automatically and the disk space returns at once; schedule a cron job that removes any file over 5 GB every hour on every log host. The copy of the deleted file is still available through the backup job, so no data is ever lost by removing the file.",
      "Move the active log to an archive directory with mv and create an empty file in its place, because the app follows the new inode on every write; gzip compression of the archive afterwards is enough to keep each host under its disk quota for the long term. The archive directory is excluded from the disk alert, so the host reports healthy space while the live file keeps growing.",
      "Compress older logs with gzip -9 in a daily job and keep them locally forever, since compression reduces the footprint by about 90 percent and the copies do not affect the running application; the same job enforces 90 days of retention on each host. The job runs once a day at midnight, so a single compressed copy of each day is enough to protect the disk on every host.",
      "copytruncate copies the live file and then truncates the original, so lines written between the copy and the truncate can be lost or duplicated and the application does not reopen the file; prefer rotating and signaling the app to reopen (postrotate with SIGHUP), or ship logs to stdout or journald, and enforce quotas and retention centrally."
    ],
    "answer": 3,
    "why": [
      "Wrong: deleting the file drops every line in it, and an hourly size-based cron is a blunt workaround that still loses data and does not fix the rotation design.",
      "Wrong: moving the file does not change the descriptor the app holds, so writes keep going to the archive; the host also still grows without retention limits.",
      "Wrong: compression lowers the size but keeps everything forever, and it does nothing about the lines lost during copytruncate or the lack of central quotas.",
      "Correct: copytruncate races with writes so lines can be lost or duplicated, and the app keeps its old descriptor; rotate and signal the app to reopen, or ship logs out, and enforce quotas and retention centrally."
    ],
    "explanation": "copytruncate is a workaround for applications that cannot be told to reopen their log file. It copies the live file and then truncates the original to zero bytes. Any line the application writes between the copy and the truncate exists in neither the archive nor the new file, and in some cases it is written to the copy and still left in the live file, which produces duplicates. The application keeps its file descriptor, so it continues writing at its own offset, and the file can still grow quickly between rotations, which is how one day's rotation can end at 58 GB.\n\nTo confirm, check the rotation configuration with logrotate -d /etc/logrotate.d/api, which prints the planned actions without running them, and look for copytruncate. Compare the archive contents against the application's own request counters for the same window to find the missing lines. Use df -h /var/log for the filesystem and du -sh /var/log/api/* to see which files dominate, and lsof +L1 to find deleted files that still hold space.\n\nThe fix is to rotate by renaming the file and signaling the application to reopen it, for example a postrotate script that sends SIGHUP to the process if it supports that, or to write logs to stdout or journald and let the platform rotate them. Add size and time limits, and ship logs to a central store with retention so no single host can fill its disk. Prevention means reviewing every rotation config for copytruncate and alerting on disk usage well before the filesystem is full.",
    "commands": [
      "logrotate -d /etc/logrotate.d/api",
      "df -h /var/log && du -sh /var/log/api/*",
      "lsof +L1"
    ],
    "tags": [
      "logrotate",
      "copytruncate",
      "log-rotation",
      "disk-full",
      "logging"
    ],
    "flow": {
      "title": "Log disk full: copytruncate race and no retention",
      "steps": [
        {
          "t": "Three hosts at 100 percent disk usage",
          "d": "The api service stops writing logs because /var/log has no free space.",
          "k": "check"
        },
        {
          "t": "access.log at 58 GB under copytruncate",
          "d": "The rotation copies and truncates, so the file can grow between rotations.",
          "k": "check"
        },
        {
          "t": "Lines lost in copy-then-truncate window",
          "d": "Writes that land between copy and truncate are missing from the archive.",
          "k": "bad"
        },
        {
          "t": "Inspect config and find deleted-open files",
          "d": "logrotate -d shows copytruncate and lsof +L1 shows space still held by deleted files.",
          "k": "cmd"
        },
        {
          "t": "Switch to rotate plus reopen signal",
          "d": "Rename the file and send SIGHUP so the application opens a fresh file.",
          "k": "cmd"
        },
        {
          "t": "Disk stable, central retention enforced",
          "d": "Rotation is lossless, sizes are capped, and archives expire on schedule.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E12",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Dashboard shows green while an exporter hangs for 3 hours",
    "scenario": "The payments-exporter sidecar stopped publishing fresh samples at 02:14 after its collector blocked on a stuck database connection. The process stayed Running, and its liveness probe only checked that the HTTP port accepted a TCP connection, so the probe kept passing and the kubelet never restarted the container. Prometheus scrapes of /metrics timed out, and the Grafana panel for payment success rate still showed 99.4 percent because the panel did not flag missing data. The only alert was a threshold rule for success rate below 95 percent, which never evaluated to true because no data arrived. The team learned of the three-hour gap from a customer support ticket at 05:20.",
    "question": "What alerting design would have detected this silent failure of the metrics pipeline itself?",
    "options": [
      "Lower the alert threshold for success rate from 95 percent to 99.5 percent and add a second dashboard panel for exporter health, because the team needs more visibility into why the service looked healthy; the existing rules already fire correctly once the metric moves outside the expected band.",
      "Add absent() or up == 0 style alerts with staleness checks, plus an always-firing dead-man's-switch heartbeat that an external system pages on silence, and blackbox or synthetic probes that exercise the payment path from outside the cluster.",
      "Turn the exporter's log output into alerts by shipping its stderr to the log platform and creating a rule that pages when the words connection refused appear, which catches the failure within a minute even when no metric is produced at all.",
      "Add more Grafana dashboards per service so on-call engineers see every panel at a glance; a flat line on a graph is obvious to a human, so extra alert rules are not needed."
    ],
    "answer": 1,
    "why": [
      "Wrong: a tighter threshold still does nothing when no samples arrive, because a comparison against missing data never evaluates true, so the alert stays silent.",
      "Correct: threshold rules cannot see missing series, so absence and staleness alerts, a dead-man's-switch heartbeat, and external synthetic probes detect a pipeline that has gone quiet.",
      "Wrong: logs can help, but relying on a specific error string misses silent exporter deaths that print nothing, and it still does not check that metrics are being produced.",
      "Wrong: dashboards depend on a human looking at them at 02:00, and a stale panel can look normal, so visibility does not replace an alert that fires on missing data."
    ],
    "explanation": "Restart policy and liveness probes do different jobs. A Deployment container with restartPolicy Always is restarted by the kubelet whenever its process exits, including after an out-of-memory kill. A liveness probe is what restarts a container that is running but unhealthy, and it only detects what the probe actually tests. A probe that checks only that a TCP port accepts connections keeps passing while the collector loop is blocked, so a hung exporter stays in place. Meanwhile the scrapes time out and the series go missing, and a comparison against missing data is never true.\n\nTo confirm, query for the target and the series instead of trusting the panel. up{job=\"payments-exporter\"} == 0 shows a target that fails its scrapes, and absent(up{job=\"payments-exporter\"}) returns a value only when the series is missing entirely. Check the container state with kubectl get pods, and read the probe definition with kubectl describe pod, which shows whether the liveness probe calls /metrics with a timeout or only opens a TCP port. A blackbox probe against the payment path shows whether the business function still works, independent of the exporter.\n\nThe fix is layered. Make the liveness probe exercise the metrics handler with a timeout, so a hung collector causes a restart, and add up == 0 and absence alerts for every critical target so missing data pages someone. Add a dead-man's-switch: an alert that always fires into an external system, which pages when the heartbeat stops. Add synthetic probes for the user-facing payment path. Prevention means reviewing liveness probes for what they actually test, testing alert coverage by blocking an exporter in staging, and treating missing data as an alert condition by default.",
    "commands": [
      "kubectl get pods -n payments -l app=payments-exporter",
      "promtool query instant http://prometheus:9090 'absent(up{job=\"payments-exporter\"})'",
      "curl -s http://prometheus:9090/api/v1/query --data-urlencode 'query=up{job=\"payments-exporter\"}'"
    ],
    "tags": [
      "alerting",
      "absent",
      "dead-man-switch",
      "monitoring",
      "observability"
    ],
    "flow": {
      "title": "Silent exporter failure: alerts never fire",
      "steps": [
        {
          "t": "Payment panel shows 99.4 percent",
          "d": "The panel displays the last value and does not flag missing data, so it looks healthy.",
          "k": "check"
        },
        {
          "t": "Collector blocked, TCP liveness passes",
          "d": "The TCP-only liveness probe still succeeds, so the hung exporter is never restarted.",
          "k": "bad"
        },
        {
          "t": "Scrapes time out, success rule silent",
          "d": "Series go missing, and a threshold comparison against no data is never true, so nothing fires.",
          "k": "bad"
        },
        {
          "t": "Add up==0 and absent() alerts",
          "d": "Page when a critical target fails scrapes or its series is missing entirely.",
          "k": "cmd"
        },
        {
          "t": "Dead-man switch, probe, synthetic check",
          "d": "An external heartbeat pages on silence, a probe tests the payment path, and liveness checks /metrics with a timeout.",
          "k": "cmd"
        },
        {
          "t": "Silence detected within minutes",
          "d": "The pipeline failure pages on-call long before a customer notices.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E13",
    "cat": "scale",
    "difficulty": "hard",
    "company": "General",
    "title": "Object store 503 Slow Down during a batch write burst",
    "scenario": "A nightly batch job in the S3 bucket ingest-bucket ramps its PUT rate from about 2,000 requests per second to 20,000 objects per second within two minutes, all under the prefix ingest/2024/06/. At 01:12 the job logs 'SlowDown: Please reduce your request rate' and 503 responses rise to 18 percent of PUTs. The job's client retries each failed PUT immediately, up to three times, so the retries add to the same burst. Objects are about 4 KB each, and request metrics for the bucket show the PUT rate climbing steeply over the same two minutes.",
    "question": "What is the most likely cause of the 503 Slow Down responses, and what change removes it?",
    "options": [
      "The 503 comes from objects being too small, so the batch job should pack the 20,000 records per second into fewer objects of at least 64 MB each; once object sizes grow past the throttle threshold the 503 responses stop and the job can run at full speed without changing the key layout.",
      "503 SlowDown from S3 means a sudden rise in request rate outpaced the capacity S3 has scaled to for that traffic; fix it with bounded exponential backoff and jitter, a gradual ramp of the request rate, and batching of small objects, keeping the existing key layout.",
      "The bucket is near its storage quota, so writes are rejected with 503 until lifecycle rules delete old objects; the team should add an expiration rule for the batch prefix and retry each failed PUT immediately so the job completes before the quota is cleared by the expiry. The quota is reviewed each quarter with the storage team, so the limit is never a surprise for batch owners.",
      "The 503 comes from the client SDK retry logic, which retries each failed write immediately and so amplifies the request rate; disabling SDK retries entirely and running the job from a single instance will bring the request rate under the limit without changing the key layout or the job design."
    ],
    "answer": 1,
    "why": [
      "Wrong: the 64 MB threshold is invented and SlowDown is not an object-size limit; batching can reduce the request count and so help, but the 503s here come from a sudden rise in request rate, not from small objects.",
      "Correct: S3 scales request handling automatically but not instantly, so a sudden increase can return SlowDown while it scales; bounded backoff with jitter and a gradual ramp of the request rate fix it, and the existing sequential key layout can stay.",
      "Wrong: a full bucket returns a different error, and lifecycle expiry would not free capacity in time for a live batch; the throttle is a rate limit, not a quota.",
      "Wrong: immediate retries do amplify the burst, but disabling retries discards the resilience that lets writes succeed once capacity catches up, and a single writer does not guarantee an appropriate request rate; the remedy is bounded backoff and a gradual ramp-up."
    ],
    "explanation": "Amazon S3 handles request rates per key prefix and scales that capacity automatically as load grows. The scaling is not instantaneous. When the request rate on a prefix rises sharply, for example from 2,000 to 20,000 PUTs per second within two minutes, S3 can answer some requests with 503 SlowDown while it provisions capacity. Sequential timestamp keys do not by themselves mean one fixed partition, so the right model is a sudden increase that outpaces current scaling rather than a permanent hot spot. Immediate retries add requests during that window and make the burst worse.\n\nTo confirm, check that the 503s line up with the ramp in time. Request metrics must already be enabled for the bucket, through a metrics configuration. Run aws s3api list-bucket-metrics-configurations --bucket ingest-bucket to list them, take the Id of a configuration whose filter covers the ingest/2024/06/ prefix or the whole bucket, and substitute it for the <metrics-config-id> placeholder in the CloudWatch command; a configuration filtered to another prefix would hide this batch traffic. The 5xxErrors metric counts all 5xx responses, not only SlowDown, so the client logs that contain the SlowDown message are still needed to attribute the errors. Compare the 503 rate with the PUT request rate over the same minutes, and check the retry count per object in the client logs.\n\nThe fix is to back off, ramp and batch, without changing the key layout. Use bounded exponential backoff with jitter on 503 SlowDown responses, cap the number of retries, increase the write rate in steps while watching the 503 rate, and batch small 4 KB objects where the reader allows it. Changing the key layout is not required to recover from this burst; it is only a later option if measured SlowDown persists after a gradual ramp. Prevention means load testing the batch job's ramp against the bucket, alerting on the 503 rate, and treating SlowDown as a signal to back off rather than to retry at once.",
    "commands": [
      "aws s3api list-bucket-metrics-configurations --bucket ingest-bucket",
      "aws cloudwatch get-metric-statistics --namespace AWS/S3 --metric-name 5xxErrors --dimensions Name=BucketName,Value=ingest-bucket Name=FilterId,Value=<metrics-config-id> --start-time 2024-06-01T01:00:00Z --end-time 2024-06-01T02:00:00Z --period 60 --statistics Sum",
      "grep -c 'SlowDown' /var/log/batch/ingest-*.log"
    ],
    "tags": [
      "object-storage",
      "throttling",
      "503",
      "key-prefix",
      "backoff"
    ],
    "flow": {
      "title": "503 Slow Down: sudden ramp and retry storm",
      "steps": [
        {
          "t": "503 SlowDown on 18 percent of PUTs",
          "d": "The batch job sees throttling responses while the PUT rate is ramping.",
          "k": "check"
        },
        {
          "t": "PUT rate jumps 10x in two minutes",
          "d": "A sudden increase outpaces the capacity S3 has scaled to for this traffic.",
          "k": "bad"
        },
        {
          "t": "Immediate retries add to the burst",
          "d": "Three instant retries per failure add requests during the scaling window.",
          "k": "bad"
        },
        {
          "t": "Confirm 5xx rate and SlowDown in logs",
          "d": "Read the request metrics for 5xx counts and grep client logs to attribute SlowDown errors.",
          "k": "cmd"
        },
        {
          "t": "Backoff with jitter, ramp the rate",
          "d": "Use exponential backoff with jitter, cap retries, and increase throughput in steps.",
          "k": "cmd"
        },
        {
          "t": "SlowDown fades, batch finishes on time",
          "d": "Error rate returns to baseline as capacity catches up, and the job completes on schedule.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E14",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Pending StatefulSet pod that autoscaling never fixes",
    "scenario": "A StatefulSet pod named kafka-2 has been Pending for 40 minutes with the event 'volume node affinity conflict' against its PersistentVolume, which is bound to us-east-1b. Pods that are pending in us-east-1a and us-east-1c scale up normally. The cluster autoscaler status shows 'node group eks-ng-1b has reached maximum size' with no spare node available in 1b. Other zones have spare capacity, and the on-call engineer is considering launching a node by hand.",
    "question": "Why does the cluster autoscaler not resolve this Pending pod, and what is the right fix?",
    "options": [
      "The cluster autoscaler is disabled for the StatefulSet node pool, so no new nodes are ever requested; enabling the autoscaler flag on that pool and raising max nodes to 50 would let the pending pod schedule within a few minutes without any change to storage placement or node group layout.",
      "The persistent volume can be moved to another zone with a snapshot copy, so the fastest fix is to recreate the claim in us-east-1c where capacity exists, which lets the pod schedule immediately, and then re-attach the data after the new claim binds in the other zone.",
      "The pod has a low priority class, so the scheduler does not preempt other workloads to free space in 1b; raising the StatefulSet pod priority to system-cluster-critical will force evictions on existing nodes and the pending pod will start without needing any new capacity in the zone. The on-call team can also restart the StatefulSet controller so the scheduler re-evaluates the volume affinity from scratch.",
      "The zonal volume pins the pod to us-east-1b, and scale-up only helps if a node group that can supply a node in 1b has headroom, so a maxed or missing 1b group blocks it; check the cluster-autoscaler status and events, raise that group's maximum, and use per-AZ node groups with balance-similar-node-groups. Confirm the 1b group's maximum size and current node count with aws autoscaling describe-auto-scaling-groups, and check that the cluster-autoscaler status lists the group as healthy after the change."
    ],
    "answer": 3,
    "why": [
      "Wrong: the autoscaler is clearly active in other zones, so the claim it is disabled is false; raising max nodes for a group that may not be the blocker also misses the zonal pin.",
      "Wrong: moving a zonal volume is not a simple claim recreation, because the data lives in the 1b volume; creating a new claim in another zone loses or duplicates the state.",
      "Wrong: priority only changes ordering among pods that already can run in the zone, and it cannot place a pod whose volume is pinned to 1b onto a node that does not exist there.",
      "Correct: the zonal PV pins the pod to 1b, so only a node group that can supply a 1b node helps; raise or repair that group's capacity, check autoscaler events, and use per-AZ node groups with balanced sizes."
    ],
    "explanation": "A PersistentVolume backed by an EBS-style volume is attached to one availability zone, so the scheduler can only place the pod on a node in that zone. The pod is Pending with a volume node affinity conflict until a node exists in us-east-1b with room for it. The autoscaler adds nodes only through the node groups it manages, so if the 1b group is at its maximum size or has no available instances, scale-up for that pod is blocked even though other zones are healthy.\n\nTo confirm, read the scheduling event and the volume's zone label, then check the autoscaler's status. kubectl describe pod kafka-2 -n streaming shows the affinity event, kubectl get pv for the volume shows the zone label, and the cluster-autoscaler status ConfigMap in kube-system reports per-group health and max sizes. Logs or events that mention the group reaching maximum size confirm the blocker. Check which node groups exist per zone, since a single multi-zone group can hide the problem.\n\nThe fix is to restore capacity in the zone that holds the data: raise the 1b group's maximum or repair its unavailable instances, and do not move the volume by hand. Prevention means using one node group per availability zone with balance-similar-node-groups so capacity stays even, alerting on pending pods with zonal affinity, and designing stateful sets so they can tolerate a zone's capacity being unavailable for a period.",
    "commands": [
      "kubectl describe pod kafka-2 -n streaming",
      "kubectl -n kube-system get configmap cluster-autoscaler-status -o yaml",
      "kubectl get pv --show-labels | grep us-east-1b"
    ],
    "tags": [
      "cluster-autoscaler",
      "statefulset",
      "zonal-volumes",
      "kubernetes",
      "scheduling"
    ],
    "flow": {
      "title": "Pending StatefulSet pod: zonal PV and autoscaler",
      "steps": [
        {
          "t": "kafka-2 Pending for 40 minutes",
          "d": "The pod stays Pending while pods in other zones schedule normally.",
          "k": "check"
        },
        {
          "t": "Volume node affinity pins pod to 1b",
          "d": "The PV is zonal, so only a node in us-east-1b can run this pod.",
          "k": "bad"
        },
        {
          "t": "Node group eks-ng-1b at maximum size",
          "d": "Autoscaler status shows the only group able to supply a 1b node is full.",
          "k": "bad"
        },
        {
          "t": "Raise 1b group capacity, check events",
          "d": "Increase the group maximum or repair its instances, and watch autoscaler events.",
          "k": "cmd"
        },
        {
          "t": "Node joins 1b, pod schedules",
          "d": "A new node in us-east-1b satisfies the volume affinity and kafka-2 starts.",
          "k": "ok"
        },
        {
          "t": "Per-AZ groups with balancing enabled",
          "d": "Use one group per zone so zonal capacity stays even across availability zones.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E15",
    "cat": "scale",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Two database primaries accept writes after a partition",
    "scenario": "A two-node primary and standby database pair lost its heartbeat link for 90 seconds during a switch failure. Both nodes logged 'promoting self to leader' and each accepted client writes for about 70 seconds, so the orders table now holds conflicting rows with the same primary keys. The cluster has no third voting member, and the failover script promotes whichever node answers first. Reconciliation found 1,240 orders with two different totals.",
    "question": "What design property prevents two nodes from both accepting writes as leader during a network partition?",
    "options": [
      "Writes need acknowledgment from a majority quorum of a consensus group such as Raft or Paxos, and a leader acting on an old lease must be stopped by a fencing token, a monotonically increasing epoch that storage verifies so a stale leader's writes are rejected; STONITH or equivalent fencing of the old primary before promotion removes the second writer, and a partitioned minority simply cannot commit.",
      "Larger election timeouts give the leader more time to answer heartbeats across the partition, so the two nodes will not each conclude the other is dead; setting the election timeout to 30 seconds and the heartbeat interval to five seconds removes the risk of concurrent leaders during a switch failure. Election timeouts can be configured per node so that the standby always wins a tie, which keeps one leader in all cases.",
      "Clock skew between the two nodes caused both to believe their leases were valid, so running NTP or chrony with a tighter offset bound and alerting on drift above 10 ms is the complete fix; once clocks agree within that bound, the lease logic is safe without any other change to the design.",
      "Heartbeats are sent over a single network path, so adding a second heartbeat channel over a separate NIC and preferring the heartbeat result over the data path will ensure that only the node with a healthy link keeps the leader role in every partition scenario the cluster can face."
    ],
    "answer": 0,
    "why": [
      "Correct: a majority quorum lets at most one side of a partition commit in a given term, and fencing tokens make storage reject a stale leader's writes; the incident happened because the failover promoted without quorum and without fencing.",
      "Wrong: longer timeouts only delay the decision; a partition can last longer than any timeout, and without quorum or fencing both sides can still act as leader.",
      "Wrong: clock skew can break time-based leases, but the design property that stops split brain is quorum and fencing, not clock agreement, and a perfect clock still allows a stale leader to keep writing without a fencing check.",
      "Wrong: a second heartbeat path reduces false failures but cannot guarantee a single leader; both nodes can still see a healthy path to clients, so only quorum and fencing give the guarantee."
    ],
    "explanation": "Split brain happens when a partition leaves two nodes each able to act as leader. The protection is a rule that a leader must be confirmed by a majority of voters, plus fencing so that a node which has lost its authority cannot write. Quorum trades availability for safety: a side holding a majority of the configured voters can commit, and a side without one cannot commit at all. In this incident the pair had no quorum rule, and the failover script promoted whichever node answered, with no fencing of the old primary, so both sides accepted writes.\n\nCheck three partition shapes to see the property. With two voters both connected, a majority of two is both voters, so commits succeed. Two voters need both to commit, so they tolerate no failure. With two voters partitioned 1-1, each side holds one vote, which is not a majority, so neither side can commit: the system becomes unavailable, not split. With three voters partitioned 2-1, the side with two voters keeps committing and the lone voter cannot. With three voters split into three isolated voters, no side has a majority and nothing commits. Odd membership therefore does not guarantee a reachable majority in every partition, and even membership is not inherently unsafe; what matters is that every commit needs a majority of the configured voters and that stale leaders are fenced.\n\nTo confirm on a consensus coordinator, etcdctl endpoint status --cluster -w table shows the leader and raft term per member, and two members reporting leader in the same term means the quorum rule is broken. For the database pair, review the promotion events in the failover log and compare the epoch or generation numbers written with each committed transaction. The fix is quorum plus fencing: run the consensus group with a majority rule, give storage a fencing epoch that rejects stale leaders, and fence the old primary with STONITH or equivalent before any promotion. Reconcile the 1,240 conflicting orders by hand before reopening writes. Prevention means never promoting without a quorum decision, testing each partition shape in staging, and making the failover script require quorum and fencing rather than promote whichever node answers first. Losing availability in a 1-1 partition is the intended trade.",
    "commands": [
      "etcdctl endpoint status --cluster -w table",
      "psql -h standby-db -c 'select pg_is_in_recovery();'",
      "grep -i 'promot' /var/log/postgresql/failover-*.log"
    ],
    "tags": [
      "split-brain",
      "quorum",
      "fencing",
      "consensus",
      "failover"
    ],
    "flow": {
      "title": "Split brain: from partition to fenced leader",
      "steps": [
        {
          "t": "Heartbeat lost for 90 seconds",
          "d": "A network partition separates primary and standby during a switch failure.",
          "k": "check"
        },
        {
          "t": "Both nodes promote themselves",
          "d": "The failover script promotes whichever node answers, with no majority required.",
          "k": "bad"
        },
        {
          "t": "Conflicting orders, same primary keys",
          "d": "Both leaders accept writes for about 70 seconds, producing 1,240 conflicting orders.",
          "k": "bad"
        },
        {
          "t": "Fence the old primary, reconcile rows",
          "d": "Use STONITH or fencing to stop the stale leader and reconcile the conflicts by hand.",
          "k": "cmd"
        },
        {
          "t": "Add a witness, require quorum",
          "d": "A third voter or witness gives a majority, and promotion needs quorum before writes.",
          "k": "cmd"
        },
        {
          "t": "Single leader per epoch, writes safe",
          "d": "Storage rejects stale epochs, so one leader accepts writes at a time.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E16",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Walmart-style",
    "title": "Peak sale readiness: a load test that hid the cache miss path",
    "scenario": "Ahead of a holiday sale, the catalog team load tested the product-detail service with a synthetic profile of 20,000 requests per second. Throughput stayed flat until the pods reached their CPU limit, and then every endpoint started timing out: product pages, cart reads and the search suggestion box alike. The synthetic profile requested one cached product over and over, so the real cache miss rate was never exercised. On sale day real traffic peaked at 14,000 requests per second, the miss path was far more expensive per request, and a search index refresh batch job was still running on the same nodes.",
    "question": "What preparation best protects the service when peak demand exceeds what it can serve, given that it collapsed rather than degraded?",
    "options": [
      "Raise the pod CPU limits and the replica count until the synthetic test passes at twice the forecast peak, then freeze all deploys for the week so that nothing changes before the sale and the service stays on the tested configuration. Operators can then watch the dashboards for the whole week and roll back quickly if anything looks wrong.",
      "Rate limit every client to a fixed requests per second quota at the public edge so the origin never sees more than its average load, and rely on the autoscaler to add pods when the quota is reached.",
      "Run load tests that use the production request mix, including cache misses, and push past the breaking point. Design load shedding and degraded modes ahead of time so checkout keeps its capacity, and pause non-critical batch work with a kill switch that has been tested.",
      "Replace the product-detail service with a static site generated nightly, since static pages cannot overload, and remove the dynamic features before the sale so there is no runtime failure path left to test. The team would also need to rebuild the search features and the checkout flow to match."
    ],
    "answer": 2,
    "why": [
      "Wrong: adding capacity and freezing changes helps only if the test is realistic; a test that reuses one cached product hides the miss path, and a freeze does not make a service that collapses past capacity safe under load.",
      "Wrong: a fixed edge quota caps average load but does not protect a service from its own overload; autoscaling reacts slowly, and rate limiting alone can leave capacity unused, which is the misconception that a quota equals overload protection.",
      "Correct: the test must match the production mix and be pushed past the breaking point, load shedding and degraded modes must be engineered in advance, and non-critical batch load should be switched off with a control that has been rehearsed.",
      "Wrong: static pages are not a plan for a retail platform with cart and checkout; it removes the functions the event needs and does not address the overload behaviour of the services that remain in the path."
    ],
    "explanation": "A service that collapses at saturation is usually one whose queues grow without bound. Once offered load exceeds capacity, each request waits longer, clients time out and retry, and the server spends its remaining capacity on work whose caller has already given up. Adding pods moves the ceiling only until the next limit. The load test here stopped short of the real ceiling because it reused one cached product, and a request that misses the cache is far more expensive, so the test measured a capacity that production never had.\n\nTo confirm the mechanism, compare the test profile with production before the event: cache hit ratio, payload mix and the share of expensive search calls. Ramp the test past the forecast peak and watch the shape of the curve. Throughput that stays flat while errors rise means shedding is working. Throughput that falls while latency explodes means the service is collapsing. Fast 503 responses show the shedding path, while timeouts after long waits show that queues are the problem. A batch job such as the index refresh competes for the same CPU and database connections, so it moves the collapse point earlier.\n\nThe prevention is layered. Shed low priority work early at the edge and inside the service so checkout keeps its capacity. Define degraded modes ahead of time, such as a cached suggestion list, which requires knowing which payloads can be degraded. Give operators a tested kill switch for non-critical batch load. A change freeze lowers the risk of a bad deploy during the peak, but it does not make an overloaded service safe. Rehearse the whole plan in a game day with the realistic mix.",
    "commands": [
      "kubectl -n catalog top pods -l app=product-detail",
      "kubectl -n catalog get hpa product-detail",
      "kubectl -n catalog get cronjob search-index-refresh"
    ],
    "tags": [
      "load-testing",
      "load-shedding",
      "degradation",
      "peak-events",
      "capacity"
    ],
    "sources": [
      {
        "title": "Google SRE - Cascading Failures: Reducing System Outage",
        "url": "https://sre.google/sre-book/addressing-cascading-failures/"
      }
    ],
    "flow": {
      "title": "Peak sale: from saturation to collapse",
      "steps": [
        {
          "t": "Timeouts on every endpoint at peak",
          "d": "Product, cart and suggest calls all time out once pods reach their CPU limit.",
          "k": "check"
        },
        {
          "t": "Load test used one cached product",
          "d": "The synthetic profile never produced cache misses, so the miss path was untested.",
          "k": "check"
        },
        {
          "t": "Scale-only plan assumed sufficient",
          "d": "Raising limits without shedding lets queues grow, and work for timed-out calls still runs.",
          "k": "bad"
        },
        {
          "t": "Test with production mix past peak",
          "d": "Replay the realistic request mix and ramp beyond the forecast to find the collapse point.",
          "k": "cmd"
        },
        {
          "t": "Shed early, protect checkout",
          "d": "Edge and service shedding reject low priority work first and keep checkout responsive.",
          "k": "ok"
        },
        {
          "t": "Degrade and pause batch load",
          "d": "Suggestions fall back to a cached list and the index refresh is paused by a tested switch.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E17",
    "cat": "scale",
    "difficulty": "hard",
    "company": "General",
    "title": "Synchronized cache expiry turns one miss into a thousand",
    "scenario": "A price cache holds the prices of the top 200 items with a fixed 300 second TTL. A bulk warm-up job wrote the keys for the three most requested items at 08:55:00, so all three expire together at 09:00:00. Within about 200 milliseconds roughly 4,000 requests for those items miss the cache and call the pricing database, which had been running at 30 percent CPU. Connections climb to the pool limit of 200, p99 latency jumps from 40 ms to 6 seconds, and the cache hit ratio drops to 12 percent for about a minute.",
    "question": "What most accurately explains the spike, and which design change addresses its cause?",
    "options": [
      "The pricing database has too few connections, so the fix is to raise the pool to 2,000 and add read replicas, which absorbs the misses without any change to how the cache expires entries or how misses are handled.",
      "Expired keys are removed in a batch that blocks the network, so the fix is to disable eviction entirely and keep every price in process memory with no TTL, so that nothing ever expires and no miss can happen.",
      "Many requests miss at the same instant after synchronized expiry and all go to the origin, so the fix is request coalescing so that only one fetch per key is in flight, plus jittered TTLs so keys written together do not expire together, with stale-while-revalidate for values that can tolerate some staleness.",
      "The warm-up job wrote prices in the wrong currency, so the misses are really bad data; the fix is to validate every cache write and reject any price that does not match the expected format before it is stored."
    ],
    "answer": 2,
    "why": [
      "Wrong: more connections and replicas add capacity but do not stop a synchronized burst of identical misses, so the database still receives thousands of duplicate fetches for the same key at the same moment.",
      "Wrong: caches expire entries one at a time and do not block the network during eviction; removing TTLs stops expiry but also serves prices that never refresh, which is a correctness problem and not a fix for the stampede.",
      "Correct: synchronized expiry creates a thundering herd of misses. Coalescing keeps one pending fetch per key, jitter spreads expiry times, and stale-while-revalidate serves the old value while one background refresh runs.",
      "Wrong: the symptom is a burst of duplicate reads at expiry, not bad data, and validating writes does nothing for misses that all reach the origin at the same moment."
    ],
    "explanation": "A cache protects its origin only while hits dominate. When many keys share one expiry time, the cache works perfectly until that instant and then fails all at once. Here one warm-up job wrote three hot keys at 08:55:00 with a 300 second TTL, so every one of them expires at 09:00:00 (08:55:00 plus 300 seconds). In the next few hundred milliseconds, every request for those items becomes a miss, and each miss starts its own database read. That is roughly 4,000 identical reads where one would have served everyone, which exhausts the pool and makes latency jump even though the database CPU was low.\n\nTo confirm the mechanism, check the expiry times of the hot keys and see whether they cluster. On the cache, a command such as redis-cli TTL on two or three of the hot keys should show remaining times that are nearly equal. Then compare the miss spike with the expiry instant in the logs, and check whether the database query count rose while CPU stayed low. A pool that saturates while the database is idle points to duplicated waiting queries rather than slow queries.\n\nThe fix has three parts. Coalescing lets only one request per key go to the origin while the others wait for that result, which turns the herd into a single read. Jittered TTLs spread expiry across a window so keys written together do not expire together. Stale-while-revalidate, which RFC 5861 defines for HTTP caches, serves the last value during a background refresh when the data can tolerate it. Prevention is to design expiry in from the start, and to load-test the cache with cold and expiring keys rather than only warm ones.",
    "commands": [
      "redis-cli -h price-cache-0 TTL price:item:1001",
      "redis-cli -h price-cache-0 INFO stats",
      "kubectl -n pricing get deploy price-api -o wide"
    ],
    "tags": [
      "caching",
      "stampede",
      "ttl",
      "request-coalescing",
      "thundering-herd"
    ],
    "sources": [
      {
        "title": "Caching challenges and strategies | AWS Builder Center",
        "url": "https://builder.aws.com/content/3K9TeXp6strMiJ4vhakpRD7BQWO/caching-challenges-and-strategies"
      },
      {
        "title": "RFC 5861: HTTP Cache-Control Extensions for Stale Content | RFC Editor",
        "url": "https://www.rfc-editor.org/info/rfc5861/"
      }
    ],
    "flow": {
      "title": "Synchronized expiry at 09:00:00",
      "steps": [
        {
          "t": "p99 jumps from 40 ms to 6 s",
          "d": "Latency and pool saturation rise together at the top of the hour.",
          "k": "check"
        },
        {
          "t": "Hot keys share one expiry",
          "d": "Keys written at 08:55:00 with a 300 second TTL all expire at 09:00:00.",
          "k": "check"
        },
        {
          "t": "About 4,000 duplicate misses",
          "d": "Every request misses at once and each starts its own database read.",
          "k": "bad"
        },
        {
          "t": "Confirm TTL alignment",
          "d": "Read the remaining TTL of several hot keys and compare the expiry instants.",
          "k": "cmd"
        },
        {
          "t": "Coalesce and jitter the TTLs",
          "d": "Allow one fetch per key in flight and spread expiry across a window.",
          "k": "ok"
        },
        {
          "t": "Serve stale while refreshing",
          "d": "Return the last value during one background refresh where staleness is tolerable.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E18",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Last-writer-wins kept the older recovery email in both regions",
    "scenario": "An account service keeps each user profile as one document that is written in two active regions, a US region and an EU region. Each profile carries a numeric version field, and the store resolves concurrent writes with last-writer-wins on the system timestamp. A user changed the recovery email from the EU at 10:00:05 real time. At that moment a background sync in the US also held version 7 of the same profile, read before the edit. The EU edit committed version 8. The sync also wrote version 8, carrying the previous recovery email, at 10:00:00 with a correctly synchronized clock. The EU node's clock was 8 seconds behind, so the EU write carried 09:59:57, and the older sync timestamp won in both regions. Verification emails for the user now go to the old address.",
    "question": "What best explains the wrong recovery email, and what write design stops a stale sync from overwriting a newer edit?",
    "options": [
      "Both writers read version 7 and each produced version 8, so the numeric field could not order the two edits, and the timestamp rule then picked the sync because the EU clock was behind. Route every recovery-email change through one authoritative writer per account, make each update conditional on the expected version, and reconcile a stale sync whose condition fails rather than retrying it blindly.",
      "Replication lag between the regions dropped the EU write, so the US copy is the only one that survived; the fix is to make replication synchronous across the two regions so that no write is ever lost in transit. Clients would then have to wait for both regions on every single account update, and the added round trips would show up as slower saves for every user across the whole platform during peak periods, which the operators would have to absorb with more capacity in both regions.",
      "The background sync job kept a stale copy of the email in its own cache, so the fix is to clear that job cache after each run and have the job reread the profile from the mail service before every write. The job would also log each reread and each write so that the cache behaviour can be audited later, and the extra reads would compete with the normal profile traffic during the busiest hours of the day, which the team would then have to schedule around.",
      "The mail service keeps its own cache of recovery addresses and was not invalidated, so the fix is to purge that cache and restart the verification workers so that they read the current profile."
    ],
    "answer": 0,
    "why": [
      "Correct: both writers started from version 7, so two version 8 writes conflicted, and a timestamp tie-break cannot tell which edit was newer when a clock is skewed. A custom numeric field gives deterministic convergence, not causal ordering, so one writer per account plus an expected-version condition is what stops the stale sync.",
      "Wrong: both writes committed locally and nothing was dropped; the problem is resolving two valid writes, and synchronous cross-region commits would add latency without stopping a stale writer from overwriting a newer version.",
      "Wrong: the sync held a stale copy, but the stored document in both regions holds the older value, so clearing the job cache would not change which write the store kept.",
      "Wrong: both regions store the older value, so purging a mail-service cache would not change the winner; the replicated document itself is wrong, and the rule that picked it is the root cause."
    ],
    "explanation": "An active-active store accepts writes in both regions, so two writers can read the same version and both produce the next one. Here the EU edit and the US sync both started from version 7, and both produced version 8. A version number only orders writes that have seen each other. When two writers generate the same number, the number cannot say which edit is newer. The last-writer-wins rule then falls back to the timestamp, and that timestamp comes from the accepting node's clock. The EU edit at 10:00:05 carried 09:59:57 because its node was 8 seconds behind, so the sync's 10:00:00 won everywhere. Every region converged on the same answer, but it was the wrong one. Deterministic convergence is not causal ordering.\n\nTo confirm, pull the version history for the profile and look for two writes that both carry version 8 and both report a previous version of 7. Compare the write times with the stored timestamps and check the clock offset on the EU node, for example with chronyc tracking. An offset of several seconds is enough to reorder edits made close together. Conflict reports or an audit log of the writes show which user action lost.\n\nThe fix is to remove concurrent authority. Route every recovery-email change through one authoritative writer per account, normally in the account's home region, so all mutations for that account are serialized. Make each update conditional on the expected version: apply it only if the stored version is still 7. In the scenario the EU edit commits version 8, and the stale sync, still expecting version 7, fails its condition. The sync must then reread the current profile and decide whether its change still applies, rather than retrying the same write. Alert on condition failures and on clock offset. Moving sync schedules or flushing caches does not change which write the store keeps.",
    "commands": [
      "chronyc tracking",
      "kubectl -n identity logs deploy/profile-sync --since=1h",
      "kubectl -n identity get deploy profile-sync -o wide"
    ],
    "tags": [
      "multi-region",
      "conflict-resolution",
      "last-writer-wins",
      "clock-skew",
      "active-active"
    ],
    "sources": [
      {
        "title": "Conflict Resolution Types and Resolution Policies - Azure Cosmos DB | Microsoft Learn",
        "url": "https://learn.microsoft.com/en-us/azure/cosmos-db/conflict-resolution-policies"
      }
    ],
    "flow": {
      "title": "Stale sync wins after clock skew",
      "steps": [
        {
          "t": "Old recovery email in both regions",
          "d": "Verification emails go to the previous address in the US and EU alike.",
          "k": "check"
        },
        {
          "t": "Both writers started at version 7",
          "d": "The EU edit and the US sync both read version 7 and each wrote version 8.",
          "k": "check"
        },
        {
          "t": "Timestamp tie-break picks the sync",
          "d": "The EU stamp reads 09:59:57, so the sync's 10:00:00 wins everywhere.",
          "k": "bad"
        },
        {
          "t": "Check clock offset and version history",
          "d": "Read the EU clock offset and look for two writes that both report version 8.",
          "k": "cmd"
        },
        {
          "t": "One home-region writer per account",
          "d": "All recovery-email changes are serialized through a single authoritative writer.",
          "k": "ok"
        },
        {
          "t": "Expected-version writes, reconcile failures",
          "d": "Updates apply only at the expected version; a stale sync fails and is reconciled.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E19",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Clickstream group rebalances every few minutes with healthy heartbeats",
    "scenario": "A clickstream enrichment group reads a topic with 24 partitions across 24 pods, using the classic group protocol with no static membership. Each poll batch calls an enrichment service, and during a slow dependency period a batch takes 6 to 9 minutes. The broker shows the group rebalancing every 5 to 7 minutes, and each rebalance pauses all 24 consumers. Pod heartbeats are healthy and CPU is low. The settings are session.timeout.ms 45000, max.poll.interval.ms 300000 (5 minutes) and max.poll.records 500.",
    "question": "What is the most likely cause of the rebalance storm, and which change fixes it without losing work?",
    "options": [
      "Heartbeats fail because a 45 second session timeout is too short for the network, so raise session.timeout.ms to 30 minutes so that the broker never declares a pod dead, even during real crashes, and a crashed pod's partitions would stay locked for half an hour before anyone is alerted.",
      "Each partition is pinned to a pod by its leader, so 24 partitions with 24 pods leave no slack; halve the partition count and rebalance by hand each night so that every pod has spare capacity, and check the broker logs each morning to confirm the new layout is steady.",
      "Every restart counts as a new member because no group.instance.id is set, so give each pod a static ID, which removes all rebalances including those caused by slow batches, and it also removes the need to monitor consumer health after every deploy in the analytics estate.",
      "Each poll batch runs longer than max.poll.interval.ms, so the consumer is evicted even though its heartbeats are healthy. Lower max.poll.records or move the slow enrichment call off the poll loop, and set max.poll.interval.ms above the real worst case."
    ],
    "answer": 3,
    "why": [
      "Wrong: heartbeats are healthy in the scenario, so the session timeout is not the trigger, and a longer session timeout only delays failure detection for real crashes.",
      "Wrong: partitions are not pinned to pods by leadership, so halving the partition count would reduce parallelism, and a nightly manual rebalance does not address the eviction that is causing the storm.",
      "Wrong: static membership only avoids a rebalance when a member returns with the same ID; it does not stop eviction for exceeding max.poll.interval.ms, so the slow batches would still trigger rebalances.",
      "Correct: the group evicts a consumer that goes longer than max.poll.interval.ms between polls, even with healthy heartbeats. Smaller batches or work moved off the loop, and a limit above the real worst case, fix the cause without losing records."
    ],
    "explanation": "Kafka consumers prove two different things to the group coordinator. Heartbeats prove that the consumer process is alive and connected, and the poll interval proves that the application is still making progress. The consumer is evicted when either check fails. In this incident the heartbeat check passes, because a background thread keeps sending heartbeats. The progress check fails, because a single batch of 500 records can take longer than 5 minutes when each record calls a slow enrichment service. The coordinator removes the member, the group rebalances, all 24 consumers stop, and the cycle repeats when the batch is retried.\n\nTo confirm, look for the poll timeout message in the client logs, for example grep for poll timeout in the consumer output, and check how long one batch takes at the slow period. Describe the group with kafka-consumer-groups.sh --describe --group clickstream-enrich --members to see whether member IDs change during the storm. Correlate the rebalance times with enrichment latency. Healthy heartbeats and low CPU are the signature of this cause, not of a network timeout. This reasoning assumes the classic group protocol, which is the protocol the settings describe.\n\nThe fix keeps work safe while making each poll cycle finish inside the limit. Reduce max.poll.records so each batch takes less time, or move the slow enrichment call to a bounded worker pool that commits offsets only after completion. Set max.poll.interval.ms above the real worst-case batch time with margin. Do not raise the session timeout to hide the problem, because that delays detection of real crashes. Alert on rebalance count and on batch duration to catch the next slow dependency before it causes a storm.",
    "commands": [
      "kafka-consumer-groups.sh --bootstrap-server broker:9092 --describe --group clickstream-enrich --members",
      "kubectl -n analytics logs deploy/clickstream-enrich --since=30m",
      "kubectl -n analytics get deploy clickstream-enrich -o wide"
    ],
    "tags": [
      "kafka",
      "rebalance",
      "max-poll-interval",
      "consumer-group",
      "session-timeout"
    ],
    "sources": [
      {
        "title": "Consumer and Share Consumer Configs | Apache Kafka",
        "url": "https://kafka.apache.org/44/configuration/consumer-configs/"
      }
    ],
    "flow": {
      "title": "Rebalance storm from a slow poll loop",
      "steps": [
        {
          "t": "Group rebalances every 5 to 7 min",
          "d": "Each rebalance pauses all 24 consumers and then the cycle repeats.",
          "k": "check"
        },
        {
          "t": "Heartbeats healthy, CPU low",
          "d": "Background heartbeats pass, so the session timeout is not the trigger.",
          "k": "check"
        },
        {
          "t": "Batch exceeds the 5 minute limit",
          "d": "A batch of 500 records takes 6 to 9 minutes, so the poll interval is exceeded.",
          "k": "bad"
        },
        {
          "t": "Grep client logs for poll timeout",
          "d": "Confirm the eviction message and match it with batch duration.",
          "k": "cmd"
        },
        {
          "t": "Smaller batches or work off loop",
          "d": "Lower max.poll.records or move slow enrichment to a bounded worker pool.",
          "k": "ok"
        },
        {
          "t": "Set poll interval above worst case",
          "d": "Raise max.poll.interval.ms with margin, and alert on rebalance count.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E20",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Walmart-style",
    "title": "Per-pod rate limits multiply into a 4,000 requests per second ceiling",
    "scenario": "A public search API allows 100 requests per second per API key. The gateway fleet autoscales between 20 and 60 pods, and the requirement is that any one key can use its full 100 requests per second however its traffic is spread across the pods. Each pod keeps a local token bucket per key sized at 100 requests per second. During a flash sale the fleet had 40 pods, and the load balancer spread one partner's traffic across all of them, so the partner reached 3,600 requests per second, far above its contract. The gateway logs show almost no 429 responses, and the origin search cluster is saturated.",
    "question": "With the fleet scaling dynamically and every key entitled to its full quota however its traffic is spread, which design enforces the per-key limit, and what should happen when the limiter's store fails?",
    "options": [
      "Raise the per-pod limit to 2,500 requests per second and disable the limiter during the sale, so that legitimate partners never see a 429 and the pods absorb the extra load without any shared state. Operators would also tell the partner that the limit no longer applies during the sale, which the partner would read as permission to send as much traffic as its own clients generate, and the pods would be scaled to match that demand.",
      "Move each API key's token bucket into a shared central store so all pods drain one counter, and return 429 deliberately when it is empty. If the store is unavailable, fail open for contractual quota enforcement only while an independent health-based load shedder or a bounded emergency local limiter keeps admitted origin work capped, with alerts and a kill switch.",
      "Keep the local buckets but divide the limit by the number of pods at startup, since 100 divided by 40 is 2.5 requests per second per pod, so the sum stays at 100 per second. This is correct as long as traffic is spread evenly and pods never scale in or out.",
      "Count requests in the access logs after the fact and bill the partner for any overage, which keeps the gateways stateless and avoids putting a runtime limit in the request path."
    ],
    "answer": 1,
    "why": [
      "Wrong: raising the per-pod limit makes the ceiling worse at 40 pods, and disabling the limiter removes protection for every other client during the sale.",
      "Correct: one shared bucket per key lets any key use its full quota wherever its traffic lands, and it keeps working as the fleet scales. Failing open is a deliberate, service-specific choice here, and it is acceptable only because a separate shedder or bounded local limiter still caps origin work during a store outage.",
      "Wrong: a static split of 40 pods by 2.5 requests per second each keeps the aggregate at 100 requests per second, but it wastes capacity under uneven traffic, since a key concentrated on a few pods is capped near 2.5 per pod, and it becomes wrong as soon as the autoscaler changes fleet membership without redistributing the startup-only allocation.",
      "Wrong: billing after the fact does not limit the request rate, and the requirement is to protect the search cluster during the sale, which only a limiter in the request path can do."
    ],
    "explanation": "A rate limit is a shared budget. A token bucket holds up to a fixed number of tokens, refills at a steady rate, and rejects a request when no token is available. If each of 40 pods keeps its own bucket at 100 requests per second, the client's effective limit becomes up to 40 times 100, which is 4,000 requests per second when the load balancer spreads the client across every pod. The observed 3,600 requests per second fits that ceiling, and the near-absence of 429 responses shows that no single pod ever saw its own bucket empty.\n\nThe obvious patch is a static split of 100 across 40 pods, or 2.5 requests per second each. It keeps the aggregate at 100, but it fails the stated requirement. A key concentrated on a few pods is capped near 2.5 per pod, so it cannot use its full quota, and the split is fixed at startup. When the autoscaler changes fleet membership, the allocation stays wrong until something redistributes it, and nothing does. A dynamic fleet needs one counter per key, not a division of the limit.\n\nTo confirm, count the pods that carry the key's traffic, for example with kubectl get pods -l app=gateway, and compare the observed rate with pods multiplied by the per-pod limit. Check 429 rates per pod and per key. The design answer is one counter per key shared by all pods, usually a token bucket in a fast central store such as Redis, which costs an extra network hop and a dependency. When that store fails, fail open or fail closed is a service-specific availability and safety decision, not a default. Here, failing open is acceptable only for contractual quota enforcement, and only while an independent health-based load shedder or a bounded emergency local limiter keeps admitted origin work within capacity. Otherwise the service should fail closed or shed. Alert on store errors and keep a kill switch, because a fail-open limiter stops limiting.",
    "commands": [
      "kubectl -n search get pods -l app=gateway -o wide",
      "curl -s -o /dev/null -w '%{http_code}' -H 'X-Api-Key: partner-7' 'https://api.example.com/v1/search?q=test'",
      "redis-cli -h ratelimit-redis INFO stats"
    ],
    "tags": [
      "rate-limiting",
      "token-bucket",
      "fail-open",
      "distributed-counters",
      "api-gateway"
    ],
    "sources": [
      {
        "title": "Scaling your API with rate limiters",
        "url": "https://stripe.com/blog/rate-limiters"
      }
    ],
    "flow": {
      "title": "Per-pod buckets multiply the limit",
      "steps": [
        {
          "t": "Partner at 3,600 requests per second",
          "d": "Traffic is far above the 100 per second contract during the flash sale.",
          "k": "check"
        },
        {
          "t": "Almost no 429 responses",
          "d": "No single pod sees its own bucket empty, so the limit never fires.",
          "k": "check"
        },
        {
          "t": "40 pods times 100 per second",
          "d": "Spread evenly, the client can reach up to 4,000 requests per second.",
          "k": "bad"
        },
        {
          "t": "Count pods and test a known key",
          "d": "List the gateway pods and check the status code for a test key.",
          "k": "cmd"
        },
        {
          "t": "Central bucket per key",
          "d": "All pods drain one shared counter, so any key gets its quota across the fleet.",
          "k": "ok"
        },
        {
          "t": "Bounded fail-open with origin cap",
          "d": "Fail open for quota only while a shedder or local limiter caps origin work.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E21",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Stale leader writes after a long garbage collection pause",
    "scenario": "A firmware batch scheduler elects one leader through a lock service that grants a 30 second lease. The leader checks that it still holds the lease and then starts writing a rollout manifest to a storage service. A 45 second stop-the-world garbage collection pause freezes the whole process after that check. The lease expires during the pause, a second scheduler instance takes the lock and writes a new manifest for the same shards. When the first process wakes up, it finishes its older write, and the storage service ends up holding the stale manifest for two shards.",
    "question": "Which change stops the stale leader's late write from corrupting the manifest, and why is renewing the lease not enough?",
    "options": [
      "Shorten the lease to 2 seconds so that no garbage collection pause can outlast it, and add a retry loop that rechecks the lock before every write, so a stale leader always notices it has lost the lock first. The retry loop would also back off and log each failed check so that operators can see the churn.",
      "Issue each acquisition a token from a durable, linearizable counter that never resets, even if the lock object is recreated, and have the storage service compare the token atomically at each write, rejecting any write whose token is older than the highest it has accepted.",
      "Set a 10 minute lease so the leader is never evicted during a pause, and replace the lock service with a shared file that every scheduler reads, since a file has no lease to expire. Every scheduler would then read the same file on each cycle, which adds a shared bottleneck and no ordering.",
      "Send lease heartbeats every second from a separate thread, since a healthy heartbeat keeps the lock held and the leader will know it is safe to write. Operators would see steady heartbeat traffic in the logs and assume the lock was healthy during the whole incident, even while the process was frozen."
    ],
    "answer": 1,
    "why": [
      "Wrong: a short lease still expires during any pause longer than itself, and rechecking the lock before the write does not help, because the pause can fall between the check and the write.",
      "Correct: a token that never goes backwards, compared atomically at the protected storage, lets the store refuse the stale holder even though the stale holder does not know it lost the lock. A lease alone cannot tell a stale holder from a current one.",
      "Wrong: a longer lease only delays the problem, and a shared file gives no fencing, so an old leader that wakes up can still write after a longer pause.",
      "Wrong: a stop-the-world pause stops every thread, including the heartbeat thread, and a heartbeat tells the lock service about the client, not whether the storage service will accept a late write."
    ],
    "explanation": "A lease is a promise that expires, which lets a crashed client release a lock without help. The difficulty is that a client can pause while it still believes it holds the lease. A long garbage collection pause is enough. From the scheduler's view nothing happened, but in real time the lease ran out and a second leader was elected. Both processes now believe they are the leader, and both can write. Renewing the lease does not help, because the paused process cannot renew while it is frozen and cannot know that it has been frozen.\n\nFencing fixes this at the protected resource. Every acquisition returns a token from a durable, linearizable sequence, and the number must never go backwards, even when the lock object is deleted and recreated. Every write carries its token, and the storage service compares it atomically with the highest token it has accepted, rejecting any smaller one. For example, the old holder holds token 100 and pauses. The lock is then deleted and recreated, and the next acquisition must get a token above 100, such as 101. When the old holder wakes and writes with token 100, storage has already accepted 101, so the write is rejected.\n\nTo confirm, correlate the GC pauses with the lease holder history, for example with jstat -gcutil on the scheduler process during the incident, and check the storage service for two writers with overlapping time ranges. The Kubernetes Lease object in the commands is useful for diagnosis: it records a holder and a leaseTransitions counter. Do not treat leaseTransitions as a fencing guarantee. It is maintained by the client or a controller rather than by the protected storage, it is not a durable monotonic sequence across Lease deletion and recreation, and arbitrary clients can write it. Pair the fix with GC tuning, pause alerts and lease durations that fit the pause budget, but rely on the storage-side token check for correctness.",
    "commands": [
      "jstat -gcutil <scheduler-pid> 1000 10",
      "kubectl -n firmware get lease scheduler-leader -o yaml",
      "kubectl -n firmware logs statefulset/scheduler --since=1h"
    ],
    "tags": [
      "leases",
      "fencing-token",
      "gc-pause",
      "distributed-locks",
      "split-brain"
    ],
    "sources": [
      {
        "title": "How to do distributed locking \u2014 Martin Kleppmann's blog",
        "url": "https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html"
      }
    ],
    "flow": {
      "title": "Lease expiry during a GC pause",
      "steps": [
        {
          "t": "Leader checks lease, then pauses",
          "d": "A 45 second stop-the-world pause freezes the process after the lease check.",
          "k": "check"
        },
        {
          "t": "Lease expires, second leader elected",
          "d": "The 30 second lease runs out and another instance takes the lock.",
          "k": "check"
        },
        {
          "t": "Old leader wakes and writes",
          "d": "The stale write lands, and storage holds an old manifest for two shards.",
          "k": "bad"
        },
        {
          "t": "Correlate pauses with holder history",
          "d": "Match GC pauses, lease holders and writes; leaseTransitions is diagnostic only.",
          "k": "cmd"
        },
        {
          "t": "Durable token per acquisition",
          "d": "Each new holder gets a token above every earlier one, even after lock recreation.",
          "k": "ok"
        },
        {
          "t": "Storage compares token atomically",
          "d": "Writes below the highest accepted token are refused, so the late write fails.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E22",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Backfill with 64 workers slows the checkout path",
    "scenario": "A data team starts a backfill that recomputes 18 months of mailbox quota history by reading the primary orders database with 64 parallel workers, each fetching 5,000 row pages. The job starts at 13:00 and the primary's CPU rises from 40 to 95 percent. Checkout queries begin to time out, and the on-call team sees connection pool waits. The data team asks whether the backfill can simply run with 64 workers all night to finish by morning.",
    "question": "What is the best way to run this backfill so that checkout is protected and the job still completes?",
    "options": [
      "Stop the checkout service during the backfill so the database has full capacity, then restart checkout once the job reports that it is done, to avoid any competition for connections.",
      "Run the 64 workers unchanged on the primary during the day, since checkout is a light query and the database will rebalance its load by itself once the backfill has finished.",
      "Increase the database connection pool to 500 and set the statement timeout to zero, so the backfill never fails midway and checkout queries wait their turn in the queue.",
      "Point the backfill at a read replica, cap concurrency and rows per second with a throttle, pause automatically when the replica's replay position falls behind the primary's captured WAL position by more than a set number of bytes or when primary CPU crosses a threshold, and run in the off-peak window at lower priority than checkout."
    ],
    "answer": 3,
    "why": [
      "Wrong: stopping checkout to free the database sacrifices the business function to protect a batch job, which is the wrong priority. The fix is to shape the batch load, not the revenue path.",
      "Wrong: a database does not rebalance load on its own, and 64 parallel scans on the primary are the cause of the CPU jump. The misconception is that a light query stays light under contention.",
      "Wrong: a bigger pool lets more queries run in parallel and overloads the primary further, and a zero statement timeout removes the safety net that stops runaway queries.",
      "Correct: a replica moves the read load off the primary, a throttle caps the rate, and a pause keyed to a byte-based replay position, not to idle time, protects the serving path. Off-peak timing and lower priority stop the backfill from crowding checkout."
    ],
    "explanation": "A backfill is a load problem of its own. Sixty-four workers each reading 5,000 row pages keep the database busy with long scans, which compete for CPU, buffers and connections with the short queries that checkout needs. Checkout is latency sensitive, so it times out as soon as its queries wait behind the scans. The primary serves the live path, so it is the wrong place for this work. A bigger pool or no timeout only lets more of the same work run at once.\n\nTo confirm, check the primary's connection states during the backfill, for example with select state, count(*) from pg_stat_activity group by state, and watch the CPU track the number of backfill workers. For replication progress, compare positions rather than times. Capture the primary's current WAL position with pg_current_wal_lsn(), read pg_last_wal_replay_lsn() on the replica, and take pg_wal_lsn_diff of the two to get the bytes behind. The older indicator, now() minus pg_last_xact_replay_timestamp(), is only an activity-dependent indicator. It grows on an idle standby that is fully caught up and depends on clocks agreeing across hosts, so it must not be the pause trigger. The replay_lag column in pg_stat_replication is measured from acknowledgments and is not a catch-up-time estimate. A heartbeat row committed periodically on the primary and read on the replica gives a time-based threshold when one is needed.\n\nThe safe design sets clear limits. Read from a replica so the primary keeps its capacity for checkout. Cap concurrency and rows per second. Pause when the byte-based replay gap exceeds a set threshold or when primary CPU crosses a threshold, and resume automatically when both recover, so an idle, fully caught-up replica never triggers a pause. Schedule the job off-peak at lower priority than the serving path, and accept a slower run that still finishes by an agreed date. Scheduling is the right lever here, not more load.",
    "commands": [
      "psql -h orders-primary -c 'select pg_current_wal_lsn();'",
      "psql -h orders-replica -c 'select pg_last_wal_replay_lsn();'",
      "psql -h orders-primary -c 'select state, count(*) from pg_stat_activity group by state;'"
    ],
    "tags": [
      "backfill",
      "throttling",
      "read-replica",
      "load-shedding",
      "batch-priority"
    ],
    "sources": [
      {
        "title": "Avoiding insurmountable queue backlogs | AWS Builder Center",
        "url": "https://builder.aws.com/content/3EuRcgkTP1MI0c7zM8W6HL3WIqA/avoiding-insurmountable-queue-backlogs"
      },
      {
        "title": "Google SRE - Cascading Failures: Reducing System Outage",
        "url": "https://sre.google/sre-book/addressing-cascading-failures/"
      }
    ],
    "flow": {
      "title": "Backfill starves checkout",
      "steps": [
        {
          "t": "Primary CPU rises from 40 to 95%",
          "d": "The 13:00 backfill with 64 workers starts competing with checkout.",
          "k": "check"
        },
        {
          "t": "Checkout queries time out",
          "d": "Short queries wait behind long scans and the pool shows waits.",
          "k": "check"
        },
        {
          "t": "Plan: 64 workers all night",
          "d": "Full concurrency on the serving primary repeats the overload.",
          "k": "bad"
        },
        {
          "t": "Capture primary WAL, read replay",
          "d": "Compare the primary's WAL position with the replica's replay position in bytes.",
          "k": "cmd"
        },
        {
          "t": "Replica, throttle, byte-based pause",
          "d": "Read from a replica and pause when the byte gap or primary CPU crosses a limit.",
          "k": "ok"
        },
        {
          "t": "Off-peak, lower priority",
          "d": "Run in the off-peak window so checkout keeps its share of capacity.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E23",
    "cat": "scale",
    "difficulty": "hard",
    "company": "General",
    "title": "Dead-letter queue fills after a single transient failure",
    "scenario": "An order-events queue is a standard SQS queue with a dead-letter queue, and its redrive policy sets maxReceiveCount to 1. A downstream timeout during one busy minute made the first receive of many valid orders fail, so each of them was moved to the DLQ at once. The DLQ alarm fired about 200 times in an hour. One message in that batch had been sent three days earlier, during a backlog. Its SentTimestamp attribute still records that original send time, and the team does not yet know how much retention remains for it.",
    "question": "What is the most accurate diagnosis, and which change fixes the problem without losing orders?",
    "options": [
      "A maxReceiveCount of 1 sends a message to the DLQ after a single failed receive, so a transient failure is dead-lettered. Raise maxReceiveCount to several attempts with backoff, make the consumer idempotent so retries do not double apply orders, and size the DLQ retention to cover the source retention plus the investigation window, since expiry follows the original enqueue time.",
      "The DLQ retention is too short, so messages are deleted before anyone reads them; raise the DLQ retention to 14 days and the alarm will stop firing, since messages will no longer expire while they wait.",
      "The consumer must delete each message before processing it, so the fix is to switch to delete on receipt and accept the message loss that follows from a crash during processing. Teams would also drop the visibility timeout entirely, so that a slow consumer never sees a message come back to it. Those changes would also let a stuck message stay invisible to every consumer until the next deploy, which the team would only notice from the customer complaints.",
      "The DLQ alarm is noise from a one-minute spike, so the fix is to delete it and check the DLQ only when a customer complains, since messages parked there are not a reliable signal of lost orders."
    ],
    "answer": 0,
    "why": [
      "Correct: a threshold of one dead-letters any message that fails once, including transient failures. More attempts, an idempotent consumer, and a DLQ retention sized from the original enqueue time fix the cause.",
      "Wrong: DLQ retention controls when messages expire, not why they arrived there, and the alarm is driven by the redrive threshold of one receive, so longer retention does not stop the dead-lettering.",
      "Wrong: deleting before processing trades a visible failure for silent loss and does not address the redrive threshold, which is what sends valid orders to the DLQ in the first place.",
      "Wrong: messages in the DLQ are valid unprocessed orders, not noise, so deleting the alarm hides lost work; the spike is the signal that the redrive threshold is wrong."
    ],
    "explanation": "Redrive moves a message to the dead-letter queue when its receive count passes the configured maximum. The count rises each time a consumer receives the message without deleting it. This is a standard queue. With maxReceiveCount set to 1, the first failed receive is already past the limit, so a one minute timeout is enough to dead-letter every order that was in flight. The orders were valid. The consumer was too slow for one busy minute, and the threshold turned a transient failure into a permanent move.\n\nRetention is the second clock, and it does not restart when a message moves. A message moved to a DLQ keeps its original enqueue timestamp, and expiry is computed from that timestamp. A DLQ retention period shorter than the source queue's retention can therefore expire orders sooner than the team expects, and a message that spent days in a backlog has less time left than its arrival in the DLQ might suggest. Remaining time should be computed from the SentTimestamp attribute, not from when the message arrived in the DLQ. To set the DLQ retention, use at least the source queue's retention plus the investigation window.\n\nTo confirm, read the redrive policy and the retention period of the source queue, and read the retention period and visible message count of the DLQ. For each message to be recovered, read its SentTimestamp with a short visibility timeout, so the receive holds the message only briefly, and compute the remaining retention from that value. Match the spike with the downstream timeout in the consumer logs. The fix raises maxReceiveCount so transient failures get several attempts with a backoff, and makes the consumer idempotent so a retry does not repeat a partial effect. Only then move the dead-lettered messages back to the source queue, and only once the downstream service is healthy. Keep the DLQ alarm, since it still catches genuine poison messages.",
    "commands": [
      "aws sqs get-queue-attributes --queue-url <source-queue-url> --attribute-names RedrivePolicy MessageRetentionPeriod",
      "aws sqs get-queue-attributes --queue-url <dlq-url> --attribute-names ApproximateNumberOfMessages MessageRetentionPeriod",
      "aws sqs receive-message --queue-url <dlq-url> --max-number-of-messages 1 --visibility-timeout 5 --attribute-names SentTimestamp",
      "kubectl -n orders logs deploy/order-consumer --since=1h | grep -i timeout"
    ],
    "tags": [
      "dead-letter-queue",
      "redrive",
      "idempotency",
      "retries",
      "message-queues"
    ],
    "sources": [
      {
        "title": "Using dead-letter queues in Amazon SQS - Amazon Simple Queue Service",
        "url": "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html"
      }
    ],
    "flow": {
      "title": "One busy minute fills the DLQ",
      "steps": [
        {
          "t": "Downstream timeout for one minute",
          "d": "Consumers time out on the first receive of many valid order messages.",
          "k": "check"
        },
        {
          "t": "DLQ alarm fires about 200 times",
          "d": "Each valid order is moved to the DLQ after one failed receive.",
          "k": "check"
        },
        {
          "t": "maxReceiveCount of 1",
          "d": "The first failed receive is already past the threshold, so redrive triggers.",
          "k": "bad"
        },
        {
          "t": "Read policy, retention and SentTimestamp",
          "d": "Check the redrive policy, both retention periods, and SentTimestamp of messages to recover.",
          "k": "cmd"
        },
        {
          "t": "Raise threshold, add backoff",
          "d": "Give transient failures several attempts instead of one.",
          "k": "ok"
        },
        {
          "t": "Idempotent consumer, retention sized, redrive",
          "d": "Make retries safe, size DLQ retention from the original enqueue time, then redrive once healthy.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E24",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Read replica shows the old shipping address after a save",
    "scenario": "A storefront account page reads from a PostgreSQL read replica to offload the primary. After a user saves a new shipping address, the write commits on the primary and the user is redirected to the account page, which reads from the replica. At peak the replica's replay position falls a few tens of megabytes behind the primary's WAL position, and a heartbeat row committed every second on the primary shows 1.5 to 4 seconds of delay. About one account page in twenty shows the old address right after a save.",
    "question": "What is the most appropriate fix for read-your-writes after a save, without sending every read to the primary?",
    "options": [
      "Lower wal_sender_timeout so that the replica is never more than 100 milliseconds behind, and keep the routing unchanged, since a faster timeout bounds the replay lag at peak. Operators would also see fewer disconnect alarms on the replication dashboard, which they would treat as proof the replicas were keeping up.",
      "Set the browser cache of the account page to one hour so users see a consistent copy, and retry the account read after ten seconds in case the replica has caught up by then. Support staff could then tell customers that the page is consistent for the whole hour.",
      "After the commit, record the primary's current WAL position and have the account read wait until the replica has replayed to that position, for example with WAIT FOR LSN on PostgreSQL 19, or fall back to the primary when the replica has not caught up.",
      "Set synchronous_commit to off on the primary so that writes are acknowledged before replicas apply them, which makes every replica show the new address as soon as the commit returns."
    ],
    "answer": 2,
    "why": [
      "Wrong: wal_sender_timeout controls how long a replication connection can be idle before it is treated as dead; it does not bound replay lag, and asynchronous replication can still be seconds behind at peak.",
      "Wrong: a browser cache or a timed retry does not make the replica catch up; the user can see the stale address for the whole cache lifetime, and a retry delay has no guaranteed bound.",
      "Correct: capturing the commit position and waiting for the replica to replay past it gives read-your-writes without synchronous replication. Falling back to the primary covers the case where the replica has not caught up.",
      "Wrong: synchronous_commit set to off makes the commit return before the local WAL flush, and it does not make replicas apply changes first, so the stale read remains possible."
    ],
    "explanation": "Streaming replication ships WAL from the primary to the standby, which replays it. Between the commit on the primary and the replay on the standby there is a window, and a read that lands inside it sees old data. At peak the replay queue grows, so the window grows as well. The redirect after a save makes the window visible, because the user reads again immediately. Replication works as designed; the application assumed that a read after a write would see the write.\n\nTo confirm, measure replay progress by position rather than by time. Right after the save, read pg_current_wal_lsn() on the primary and pg_last_wal_replay_lsn() on the standby. If the replay position is at or beyond the captured position, the new address is visible. Take pg_wal_lsn_diff of the two positions to see the byte gap during peak. Avoid now() minus pg_last_xact_replay_timestamp() as the lag measure. It grows on an idle standby that is fully caught up and depends on synchronized clocks, so it is only an activity-dependent indicator. The replay_lag column in pg_stat_replication is measured from acknowledgments, so it is not a catch-up-time estimate either. The heartbeat row in the scenario gives a time-based view, and it should be read as an approximation.\n\nThe fix makes the read depend on the write. After the commit, the application records the primary's WAL position for that session, and the account read waits until the standby has replayed to that position. WAIT FOR LSN, documented for PostgreSQL 19, performs the wait on the server; on earlier versions the application can poll pg_last_wal_replay_lsn() with a short bound. If the wait times out, the read goes to the primary. Only the session that just wrote pays the cost, so the replica still carries the rest of the read load.",
    "commands": [
      "psql -h account-primary -c 'select pg_current_wal_lsn();'",
      "psql -h account-replica -c 'select pg_last_wal_replay_lsn();'",
      "psql -h account-primary -c 'select client_addr, state, replay_lag from pg_stat_replication;'"
    ],
    "tags": [
      "postgresql",
      "replication-lag",
      "read-your-writes",
      "read-replicas",
      "consistency"
    ],
    "sources": [
      {
        "title": "PostgreSQL: Documentation: 19: 26.2. Log-Shipping Standby Servers",
        "url": "https://www.postgresql.org/docs/current/warm-standby.html"
      }
    ],
    "flow": {
      "title": "Save, redirect, stale address",
      "steps": [
        {
          "t": "Old address on about 1 in 20 loads",
          "d": "Right after a save, the account page reads the old shipping address.",
          "k": "check"
        },
        {
          "t": "Replay falls a few tens of MB behind",
          "d": "A heartbeat row shows 1.5 to 4 seconds, so the redirect read lands in the window.",
          "k": "check"
        },
        {
          "t": "Read goes to replica unconditionally",
          "d": "No check ties the read to the write that just committed on the primary.",
          "k": "bad"
        },
        {
          "t": "Compare WAL position with replay",
          "d": "Read the primary's WAL position and the replica's replay position, in bytes.",
          "k": "cmd"
        },
        {
          "t": "Record WAL position after commit",
          "d": "Keep the commit's WAL position with the session that just saved.",
          "k": "ok"
        },
        {
          "t": "Wait for replay, fall back if needed",
          "d": "Wait until replay passes that position, or read the primary on timeout.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E25",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Walmart-style",
    "title": "Tracking parameters in the image URL collapse the CDN hit ratio",
    "scenario": "A retail product-image CDN saw its hit ratio fall from 94 percent to 41 percent during a marketing campaign. The campaign appended utm_source, utm_medium and a random session token to image URLs, and the cache key includes the full query string, so each visitor creates separate cache entries. Origin image requests rose from 2,000 to 38,000 per minute. An engineer then ran a purge-everything call that returned HTTP 200, and the team assumed the problem was fixed, yet origin traffic stayed high.",
    "question": "Which action addresses both the falling hit ratio and the false belief that the problem was fixed?",
    "options": [
      "Purge the full zone every five minutes so that the cache always starts from empty, and treat the 200 response as proof that every edge node evicted the old copies.",
      "Disable the CDN for product images until the campaign ends, so the origin serves all traffic directly and the hit ratio stops mattering for this period.",
      "Exclude tracking and session parameters from the cache key for image paths, purge only the affected paths, and verify eviction by requesting the asset and reading the CDN cache status header rather than trusting the purge response code.",
      "Add origin servers until the cluster can absorb 38,000 image requests per minute, and leave the cache key alone since the tracking parameters are needed for analytics."
    ],
    "answer": 2,
    "why": [
      "Wrong: repeated full purges empty the cache on every run and send every request to the origin, and a 200 response only shows that the purge request was received, not that eviction happened.",
      "Wrong: removing the cache sends all image traffic to the origin, which is the load the CDN exists to absorb, so it trades a cache key bug for an outage.",
      "Correct: removing unique parameters from the key restores sharing, a targeted purge limits the damage, and checking the cache status header on a re-request confirms eviction rather than assuming it.",
      "Wrong: more origin servers treats the symptom at higher cost, and the tracking tokens still fragment the cache, so every new visitor still creates a new cache entry."
    ],
    "explanation": "A CDN stores each object under a cache key, and the default key includes the scheme, host and full query string. A URL with a per-visitor session token therefore becomes a new object for every visitor, and the hit ratio falls toward zero for that object while the origin sees each request. Campaign parameters such as utm_source do not change the image bytes, but they still create separate entries. The sudden drop from 94 to 41 percent points at the key, not at the origin's capacity.\n\nTo confirm, compare requests for the same image with different query strings and read the cache status header. For example, curl -sI on an image URL with and without the tracking parameters, and grep the status header, shows whether each variant is a hit or a miss. The hit ratio by path, rather than in total, shows which URL pattern is responsible. Also check the number of distinct query strings for the image paths in the logs.\n\nThe fix has two parts. Use a custom cache key that drops the parameters that do not change content, because a custom key can lower the hit rate if it removes parameters that do matter, so limit it to the image paths and verify. Then purge the affected paths rather than the whole zone, since a full purge sends every request to the origin at once. Finally, verify with a re-request. A purge API call that returns 200 only confirms the request was received. The cache status header on a fresh request shows whether the edge served a hit or a miss.",
    "commands": [
      "curl -sI 'https://images.example.com/p/12345.jpg?utm_source=mail&sid=abc' | grep -i cf-cache-status",
      "curl -sI 'https://images.example.com/p/12345.jpg' | grep -i -E 'cf-cache-status|age'",
      "kubectl -n media logs deploy/image-origin --since=5m"
    ],
    "tags": [
      "cdn",
      "cache-key",
      "purge",
      "hit-ratio",
      "query-string"
    ],
    "sources": [
      {
        "title": "Cache Keys \u00b7 Cloudflare Cache (CDN) docs",
        "url": "https://developers.cloudflare.com/cache/how-to/cache-keys/"
      },
      {
        "title": "Purge cache \u00b7 Cloudflare Cache (CDN) docs",
        "url": "https://developers.cloudflare.com/cache/how-to/purge-cache/"
      }
    ],
    "flow": {
      "title": "Tracking tokens fragment the CDN",
      "steps": [
        {
          "t": "Hit ratio falls from 94% to 41%",
          "d": "Origin image requests jump from 2,000 to 38,000 per minute.",
          "k": "check"
        },
        {
          "t": "Per-visitor query strings",
          "d": "utm and session parameters are in the cache key, so each visitor gets an entry.",
          "k": "bad"
        },
        {
          "t": "Full purge returned 200",
          "d": "The 200 only shows the request was received, and origin load stayed high.",
          "k": "bad"
        },
        {
          "t": "Compare cache status for variants",
          "d": "Request the same image with and without parameters and read the status header.",
          "k": "cmd"
        },
        {
          "t": "Drop non-content parameters from key",
          "d": "Use a custom key for image paths that ignores tracking and session tokens.",
          "k": "ok"
        },
        {
          "t": "Targeted purge, then re-request",
          "d": "Purge affected paths only and confirm eviction with a fresh request.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E26",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Modulo placement remaps most keys when the cache grows by one node",
    "scenario": "A cache tier of 8 nodes picks a node for each key by hashing the key and taking the result modulo the node count. Operators added a ninth node during a traffic peak. Nearly every key now maps to a different node, the cache hit ratio fell from 92 percent to 11 percent for several minutes, and the database behind the cache took a surge of reads. A proposal to switch to a consistent hash ring with virtual nodes is under review.",
    "question": "Which statement best explains the churn, and what design limits it when the cache grows?",
    "options": [
      "Modulo placement remaps most keys when the node count changes, since a key's residue mod 8 and mod 9 usually differ. A consistent hash ring with virtual nodes moves only the keys in the ranges the new node takes, about one ninth here, spread across many neighbours, and a gradual warm-up of the new node limits the surge further.",
      "The new node has less memory than the others, so the cache forces keys out of every other node; the fix is to buy identical hardware for every node and keep the modulo placement as it is. The new node would also need to be sized to hold the same share of keys as its peers, and that sizing would need repeating every time the tier grows.",
      "Each application process hashes keys with a random salt chosen at start-up, so each instance uses a different ring; the fix is to fix the salt in configuration and keep the modulo placement while the cache grows. Each instance would also log its salt at start-up so that the mismatch could be found quickly in the logs during the next incident, which is a useful check for any future cluster change.",
      "The cache uses LRU eviction, which removes hot keys whenever a node joins the tier; the fix is to switch to LFU eviction and expire every key after one minute so that no hot key stays too long."
    ],
    "answer": 0,
    "why": [
      "Correct: changing the node count changes the mapping for most keys under modulo placement. A ring moves only the keys that fall in the new node's ranges, and spreading those ranges over many virtual nodes limits the warm-up load.",
      "Wrong: memory size does not push keys out of other nodes under modulo placement; the churn comes from changing the mapping function, and identical hardware would not stop the remapping.",
      "Wrong: a random salt per process would break lookups from the first request, not appear when a node is added, so it does not explain the timing and fixing the salt does not reduce churn.",
      "Wrong: the eviction policy decides which keys are dropped when memory is full, not which node owns a key, so with modulo placement adding a node remaps keys whether the tier uses LRU or LFU."
    ],
    "explanation": "A cache works only while requests land on the node that holds the value. With modulo placement, a key goes to hash(key) mod N. Changing N from 8 to 9 changes the result for most keys, because a value that is the same mod 8 and mod 9 is rare. Take keys mod 72: the residues agree only for 0 through 7, which is 8 out of 72, or about one in nine. So roughly eight in nine keys move to a different node, and each move is a miss on the new node followed by a read from the database. Hit ratio falls to nearly zero for the whole tier at once.\n\nTo confirm, measure the hit ratio and key count per node before and after the change, for example with redis-cli INFO stats on each node and the keyspace hit and miss counters. If most keys moved, the database read rate should rise by about the same fraction as the misses. Check whether the tier uses modulo placement in the client library, since the mapping function, not the eviction policy, is what changed.\n\nA consistent hash ring places nodes and keys on a circle, and each key belongs to the next node clockwise. Adding a node takes over only the arc between it and its predecessor, roughly 1/(N+1) of the keys, which is about one ninth here. Virtual nodes give each physical node many small arcs, so the taken keys come from many neighbours rather than one, which spreads the warm-up load. Warming the new node gradually, with traffic shifted in steps, limits the surge further. This is reasoning about the mechanism, and the numbers depend on the hash and on how evenly the arcs fall.",
    "commands": [
      "redis-cli -h cache-01 INFO stats",
      "redis-cli -h cache-09 DBSIZE",
      "kubectl -n cache get statefulset cache-tier -o wide"
    ],
    "tags": [
      "consistent-hashing",
      "cache-churn",
      "virtual-nodes",
      "modulo-placement",
      "scaling"
    ],
    "sources": [
      {
        "title": "Dynamo | Apache Cassandra Documentation",
        "url": "https://cassandra.apache.org/doc/latest/cassandra/architecture/dynamo.html"
      }
    ],
    "flow": {
      "title": "Node added, keys remapped",
      "steps": [
        {
          "t": "Hit ratio drops from 92% to 11%",
          "d": "Right after the ninth node joins, most requests miss the cache.",
          "k": "check"
        },
        {
          "t": "Database read surge",
          "d": "Every miss becomes a database read while the tier warms.",
          "k": "check"
        },
        {
          "t": "Modulo: about 8 in 9 keys move",
          "d": "Changing the divisor from 8 to 9 remaps nearly every key.",
          "k": "bad"
        },
        {
          "t": "Compare hit counters per node",
          "d": "Read keyspace hits and misses per node and the key counts.",
          "k": "cmd"
        },
        {
          "t": "Ring with virtual nodes",
          "d": "A new node takes only the arcs it owns, roughly one ninth of the keys.",
          "k": "ok"
        },
        {
          "t": "Warm new node in steps",
          "d": "Shift traffic to the new node gradually to limit the database surge.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E27",
    "cat": "scale",
    "difficulty": "hard",
    "company": "General",
    "title": "One slow dependency exhausts the checkout connection pool",
    "scenario": "A checkout service calls four downstream services (pricing, tax, fraud and loyalty) through one shared HTTP client with a pool of 100 connections and no per-service limits. The loyalty service begins responding in 30 seconds instead of 50 milliseconds. Within six minutes all 100 connections are waiting on loyalty, and pricing and tax calls queue behind them, so checkout fails for every customer even though pricing and tax are healthy.",
    "question": "Which design best contains the damage from the loyalty slowdown?",
    "options": [
      "Increase the shared pool to 1,000 connections, so the slow loyalty calls cannot exhaust the pool before the timeout fires. Each connection would simply stay open longer while waiting, and the pool would look healthy on the dashboards until the wait finally ends.",
      "Retry each loyalty call three times immediately on timeout, so the slow service gets more chances to answer before checkout gives up. Retries would also be logged as successes once one of them returns, which hides the extra load from the dashboards.",
      "Move checkout to a second region, since latency to loyalty will be lower from there and the pricing and tax calls will be served from the same region as checkout. The move would also need a new contract with the loyalty provider and a second set of checkout secrets.",
      "Give each downstream dependency its own bounded connection pool with a short timeout, so calls to loyalty can use only loyalty's share and pricing and tax keep their own capacity."
    ],
    "answer": 3,
    "why": [
      "Wrong: a bigger shared pool only delays exhaustion; at 30 seconds per call the extra connections are also held by loyalty, so the same blockage returns more slowly.",
      "Wrong: immediate retries multiply the load on a slow dependency and hold more connections, so they make the shared pool exhaust faster.",
      "Wrong: moving checkout to another region does not isolate the dependency, because the slow loyalty calls still reach checkout, and it does not change how a shared pool is divided.",
      "Correct: partitioning resources per dependency is the bulkhead. A slow service fills only its own partition, so pricing and tax calls keep working and checkout can degrade when loyalty is isolated."
    ],
    "explanation": "A shared resource is only as available as its slowest user. Here the connection pool is shared by four downstream calls. Loyalty takes 30 seconds per call, so each loyalty request holds a connection for 600 times longer than a normal 50 millisecond call. A modest share of traffic to loyalty therefore claims the whole pool. Pricing and tax then wait for a free connection even though their own services answer quickly. The failure travels sideways through the shared resource, not through a dependency chain.\n\nTo confirm, check whether the pool is saturated and whether the waiting requests are all bound for the slow service. Look at the latency of each downstream call separately, and at timeout errors in the checkout logs, for example with kubectl logs filtered for timeout. Time one call to loyalty directly, for example with curl and its time_total output, to confirm the slowness is in the dependency and not in checkout. A shared pool with no per-dependency limit is the design gap.\n\nThe bulkhead pattern partitions the resources so one failure affects only its own partition. Give each dependency its own bounded pool, with a short timeout that matches its latency budget, so loyalty can use at most its share. Checkout can then mark loyalty results as unavailable and continue with a degraded flow if the business rules allow it, while pricing and tax keep their connections. Sizing each partition is a capacity decision, and it should be tested by slowing one dependency in a staging environment.",
    "commands": [
      "kubectl -n checkout logs deploy/checkout --since=10m",
      "kubectl -n checkout get deploy checkout -o wide",
      "curl -s -o /dev/null -w '%{time_total}\\n' https://loyalty.internal.example.com/health"
    ],
    "tags": [
      "bulkhead",
      "connection-pool",
      "isolation",
      "timeouts",
      "cascading-failure"
    ],
    "sources": [
      {
        "title": "Bulkhead Pattern - Azure Architecture Center | Microsoft Learn",
        "url": "https://learn.microsoft.com/en-us/azure/architecture/patterns/bulkhead"
      }
    ],
    "flow": {
      "title": "Loyalty drains the shared pool",
      "steps": [
        {
          "t": "Loyalty latency rises to 30 s",
          "d": "The dependency that normally answers in 50 ms now takes 30 seconds.",
          "k": "check"
        },
        {
          "t": "All 100 connections wait on loyalty",
          "d": "Within six minutes the shared pool is exhausted by the slow calls.",
          "k": "bad"
        },
        {
          "t": "Pricing and tax queue behind it",
          "d": "Healthy calls fail because no connection is free for them.",
          "k": "bad"
        },
        {
          "t": "Time loyalty directly",
          "d": "Measure the dependency's own response time to confirm the source.",
          "k": "cmd"
        },
        {
          "t": "Bounded pool per dependency",
          "d": "Each downstream gets its own pool, so loyalty uses only its share.",
          "k": "ok"
        },
        {
          "t": "Short timeout, degrade loyalty",
          "d": "Fail loyalty fast and keep pricing and tax on their own capacity.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E28",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Kafka broker disk fills from uneven replica placement",
    "scenario": "A four-broker Kafka cluster stores device telemetry. It uses the default log.retention.hours of 168 and no size limit, so retention is time based only. Topic firmware-crash has six partitions with replication factor 3, so its 18 replicas are spread over the brokers. Placement is uneven: broker 1 holds a replica of all six partitions, while brokers 2, 3 and 4 hold four each. The six partitions have approximately equal retained sizes, and no extra obsolete replicas remain. A producer bug doubled the topic's volume for two days. Broker 1's data disk is at 92 percent, while brokers 2 to 4 sit near 61 percent. min.insync.replicas is 2 and producers use acks=all. An on-call engineer proposes deleting segment files directly on the full disk.",
    "question": "What is the safest first response, and what is the right long-term control?",
    "options": [
      "Delete the oldest .log and .index files in the partition directories on broker 1, since Kafka rebuilds its index from the remaining files and the cluster stays healthy while the disk is cleared.",
      "Confirm replica placement, per-broker sizes and every consumer's committed offsets first; stop or throttle the faulty producer; then move replicas off broker 1 with a verified reassignment. Shorten retention only if the proposed earliest retained offset is at or below every consumer's committed offset and every required replay-start offset, with approval, or with the loss explicitly accepted or recoverable from a verified archive.",
      "Set unclean.leader.election.enable to true on all brokers so broker 1 stops leading, which frees its disk without any data movement and has no effect on durability.",
      "Lower min.insync.replicas to 1 so producers keep writing while the disk is full, and let the seven day retention window clear the disk over the next week. The on-call team would then be able to close the incident sooner, since writes would keep succeeding throughout the night. The team would also skip the reassignment step, since the disk would be quiet by morning and no one would need to verify the replica sets before closing the incident."
    ],
    "answer": 1,
    "why": [
      "Wrong: deleting segment files by hand bypasses the broker's own log management, can corrupt the partition and its replica state, and removes data irreversibly without checking who still needs it.",
      "Correct: checking placement, sizes and offsets first gives an accurate picture, stopping the producer removes the cause, and a verified reassignment moves bytes off broker 1 safely. Retention is shortened only when the proposed earliest retained offset clears every committed offset and replay need, or the loss is accepted or archived, because deleted records cannot be recovered from the topic.",
      "Wrong: enabling unclean leader election can elect an out-of-sync replica and lose acknowledged data, and it does not move the replicas that fill the disk; it trades a disk problem for a data loss risk.",
      "Wrong: lowering min.insync.replicas weakens the durability promised by acks=all and does not reduce disk use, and a week of retention is too slow for a disk at 92 percent."
    ],
    "explanation": "Kafka stores each partition as segment files on every broker that holds a replica. Leaders and followers both keep the full log, so the broker that stores the most bytes is the one holding the most replica data, not the one with the most leadership. Broker 1 holds six replicas and each peer holds four, which is 18 replicas in total (6 + 4 + 4 + 4 = 18). The six partitions have approximately equal retained sizes, so broker 1 stores about 1.5 times the bytes of a peer. On equal disks that matches 92 percent against about 61 percent, since 92 / 1.5 = 61.3. Time based retention is the only limit, so the extra data stays for 168 hours. The skew comes from replica placement, not from leadership.\n\nTo confirm, run df on broker 1 and on a peer. Describe firmware-crash with kafka-topics.sh to list each partition's replica set and leader, and count the replicas each broker holds. Use kafka-log-dirs.sh to get per-broker and per-partition sizes, and check the under-replicated partitions. Read the committed offsets of each consumer group that reads the topic, for example with kafka-consumer-groups.sh describe. Those offsets set the limit on what retention can safely remove.\n\nThe first safe step is to stop or throttle the faulty producer, so the extra inflow ends. Then relieve broker 1 with a verified partition reassignment that moves replicas to brokers with space, and add storage if needed. Do not delete segment files by hand, because the broker's own log management is the only safe deleter. Shortening retention is a separate, approval-gated step. Define B as the proposed earliest retained offset, so every offset below B is deleted. B must be at or below every relevant consumer's committed next-to-read offset and every required replay-start offset. A consumer committed at offset 100 with a proposed B of 150 blocks the reduction, because records 100 to 149 would be deleted before that consumer reads them, unless the loss is explicitly accepted or those records are recoverable from a verified archive. A proposed B of 80 passes the consumer check, but the archival and retention obligations must still be confirmed before approval. Keep acks=all and min.insync.replicas at 2 throughout.",
    "commands": [
      "df -h /var/lib/kafka",
      "kafka-topics.sh --bootstrap-server broker:9092 --describe --topic firmware-crash",
      "kafka-log-dirs.sh --bootstrap-server broker:9092 --describe --topic-list firmware-crash",
      "kafka-consumer-groups.sh --bootstrap-server broker:9092 --describe --group firmware-analytics"
    ],
    "tags": [
      "kafka",
      "retention",
      "disk-capacity",
      "under-replication",
      "partition-skew"
    ],
    "sources": [
      {
        "title": "Broker Configs | Apache Kafka",
        "url": "https://kafka.apache.org/44/configuration/broker-configs/"
      }
    ],
    "flow": {
      "title": "Broker 1 disk fills from replica placement",
      "steps": [
        {
          "t": "Broker 1 at 92%, peers near 61%",
          "d": "On equal disks, broker 1 holds six replicas and each peer holds four, 18 in total.",
          "k": "check"
        },
        {
          "t": "Broker 1 stores about 1.5 times the bytes",
          "d": "With equal partition sizes, the 6 to 4 placement gives a 1.5 ratio, not leadership.",
          "k": "check"
        },
        {
          "t": "Hand-deleting segment files",
          "d": "Removing files outside the broker can corrupt replica state and loses data for good.",
          "k": "bad"
        },
        {
          "t": "Read placement, sizes and offsets",
          "d": "Check replica sets, per-broker sizes and committed consumer offsets before any change.",
          "k": "cmd"
        },
        {
          "t": "Stop producer, verified reassignment",
          "d": "End the extra inflow, then move replicas to brokers with space using a verified reassignment.",
          "k": "ok"
        },
        {
          "t": "Shorten retention only if B passes",
          "d": "Shorten only when B is at or below every committed offset and replay need, with approval.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E29",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Hedged requests cut the tail but double-count impressions",
    "scenario": "A search-suggest service fans out each query to replicas. Its p99 latency is 380 ms while the median is 12 ms; the slow tail comes from occasional garbage collection pauses and cold replicas. The client library supports hedging, and it was configured with a 40 ms hedging delay and up to two attempts. In staging the p99 fell to 90 ms. In production the hedges were not rare: for many requests the replicas served both the original and the hedge, both copies returned successfully, and replica CPU rose 35 percent. Failure-based retry throttling stayed healthy because almost no requests failed. The same client also sends a search impression write, which began double counting.",
    "question": "What is the safest way to get the tail reduction without the side effects?",
    "options": [
      "Hedge every RPC after 5 ms, since the extra copies are cheap, and cancel the slower copy only when it is the first one to fail. Replicas would absorb the extra copies at no real cost, since the spare CPU sits idle most of the day, and the dashboards would show a steady tail.",
      "Hedge only idempotent reads, set the delay from the measured hedge fraction near the observed tail percentile, cap attempts, add an independent hedge budget with utilization-based disablement, and cancel the rest after the first success.",
      "Turn off the per-server throttle so that hedges are never disabled during load, which keeps the tail low during the peak hours. Operators could leave it off permanently, since peak traffic is the only time the tail matters, and the throttle would only add noise to the metrics.",
      "Replace the search replicas with faster hardware and keep hedging off, because hedging always doubles the server work and cannot reduce tail latency in a healthy system. The new hardware would also need a separate capacity review and a fresh load test before the next sale."
    ],
    "answer": 1,
    "why": [
      "Wrong: hedging after 5 ms sends a second copy to most requests, multiplying load well beyond the tail it fixes, and a failure-based throttle would not see it because both copies succeed.",
      "Correct: hedging is restricted to repeat-safe reads, the delay comes from the measured hedge fraction, an independent budget and utilization ceiling bound the extra work, and cancelling after the first success limits duplicate execution. The failure-token throttle supplements these controls.",
      "Wrong: the per-server throttle counts failures, so duplicate successful copies never trip it; turning it off removes even the failure-based protection, which is the wrong direction.",
      "Wrong: hardware alone does not bound duplicate successful work, and hedging does not always double the work, because a delay near the tail limits the copies; the rare pauses that form the tail still need a bounded policy."
    ],
    "explanation": "Tail latency at scale is dominated by rare slow episodes, such as a GC pause or a cold replica, that are harmless at small scale and common across many requests. Hedging attacks the tail. If no response arrives within the hedging delay, the client sends a second copy to another replica and takes whichever answers first. The cost is extra work, and that work is the risk. Here both copies succeeded, so a retry throttle based on failure tokens, which falls on failures and recovers on successes, stayed full. The throttle could not see the extra successful work, and replica CPU rose 35 percent.\n\nTo confirm, measure the hedge fraction, meaning hedged attempts divided by total requests, for each method, from client metrics or logs. Choose the delay from that measurement and the observed tail percentile, so that only the slowest requests get a second copy. A delay of 5 ms, by contrast, hedges most requests, which is the load multiplier seen in production. Check the duplicate writes too: the impression write was hedged, so the server saw the same write twice. A method that cannot safely run twice cannot be hedged.\n\nThe safe design has five parts. Hedge only methods that are safe to run more than once, such as idempotent reads, and only where the client supports hedging and it is configured. Set the delay from the measured hedge fraction near the tail percentile. Cap the attempts and add an independent hedge budget, so extra attempts stop when they exceed a set share of traffic. Disable hedging when replica utilization crosses a ceiling, regardless of the failure tokens. Cancel outstanding attempts after the first success where the transport supports it. Load-test the policy: slow one replica group until its utilization crosses the ceiling while both attempts succeed, and confirm that hedging is reduced or disabled even though the failure tokens stay healthy. Failure-token throttling supplements these load controls and does not replace them.",
    "commands": [
      "kubectl -n search logs deploy/suggest-gateway --since=10m",
      "kubectl -n search top pods -l app=suggest",
      "curl -s -o /dev/null -w '%{time_total}\\n' 'https://suggest.internal.example.com/v1/suggest?q=test'"
    ],
    "tags": [
      "hedging",
      "tail-latency",
      "idempotency",
      "retries",
      "load-amplification"
    ],
    "sources": [
      {
        "title": "The Tail at Scale",
        "url": "https://research.google/pubs/the-tail-at-scale/"
      },
      {
        "title": "proposal/A6-client-retries.md at master \u00b7 grpc/proposal \u00b7 GitHub",
        "url": "https://github.com/grpc/proposal/blob/master/A6-client-retries.md"
      }
    ],
    "flow": {
      "title": "Hedging adds successful duplicate work",
      "steps": [
        {
          "t": "p99 falls to 90 ms in staging",
          "d": "Hedging at 40 ms looks good on the tail in the test environment.",
          "k": "check"
        },
        {
          "t": "Replica CPU up 35 percent",
          "d": "Both copies succeed, so failure throttling never trips and the load rises.",
          "k": "check"
        },
        {
          "t": "Impression write hedged",
          "d": "A non-repeatable write executes twice, so impressions double count.",
          "k": "bad"
        },
        {
          "t": "Measure hedge fraction and utilization",
          "d": "Count hedged attempts per method and compare replica utilization with the ceiling.",
          "k": "cmd"
        },
        {
          "t": "Hedge repeat-safe reads with budget",
          "d": "Restrict hedging to idempotent reads with a measured delay and an independent budget.",
          "k": "ok"
        },
        {
          "t": "Disable on utilization, load-test",
          "d": "Turn hedging off above the utilization ceiling and load-test the policy before rollout.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "E30",
    "cat": "scale",
    "difficulty": "hard",
    "company": "Walmart-style",
    "title": "Flash-sale stock oversells because the decrement is a read-modify-write",
    "scenario": "A flash sale has 500 units of a console. The order service reads the stock count from a DynamoDB item, subtracts one in application code, writes the new value back, and then writes the order record as a separate call. At peak, about 2,400 requests read the value 500 at nearly the same time, and roughly 1,900 orders succeed. The stock item ends at 499, yet 1,900 buyers received confirmations for 500 units. Clients also retried timed-out order calls, and because the order record and the decrement were separate writes, a retry could create a duplicate order and a second decrement.",
    "question": "What change most directly prevents both the oversell and the duplicate orders?",
    "options": [
      "Raise the table's write capacity to 10,000 units so that each read-modify-write finishes before the next one starts, and retry every failed order automatically until it succeeds.",
      "Cache the stock count in each web server for 30 seconds and decrement the cached copy, so that requests stop reaching the database during the sale.",
      "Show buyers the stock count from eventually consistent reads and let checkout proceed as long as the displayed count is above zero, since the count refreshes every few seconds.",
      "Put the stock decrement and the order record in one atomic DynamoDB TransactWriteItems call: a conditional update that decrements only while stock is at least one, plus a conditional put of the order keyed by the client's stable request key with attribute_not_exists, so a retry with the same key reads the recorded result and never decrements again."
    ],
    "answer": 3,
    "why": [
      "Wrong: more write capacity does not serialize a read-modify-write, so 2,400 concurrent reads of 500 still race, and automatic retries of failed orders create more duplicates.",
      "Wrong: a per-server cache lets each server sell its own copy of the 500 units, so the oversell grows with the number of servers and the database is no longer the source of truth.",
      "Wrong: eventually consistent reads can return stale stock, and a displayed count is not a reservation, so checkout must check and decrement atomically when the order is written.",
      "Correct: one transaction makes the decrement and the order record commit or fail together, and an attribute_not_exists condition on the request key turns a retry into a read of the recorded result. A timeout around commit is resolved by reading that key, not by sending a new decrement."
    ],
    "explanation": "A read-modify-write sequence is not atomic. Each request reads 500, computes 499 and writes 499. The roughly 2,400 requests that read the same value each believe they took a unit, and their writes overwrite one another, so the stored value reflects the last write rather than the number of sales. Here the application confirmed 1,900 units from a stock of 500, while the item reads 499. Separate writes for the decrement and the order add a second gap: a retry can repeat the decrement, repeat the order, or apply one without the other.\n\nTo confirm, read the item with a strongly consistent read and count the confirmed orders for the same SKU. A gap equal to the oversold quantity points to lost updates. Duplicate order records with the same client key point to retries that were not keyed. Check whether the order write and the stock write happen in separate calls, since that is where a crash can leave a decrement with no order.\n\nThe fix is one atomic write. A DynamoDB TransactWriteItems request applies all of its actions or none of them. Include a conditional update that decrements stock only if the stored value is at least one, and a conditional put of the order record keyed by the client's stable request key, with attribute_not_exists on that key. If the key already exists, the put fails, the whole transaction is cancelled, and no second decrement happens; the client reads the recorded order and returns it. Two simultaneous submissions with the same key therefore produce one order and one decrement, because one transaction commits and the other is cancelled. For a timeout around commit, the client reads the key with a consistent read. If the order exists, the earlier attempt succeeded. If not, the transaction either did not commit or can be retried safely with the same key. A ClientRequestToken can add a second guard, but it covers only a limited window, so the order key is the durable guard. A failure injected between what would have been two writes cannot leave an untracked decrement, because the writes form one unit. The update-item and transact-write-items commands below are sketches that need operator review before use; the transaction is the production path.",
    "commands": [
      "aws dynamodb get-item --table-name inventory --key '{\"sku\":{\"S\":\"console-2026\"}}' --consistent-read",
      "aws dynamodb get-item --table-name orders --key '{\"order_key\":{\"S\":\"req-7f3a\"}}' --consistent-read",
      "aws dynamodb update-item --table-name inventory --key '{\"sku\":{\"S\":\"console-2026\"}}' --update-expression 'SET stock = stock - :one' --condition-expression 'stock >= :one' --expression-attribute-values '{\":one\":{\"N\":\"1\"}}'",
      "aws dynamodb transact-write-items --transact-items file://order-tx.json --client-request-token req-7f3a"
    ],
    "tags": [
      "dynamodb",
      "oversell",
      "conditional-writes",
      "idempotency",
      "flash-sale"
    ],
    "sources": [
      {
        "title": "Working with items and attributes in DynamoDB - Amazon DynamoDB",
        "url": "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/WorkingWithItems.html"
      }
    ],
    "flow": {
      "title": "Read, modify, write races the sale",
      "steps": [
        {
          "t": "1,900 confirmations for 500 units",
          "d": "More orders were confirmed than units existed, and the item reads 499.",
          "k": "check"
        },
        {
          "t": "Duplicate orders from retries",
          "d": "Timed-out clients retried without a stable key, which created extra orders.",
          "k": "check"
        },
        {
          "t": "Read 500, write 499, repeat",
          "d": "Concurrent reads of the same value lose updates in application code.",
          "k": "bad"
        },
        {
          "t": "Strong reads of stock and orders",
          "d": "Compare stock with confirmed orders for the same SKU and check the order key.",
          "k": "cmd"
        },
        {
          "t": "One transaction: decrement and order",
          "d": "Decrement and order record commit together, or neither commits.",
          "k": "ok"
        },
        {
          "t": "Key on request, read back on retry",
          "d": "A retry with the same key finds the recorded order and never decrements again.",
          "k": "ok"
        }
      ]
    }
  }
]);
