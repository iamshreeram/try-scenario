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
  }
]);
