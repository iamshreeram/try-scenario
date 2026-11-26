(window.SRE_Q = window.SRE_Q || []).push(...[
  {
    "id": "K01",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "General",
    "title": "CrashLoopBackOff with empty current logs",
    "scenario": "The payments-worker Deployment in namespace billing rolled out at 09:12 and its pods have restarted 14 times in 20 minutes. Running kubectl logs pod/payments-worker-7d9f returns almost nothing because the container has just started again and has not written anything yet. kubectl get pods shows STATUS CrashLoopBackOff with RESTARTS 14, and the wait between restarts keeps growing. The first instinct on the team is to delete the pod, which only brings back the same loop.",
    "question": "What is the most direct way to find out why the container keeps exiting, and what does the growing delay between restarts tell you?",
    "options": [
      "Delete the pod with kubectl delete pod so the ReplicaSet recreates it with a clean state, since a fresh container usually starts cleanly and the backoff timer is stored on the old pod object; then watch kubectl get pods -w for a few minutes to confirm the restarts have stopped.",
      "Run kubectl exec -it into the crashing pod and start the entrypoint by hand with sh -c, because the crashing container must be debugged while it is running; the backoff is a scheduler hold that only an interactive session can bypass, so restart the pod once the shell is open.",
      "Use kubectl logs --previous to read the last terminated container and check Last State in kubectl describe pod; the growing delay is the kubelet's exponential backoff, capped at 5 minutes, so the cause is in the app, probe or config; confirm that the exit code and reason in Last State match the failing process.",
      "Set restartPolicy to OnFailure on the Deployment so the kubelet retries only after non-zero exits, since the loop is caused by the kubelet restarting a container that exited successfully; a clean exit with code 0 keeps the pod in the loop until the policy is changed to Never."
    ],
    "answer": 2,
    "why": [
      "Wrong: deleting the pod recreates the same workload from the same image and config, so the crash recurs and the restart history is lost; the misconception is that a new pod object clears a crash.",
      "Wrong: exec needs a running container, and between restarts there is none to attach to; the misconception is that CrashLoopBackOff is a scheduler hold rather than kubelet delay.",
      "Correct: --previous shows the output of the container that crashed, Last State gives its exit code, and the backoff is only the kubelet's delay between repeated failures, so the fault lies in the process or its configuration.",
      "Wrong: Deployment pod templates accept only restartPolicy Always, so there is no OnFailure setting to change; the misconception is that the restart policy triggers the loop rather than reporting it."
    ],
    "explanation": "CrashLoopBackOff means the kubelet keeps restarting a container that exits, and between attempts it waits for a backoff delay. The delay starts at about 10 seconds, doubles after each failure, and is capped at 5 minutes; it resets after the container has run successfully for 10 minutes. The backoff is a symptom of repeated exits, not the cause. The cause is inside the application, the liveness probe, a missing environment variable or config file, or a bad command line.\n\nTo confirm, read the output of the container that actually died with kubectl logs --previous, because the current container may not have printed anything yet. Then run kubectl describe pod and read the Last State block: its Reason and Exit Code tell you whether the process exited with an error code, was killed, or was restarted by a failing probe. kubectl get events for the namespace shows probe failures and back-off messages in time order.\n\nTo fix, correct the root cause shown in the previous logs, such as a wrong DATABASE_URL or a missing mounted secret, and roll out a new revision. Do not paper over the loop by deleting pods, because the new pods run the same broken spec.\n\nTo prevent, make the application fail fast with a clear message, set probes with realistic initialDelaySeconds, and alert on restart counts rising, so the loop is caught before users notice.",
    "commands": [
      "kubectl logs pod/payments-worker-7d9f -n billing --previous",
      "kubectl describe pod payments-worker-7d9f -n billing",
      "kubectl get events -n billing --sort-by=.lastTimestamp"
    ],
    "tags": [
      "kubernetes",
      "crashloopbackoff",
      "logs",
      "kubelet"
    ],
    "flow": {
      "title": "Diagnosing a CrashLoopBackOff",
      "steps": [
        {
          "t": "Pod shows CrashLoopBackOff",
          "d": "kubectl get pods shows RESTARTS climbing and a growing wait between attempts.",
          "k": "check"
        },
        {
          "t": "Read logs of the previous container",
          "d": "kubectl logs --previous returns the output of the container that actually crashed.",
          "k": "cmd"
        },
        {
          "t": "Inspect Last State in describe",
          "d": "The reason and exit code show whether the process failed, was killed, or failed a probe.",
          "k": "cmd"
        },
        {
          "t": "Fault in app, probe or config",
          "d": "The process exits at startup because of a missing variable, bad config, or a failing liveness probe.",
          "k": "bad"
        },
        {
          "t": "Fix config and roll out revision",
          "d": "Correct the root cause in the pod template and let the Deployment create a new ReplicaSet.",
          "k": "cmd"
        },
        {
          "t": "Restarts stop, pod Running",
          "d": "The restart count stops rising and the backoff resets after 10 minutes of healthy running.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K02",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Pending pod on a mostly idle cluster",
    "scenario": "A batch job named report-gen was submitted at 14:05 and its pod has been Pending for 20 minutes. The cluster has 12 worker nodes and the Grafana dashboard shows each node averaging about 30 percent CPU, so there seems to be plenty of room. kubectl describe pod report-gen-x7k2 shows the event Warning FailedScheduling default-scheduler 0/12 nodes are available: 9 Insufficient cpu, 3 node(s) had untolerated taint. The pod requests cpu of 6, and after other workloads' requests are counted the largest free slice on any node is about 3.5 CPU.",
    "question": "Why will the scheduler not place the pod when the nodes look mostly idle, and what should the team change?",
    "options": [
      "The scheduler places pods against the sum of container CPU requests subtracted from each node's allocatable capacity, not live utilisation, so a 6 CPU request fits on no node; right-size the request or add capacity (check the event with kubectl describe pod).",
      "The scheduler reads the Prometheus utilisation numbers, which are stale at 30 percent, so the team should wait for the metrics pipeline to refresh; run kubectl top nodes every five minutes and restart the scheduler once the averages drop below 50 percent so the pod can be bound to a node with room.",
      "One node is down and the scheduler is waiting for it to recover, so cordon the three tainted nodes with kubectl cordon, restart the kube-scheduler static pod on the control plane, and clear the queue by deleting each pending pod so it re-enters the scheduling cycle with a fresh timestamp.",
      "The container image is too large to be pulled onto any node within the scheduling timeout, so slim the image, push it to a closer registry mirror, and set imagePullPolicy to IfNotPresent so each node caches the layers before the scheduler binds the pod."
    ],
    "answer": 0,
    "why": [
      "Correct: the scheduler compares the 6 CPU request with the largest free allocatable slice of about 3.5 CPU and ignores live utilisation, so the pod stays Pending until the request shrinks or capacity is added.",
      "Wrong: the default scheduler never reads live utilisation from a metrics pipeline when it binds a pod; the misconception is that actual CPU use is what counts for placement.",
      "Wrong: the event names an untolerated taint on three nodes, not a failed node; the misconception is that FailedScheduling always means a broken node.",
      "Wrong: an image pull problem appears after binding as ErrImagePull or ImagePullBackOff on the container status, not as a scheduling event; the misconception is confusing scheduling with the pull phase."
    ],
    "explanation": "The kube-scheduler decides placement from the spec, not from live metrics. For each candidate node it checks whether the node's allocatable CPU and memory minus the sum of requests of pods already bound to it can hold the new pod's requests, and it also checks taints, tolerations, node affinity, pod affinity and volume binding. A node that is 30 percent busy can still be full from the scheduler's point of view if the running pods have requested most of its capacity, which is common when requests are set far above real usage.\n\nTo confirm, read the event on the pending pod and compare the requested CPU with the free allocatable per node. kubectl describe node lists Allocated resources with the total requests, and kubectl describe pod shows the events in order. The message 0/12 nodes are available: 9 Insufficient cpu means nine nodes lack free requested CPU, and the three taint messages mean the remaining nodes are excluded by taints the pod does not tolerate.\n\nTo fix, either reduce the request to a realistic value based on observed usage, add nodes with enough allocatable CPU, or add a toleration and affinity only if the pod is supposed to run on the tainted nodes. Do not treat the utilisation graph as proof of free capacity.\n\nTo prevent, set requests from measured percentiles, use the Vertical Pod Autoscaler in recommendation mode, and alert on pods pending longer than a few minutes.",
    "commands": [
      "kubectl describe pod report-gen-x7k2 -n batch",
      "kubectl describe node worker-04 | grep -A8 'Allocated resources'",
      "kubectl get nodes -o wide"
    ],
    "tags": [
      "kubernetes",
      "scheduler",
      "requests",
      "pending"
    ],
    "flow": {
      "title": "Pending pod: scheduling failure path",
      "steps": [
        {
          "t": "Pod stays Pending for 20 minutes",
          "d": "kubectl get pods shows Pending while the dashboard shows nodes mostly idle.",
          "k": "check"
        },
        {
          "t": "Read FailedScheduling event",
          "d": "kubectl describe pod shows 0/12 nodes available with Insufficient cpu and taint reasons.",
          "k": "cmd"
        },
        {
          "t": "Compare requests with allocatable",
          "d": "Allocated resources per node show summed requests, not live usage, filling each node.",
          "k": "cmd"
        },
        {
          "t": "Requests exceed free slice",
          "d": "The 6 CPU request is larger than the 3.5 CPU free on any node, so no node fits.",
          "k": "bad"
        },
        {
          "t": "Right-size request or add capacity",
          "d": "Set the request from measured percentiles or add a node pool with enough allocatable CPU.",
          "k": "cmd"
        },
        {
          "t": "Pod scheduled and Running",
          "d": "The scheduler finds a node with enough requested headroom and binds the pod.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K03",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "General",
    "title": "ImagePullBackOff after credential rotation",
    "scenario": "After the security team rotated the credentials for registry.internal.example.com on Monday, the checkout pods in namespace shop stopped starting. kubectl get pods shows ErrImagePull and then ImagePullBackOff, and kubectl describe pod reports Failed to pull image registry.internal.example.com/shop/checkout:2.14.0: unauthorized: authentication required. The Deployment references the pull secret regcred, but that secret was created in the default namespace last year and the shop namespace only has an old copy. Namespaces that re-created their secret after the rotation are healthy.",
    "question": "Which statement correctly explains the failure and the fix?",
    "options": [
      "The image layers cannot be stored because the node disk is full, which surfaces as an authentication error; prune unused images on each node with crictl rmi, check df -h on the worker, and then retry the pull by deleting the failing pods so the scheduler places them on another node.",
      "The CNI plugin cannot reach the registry from the pod network after the rotation; restart the CNI daemonset with kubectl rollout restart, reconfigure the pod CIDR to a routable block, and check the kube-proxy iptables rules for drops on egress to registry.internal.example.com port 443.",
      "The container memory limit is too low for the image unpack step, so the kubelet abandons the pull; raise the memory limit on the Deployment to at least 2Gi with kubectl set resources, then delete the pods so the new limit applies before the next pull attempt.",
      "The kubelet uses the pod's imagePullSecrets, a docker-registry secret in the pod's own namespace; shop's regcred still holds pre-rotation credentials, so replace it with the rotated credentials."
    ],
    "answer": 3,
    "why": [
      "Wrong: a full disk fails with no-space errors, not unauthorized; the misconception is that any pull failure is node storage.",
      "Wrong: the pull reached the registry and was refused with an authentication error, so the network path works; the misconception is that failed pulls are connectivity issues.",
      "Wrong: memory limits do not affect registry authentication and the kubelet does not abandon pulls for that reason; the misconception is that resource settings explain registry errors.",
      "Correct: the kubelet presents the credentials of the pull secret in the pod's own namespace, and shop's regcred still holds pre-rotation credentials, so replacing that Secret with the rotated ones fixes the unauthorized response."
    ],
    "explanation": "When a pod needs an image from a private registry, the kubelet asks the container runtime to pull the image with credentials taken from the pod's imagePullSecrets, or from the imagePullSecrets of its ServiceAccount. Those secrets are read from the pod's own namespace only, so a secret with the same name in another namespace is invisible to the pod. A Secret that still holds pre-rotation credentials is refused by the registry with unauthorized, which shows as ErrImagePull and then ImagePullBackOff while the retry delay grows.\n\nTo confirm, run kubectl describe pod and read the Failed to pull image message, then check which secrets the pod and its ServiceAccount reference with kubectl get pod -o yaml and kubectl get serviceaccount default -n shop -o yaml. Read shop's own copy with kubectl get secret regcred -n shop -o yaml. Because it exists, a plain kubectl create secret with the same name would fail with AlreadyExists, so the stale data has to be replaced, not created. The copy in default is never used by shop's pods.\n\nTo fix, log in with the rotated credentials so that a docker config file holds them (docker login with --password-stdin keeps the password out of shell history), then write that file into the Secret: kubectl create secret generic regcred -n shop --type=kubernetes.io/dockerconfigjson --from-file=.dockerconfigjson=$HOME/.docker/config.json --dry-run=client -o yaml | kubectl apply -f -. The apply overwrites the stale data in place, and then you delete the failing pods so the replacements pull with the new credential.\n\nTo prevent, manage pull secrets through the same automation as the rotation, and add a monitor for ImagePullBackOff events per namespace so a rotation that misses one namespace is caught quickly.",
    "commands": [
      "kubectl describe pod checkout-5c9f8b7d4-2hx9q -n shop",
      "kubectl get secret regcred -n shop -o yaml",
      "kubectl create secret generic regcred -n shop --type=kubernetes.io/dockerconfigjson --from-file=.dockerconfigjson=$HOME/.docker/config.json --dry-run=client -o yaml | kubectl apply -f -"
    ],
    "tags": [
      "kubernetes",
      "imagepullbackoff",
      "registry",
      "secrets"
    ],
    "flow": {
      "title": "ImagePullBackOff with registry auth error",
      "steps": [
        {
          "t": "Pod in ImagePullBackOff",
          "d": "kubectl get pods shows ErrImagePull then ImagePullBackOff with a growing delay.",
          "k": "check"
        },
        {
          "t": "Read the pull error in describe",
          "d": "Events show unauthorized: authentication required from the registry.",
          "k": "cmd"
        },
        {
          "t": "Check pod and ServiceAccount secrets",
          "d": "imagePullSecrets on the pod or ServiceAccount point to a secret name in the namespace.",
          "k": "cmd"
        },
        {
          "t": "Shop secret holds stale credentials",
          "d": "regcred in shop still has pre-rotation credentials, and the default copy is not visible to shop.",
          "k": "bad"
        },
        {
          "t": "Replace shop secret with rotated creds",
          "d": "Write the rotated docker config into shop regcred with an apply, without typing the password on the command line.",
          "k": "cmd"
        },
        {
          "t": "Replacement pods pull and run",
          "d": "The next pull is authorised and the pods reach Running.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K04",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "OOMKilled with free node memory",
    "scenario": "The order-service pods have restarted about every 40 minutes since Tuesday. kubectl describe pod order-service-6b8c9 shows Last State Terminated with Reason OOMKilled and Exit Code 137, and the container spec sets limits.memory to 1Gi. free -m on the worker shows 38 GiB free, and kubectl describe node shows no MemoryPressure condition. Grafana shows container_memory_working_set_bytes climbing from 600Mi to the 1Gi limit and then dropping back, repeating in a sawtooth.",
    "question": "Why is the container killed while the node has so much free memory, and what is the correct response?",
    "options": [
      "The node is running out of memory and the kubelet is killing the container to free space; add worker nodes, raise the cluster autoscaler maximum, and check kubectl describe node for MemoryPressure every ten minutes until the free memory on each worker grows again.",
      "The container reached its own memory limit, so the kernel OOM killer acted inside its cgroup and exit code 137 is SIGKILL; node free memory does not matter, so fix the leak or raise the limit (confirm in kubectl describe pod Last State and the container working set).",
      "The memory request is set too low, so the scheduler packs the pod onto a crowded node; raise the request to match the 1Gi limit with kubectl set resources so the pod is never evicted for memory, and confirm the QoS class changes from Burstable to Guaranteed afterwards.",
      "The liveness probe is failing on memory thresholds and the kubelet kills the container when the probe fails; remove it with kubectl patch and rely on readiness only, since the kubelet restarts containers only on liveness failures that match the memory threshold."
    ],
    "answer": 1,
    "why": [
      "Wrong: node-pressure eviction marks the pod Evicted with a MemoryPressure reason, and the host shows 38 GiB free in free -m; the misconception is that every OOM is node exhaustion.",
      "Correct: the container exceeded its memory limit, the kernel OOM killer acts within that cgroup, and node free memory is irrelevant to that decision.",
      "Wrong: requests drive placement, not the kill decision for a running container; the misconception is that a higher request prevents reaching the limit.",
      "Wrong: a liveness probe restarts a container on probe failure but does not set OOMKilled as the reason; the misconception is that probe failure and memory kill are the same mechanism."
    ],
    "explanation": "A container memory limit is enforced by the kernel through the cgroup memory controller, which enforces the cgroup v2 memory limit, memory.max; the kernel accounts the container's memory against that limit, and the working set metric is a sampled and incomplete view of that usage. When the workload needs more memory than the limit, the kernel's OOM handling kills a process inside that cgroup, and the container runtime records the termination with reason OOMKilled and exit code 137, which is 128 plus SIGKILL signal 9. This is independent of how much memory the node has free. Node-pressure eviction is a different mechanism: the kubelet removes pods when the node itself runs low, and those pods are reported as Evicted.\n\nTo confirm, run kubectl describe pod and read Last State, then compare container_memory_working_set_bytes with the configured limit in your metrics system and check kubectl top pod over time. A sawtooth that flattens at the limit points to a leak or an undersized limit, while a steady climb that never plateaus points to unbounded growth such as a cache without eviction.\n\nTo fix, find the allocation that grows, such as an unbounded in-memory cache or a leak, and fix it; or raise the limit to the observed peak plus headroom. For a JVM, do not set a heap larger than the container limit, and reduce or remove a fixed -Xmx so the heap is sized from the container limit, using native memory tracking to see non-heap usage.\n\nTo prevent, set requests close to typical use, alert on working set reaching 85 percent of the limit, and load test with production-like data before each release.",
    "commands": [
      "kubectl describe pod order-service-6b8c9 -n orders",
      "kubectl top pod order-service-6b8c9 -n orders --containers",
      "kubectl get pod order-service-6b8c9 -n orders -o jsonpath='{.status.containerStatuses[0].lastState}'"
    ],
    "tags": [
      "kubernetes",
      "oomkilled",
      "memory",
      "cgroups"
    ],
    "flow": {
      "title": "OOMKilled despite free node memory",
      "steps": [
        {
          "t": "Pod restarts every ~40 minutes",
          "d": "kubectl get pods shows RESTARTS rising while the node reports plenty of free memory.",
          "k": "check"
        },
        {
          "t": "Read Last State reason",
          "d": "describe shows Reason OOMKilled and Exit Code 137 for the container.",
          "k": "cmd"
        },
        {
          "t": "Compare working set with limit",
          "d": "The working set climbs to the 1Gi limit and drops, forming a sawtooth in metrics.",
          "k": "cmd"
        },
        {
          "t": "Container hits its own memory.max",
          "d": "The kernel kills the process inside the container cgroup; node free memory is irrelevant.",
          "k": "bad"
        },
        {
          "t": "Fix leak or raise limit",
          "d": "Remove the unbounded growth, or set the limit to observed peak plus headroom.",
          "k": "cmd"
        },
        {
          "t": "Working set stays below limit",
          "d": "The container runs without OOMKilled and restarts stop.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K05",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Latency with CPU usage under the limit",
    "scenario": "The search-api service has p99 latency of 2.1 seconds, up from 180 ms last week. Its container sets resources.limits.cpu to 500m and resources.requests.cpu to 250m. The CPU usage panel averages about 40 percent of the limit, so nobody suspected CPU at first. Querying the metrics shows container_cpu_cfs_throttled_periods_total is 38 percent of container_cpu_cfs_periods_total, and cpu.stat inside the container reports a large nr_throttled count.",
    "question": "What is the most likely explanation for the latency, and how should it be fixed?",
    "options": [
      "Noisy neighbour memory pressure on the node is swapping the pod's heap; check vmstat for swap-in activity on the worker, set memory requests equal to limits on every pod on the node, and move search-api to a dedicated tainted node pool so no other tenant shares the host.",
      "CFS quota throttling: the 500m limit is enforced as a quota per 100 ms period, so parallel bursts exhaust it early and the process pauses despite low average use; confirm with the throttled ratio and nr_throttled, then raise or remove the limit.",
      "The CPU request of 250m is too high relative to actual use, so the scheduler over-commits the node; lower the request to 50m with kubectl set resources, let the Vertical Pod Autoscaler recommend the new value, and expect more pods per node and lower p99 latency.",
      "Network egress saturation between search-api and its database; enable a larger NIC ring buffer with ethtool -G, check the queue discipline with tc qdisc, and move the pods to a separate network zone with more bandwidth to reduce the database round trip time."
    ],
    "answer": 1,
    "why": [
      "Wrong: memory swapping shows swap-in and major faults rather than a throttled-periods ratio; the misconception is that any slowdown with spare CPU must be a memory issue.",
      "Correct: the CFS quota is enforced per period, so bursty parallel work is throttled even when the 40 percent average looks healthy.",
      "Wrong: requests affect scheduling and sharing, not the hard cap, so lowering the request leaves the limit unchanged; the misconception is that the request is the ceiling.",
      "Wrong: no network counter in the story points at throughput, and the throttled counters are a CPU signal; the misconception is that idle-looking CPU with slow responses must be network."
    ],
    "explanation": "Under the Linux CFS bandwidth controller, a CPU limit becomes a quota of CPU time per scheduling period, normally 100 ms. A container with a 500m limit may use 50 ms of CPU time in each period across all its threads. A workload that runs four threads in parallel can consume that 50 ms in about 12 ms of wall time, then it is throttled for the rest of the period. The average CPU use can look like 40 percent of the limit while individual requests stall for tens of milliseconds at a time, which adds up to a large p99 increase.\n\nTo confirm, read container_cpu_cfs_throttled_periods_total divided by container_cpu_cfs_periods_total over the incident window, and inside the container read cpu.stat at /sys/fs/cgroup/cpu.stat, where nr_throttled and throttled_usec rise while throttling is active. A ratio of tens of percent under a limit that looks unused is the signature of throttling.\n\nTo fix, raise the CPU limit to cover the parallel burst, or remove it while keeping a sensible request so the pod is still scheduled fairly, and reduce thread counts such as worker pool sizes so that parallelism matches the quota. Re-measure p99 after the change.\n\nTo prevent, alert on the throttled ratio rather than average CPU, size limits from load tests at peak, and review thread pool settings whenever the limit changes.",
    "commands": [
      "kubectl top pod search-api-5f7c9 -n search --containers",
      "kubectl exec search-api-5f7c9 -n search -- cat /sys/fs/cgroup/cpu.stat",
      "kubectl get pod search-api-5f7c9 -n search -o jsonpath='{.spec.containers[0].resources}'"
    ],
    "tags": [
      "kubernetes",
      "cpu",
      "throttling",
      "cfs"
    ],
    "flow": {
      "title": "Latency with CPU under the limit",
      "steps": [
        {
          "t": "p99 latency rose 2.1s from 180ms",
          "d": "The service slows while the average CPU panel shows about 40 percent of the limit.",
          "k": "check"
        },
        {
          "t": "Read throttled periods ratio",
          "d": "container_cpu_cfs_throttled_periods_total is 38 percent of periods in the window.",
          "k": "cmd"
        },
        {
          "t": "Read cpu.stat inside container",
          "d": "nr_throttled and throttled time keep increasing under load.",
          "k": "cmd"
        },
        {
          "t": "Parallel burst exhausts 500m quota",
          "d": "Threads use the period quota early, then the process is paused until the next period.",
          "k": "bad"
        },
        {
          "t": "Raise or remove limit, tune threads",
          "d": "Set a limit that covers the burst, keep the request, and align worker pool sizes.",
          "k": "cmd"
        },
        {
          "t": "p99 back to baseline",
          "d": "Throttled periods drop near zero and latency returns to about 180 ms.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K06",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "General",
    "title": "New pods Running but 0/1 Ready during deploy",
    "scenario": "A deploy of inventory-api moved from 3 to 6 replicas. Five minutes later kubectl get pods shows the new pods as Running with RESTARTS 0 but READY 0/1, and the old pods are still serving. kubectl get endpointslices shows the new pod IPs listed with conditions ready false. kubectl describe pod inventory-api-7c5 shows Warning Unhealthy: Readiness probe failed: Get http://10.2.3.14:8080/healthz/ready: connect: connection refused, while the probe is configured on a different port than the app listens on.",
    "question": "What do the new pods' state and the EndpointSlice tell you about traffic and restarts?",
    "options": [
      "The readiness probe failure restarts the container, which is why RESTARTS would climb; remove the readiness probe with kubectl patch so the pod serves traffic without a restart loop, then add a liveness probe on port 8081 so the kubelet keeps the container healthy.",
      "The Service selector does not match the new pods, so they are excluded from the endpoints entirely; relabel the Deployment template with kubectl label to app=inventory-api, then delete the endpoints object so the endpoints controller rebuilds it from the matching pods.",
      "A kube-proxy bug leaves stale iptables rules, so new endpoints are never programmed; restart kube-proxy on every node with kubectl rollout restart daemonset/kube-proxy and check the iptables-save output for the new pod IPs before resuming the rollout.",
      "A failed readiness probe sets Ready false, so the EndpointSlice marks the pod ready false and the Service stops sending it new connections; the kubelet does not restart it for readiness failures; confirm with kubectl get endpointslices -l kubernetes.io/service-name=inventory-api -o yaml that the address shows ready false."
    ],
    "answer": 3,
    "why": [
      "Wrong: readiness failures never restart a container, since restarts come from liveness failures; the misconception is that readiness and liveness are the same mechanism.",
      "Wrong: if the selector did not match, the pod IPs would be missing from the EndpointSlice, but here they are listed with ready false; the misconception is that every missing-traffic symptom is a selector issue.",
      "Wrong: kube-proxy programs only ready endpoints, so stale rules do not explain an intentionally not-ready pod; the misconception is that kube-proxy decides readiness.",
      "Correct: readiness gates eligibility for new traffic, and the EndpointSlice ready condition plus the probe events show the failing probe while the container keeps running."
    ],
    "explanation": "A pod's Ready condition is driven by its readiness probe. When the probe fails, the kubelet sets the Ready condition to false, and the endpoint controller marks that pod's entry in the EndpointSlice with ready false. kube-proxy and other consumers stop sending new connections to endpoints that are not ready. The container is not restarted, because readiness only gates traffic; a failing liveness probe is what causes a restart. Connections that were already established may continue, so readiness is not a hard cut-off for existing sessions.\n\nTo confirm, run kubectl get endpointslices -l kubernetes.io/service-name=inventory-api -o yaml and read the conditions ready field for each address, then run kubectl describe pod and read the Readiness probe failed event. Compare the probe path, port and timeoutSeconds with what the application actually serves, for example by calling the endpoint from inside the pod.\n\nTo fix, correct the probe port or path, or fix the application endpoint so it returns success once it can serve traffic, and roll the Deployment again. Keep the probe separate from liveness, so a slow start does not restart the container.\n\nTo prevent, add a startupProbe for slow starts, run the readiness path in CI against a staging build, and alert when a rollout leaves pods not ready for longer than a set threshold.",
    "commands": [
      "kubectl get endpointslices -l kubernetes.io/service-name=inventory-api -o yaml",
      "kubectl describe pod inventory-api-7c5 -n inventory",
      "kubectl get pods -n inventory -l app=inventory-api -o wide"
    ],
    "tags": [
      "kubernetes",
      "readiness",
      "endpointslice",
      "probes"
    ],
    "flow": {
      "title": "Pods Running but not Ready",
      "steps": [
        {
          "t": "New pods 0/1 Ready after deploy",
          "d": "kubectl get pods shows Running with READY 0/1 and no restarts.",
          "k": "check"
        },
        {
          "t": "Check EndpointSlice ready conditions",
          "d": "EndpointSlice lists the pod IPs with conditions ready false.",
          "k": "cmd"
        },
        {
          "t": "Read Readiness probe failed event",
          "d": "describe shows connection refused on the probe port.",
          "k": "cmd"
        },
        {
          "t": "Probe targets wrong port or path",
          "d": "The probe calls 8080 while the application listens on another port.",
          "k": "bad"
        },
        {
          "t": "Correct probe and roll out",
          "d": "Fix the port or path in the readiness probe and redeploy.",
          "k": "cmd"
        },
        {
          "t": "Pods Ready, traffic shifts over",
          "d": "EndpointSlice marks them ready and the Service sends them new traffic.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K07",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Service with no endpoints",
    "scenario": "The checkout service calls payments.prod.svc.cluster.local and gets connection refused or timeouts intermittently from every caller. kubectl get endpoints payments -n prod returns a row with no addresses, shown as <none> in the ENDPOINTS column. kubectl get svc payments -n prod -o yaml shows spec.selector app: payments-api, while kubectl get pods -n prod --show-labels reports the pods with labels app=payments,tier=backend. The Deployment was renamed from payments-api to payments last sprint.",
    "question": "What is the root cause, and how do you confirm it before changing anything?",
    "options": [
      "The Service selector app=payments-api matches no pod labels, so the Endpoints object is empty and kube-proxy has no backends; compare the selector with kubectl get pods --show-labels, then fix the selector or labels; also check targetPort and that the pods are Ready.",
      "CoreDNS lost the payments record, so the name resolves to a stale address; restart the CoreDNS deployment with kubectl rollout restart, flush caches on every node with systemctl restart systemd-resolved, and rerun nslookup payments.prod.svc.cluster.local from a checkout pod.",
      "A NetworkPolicy in the prod namespace drops traffic from checkout, so the endpoints look empty to callers; add an ingress rule allowing checkout pods on port 8080, then verify with kubectl describe networkpolicy and a curl from the checkout namespace.",
      "The ClusterIP range is exhausted, so the Service has no usable address to route through; expand the service CIDR in the kube-apiserver flags, delete the Service and recreate it so it receives a new ClusterIP, then update every caller config to the new address."
    ],
    "answer": 0,
    "why": [
      "Correct: an empty Endpoints object means no pod matches the selector or none is Ready, and comparing the selector with the pod labels confirms the mismatch.",
      "Wrong: DNS would still return the Service ClusterIP and the endpoints would still be empty; the misconception is that connection refused on a Service name is a DNS fault.",
      "Wrong: a NetworkPolicy never removes addresses from Endpoints, which are empty before any traffic is filtered; the misconception is that policies change endpoint membership.",
      "Wrong: an exhausted range blocks allocating a new ClusterIP, not an existing Service with an empty Endpoints list; the misconception is confusing address allocation with backend selection."
    ],
    "explanation": "A ClusterIP Service forwards traffic to the addresses in its Endpoints or EndpointSlices. Those addresses are the IPs of pods that match the Service selector and are Ready. If the selector labels match no pod, the endpoint controller leaves the list empty, and kube-proxy programs no backends, so connections to the ClusterIP are refused or time out. A rename of a Deployment label is a common cause, because the Service selector was not updated with it.\n\nTo confirm, compare the selector in kubectl get svc payments -n prod -o yaml against the labels shown by kubectl get pods -n prod --show-labels. Check the targetPort against the container port too, and check whether the matching pods are Ready, because a not-ready pod is also excluded. An empty ENDPOINTS column with pods running is the signature of a selector mismatch.\n\nTo fix, either update the Service selector to match the current labels, or restore the labels on the pods, preferring whichever matches the team's labelling standard. Verify with kubectl get endpoints payments -n prod again and an in-cluster curl to the ClusterIP.\n\nTo prevent, manage Service selectors and pod labels from the same Helm values, and add a CI check that every Service in a chart selects at least one pod in a dry-run render.",
    "commands": [
      "kubectl get endpoints payments -n prod",
      "kubectl get svc payments -n prod -o yaml",
      "kubectl get pods -n prod --show-labels"
    ],
    "tags": [
      "kubernetes",
      "service",
      "selector",
      "endpoints"
    ],
    "flow": {
      "title": "Service with empty endpoints",
      "steps": [
        {
          "t": "Callers get refused or timeouts",
          "d": "Requests to the payments Service name fail from every namespace.",
          "k": "check"
        },
        {
          "t": "Check Endpoints for addresses",
          "d": "kubectl get endpoints shows <none> for payments in prod.",
          "k": "cmd"
        },
        {
          "t": "Compare selector with pod labels",
          "d": "The Service selects app=payments-api while pods carry app=payments.",
          "k": "cmd"
        },
        {
          "t": "Selector matches no pods",
          "d": "The rename left the Service selector pointing at labels that no pod has.",
          "k": "bad"
        },
        {
          "t": "Align selector or labels",
          "d": "Update the Service selector to the current labels and apply it.",
          "k": "cmd"
        },
        {
          "t": "Endpoints populated, calls succeed",
          "d": "The endpoints list shows pod IPs and callers succeed.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K08",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "ndots:5 causing DNS query storm",
    "scenario": "Partner callbacks from billing-worker pods to api.partner.com show 5 to 15 ms of extra DNS latency since a cluster upgrade, and CoreDNS QPS jumped from about 2,000 to 18,000. Inside a pod, cat /etc/resolv.conf shows search billing.svc.cluster.local svc.cluster.local cluster.local and options ndots:5. A tcpdump on the node shows queries for api.partner.com.billing.svc.cluster.local, api.partner.com.svc.cluster.local and api.partner.com.cluster.local returning NXDOMAIN before the final absolute lookup.",
    "question": "Why does one external hostname generate so many DNS queries, and which fix removes the load at the source?",
    "options": [
      "CoreDNS is running out of memory and retries every query over UDP; switch CoreDNS to TCP-only upstreams with the forward plugin, raise its memory limit to 4Gi with kubectl edit deployment coredns, and watch the SERVFAIL rate in the coredns metrics for a day.",
      "UDP queries are slower than TCP, so each lookup waits for a retransmit; force TCP for all pod DNS by editing the kubelet clusterDNS settings on every node, restart kubelet.",
      "With ndots:5, a name with fewer than five dots is tried against each search domain first, so one external lookup sends several NXDOMAIN queries; use a trailing-dot FQDN or a lower ndots via dnsConfig, and consider NodeLocal DNSCache.",
      "The cluster-wide search domains are the bug; delete the search line from every node's resolv.conf, disable search domains for the whole cluster in the CoreDNS Corefile, and re-add only svc.cluster.local for billing workloads that need short names."
    ],
    "answer": 2,
    "why": [
      "Wrong: the extra queries come from client-side search expansion, not from CoreDNS retries under memory pressure; the misconception is that server load always indicates a server fault.",
      "Wrong: DNS uses UDP by default and forcing TCP does not reduce the query count; the misconception is that transport choice explains the number of queries.",
      "Correct: names under the ndots threshold are expanded through the search list before the absolute name, producing several NXDOMAIN answers per lookup; an FQDN or lower ndots removes them at the client.",
      "Wrong: removing search domains breaks short in-cluster Service names such as payments.prod; the misconception is that the search list is pure overhead to remove for all workloads."
    ],
    "explanation": "The resolver in each pod uses /etc/resolv.conf. The ndots option sets how many dots a name must contain before it is tried as an absolute name first. With ndots:5, a name such as api.partner.com with only two dots is tried against each search domain first, so the resolver sends api.partner.com.billing.svc.cluster.local, then the svc and cluster variants, and only then the bare name. Each failed variant is an NXDOMAIN answer that still counts as a query, so one external call can become four or more upstream queries, and the load multiplies across every pod.\n\nTo confirm, run cat /etc/resolv.conf inside a pod and check the ndots value. Run nslookup api.partner.com from the pod and capture traffic on the node with tcpdump on port 53 to see the search expansions. Compare CoreDNS QPS and NXDOMAIN rates before and after the upgrade in your metrics.\n\nTo fix, use a fully qualified name with a trailing dot in the application configuration, or set dnsConfig with a lower ndots on the affected pods, and deploy NodeLocal DNSCache so repeated lookups are served from a local cache. Keep the search domains, because in-cluster Service names depend on them.\n\nTo prevent, set ndots deliberately in a shared pod template, track NXDOMAIN rate as an SLO signal, and review dependencies that call external hosts from pods that set ndots:5.",
    "commands": [
      "kubectl exec billing-worker-6d4f8 -n billing -- cat /etc/resolv.conf",
      "kubectl exec billing-worker-6d4f8 -n billing -- nslookup api.partner.com",
      "kubectl get pod billing-worker-6d4f8 -n billing -o yaml"
    ],
    "tags": [
      "kubernetes",
      "dns",
      "ndots",
      "coredns"
    ],
    "flow": {
      "title": "ndots causing a DNS query storm",
      "steps": [
        {
          "t": "External calls show extra DNS latency",
          "d": "Partner callbacks add 5 to 15 ms and CoreDNS QPS rose about 9x.",
          "k": "check"
        },
        {
          "t": "Read resolv.conf in the pod",
          "d": "The file shows search domains and options ndots:5.",
          "k": "cmd"
        },
        {
          "t": "Capture queries on the node",
          "d": "tcpdump shows search-domain variants returning NXDOMAIN first.",
          "k": "cmd"
        },
        {
          "t": "Name expands through search list",
          "d": "A two-dot name is tried against each search domain before the absolute name.",
          "k": "bad"
        },
        {
          "t": "Trailing dot or lower ndots",
          "d": "Use an FQDN with a trailing dot or set dnsConfig ndots for these pods.",
          "k": "cmd"
        },
        {
          "t": "QPS drops, latency returns",
          "d": "Queries per lookup fall to one and the added latency disappears.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K09",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "General",
    "title": "Node NotReady with pods still Running",
    "scenario": "At 02:40 worker-12 changed to NotReady in kubectl get nodes, but the pods scheduled on it, including api-7f and cache-2, still showed Running with their old ages for several minutes. kubectl describe node worker-12 shows the Ready condition as Unknown with reason NodeStatusUnknown and message Kubelet stopped posting node status. The API server is healthy, and systemctl status kubelet on the node shows the kubelet process stopped at 02:31, so no heartbeat has arrived since then.",
    "question": "Which sequence of controller actions explains the pods remaining Running for minutes, and what decides when they are evicted?",
    "options": [
      "The API server deletes all pods on a node the moment its condition changes to NotReady, so pods still Running mean the control plane is failing; restart the kube-apiserver static pods on the control-plane nodes and rerun kubectl get nodes to confirm.",
      "The scheduler holds pods on a NotReady node until disk pressure clears; free disk space on worker-12 with du and docker prune, run kubectl cordon, then wait for the scheduler to release the pods, which normally takes about ninety seconds once the disk is below 85 percent.",
      "The kubelet stopped renewing its Lease and status, so the node controller marks the node Unknown or NotReady and adds the unreachable taint; default tolerationSeconds of 300 means pods are evicted only after about five minutes (confirm with kubectl describe node and the kubelet journal).",
      "Pods on the node are removed only when the kubelet reports an OOM event, so an unreported crash keeps them Running; enable kubelet eviction thresholds with a higher memory.available value and check kubectl get events for OOMKilled reasons on worker-12."
    ],
    "answer": 2,
    "why": [
      "Wrong: the API server does not delete pods when a node changes condition; the misconception is that NotReady triggers immediate deletion.",
      "Wrong: the scheduler does not hold running pods, and disk pressure is not the cause here; the misconception is that NotReady nodes are frozen by the scheduler.",
      "Correct: heartbeats stop, so the node controller marks the node Unknown and adds the unreachable taint; the default toleration of 300 seconds delays eviction for about five minutes.",
      "Wrong: OOM reports are not how pods on a dead node are removed; the misconception is that a crash report is required before eviction."
    ],
    "explanation": "A kubelet renews a Lease object in the kube-node-lease namespace and posts node status to the API server periodically. When those heartbeats stop, the node controller in the controller manager waits for a grace period, then sets the Ready condition to Unknown and adds the node.kubernetes.io/unreachable taint. The default toleration of 300 seconds for that taint means pods keep running for about five minutes before the taint manager evicts them, which protects workloads from brief network blips. A different failure, such as an unhealthy container runtime or PLEG not healthy, leaves the kubelet alive and still heartbeating, so the node reports Ready False with the kubelet's own message instead of Unknown.\n\nTo confirm, run kubectl describe node worker-12 and read the Conditions and Taints, then kubectl get lease worker-12 -n kube-node-lease -o yaml to see when the lease was last renewed. On the node, systemctl status kubelet and journalctl -u kubelet show whether the process stopped or only reports runtime errors. Here the process stopped at 02:31, so Ready Unknown and the unreachable taint are the expected result.\n\nTo fix, restart or repair the kubelet on worker-12 if the node can be recovered, or cordon and drain it if it cannot. For a runtime problem, repair the container runtime first and confirm that Ready returns to True. Do not force-delete pods while containers may still run on the node, because the same workload could run twice.\n\nTo prevent, alert on stale Lease renewals and on Ready Unknown, and tune tolerationSeconds for critical workloads when faster or slower failover is needed.",
    "commands": [
      "kubectl describe node worker-12",
      "kubectl get node worker-12 -o jsonpath='{.spec.taints}'",
      "journalctl -u kubelet --since '02:30' --no-pager"
    ],
    "tags": [
      "kubernetes",
      "node",
      "notready",
      "eviction"
    ],
    "flow": {
      "title": "Node NotReady and delayed eviction",
      "steps": [
        {
          "t": "Node shows NotReady",
          "d": "kubectl get nodes reports worker-12 NotReady while pods still show Running.",
          "k": "check"
        },
        {
          "t": "Read node conditions and taints",
          "d": "Ready is Unknown and the unreachable taint is present on the node.",
          "k": "cmd"
        },
        {
          "t": "Inspect kubelet process and journal",
          "d": "systemctl status kubelet shows the process stopped at 02:31, with no status posts since.",
          "k": "cmd"
        },
        {
          "t": "Heartbeats stopped, taint waits 300s",
          "d": "Pods keep their default tolerationSeconds of 300 before eviction.",
          "k": "bad"
        },
        {
          "t": "Restore kubelet or drain node",
          "d": "Recover the runtime or cordon and drain the node safely.",
          "k": "cmd"
        },
        {
          "t": "Pods rescheduled, node Ready",
          "d": "Workloads run on healthy nodes and the node reports Ready again.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K10",
    "cat": "k8s",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "Which pod the kubelet evicts first",
    "scenario": "A worker with 8 GiB of memory crosses the eviction threshold memory.available below 100Mi, and kubelet logs say it is attempting to reclaim memory. Three pods are on the node, all with default priority 0. web-a has no resources at all and uses 150Mi, which makes it BestEffort. batch-b sets requests.memory 500Mi and limits.memory 1Gi and uses 900Mi. cache-c sets requests and limits both to 1Gi and uses 1Gi.",
    "question": "Which pod does the kubelet evict first, and which rule decides that choice?",
    "options": [
      "batch-b, because it uses 900Mi against a 500Mi request, the largest overage; the kubelet ranks pods above their requests first, then by priority, then by overage (confirm with kubectl describe node and the eviction events).",
      "web-a, the BestEffort pod, because pods without any requests are always evicted before every other class, with no request its usage is compared against zero, so the kubelet removes it first on the node.",
      "cache-c, the Guaranteed pod, because it holds the largest absolute working set at 1Gi, and the kubelet evicts whichever pod uses the most memory on the node; its limits equal its requests, so its high usage makes it the first candidate to reclaim memory.",
      "The pod that has been running the longest, because the kubelet evicts pods in creation order so the newest workloads keep running during memory pressure; batch-b and web-a were created earlier than cache-c according to their creationTimestamp values."
    ],
    "answer": 0,
    "why": [
      "Correct: batch-b is 400Mi above its request, more than web-a's 150Mi overage, and the priorities are equal, so the kubelet ranks it first.",
      "Wrong: web-a exceeds its zero request by only 150Mi against batch-b's 400Mi, and the ranking uses overage, not QoS class; the misconception is that BestEffort is always first.",
      "Wrong: cache-c is within its 1Gi request and ranks last, because the kubelet does not rank by absolute usage; the misconception is that the largest consumer is evicted first.",
      "Wrong: node-pressure eviction does not use pod age; the misconception is that older or newer pods are evicted first."
    ],
    "explanation": "When a node is under memory pressure, the kubelet ranks the pods on that node for eviction. The ranking uses three keys in order: whether the pod's memory usage exceeds its memory requests, the pod's priority, and how far its usage exceeds its request. A pod with no request, such as BestEffort, counts as exceeding its request as soon as it uses any memory. QoS classes such as Guaranteed, Burstable and BestEffort are derived from the requests and limits, and they are a consequence of those settings rather than the ranking rule. A Guaranteed pod needs CPU and memory requests equal to limits in every container, and it is ranked last here because it stays within its request.\n\nTo confirm, read the node conditions with kubectl describe node, then list the pods with their QoS class using kubectl get pod with the qosClass field, and check the eviction events with kubectl get events --field-selector reason=Evicted. Compare each pod's working set with its request to see who is above it.\n\nTo fix, correct the requests so they match realistic usage, which makes the ranking reflect real need, and give critical pods a higher priority so they outrank batch work during pressure. Raising the eviction threshold is a short-term measure, not a fix.\n\nTo prevent, set memory requests from measured peaks for every container, use LimitRanges so no pod is BestEffort by accident, and alert on memory.available trending toward the threshold.",
    "commands": [
      "kubectl describe node worker-3",
      "kubectl get pods -n batch -o jsonpath='{.items[*].status.qosClass}'",
      "kubectl get events -n batch --field-selector reason=Evicted"
    ],
    "tags": [
      "kubernetes",
      "eviction",
      "qos",
      "memory"
    ],
    "flow": {
      "title": "Node-pressure eviction ranking",
      "steps": [
        {
          "t": "Node reports memory pressure",
          "d": "The kubelet logs show memory.available below the eviction threshold.",
          "k": "check"
        },
        {
          "t": "List pods with QoS and requests",
          "d": "Read each pod's qosClass and its memory request and usage.",
          "k": "cmd"
        },
        {
          "t": "Rank by usage above request",
          "d": "The kubelet first asks which pods exceed their requests.",
          "k": "cmd"
        },
        {
          "t": "Largest overage evicted first",
          "d": "batch-b is 400Mi over its request, more than web-a's 150Mi, so it goes first.",
          "k": "bad"
        },
        {
          "t": "Right-size requests, set priority",
          "d": "Align requests with real usage and set priority for critical pods.",
          "k": "cmd"
        },
        {
          "t": "Pressure clears, pods stable",
          "d": "Memory.available recovers and no further evictions occur.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K11",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "502s during rolling update termination",
    "scenario": "The orders-api Deployment rolls out 12 pods. During each rollout the load balancer logs show 502 responses and connection resets for 1 to 3 seconds per old pod termination, roughly 200 failed requests per rollout. Each pod has a readinessProbe on /ready with periodSeconds 5. The container runs a Python web server that exits immediately when it receives SIGTERM, and terminationGracePeriodSeconds is left at the default of 30 seconds.",
    "question": "What is the race that causes these 502s during termination, and what is the reliable fix?",
    "options": [
      "The rollout creates new pods too fast, so increase replicas to 20 with kubectl scale to spread the traffic, which dilutes the failures during each termination window; then reduce maxSurge to 0 once the new pods report Ready.",
      "The readiness probe period of 5 seconds is too slow, so reduce periodSeconds to 1 and failureThreshold to 1 so endpoints are removed as soon as the pod starts shutting down, and check the probe events with kubectl describe pod after each rollout.",
      "maxSurge is set too low so the new pods are not ready in time; raise maxSurge to 3 with kubectl patch, let the old pods drain while the new ones already serve traffic, and keep maxUnavailable at 1 so the rollout finishes in fewer steps.",
      "SIGTERM can reach the pod while kube-proxy or the load balancer still routes to it; add a preStop sleep of about 10 to 15 seconds, handle SIGTERM gracefully, and set terminationGracePeriodSeconds to cover both."
    ],
    "answer": 3,
    "why": [
      "Wrong: more replicas do not remove the race, since each terminating pod still gets SIGTERM while it still receives traffic; the misconception is that failures scale away with capacity.",
      "Wrong: the probe period controls how often readiness is checked, while endpoint removal propagates asynchronously; the misconception is that a faster probe removes a pod from routing instantly.",
      "Wrong: maxSurge controls extra pods during a rollout and does not change what happens to a terminating pod; the misconception is that the surge setting causes these drops.",
      "Correct: endpoint removal propagates asynchronously, so the pod can get SIGTERM while routes still point to it; a preStop delay and graceful SIGTERM handling close that window."
    ],
    "explanation": "When a pod is deleted, two things happen at nearly the same moment: the pod is marked Terminating and removed from endpoints, and the kubelet runs the preStop hook and then sends SIGTERM. Endpoint removal is propagated asynchronously to kube-proxy, ingress controllers and external load balancers, which each update their routes on their own schedule. For a short window after SIGTERM, some of them still send new connections to the pod. A process that exits immediately on SIGTERM drops those connections, which is where the 502 and connection reset errors come from.\n\nTo confirm, read the load balancer logs for 502 entries that cluster around the termination timestamps of each old pod, and compare them with the pod deletion events shown by kubectl get events. Check the Python handler and the container spec with kubectl get deployment -o yaml to see whether a preStop hook exists and what the grace period is.\n\nTo fix, add a preStop hook that sleeps for about 10 to 15 seconds so routes are updated before the process stops receiving work, make the application handle SIGTERM by stopping the listener and finishing in-flight requests, and set terminationGracePeriodSeconds to cover the sleep plus the drain. Setting maxUnavailable to 0 is a complementary choice that keeps capacity during rollouts.\n\nTo prevent, add a shutdown test to CI that sends SIGTERM under load and counts failed requests, and review the termination path whenever the server framework changes.",
    "commands": [
      "kubectl get deployment orders-api -n orders -o yaml",
      "kubectl get endpointslices -n orders -l kubernetes.io/service-name=orders-api",
      "kubectl logs orders-api-7c9d6-x2m8q -n orders --tail=50"
    ],
    "tags": [
      "kubernetes",
      "rollingupdate",
      "sigterm",
      "prestop"
    ],
    "flow": {
      "title": "502s during pod termination",
      "steps": [
        {
          "t": "502s during each rollout",
          "d": "The load balancer records 502 and resets for 1 to 3 seconds per old pod.",
          "k": "check"
        },
        {
          "t": "Check deployment lifecycle settings",
          "d": "Read the preStop hook and terminationGracePeriodSeconds in the Deployment.",
          "k": "cmd"
        },
        {
          "t": "Correlate with pod deletion events",
          "d": "Match 502 timestamps with the Terminating events for each old pod.",
          "k": "cmd"
        },
        {
          "t": "SIGTERM arrives before routes update",
          "d": "The process exits at once while proxies still route new connections to it.",
          "k": "bad"
        },
        {
          "t": "Add preStop sleep and drain handler",
          "d": "Sleep 10 to 15 seconds, then stop the listener and finish in-flight requests.",
          "k": "cmd"
        },
        {
          "t": "Rollouts complete with no 502s",
          "d": "The load balancer no longer sends traffic to terminating pods.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K12",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "General",
    "title": "Drain stuck on a PodDisruptionBudget",
    "scenario": "Node worker-7 needs a kernel patch, so the platform team runs kubectl drain worker-7 --ignore-daemonsets. The command prints evicting pod shop/checkout-5c9f and then repeats error when evicting pods/checkout-5c9f: Cannot evict pod as it would violate the pod's disruption budget every few seconds. kubectl get pdb -n shop shows MIN AVAILABLE 1 and ALLOWED DISRUPTIONS 0, and kubectl get deployment checkout -n shop shows one replica. The node has been cordoned for 40 minutes already.",
    "question": "Why is the drain stuck, and what is the correct way to unblock it?",
    "options": [
      "The cordon has not finished, so drain must wait for the node to stop accepting pods; uncordon worker-7 with kubectl uncordon, restart the kubelet with systemctl restart kubelet, then rerun kubectl drain once kubectl get pods -o wide shows no running pods on the node.",
      "ALLOWED DISRUPTIONS is 0 because the single replica is the only healthy pod and minAvailable is 1, so the Eviction API refuses; scale checkout to at least two replicas or relax the PDB (confirm with kubectl get pdb -n shop and read the ALLOWED DISRUPTIONS column).",
      "The PodDisruptionBudget only applies to deletes issued by users, not to evictions from kubectl drain; delete the pod directly with kubectl delete pod checkout-5c9f -n shop --grace-period=0 to skip the budget, then let the Deployment recreate it on another node.",
      "The drain implementation has a known bug in this kubectl version; upgrade kubectl to the latest release, rerun drain with the same flags, and ignore the PDB message because the Eviction API check is not reached in the failing code path."
    ],
    "answer": 1,
    "why": [
      "Wrong: a cordon only stops new scheduling and does not block evictions; the misconception is that a cordon must complete before draining.",
      "Correct: the Eviction API checks the PDB, and with one healthy replica and minAvailable 1 the allowed disruptions count is zero, so the eviction is refused until capacity is added or the budget is relaxed.",
      "Wrong: drain uses the Eviction API, which is subject to PDBs, and deleting the only pod would take the service down; the misconception is that PDBs apply only to deletes.",
      "Wrong: the message comes from the PDB check, not from a drain bug; the misconception is that an unexplained stall means a tooling defect."
    ],
    "explanation": "A PodDisruptionBudget limits voluntary disruptions. When kubectl drain asks the API server to evict a pod, the Eviction API checks the matching PDBs, and it refuses the eviction if it would leave fewer pods available than the budget allows. With one replica and minAvailable set to 1, the healthy count is 1, so allowed disruptions is 0 and no eviction can succeed. Drain keeps retrying until the budget allows it or you change the situation.\n\nTo confirm, run kubectl get pdb -n shop and read the ALLOWED DISRUPTIONS column, and compare it with kubectl get deployment checkout -n shop, which shows the replica count. The eviction error message names the PDB, which makes the cause explicit.\n\nTo fix, the clean approach is to scale checkout to at least two replicas so that one pod can be evicted while the other serves traffic, then drain again. If the service cannot run two replicas, relax the budget deliberately, for example with maxUnavailable 1, for the duration of the maintenance and restore it afterwards. Avoid force deletion, because it bypasses the protection the budget provides.\n\nTo prevent, run at least two replicas for every production workload with a PDB, and make the maintenance runbook check ALLOWED DISRUPTIONS before draining a node.",
    "commands": [
      "kubectl get pdb -n shop",
      "kubectl scale deployment checkout -n shop --replicas=2",
      "kubectl drain worker-7 --ignore-daemonsets"
    ],
    "tags": [
      "kubernetes",
      "drain",
      "pdb",
      "eviction"
    ],
    "flow": {
      "title": "Drain blocked by PodDisruptionBudget",
      "steps": [
        {
          "t": "Drain repeats eviction errors",
          "d": "kubectl drain prints a PDB violation message for checkout-5c9f.",
          "k": "check"
        },
        {
          "t": "Read PDB allowed disruptions",
          "d": "kubectl get pdb shows MIN AVAILABLE 1 and ALLOWED DISRUPTIONS 0.",
          "k": "cmd"
        },
        {
          "t": "Count replicas for the workload",
          "d": "The Deployment has one replica, the only healthy pod.",
          "k": "cmd"
        },
        {
          "t": "Zero disruptions allowed",
          "d": "Eviction is refused because removing the pod would breach minAvailable.",
          "k": "bad"
        },
        {
          "t": "Scale to 2 or relax the PDB",
          "d": "Add a second replica so one disruption is permitted, then drain again.",
          "k": "cmd"
        },
        {
          "t": "Drain completes, patch applied",
          "d": "The pod moves, the node drains and the kernel patch goes on.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K13",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "ProgressDeadlineExceeded after image update",
    "scenario": "The ledger-api Deployment was updated to image 3.2.0 at 16:00. kubectl rollout status deployment/ledger-api hangs and then prints error: deployment ledger-api exceeded its progress deadline. kubectl get rs shows the new ReplicaSet with 0 pods ready, and kubectl describe pod for one of its pods shows Readiness probe failed: HTTP probe failed with statuscode: 500 on /healthz. The old ReplicaSet still reports 4 of 4 ready, so users are not seeing errors.",
    "question": "What is happening to the rollout, and what is the safest immediate action?",
    "options": [
      "The Deployment controller deleted the old pods to free resources; scale the old ReplicaSet back to 4 with kubectl scale rs, confirm the ready count with kubectl get rs, and wait for the new pods to pass the probe before retrying the image update.",
      "The new ReplicaSet pods never become Ready, so the Progressing condition reports ProgressDeadlineExceeded (600 seconds by default) with no rollback; old pods keep serving, so undo the rollout while the probe is fixed.",
      "The rollout rolled back automatically to 3.1.0 when the deadline passed; confirm the image with kubectl get deployment -o wide, re-apply the 3.2.0 manifest with kubectl apply, and watch kubectl rollout status until the new pods report Ready.",
      "The API server is overloaded and dropping status updates; restart the kube-apiserver static pods on the control plane, wait for the leader lease to move, and then rollout status will update correctly without changing the Deployment."
    ],
    "answer": 1,
    "why": [
      "Wrong: the controller scales the old ReplicaSet down only within the maxUnavailable and maxSurge bounds and never deletes pods to free resources; the misconception is that old pods are removed when a rollout stalls.",
      "Correct: the new ReplicaSet pods never reach Ready, so the progress deadline condition is set, and the old pods keep serving because maxUnavailable protects capacity.",
      "Wrong: Kubernetes sets the condition but does not roll back by itself; the misconception is that an automatic rollback happens at the deadline.",
      "Wrong: the failing readiness probe is reported in the pod's own events and the API server is healthy here; the misconception is that a stalled rollout means a control-plane fault."
    ],
    "explanation": "A Deployment rollout creates a new ReplicaSet and scales it up while scaling the old one down, bounded by maxSurge and maxUnavailable. The new pods must become Ready to count toward progress. If they do not, the Deployment controller waits for progressDeadlineSeconds, which defaults to 600 seconds, and then sets the Progressing condition to False with reason ProgressDeadlineExceeded. The condition is informational: the controller does not roll back, and it does not remove the old pods that are still serving, because maxUnavailable keeps enough capacity available.\n\nTo confirm, run kubectl rollout status and kubectl describe deployment ledger-api to read the conditions, then kubectl get rs to see which ReplicaSet has no ready pods. kubectl describe pod on a new pod shows the failing probe and its status code, which here is an HTTP 500 from /healthz.\n\nTo fix immediately, roll back with kubectl rollout undo deployment/ledger-api so the previous revision is restored while you debug the 500 response from the new image. Then fix the failing dependency or code, and roll out again with a tested image.\n\nTo prevent, run the new image in staging with the same probes, and set alerts on the Progressing condition and on ready replica counts below the desired value.",
    "commands": [
      "kubectl rollout status deployment/ledger-api -n ledger",
      "kubectl get rs -n ledger",
      "kubectl rollout undo deployment/ledger-api -n ledger"
    ],
    "tags": [
      "kubernetes",
      "deployment",
      "rollout",
      "progressdeadline"
    ],
    "flow": {
      "title": "Rollout stalled at progress deadline",
      "steps": [
        {
          "t": "Rollout status hangs then fails",
          "d": "kubectl rollout status reports the progress deadline has been exceeded.",
          "k": "check"
        },
        {
          "t": "Compare old and new ReplicaSets",
          "d": "kubectl get rs shows the new ReplicaSet with zero ready pods.",
          "k": "cmd"
        },
        {
          "t": "Read probe failure on new pod",
          "d": "describe shows the readiness probe returning HTTP 500 on /healthz.",
          "k": "cmd"
        },
        {
          "t": "New pods never Ready",
          "d": "The new image fails its readiness check, so the rollout cannot progress.",
          "k": "bad"
        },
        {
          "t": "Roll back and fix the image",
          "d": "rollout undo restores the old revision while the failing dependency is fixed.",
          "k": "cmd"
        },
        {
          "t": "Old revision serves, rollout retried",
          "d": "Users stay served and the fixed image rolls out later.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K14",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "HPA stuck at unknown target",
    "scenario": "The recommendation service has an HPA with a 70 percent CPU utilisation target, minReplicas 2 and maxReplicas 20. kubectl get hpa shows TARGETS as <unknown>/70% and REPLICAS stays at 2 even during a traffic spike to four times normal. kubectl top pods returns error: Metrics API not available. The container in the Deployment does not set resources.requests at all.",
    "question": "Why does the HPA show unknown and never scale, and what must be fixed?",
    "options": [
      "The HPA reads CPU limits rather than requests, so the limit is missing from the spec; add a resources.limits.cpu section with kubectl set resources, and remove metrics-server since HPA calculations use the kubelet stats endpoint directly.",
      "The HPA needs the Prometheus Adapter for every metric including CPU, so install kube-prometheus-stack, deploy the Prometheus Adapter with a CPU rule, and point the HPA at a custom pods metric in the autoscaling/v2 spec instead of the resource metric.",
      "The HPA is in its cooldown window after the last scale event; set the scale-down stabilisation window to 0 seconds in the behavior section, wait two sync periods, and expect TARGETS to show a real percentage as soon as the window closes.",
      "CPU utilisation is usage from metrics-server divided by the containers' CPU requests, so a missing metrics API or missing requests leaves the target unknown (confirm with kubectl top pods, kubectl get apiservice v1beta1.metrics.k8s.io and the requests section of the container spec)."
    ],
    "answer": 3,
    "why": [
      "Wrong: utilisation for resource metrics is a percentage of requests, not limits; the misconception is that limits are the base of the calculation.",
      "Wrong: CPU resource metrics come from the resource metrics API through metrics-server, and the Prometheus Adapter serves custom metrics; the misconception is that all autoscaling needs Prometheus.",
      "Wrong: cooldown governs how quickly changes happen once a metric exists, so it cannot fix an unknown value; the misconception is that an unknown target is a timing issue.",
      "Correct: the HPA divides metrics-server CPU usage by the requests, so with the metrics API unavailable or no requests set, the target cannot be computed and stays unknown."
    ],
    "explanation": "The Horizontal Pod Autoscaler computes utilisation for a CPU target by reading pod CPU usage from the resource metrics API, which is served by metrics-server, and dividing it by the containers' CPU requests. If metrics-server is missing, not healthy, or not registered as the v1beta1.metrics.k8s.io APIService, the HPA has no sample and reports unknown. If the containers have no CPU requests, there is no denominator for the percentage, so the value cannot be computed even when metrics exist. In both cases the HPA holds the current replica count.\n\nTo confirm, run kubectl top pods; if it fails, the metrics API is not serving. Check kubectl get apiservice v1beta1.metrics.k8s.io for the Available condition, and kubectl describe hpa for the event that names the cause. Inspect the Deployment to see whether resources.requests.cpu is set on each container.\n\nTo fix, install or repair metrics-server so the APIService becomes Available, and set resources.requests.cpu on the containers to a value based on typical use. Once the requests are present and metrics flow, the HPA computes the percentage and begins scaling.\n\nTo prevent, add a policy that rejects workloads without CPU requests, alert on the APIService Available condition, and check kubectl top output as part of every HPA rollout.",
    "commands": [
      "kubectl get hpa recommendation -n rec",
      "kubectl top pods -n rec",
      "kubectl get apiservice v1beta1.metrics.k8s.io"
    ],
    "tags": [
      "kubernetes",
      "hpa",
      "metrics-server",
      "autoscaling"
    ],
    "flow": {
      "title": "HPA showing unknown target",
      "steps": [
        {
          "t": "HPA shows unknown target",
          "d": "kubectl get hpa shows TARGETS <unknown>/70% and no scaling.",
          "k": "check"
        },
        {
          "t": "Test the resource metrics API",
          "d": "kubectl top pods fails, so the metrics API is not serving.",
          "k": "cmd"
        },
        {
          "t": "Check the APIService condition",
          "d": "v1beta1.metrics.k8s.io is not Available, so metrics-server is absent or unhealthy.",
          "k": "cmd"
        },
        {
          "t": "Missing metrics or missing requests",
          "d": "Without metrics or a requests denominator the utilisation cannot be computed.",
          "k": "bad"
        },
        {
          "t": "Repair metrics-server, set requests",
          "d": "Install or fix metrics-server and set CPU requests on the containers.",
          "k": "cmd"
        },
        {
          "t": "HPA computes percentage and scales",
          "d": "TARGETS shows a real percentage and replicas follow load.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K15",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "General",
    "title": "PVC Pending with WaitForFirstConsumer",
    "scenario": "A new StatefulSet pod analytics-db-2 is stuck Pending. kubectl get pvc data-analytics-db-2 shows STATUS Pending, and the StorageClass fast-ssd has volumeBindingMode WaitForFirstConsumer. The claim has been Pending for 3 minutes with the event waiting for first consumer to be created before binding. kubectl describe pod analytics-db-2 reports 0/9 nodes are available: 3 node(s) didn't match Pod's node affinity/selector.",
    "question": "Is the Pending PVC itself the problem, and what should the team check next?",
    "options": [
      "Not by itself: WaitForFirstConsumer delays provisioning until a consumer Pod exists and the scheduler selects a node, so a Pending PVC is expected; the real question is why the Pod is Pending, which its node affinity event points at (confirm with kubectl describe pod or pvc).",
      "Yes, the CSI provisioner has crashed, so restart the CSI controller deployment with kubectl rollout restart in kube-system, check the external-provisioner sidecar logs, and wait for the claim to bind before rescheduling the StatefulSet pod.",
      "Yes, a PV from an earlier deletion is still bound to the claim name, so delete the leaked PV with kubectl delete pv, clear the claimRef on the old volume, recreate the PVC from scratch, and check that the StorageClass reclaim policy is Delete, then run kubectl get pv to confirm the volume is Available.",
      "Yes, the reclaimPolicy is Retain so the old volume blocks the claim; change the policy to Delete with kubectl patch pv, recreate the StorageClass fast-ssd, and rerun the StatefulSet so the claim binds to a new volume."
    ],
    "answer": 0,
    "why": [
      "Correct: with WaitForFirstConsumer provisioning waits until a consumer Pod exists and the scheduler has selected a node, so the Pending PVC is expected while the Pod's scheduling event is the real signal.",
      "Wrong: provisioning can fail after the scheduler has selected a node, and then the claim shows a provisioning error event; the scenario shows only the normal waiting-for-consumer event, so the misconception is that any Pending PVC means a broken provisioner.",
      "Wrong: no leaked or stale PV is established in the story, and the reported event concerns Pod placement constraints rather than an existing volume; the misconception is that Pending always means an orphaned volume.",
      "Wrong: reclaimPolicy governs what happens after a volume is released and does not block a new claim; the misconception is that Retain prevents binding."
    ],
    "explanation": "A StorageClass with volumeBindingMode WaitForFirstConsumer delays volume provisioning and binding until a Pod that uses the claim exists. The sequence is: the consumer Pod is created, the scheduler evaluates candidate nodes against the Pod's requests, affinity and selectors, it selects a suitable node, the provisioner creates the volume in that node's topology, the PVC binds to the new PV, and the Pod is then bound to the node. A Pending PVC is therefore expected while its consumer is still Pending, and the important signal is the Pod's own scheduling event.\n\nTo confirm, run kubectl describe pvc to see the waiting-for-first-consumer event, kubectl get sc fast-ssd -o yaml to read volumeBindingMode and allowedTopologies, and kubectl describe pod to read the scheduling failure. Here three nodes did not match the Pod's node affinity or selector, so the scheduler has fewer candidates, and the nodes that remain must sit in a topology the storage class can provision.\n\nTo fix, relax the placement constraint that excludes nodes, or add nodes in the zone where the disk can be created, and check that the allowed topology of the storage class matches those nodes. Recreating the claim is not the fix, because the same placement rule would repeat the mismatch.\n\nTo prevent, keep allowedTopologies and node pool zones aligned, and alert on pods that stay Pending with scheduling errors after their PVC is bound.",
    "commands": [
      "kubectl get pvc data-analytics-db-2 -n analytics",
      "kubectl describe pod analytics-db-2 -n analytics",
      "kubectl get storageclass fast-ssd -o yaml"
    ],
    "tags": [
      "kubernetes",
      "pvc",
      "storageclass",
      "topology"
    ],
    "flow": {
      "title": "PVC pending with delayed binding",
      "steps": [
        {
          "t": "PVC Pending, pod Pending",
          "d": "The claim waits and the consuming StatefulSet pod is also Pending.",
          "k": "check"
        },
        {
          "t": "Confirm WaitForFirstConsumer",
          "d": "The storage class delays provisioning until a consumer Pod exists and a node is selected.",
          "k": "cmd"
        },
        {
          "t": "Read pod scheduling event",
          "d": "describe pod shows three nodes did not match the Pod's node affinity or selector.",
          "k": "cmd"
        },
        {
          "t": "Pod affinity excludes three nodes",
          "d": "The Pod's node affinity removes three nodes, so the zone of the remaining candidates decides where the volume is provisioned.",
          "k": "bad"
        },
        {
          "t": "Align node pool and topology",
          "d": "Add nodes in an allowed zone or correct the affinity constraint.",
          "k": "cmd"
        },
        {
          "t": "Scheduler selects node, PVC binds",
          "d": "Scheduler selects a node; provisioning and PVC binding complete; then the Pod is bound to that node.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K16",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Pod stuck Terminating for two hours",
    "scenario": "The backup-agent-0 pod in the storage namespace has shown STATUS Terminating for 2 hours. kubectl delete pod backup-agent-0 was run at 08:00 and has not completed. kubectl get pod backup-agent-0 -n storage -o yaml shows metadata.deletionTimestamp set and metadata.finalizers containing storage.example.com/volume-protection. The node it ran on is responding, and kubectl describe node reports Ready True.",
    "question": "What is the right way to resolve this without risking data corruption?",
    "options": [
      "Run kubectl delete pod backup-agent-0 -n storage --grace-period=0 --force immediately, because force deletion is always safe and the kubelet will clean up the containers later once the node reconnects to the control plane.",
      "Restart kube-proxy on the node, because a Terminating pod is caused by kube-proxy failing to remove the pod IP from the Service endpoints; restart with kubectl rollout restart daemonset/kube-proxy -n kube-system and check that the pod disappears within a minute.",
      "Find why deletion is blocked, here an unremoved finalizer; fix the owning controller or remove the stale finalizer after verifying detach (read metadata.finalizers first), and use --grace-period=0 --force only for a confirmed dead node.",
      "Recreate the StatefulSet under a different name, because the scheduler reserves the pod name until its deletion completes; creating backup-agent-1 releases the slot, and the old pod object is cleaned up by the garbage collector once the new replica is Ready."
    ],
    "answer": 2,
    "why": [
      "Wrong: force deletion removes only the API object and does not confirm the process stopped, which is dangerous for stateful workloads; the misconception is that force is always safe.",
      "Wrong: kube-proxy programs Service routing and has no role in finishing pod deletion; the misconception is that endpoint updates block termination.",
      "Correct: a finalizer that is never cleared blocks removal of the API object, so find its owner, restore it or remove the finalizer deliberately, and force-delete only for a confirmed dead node.",
      "Wrong: the scheduler does not reserve pod names and StatefulSets recreate pods by ordinal names; the misconception is that a new name clears a stuck object."
    ],
    "explanation": "When you delete a pod, the API server sets deletionTimestamp and the kubelet begins a graceful shutdown: it runs the preStop hook, sends SIGTERM, waits for the grace period, then sends SIGKILL and confirms the containers have stopped before the API object is removed. The object can stay in Terminating if a finalizer in metadata.finalizers is still present, because the finalizer's controller must remove it before the API server deletes the object. Stuck volume unmounts and a process in uninterruptible sleep can also hold the pod, and an unreachable node leaves the kubelet unable to confirm termination.\n\nTo confirm, run kubectl get pod -o yaml and read metadata.finalizers and the deletionTimestamp, then kubectl describe pod for events about volume detach or kill attempts, and check the node status. Here the node is Ready and the finalizer is storage.example.com/volume-protection, so the blocker is the owning controller.\n\nTo fix, restore the controller that manages the finalizer so it can clear it, or after confirming that the volume is detached and the workload is not running, remove the finalizer by patching metadata.finalizers. Use --grace-period=0 --force only when the node is confirmed dead, because the API object is removed without proof that the process is stopped, and for StatefulSets that can allow two copies to run.\n\nTo prevent, document which controllers own finalizers, alert on objects in Terminating beyond a few minutes, and test deletion of stateful pods in staging.",
    "commands": [
      "kubectl get pod backup-agent-0 -n storage -o yaml",
      "kubectl describe pod backup-agent-0 -n storage",
      "kubectl get pod backup-agent-0 -n storage -o jsonpath='{.metadata.finalizers}'"
    ],
    "tags": [
      "kubernetes",
      "terminating",
      "finalizers",
      "statefulset"
    ],
    "flow": {
      "title": "Pod stuck in Terminating",
      "steps": [
        {
          "t": "Pod Terminating for 2 hours",
          "d": "kubectl get pods shows the pod still present with a deletionTimestamp.",
          "k": "check"
        },
        {
          "t": "Read finalizers in the object",
          "d": "metadata.finalizers lists storage.example.com/volume-protection.",
          "k": "cmd"
        },
        {
          "t": "Check node and events",
          "d": "The node is Ready and describe shows no kill progress for the pod.",
          "k": "cmd"
        },
        {
          "t": "Owning controller never clears finalizer",
          "d": "The API object cannot be removed until the finalizer is cleared.",
          "k": "bad"
        },
        {
          "t": "Restore controller or clear finalizer",
          "d": "Fix the owner, or after verifying detach, remove the stale finalizer.",
          "k": "cmd"
        },
        {
          "t": "Object removed, process confirmed stopped",
          "d": "The pod disappears and the replacement starts only after the old one stops.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K17",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "CI ServiceAccount forbidden in prod",
    "scenario": "The CI job runs kubectl apply -f deploy.yaml against namespace prod using the ServiceAccount deployer in namespace ci. The step fails with Error from server (Forbidden): deployments.apps is forbidden: User system:serviceaccount:ci:deployer cannot create resource deployments in API group apps in the namespace prod. The only binding that mentions the ServiceAccount is a RoleBinding named deployer-edit in namespace ci, and kubectl get rolebindings -n prod shows nothing for it. kubectl auth can-i create deployments -n prod --as=system:serviceaccount:ci:deployer returns no.",
    "question": "What is the minimal correct fix, and how do you verify it?",
    "options": [
      "Add a ClusterRoleBinding for the ServiceAccount to cluster-admin with kubectl create clusterrolebinding, because cluster-wide bindings are the only way to give a ServiceAccount rights in a second namespace; then rotate the token and confirm access with kubectl auth whoami.",
      "Regenerate the ServiceAccount token with kubectl create token deployer -n ci, update the CI secret, and rerun the pipeline, because the forbidden error means the token has expired and the API server no longer trusts the credential the pipeline presents.",
      "Create a namespaced Role in prod that grants get, create and patch on deployments in the apps group, then bind it with a RoleBinding to the ServiceAccount ci:deployer; a RoleBinding grants rights only in its own namespace (confirm with kubectl auth can-i create deployments and kubectl auth can-i patch deployments -n prod --as=system:serviceaccount:ci:deployer).",
      "Restart the API server to reload RBAC policy with kubectl delete pod on the kube-apiserver static pod, because RBAC changes are cached by the API server and do not take effect until the control plane restarts; then rerun kubectl apply for deploy.yaml."
    ],
    "answer": 2,
    "why": [
      "Wrong: cluster-admin is far broader than needed and a ClusterRoleBinding is not the only route; the misconception is that cross-namespace access requires cluster-wide grants.",
      "Wrong: an expired token gives an authentication error, not a forbidden error naming the user; the misconception is that forbidden means bad credentials.",
      "Correct: authorisation is per namespace, so a namespaced Role and RoleBinding in prod granting get, create and patch give the apply exactly what it needs, and they were the missing binding.",
      "Wrong: RBAC changes take effect without an API server restart; the misconception is that policy changes need a control plane reload."
    ],
    "explanation": "The RBAC authoriser decides each request using bindings. A RoleBinding grants the permissions of a Role or ClusterRole only within the namespace where the RoleBinding lives. A ServiceAccount in namespace ci that has rights in ci therefore has no rights in prod until a binding in prod names it as a subject. The error message names the exact user, the verb, the resource and the namespace, which is the information needed to write the binding.\n\nTo confirm, run kubectl auth can-i create deployments -n prod --as=system:serviceaccount:ci:deployer, which asks the authoriser directly, and list the bindings with kubectl get rolebindings -n prod and kubectl get rolebindings -n ci. The absence of a binding in prod explains the denial.\n\nTo fix, create a namespaced Role in prod granting get, create and patch on deployments in the apps group. Those verbs are what kubectl apply uses to read objects and to create or patch them, and update is only needed if another operation requires it. Bind the Role with a RoleBinding whose subject is the ServiceAccount ci:deployer. Avoid the built-in edit ClusterRole, because it also grants access to Secrets and other objects in prod. Verify with kubectl auth can-i for create and patch on deployments, and check that kubectl auth can-i get secrets still answers no.\n\nTo prevent, manage RBAC for CI service accounts in version control, grant only the verbs and namespaces each pipeline needs, and review cross-namespace access in regular audits.",
    "commands": [
      "kubectl auth can-i create deployments -n prod --as=system:serviceaccount:ci:deployer",
      "kubectl get rolebindings -n prod",
      "kubectl create role deployer -n prod --verb=get,create,patch --resource=deployments.apps",
      "kubectl create rolebinding deployer-prod -n prod --role=deployer --serviceaccount=ci:deployer"
    ],
    "tags": [
      "kubernetes",
      "rbac",
      "serviceaccount",
      "namespace"
    ],
    "flow": {
      "title": "RBAC forbidden for cross-namespace deploy",
      "steps": [
        {
          "t": "Apply fails with Forbidden",
          "d": "The CI step is denied creating deployments in namespace prod.",
          "k": "check"
        },
        {
          "t": "Ask the authoriser with can-i",
          "d": "kubectl auth can-i returns no for the ServiceAccount in prod.",
          "k": "cmd"
        },
        {
          "t": "List bindings in prod",
          "d": "No RoleBinding in prod names the ci:deployer subject.",
          "k": "cmd"
        },
        {
          "t": "Binding exists only in ci",
          "d": "The RoleBinding in ci does not grant anything in namespace prod.",
          "k": "bad"
        },
        {
          "t": "Create Role and RoleBinding in prod",
          "d": "Grant get, create and patch on deployments with a namespaced Role, bound to the ServiceAccount.",
          "k": "cmd"
        },
        {
          "t": "can-i returns yes, pipeline passes",
          "d": "The apply succeeds and the deployment rolls out in prod.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K18",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "General",
    "title": "Default-deny egress breaks DNS",
    "scenario": "Security applied a default-deny egress NetworkPolicy to namespace orders with an empty podSelector, plus an allow rule for the orders-db pod on port 5432 only. Right after, the orders-api pods can no longer resolve orders-db.orders.svc.cluster.local, and nslookup reports ;; connection timed out; no servers could be reached. Connecting to the database by its pod IP from the same pod still works. The cluster uses Calico, which enforces NetworkPolicy.",
    "question": "Why did name resolution break when only database traffic was meant to be allowed?",
    "options": [
      "The deny also blocks DNS queries from the pod to CoreDNS on port 53; add an egress rule for UDP and TCP 53 to the kube-dns pods in kube-system, alongside the database rule (confirm with kubectl describe networkpolicy and nslookup from an orders pod).",
      "NetworkPolicies do not apply to ClusterIP or DNS names, so the timeout must come from kube-proxy; restart kube-proxy on the orders nodes with kubectl rollout restart daemonset/kube-proxy and verify with iptables-save that the KUBE-SVC chains are rebuilt for orders-db.",
      "The policy has only an egress section, so ingress replies from CoreDNS are blocked; add an ingress rule to the orders namespace allowing UDP port 53 from kube-system with a namespaceSelector, and confirm with kubectl describe networkpolicy that it appears.",
      "Port 5432 is not part of the DNS range, so the resolver fails; add an egress rule allowing UDP port 5353 for multicast DNS across the namespace, since CoreDNS answers Service names over mDNS and ignores plain unicast queries from pods."
    ],
    "answer": 0,
    "why": [
      "Correct: egress policy applies to the DNS query packets, so the resolver cannot reach CoreDNS until UDP and TCP 53 are allowed to the DNS pods.",
      "Wrong: NetworkPolicy applies to pod traffic including DNS, and kube-proxy is not the cause of a timeout to CoreDNS; the misconception is that policies ignore names.",
      "Wrong: egress policy affects outgoing queries, and replies to allowed connections follow connection state; the misconception is that DNS needs an ingress rule.",
      "Wrong: cluster DNS uses port 53 and Service names are not served over mDNS; the misconception is that DNS port and mDNS are interchangeable."
    ],
    "explanation": "A NetworkPolicy with policyTypes Egress and no matching egress allow rules isolates the selected pods' outgoing traffic. Name resolution is outgoing traffic too: the pod sends UDP and TCP queries on port 53 to the cluster DNS service, which is served by CoreDNS pods in kube-system. When the policy blocks those packets, the resolver times out, but a connection to a known pod IP still works because it does not need a lookup. This is why the database by IP succeeded while the name failed.\n\nTo confirm, run nslookup from the affected pod and then from a pod outside the policy, and read the NetworkPolicy with kubectl get networkpolicy -n orders -o yaml. Check the labels on the CoreDNS pods with kubectl get pods -n kube-system -l k8s-app=kube-dns --show-labels so you can write an accurate selector.\n\nTo fix, add an egress rule that allows UDP and TCP port 53 to the kube-dns pods, selected with a namespaceSelector for kube-system and a podSelector matching the DNS labels, and keep the database rule. Only apply policies after confirming the CNI enforces them, which Calico does here.\n\nTo prevent, ship a standard default-deny template that always includes a DNS allow rule, and test policy changes with a resolution check in CI.",
    "commands": [
      "kubectl get networkpolicy -n orders -o yaml",
      "kubectl exec orders-api-6f9d7-m4k2 -n orders -- nslookup orders-db.orders.svc.cluster.local",
      "kubectl get pods -n kube-system -l k8s-app=kube-dns --show-labels"
    ],
    "tags": [
      "kubernetes",
      "networkpolicy",
      "dns",
      "egress"
    ],
    "flow": {
      "title": "Default-deny egress blocking DNS",
      "steps": [
        {
          "t": "Lookups time out after policy",
          "d": "nslookup fails while connecting by pod IP still works.",
          "k": "check"
        },
        {
          "t": "Read the NetworkPolicy",
          "d": "kubectl get networkpolicy shows default-deny egress with only the database allow rule.",
          "k": "cmd"
        },
        {
          "t": "Find the DNS pod labels",
          "d": "kube-dns pods in kube-system carry the k8s-app=kube-dns label.",
          "k": "cmd"
        },
        {
          "t": "Port 53 egress is blocked",
          "d": "DNS queries from the pod to CoreDNS are dropped by the deny rule.",
          "k": "bad"
        },
        {
          "t": "Allow UDP and TCP 53 to kube-dns",
          "d": "Add an egress rule for kube-dns pods alongside the database rule.",
          "k": "cmd"
        },
        {
          "t": "Names resolve, database reachable",
          "d": "Lookups succeed and the database is reached by name.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K19",
    "cat": "k8s",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "etcd slow writes then space alarm",
    "scenario": "kubectl commands on the production cluster now take 6 to 9 seconds and the controller logs show context deadline exceeded. etcdctl endpoint status reports a DB SIZE of about 2.0 GB on each member, and the etcd logs repeat apply request took too long with WAL fsync latency around 180 ms on the data disk. That disk is shared with container image storage. Two days later writes start failing with etcdserver: mvcc: database space exceeded.",
    "question": "What is the root cause chain, and what is the correct remediation?",
    "options": [
      "The API server is out of memory and queues requests, which fills the etcd database; raise the API server memory limit to 8Gi in the kube-apiserver manifest, restart the control plane, and watch the etcd DB SIZE fall after the next compaction runs.",
      "The cluster needs more etcd members, because adding members always improves write throughput and clears the NOSPACE alarm; add two members with etcdctl member add, move the leader to a new node, and recheck DB SIZE in endpoint status.",
      "The network between the API server and etcd is dropping packets; replace the cluster switches, enable jumbo frames on all control-plane nodes with ip link set mtu 9000, and check ethtool -S counters for CRC errors on each etcd host.",
      "etcd is sensitive to disk fsync latency and the shared disk slowed WAL writes; the backend quota then filled (2 GiB default), triggering a NOSPACE alarm; compact, defragment, disarm, and move etcd to a dedicated disk."
    ],
    "answer": 3,
    "why": [
      "Wrong: API server memory does not grow the etcd backend database; the misconception is that the API server controls etcd storage size.",
      "Wrong: more members do not clear the quota alarm and can slow writes because each write must reach a quorum; the misconception is that more members means faster writes.",
      "Wrong: the messages are about disk fsync and quota, not packet loss; the misconception is that any slow write is a network issue.",
      "Correct: slow WAL fsync on a shared disk and the backend quota explain both symptoms; compaction, defragmentation and disarming the alarm restore writes, and a dedicated disk keeps fsync low."
    ],
    "explanation": "etcd persists every write to its write-ahead log and fsyncs it before acknowledging the change, so write latency depends heavily on disk fsync latency. A disk shared with image storage can show fsync spikes, which makes apply requests slow enough for API calls to time out. The backend database keeps key revisions until they are compacted, and when it reaches the quota set by the quota-backend-bytes option, which defaults to about 2 GiB, etcd raises a NOSPACE alarm and rejects writes while reads continue.\n\nTo confirm, run etcdctl endpoint status -w table to read DB SIZE, etcdctl alarm list to see NOSPACE, and read the etcd logs for fsync and apply warnings. Find the largest writers, often Events or custom resources that are updated in a loop, using object counts and the API server audit log.\n\nTo fix, run the ordered procedure in commands. Set ETCDCTL_ENDPOINTS, ETCDCTL_CACERT, ETCDCTL_CERT and ETCDCTL_KEY, or pass --endpoints, --cacert, --cert and --key on every command; on kubeadm clusters the etcd client certificates live under /etc/kubernetes/pki/etcd. First check health with etcdctl endpoint health --cluster, then take a snapshot to <snapshot-path> with etcdctl snapshot save and verify the file with etcdutl snapshot status <snapshot-path>. Read the header revision from etcdctl endpoint status -w json and compact to a chosen revision with etcdctl compact <chosen-revision>. Compaction is cluster-wide and permanently discards revision history older than that point, so choose the revision deliberately. Then defragment one member at a time with etcdctl defrag --endpoints=<member-n>, because defragmentation blocks reads and writes on that member; run etcdctl endpoint health --endpoints=<member-n> before moving to the next member, keep quorum at all times, and never defragment all members concurrently. Finally run etcdctl alarm disarm and confirm that writes work with one generated key: set CHECK_KEY from uuidgen (install uuidgen first if it is missing), put it with value ok, read it back with etcdctl get and check that the returned value is ok, then delete only that key with etcdctl del, without --prefix, so other keys under /maint-check/ are untouched. Move etcd to a dedicated low-latency SSD so fsync stays well below 10 ms, and stop the noisy writer.\n\nTo prevent, set automatic compaction, alert on DB SIZE approaching the quota and on WAL fsync latency, and keep etcd members off shared disks.",
    "commands": [
      "etcdctl endpoint health --cluster",
      "etcdctl snapshot save <snapshot-path>",
      "etcdutl snapshot status <snapshot-path>",
      "etcdctl endpoint status -w json",
      "etcdctl compact <chosen-revision>",
      "etcdctl defrag --endpoints=<member-n>",
      "etcdctl endpoint health --endpoints=<member-n>",
      "etcdctl alarm disarm",
      "CHECK_KEY=/maint-check/$(uuidgen)",
      "etcdctl put $CHECK_KEY ok",
      "etcdctl get $CHECK_KEY",
      "etcdctl del $CHECK_KEY"
    ],
    "tags": [
      "kubernetes",
      "etcd",
      "disk",
      "quota"
    ],
    "flow": {
      "title": "etcd latency and space alarm",
      "steps": [
        {
          "t": "kubectl slow, deadlines exceeded",
          "d": "API calls take seconds and controllers time out on etcd.",
          "k": "check"
        },
        {
          "t": "Read DB SIZE and fsync latency",
          "d": "endpoint status shows about 2 GB and etcd logs show WAL fsync near 180 ms.",
          "k": "cmd"
        },
        {
          "t": "Shared disk causes slow fsync",
          "d": "Image storage competes with etcd WAL on the same disk.",
          "k": "bad"
        },
        {
          "t": "Quota reached, NOSPACE alarm",
          "d": "Writes are rejected with database space exceeded until the alarm is cleared.",
          "k": "bad"
        },
        {
          "t": "Compact, then defragment members one at a time",
          "d": "Compaction permanently drops old revisions, then each member is defragmented in turn with health checks between them before the alarm is disarmed.",
          "k": "cmd"
        },
        {
          "t": "Dedicated disk, writes healthy",
          "d": "Writes succeed and fsync latency stays low on a dedicated disk.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K20",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Zone outage takes all replicas",
    "scenario": "The payments-gateway Deployment runs 6 replicas in a cluster that spans three availability zones: eu-a, eu-b and eu-c. A zone outage in eu-b takes its node group down at 11:30, and the service goes fully unavailable even though the nodes in the other zones are healthy. kubectl get pods -o wide shows that all 6 pods were scheduled on nodes labelled topology.kubernetes.io/zone=eu-b, because at the last rollout eu-b had the only nodes with free CPU. The Deployment has no topologySpreadConstraints and no podAntiAffinity.",
    "question": "Which configuration prevents a single zone outage from taking down all replicas?",
    "options": [
      "Increase the replica count to 12 with kubectl scale, so that even if one zone fails the remaining replicas keep serving; more copies always means more zone spread.",
      "Spread replicas across zones with topologySpreadConstraints on topology.kubernetes.io/zone, maxSkew 1 and DoNotSchedule, and/or podAntiAffinity, plus a PDB and enough capacity per zone (check zones with kubectl get pods -o wide).",
      "Add a nodeSelector pinning the Deployment to eu-a and eu-c with kubectl patch, so the pods never land on the failing zone; a fixed zone list for each Deployment in the namespace is the simplest way to keep replicas off unreliable zones.",
      "Assign the Deployment a high PriorityClass with kubectl patch, so the scheduler places its pods first and keeps them on healthy zones during an outage; priority decides both placement order and zone choice when nodes are full."
    ],
    "answer": 1,
    "why": [
      "Wrong: more replicas packed into one zone still fail together; the misconception is that replica count alone creates zone diversity.",
      "Correct: topology spread constraints on the zone key distribute pods across zones, and a PDB with enough capacity keeps the service up during a zone loss.",
      "Wrong: pinning to two zones removes capacity and still depends on fixed zones; the misconception is that avoiding a zone is the same as spreading load.",
      "Wrong: priority affects preemption order when capacity is short and does not choose zones; the misconception is that priority controls placement topology."
    ],
    "explanation": "Without a spreading rule, the scheduler scores nodes on resources and other factors, and a deployment can end up with all its pods in one zone when that zone has the free capacity at the time of a rollout. topologySpreadConstraints lets you state that the number of matching pods in any zone may differ from another zone by at most maxSkew. With whenUnsatisfiable set to DoNotSchedule, the scheduler refuses placements that break the rule, so new pods cannot all land in one zone. podAntiAffinity is an alternative or complement that discourages pods of the same app from sharing a node or zone.\n\nTo confirm, run kubectl get pods -o wide to see the node and zone of each pod, and kubectl get nodes with the zone label as a column to see the zone of each node. Compare the spread with the number of zones.\n\nTo fix, add a topologySpreadConstraints entry on the pod template with the zone key, maxSkew 1 and DoNotSchedule, and roll the Deployment so existing pods move. Add a PodDisruptionBudget so drains and rollouts keep a minimum, and make sure each zone has enough nodes to hold its share of the replicas during a loss.\n\nTo prevent, include spreading rules in the standard deployment template, and run regular zone failure drills that remove one zone in a test cluster.",
    "commands": [
      "kubectl get pods -n payments -l app=payments-gateway -o wide",
      "kubectl get nodes -L topology.kubernetes.io/zone",
      "kubectl get deployment payments-gateway -n payments -o yaml"
    ],
    "tags": [
      "kubernetes",
      "topology",
      "availability",
      "zones"
    ],
    "flow": {
      "title": "All replicas in one zone",
      "steps": [
        {
          "t": "Service down during zone outage",
          "d": "The gateway is fully unavailable when eu-b nodes go down.",
          "k": "check"
        },
        {
          "t": "Check pod zones with -o wide",
          "d": "All 6 pods are placed on nodes labelled zone eu-b.",
          "k": "cmd"
        },
        {
          "t": "No spread rule in the template",
          "d": "Without topologySpreadConstraints the pods pack into the zone with free capacity.",
          "k": "bad"
        },
        {
          "t": "Add zone spread and PDB",
          "d": "Set topologySpreadConstraints on the zone key with maxSkew 1, plus a PDB.",
          "k": "cmd"
        },
        {
          "t": "Pods spread across three zones",
          "d": "Replicas are distributed evenly, so a single zone loss removes only a share.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K21",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "General",
    "title": "Ping to ClusterIP fails, curl works",
    "scenario": "A developer runs ping 10.96.44.12 from a pod to reach the auth service ClusterIP and gets 100 percent packet loss. curl http://10.96.44.12:80/healthz from the same pod returns 200 OK. The cluster uses kube-proxy in iptables mode, and a teammate insists the ClusterIP must be a real address on some interface because the service works. Running ip addr on the node shows no interface with 10.96.44.12.",
    "question": "Why does ping to the ClusterIP fail while TCP to the same address works, and what does that tell you about the Service?",
    "options": [
      "ICMP is blocked by a NetworkPolicy in the auth namespace; add an ingress rule allowing ICMP from all pods with ipBlock 0.0.0.0/0 and protocol ICMP, then recheck ping from the client pod and confirm curl still works.",
      "In iptables mode the ClusterIP is virtual: no interface holds it, and kube-proxy's nat rules DNAT only TCP, UDP and SCTP service ports, so ICMP echo matches no rule.",
      "The ClusterIP is a NodePort address on eth0 of every node, and ping fails because eth0 drops ICMP by default; enable ICMP with iptables -A INPUT -p icmp -j ACCEPT on each node and verify that ip addr shows the address on eth0.",
      "The Service is type ClusterIP and reachable only by DNS names, so ping the pod name auth.default.svc.cluster.local instead of the address; the DNS record resolves to a pod IP that answers ICMP echo directly from the pod network."
    ],
    "answer": 1,
    "why": [
      "Wrong: the proposed protocol ICMP rule is invalid in the standard NetworkPolicy API, and in this scenario the absence of ICMP Service translation already explains the result; the misconception is that a failed ping proves a policy or filter is at work.",
      "Correct: the VIP is matched only by port-based DNAT rules, so ICMP has no route through the Service, which is why ping fails while TCP works.",
      "Wrong: a ClusterIP is not a NodePort and is not bound to eth0; the misconception is that every Service address lives on the node network.",
      "Wrong: DNS names resolve to the same virtual ClusterIP, so ping by name fails too; the misconception is that names bypass the proxy rules."
    ],
    "explanation": "A ClusterIP is a virtual address. In iptables mode, kube-proxy does not configure it on any interface. Instead it writes nat table rules: traffic to the Service IP and port jumps from KUBE-SERVICES into a KUBE-SVC chain for that Service, and a KUBE-SEP chain for each endpoint performs DNAT to a pod IP and port. These rules match TCP, UDP and SCTP traffic on the Service port. An ICMP echo request has no port, so it matches no Service rule and is not translated, which is why ping gets no reply while a TCP connection succeeds.\n\nTo confirm, run iptables -t nat -L KUBE-SERVICES -n | grep 10.96.44.12 on a node to see the matching rule for the port, and ip addr on the node to confirm no interface holds the address. Use kubectl get svc auth -o wide to confirm the ClusterIP and the port.\n\nTo fix nothing in this case, because the behaviour is by design. If you need reachability checks, test the service port with curl or a TCP tool such as nc instead of ping. The address is not a host that answers ICMP.\n\nTo prevent confusion, document that ping is not a valid health check for a ClusterIP, use the readiness and TCP checks already in place, and when a team moves to IPVS mode, note that kube-ipvs0 holds the VIPs, so ip addr behaves differently.",
    "commands": [
      "iptables -t nat -L KUBE-SERVICES -n | grep 10.96.44.12",
      "ip addr show kube-ipvs0",
      "kubectl get svc auth -n auth -o wide"
    ],
    "tags": [
      "kubernetes",
      "clusterip",
      "kube-proxy",
      "iptables"
    ],
    "flow": {
      "title": "ClusterIP ping versus TCP",
      "steps": [
        {
          "t": "Ping fails, curl succeeds",
          "d": "ICMP to the ClusterIP times out while HTTP to the same address works.",
          "k": "check"
        },
        {
          "t": "Check interfaces for the address",
          "d": "ip addr shows no interface holding 10.96.44.12 in iptables mode.",
          "k": "cmd"
        },
        {
          "t": "Check Service nat rules",
          "d": "iptables -t nat KUBE-SERVICES matches the address and port only.",
          "k": "cmd"
        },
        {
          "t": "ICMP has no port to match",
          "d": "The DNAT rules cover TCP, UDP and SCTP ports, so echo requests fall through.",
          "k": "bad"
        },
        {
          "t": "Test service port with TCP",
          "d": "Use curl or nc against the Service port, which the rules do translate.",
          "k": "cmd"
        },
        {
          "t": "Service confirmed healthy",
          "d": "The TCP check returns 200 and the Service is reachable as designed.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K22",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Intermittent 503 from NGINX ingress",
    "scenario": "After a deploy of the catalog app, the NGINX ingress controller returns HTTP 503 for about 30 percent of requests for two minutes. kubectl get endpoints catalog-svc -n shop shows <none> during that window, and the controller log says no endpoints available for service shop-catalog-80. The pods were Running, but the readiness probe was switched to a path that returns 404 for the first 90 seconds. Latency graphs show no 504 timeouts and no 502 bad gateway responses.",
    "question": "What does the 503 status tell you here, and what should you check first?",
    "options": [
      "A 503 means the TLS handshake failed between the ingress and the backend; check the certificate on the catalog pods with openssl s_client, review the cert-manager Certificate resource, and confirm the issuer has not expired before the next rollout.",
      "A 503 means the upstream timed out, so raise the proxy-read-timeout annotation on the Ingress to 60 seconds and check the backend request timeout; a missing endpoint shows up only as a 504 Gateway Timeout in the controller access log.",
      "A 503 means DNS resolution of the backend name failed, so check the CoreDNS logs with kubectl logs in kube-system and the resolv.conf of the controller pod; endpoints do not affect the ingress response code because the controller resolves names first.",
      "A 503 from the ingress means no ready upstream existed, here no ready endpoints during the readiness gap; check endpoints, readiness and the controller log (502 is a bad upstream reply, 504 a timeout); confirm with kubectl get endpointslices and the controller log."
    ],
    "answer": 3,
    "why": [
      "Wrong: TLS failures produce their own handshake errors, and this log names an empty endpoint set; the misconception is that 503 means TLS.",
      "Wrong: 504 is the timeout code; the misconception is that a timeout and an empty upstream both show as 504.",
      "Wrong: the controller reads endpoints from the Service directly and the log names them; the misconception is that name resolution causes a 503.",
      "Correct: a 503 means no ready upstream existed, so the empty endpoints during the readiness gap explain it, while 502 or 504 would point at a different upstream failure."
    ],
    "explanation": "The ingress controller forwards each request to an upstream chosen from the endpoints of the target Service. When the endpoint set is empty, because no pod is Ready, the controller has nothing to forward to and returns 503 Service Unavailable. A 502 Bad Gateway means the upstream answered with an invalid or closed response, typically a crash or protocol mismatch, and a 504 Gateway Timeout means the upstream did not answer within the proxy timeout. Reading the code tells you which layer to inspect first.\n\nTo confirm, run kubectl get endpoints or the EndpointSlice for the service and check whether addresses are present during the window, then read the controller log for the no endpoints message. Check the readiness probe path in the Deployment, since a 404 response keeps pods not Ready.\n\nTo fix, point the readiness probe at a path that returns success only when the app can serve, and make sure the probe starts after the app has loaded its data. Redeploy and confirm endpoints stay populated through the rollout.\n\nTo prevent, use a startupProbe for slow starts, keep the rollout strategy with enough ready pods, and alert on the ingress 503 rate and empty endpoint sets.",
    "commands": [
      "kubectl get endpointslices -n shop -l kubernetes.io/service-name=catalog-svc",
      "kubectl describe pod catalog-7d8f9-k2v4q -n shop",
      "kubectl logs -n ingress-nginx deploy/ingress-nginx-controller --since=15m"
    ],
    "tags": [
      "kubernetes",
      "ingress",
      "nginx",
      "503"
    ],
    "flow": {
      "title": "503 from ingress with no endpoints",
      "steps": [
        {
          "t": "Intermittent 503 after deploy",
          "d": "About 30 percent of requests return 503 during a two minute window.",
          "k": "check"
        },
        {
          "t": "Check endpoints for the Service",
          "d": "The endpoints are empty during the window.",
          "k": "cmd"
        },
        {
          "t": "Read controller log",
          "d": "The log says no endpoints available for the Service.",
          "k": "cmd"
        },
        {
          "t": "Readiness returns 404 for 90s",
          "d": "Pods are not Ready, so the Service has no ready upstream.",
          "k": "bad"
        },
        {
          "t": "Fix readiness path and redeploy",
          "d": "Point the probe at a real health path and confirm endpoints stay populated.",
          "k": "cmd"
        },
        {
          "t": "503 rate drops to zero",
          "d": "The ingress keeps forwarding to ready pods throughout the rollout.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K23",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "ConfigMap change not seen by env vars",
    "scenario": "The team changed FEATURE_NEW_CHECKOUT from false to true in the catalog-config ConfigMap at 10:00. The Deployment mounts the same ConfigMap as a volume at /etc/app/config and also reads it through envFrom. Within about a minute, cat /etc/app/config/FEATURE_NEW_CHECKOUT shows true, but the application still reports false and the new checkout path is inactive. kubectl exec ... -- printenv FEATURE_NEW_CHECKOUT prints false.",
    "question": "Why do the file and the environment variable disagree, and what should the team do?",
    "options": [
      "Env vars from envFrom are read once at container start, so pods need a restart such as rollout restart or a checksum annotation; the volume copy refreshes later and the app must reread it (compare cat of the mounted file with printenv in the running container).",
      "ConfigMap changes propagate instantly to environment variables, so the application must be caching the old value; clear the application cache with a signal, restart the process inside the container with kill -HUP 1, and confirm printenv shows true on the next check.",
      "The ConfigMap is immutable, so the update was silently discarded; delete the ConfigMap with kubectl delete configmap catalog-config, recreate it from the new manifest with kubectl create configmap, and restart the Deployment so the env values are read again.",
      "Environment variables are rewritten by the kubelet on every sync, so the stale value is a race; wait for the next kubelet sync interval, which is typically a minute, then run kubectl exec to confirm printenv changed without a restart."
    ],
    "answer": 0,
    "why": [
      "Correct: env vars are fixed at container start and volume-mounted ConfigMaps update later, so a restart is needed for env values and the app must reread the file.",
      "Wrong: environment variables are not updated in a running process, so cache clearing does not help; the misconception is that env vars track ConfigMap changes live.",
      "Wrong: an immutable ConfigMap would reject the update and the file did change; the misconception is that the update was discarded.",
      "Wrong: the kubelet does not rewrite environment variables of a running container; the misconception is that the sync interval refreshes env vars."
    ],
    "explanation": "A ConfigMap can reach a container in two ways. As environment variables, through envFrom or valueFrom, the values are copied into the container's environment when the container starts, so later edits never reach the running process. As a volume, the kubelet periodically syncs the files from the ConfigMap, so the new content appears after a delay that depends on the kubelet's sync period plus cache propagation. Files mounted with subPath do not receive updates. The application must also reread the file, because the change does not signal the process.\n\nTo confirm, compare cat /etc/app/config/FEATURE_NEW_CHECKOUT with printenv FEATURE_NEW_CHECKOUT inside the container; the file shows the new value and the environment shows the old one. Check the Deployment for envFrom references and whether subPath is used.\n\nTo fix, roll the Deployment so new pods read the new environment, for example with kubectl rollout restart deployment/catalog, or add a checksum annotation that changes when the ConfigMap changes so the rollout is automatic. If the application reads the file, make it watch the file or reload on a signal.\n\nTo prevent, use a checksum annotation in the template, avoid mixing env and file sources for the same flag, and document which settings need a restart.",
    "commands": [
      "kubectl exec deploy/catalog -n shop -- cat /etc/app/config/FEATURE_NEW_CHECKOUT",
      "kubectl exec deploy/catalog -n shop -- printenv FEATURE_NEW_CHECKOUT",
      "kubectl rollout restart deployment/catalog -n shop"
    ],
    "tags": [
      "kubernetes",
      "configmap",
      "environment",
      "volumes"
    ],
    "flow": {
      "title": "ConfigMap file and env disagree",
      "steps": [
        {
          "t": "Feature flag is off in app",
          "d": "The app reports false while the ConfigMap now says true.",
          "k": "check"
        },
        {
          "t": "Read file and env in the pod",
          "d": "The mounted file shows true but printenv still shows false.",
          "k": "cmd"
        },
        {
          "t": "Env vars fixed at container start",
          "d": "envFrom values are copied once when the container starts.",
          "k": "bad"
        },
        {
          "t": "Roll out restart or checksum",
          "d": "kubectl rollout restart or a checksum annotation creates new pods with the new env.",
          "k": "cmd"
        },
        {
          "t": "New pods read new value",
          "d": "Env and file agree and the new checkout path becomes active.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K24",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "General",
    "title": "Debugging a distroless pod's network",
    "scenario": "A payments-core pod is built from a distroless image with no shell, no curl and no ping. The on-call engineer must find out why the container cannot reach Redis at 10.0.8.21 port 6379 from inside its network namespace. The Deployment is in production, and a rebuild with debugging tools would take a full release cycle. kubectl exec payments-core-7b4c9 -n payments -- sh returns OCI runtime exec failed: exec failed: unable to start container process: exec: sh: executable file not found in $PATH.",
    "question": "What is the least risky way to get a network debugging shell that shares the pod's network namespace?",
    "options": [
      "Run kubectl exec -it payments-core-7b4c9 -n payments -- bash, because bash ships with most images and can be installed at runtime with apt-get install iproute2 if it is missing; the shell then shares the pod's network namespace.",
      "Add a debug sidecar container to the Deployment spec and roll it out with kubectl apply, because sidecars share the pod's network namespace and can be used for debugging once the rollout completes; remove the sidecar after the investigation.",
      "kubectl debug with --image=nicolaka/netshoot and --target adds an ephemeral container that shares the pod's network namespace, so the production container and Deployment stay unchanged (see kubectl describe pod).",
      "Run docker exec on a worker node against the container ID from a jump host, because the container runtime exposes every namespace to the node and the node can enter any container directly."
    ],
    "answer": 2,
    "why": [
      "Wrong: a distroless container has no bash to exec into and runtime package installs are not possible; the misconception is that most images include a shell.",
      "Wrong: a sidecar changes the production Deployment and needs a rollout, which is the risk the team wants to avoid; the misconception is that debugging requires spec changes.",
      "Correct: an ephemeral container is added through the Pod's ephemeralcontainers subresource and joins the pod's network namespace, so the Deployment template and the application container are unchanged.",
      "Wrong: node-level docker exec bypasses the pod's audit and access controls and is not available in most runtimes; the misconception is that node access equals pod namespace access."
    ],
    "explanation": "A distroless image contains only the application and its runtime libraries, so there is no shell or network tool to run. Kubernetes supports ephemeral containers, which are added through the Pod's ephemeralcontainers subresource (spec.ephemeralContainers) on a running pod, leaving the Deployment template and the existing application container unchanged. kubectl debug adds an ephemeral container that shares the pod's network namespace, so it sees the same interfaces, routes and sockets as the application container. Passing --target also shares the process namespace with the named container where the container runtime supports it, which lets you inspect its processes.\n\nTo confirm the network path, run tools from the debug container, for example checking the connection to 10.0.8.21 port 6379 with a TCP tool, and inspecting the routes and sockets. The shared namespace shows whether the application's own sockets are established, stuck, or missing.\n\nTo fix, use the output to find the cause, such as a NetworkPolicy blocking egress to Redis, a wrong address in configuration, or a DNS problem, and correct it in the configuration or policy. Ephemeral containers stay until the pod is deleted, so remove the debugging step from the pod by recreating it when finished.\n\nTo prevent, keep a documented debug procedure using kubectl debug, restrict who can create ephemeral containers through RBAC, and prefer debugging images that match the production base where possible.",
    "commands": [
      "kubectl debug -it pod/payments-core-7b4c9 -n payments --image=nicolaka/netshoot --target=payments-core",
      "kubectl describe pod payments-core-7b4c9 -n payments",
      "kubectl get networkpolicy -n payments -o yaml"
    ],
    "tags": [
      "kubernetes",
      "debugging",
      "ephemeral-containers",
      "distroless"
    ],
    "flow": {
      "title": "Debugging a pod with no shell",
      "steps": [
        {
          "t": "Redis unreachable from pod",
          "d": "The application cannot connect to 10.0.8.21 port 6379.",
          "k": "check"
        },
        {
          "t": "exec fails, no shell",
          "d": "sh is not found in the distroless image so exec cannot start.",
          "k": "bad"
        },
        {
          "t": "Attach ephemeral debug container",
          "d": "kubectl debug adds a container that shares the pod network namespace.",
          "k": "cmd"
        },
        {
          "t": "Test socket and route to Redis",
          "d": "Run TCP and routing checks from the debug container inside the namespace.",
          "k": "cmd"
        },
        {
          "t": "Fix policy or config",
          "d": "Correct the NetworkPolicy or the Redis address, then recreate the pod.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K25",
    "cat": "k8s",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "kubeadm apiserver certificate expired",
    "scenario": "A kubeadm cluster built 14 months ago stopped responding to kubectl at 06:00. Every command returns Unable to connect to the server: x509: certificate has expired or is not yet valid. Running kubeadm certs check-expiration on a control-plane node shows apiserver EXPIRED and apiserver-kubelet-client EXPIRED, while the CA rows show about nine years remaining. The cluster has not been upgraded, and upgrades would have renewed the certificates.",
    "question": "What is the root cause and the correct repair?",
    "options": [
      "The root CA has expired, so the cluster must be rebuilt from scratch with kubeadm init and every workload redeployed; renewing leaf certificates cannot help once the CA is invalid, so plan a migration window of at least a full weekend for the rebuild and the redeploy.",
      "The etcd data is corrupt, so the API server rejects its own certificate; restore etcd from the latest snapshot taken before the expiry date with etcdctl snapshot restore, then restart the etcd and kube-apiserver static pods and re-check kubectl get nodes.",
      "kubeadm leaf certificates last one year by default (the CA ten), so the apiserver serving certificate expired; run kubeadm certs renew all, restart the control-plane static pods and refresh admin.conf; kubelet rotation is separate; confirm with openssl x509 -noout -enddate on the apiserver certificate.",
      "The control-plane nodes have clock skew of more than a year, so the fix is to correct NTP with timedatectl set-ntp true and restart kubelet on each node; the certificates themselves are valid and do not need renewal."
    ],
    "answer": 2,
    "why": [
      "Wrong: the CA is still valid with about nine years left, so a rebuild is unnecessary; the misconception is that an expired leaf implies an expired CA.",
      "Wrong: etcd corruption would not produce an x509 expiry error on the API server certificate; the misconception is that any control-plane error is storage damage.",
      "Correct: leaf certificates are one-year by default and kubeadm renews them, and the CA rows in check-expiration show the CA is still valid.",
      "Wrong: check-expiration shows the real notAfter dates, and node clocks are not the cause; the misconception is that expiry errors come from clock skew."
    ],
    "explanation": "kubeadm issues leaf certificates for the API server, the API server to kubelet client, the front proxy client, etcd and the kubeconfig clients with a one-year default validity, while the cluster CA is valid for ten years. When a leaf certificate reaches its notAfter date, TLS clients reject it with an x509 expiry error, even though the CA is fine. kubeadm upgrades renew these certificates as part of the upgrade, which is why a cluster that is never upgraded can reach this state silently. Kubelet client certificates follow a separate rotation mechanism, controlled by rotateCertificates, so kubeadm renew does not replace the kubelet's own rotation.\n\nTo confirm, run kubeadm certs check-expiration on a control-plane node and read the EXPIRED rows, and inspect the certificate with openssl x509 -noout -enddate -in /etc/kubernetes/pki/apiserver.crt to see notAfter. Compare the CA row to confirm it is still valid.\n\nTo fix, run kubeadm certs renew all, or renew only the expired certificates, then restart the control-plane static pods so they reload the new files, for example by moving their manifests out and back, and copy the refreshed admin.conf to ~/.kube/config. Verify with kubectl get nodes.\n\nTo prevent, run kubeadm certs check-expiration on a schedule, alert on certificate expiry within 30 days, and upgrade clusters at least as often as the certificate lifetime requires.",
    "commands": [
      "kubeadm certs check-expiration",
      "openssl x509 -noout -enddate -in /etc/kubernetes/pki/apiserver.crt",
      "kubeadm certs renew all"
    ],
    "tags": [
      "kubernetes",
      "kubeadm",
      "certificates",
      "x509"
    ],
    "flow": {
      "title": "API server x509 expiry",
      "steps": [
        {
          "t": "kubectl fails with x509 expired",
          "d": "Every command fails TLS verification against the API server.",
          "k": "check"
        },
        {
          "t": "Run kubeadm certs check-expiration",
          "d": "apiserver and kubelet client show EXPIRED, while CA rows still show about nine years.",
          "k": "cmd"
        },
        {
          "t": "Leaf cert past one-year notAfter",
          "d": "kubeadm leaf certificates have a one-year default and were never renewed.",
          "k": "bad"
        },
        {
          "t": "Renew certs and restart static pods",
          "d": "kubeadm certs renew all, restart control-plane pods, refresh admin.conf.",
          "k": "cmd"
        },
        {
          "t": "kubectl works, certificates valid",
          "d": "The API server presents a renewed certificate and kubectl connects again.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K26",
    "cat": "k8s",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "CoreDNS NXDOMAIN storm from ndots:5 search expansion",
    "scenario": "A checkout service in namespace orders calls a partner API at api.partner.example.com. After a traffic increase its outbound call p99 rose from 40 ms to 900 ms, and CoreDNS query volume tripled. Most upstream answers are NXDOMAIN, yet the partner hostname resolves at once when the lookup uses a trailing dot. The pod's /etc/resolv.conf has search orders.svc.cluster.local, svc.cluster.local, cluster.local and corp.example.internal, with options ndots:5.",
    "question": "Which change removes most of the wasted lookups with the smallest blast radius, and what should be checked first?",
    "options": [
      "Confirm the search list with kubectl exec and getent, then set dnsConfig ndots to 2 on the checkout Deployment only, so the partner name is tried as an absolute name first; compare the NXDOMAIN rate and p99 latency after the rollout.",
      "Raise the CoreDNS replica count and enlarge the cache plugin in the Corefile, so repeated NXDOMAIN answers are served from cache; the search expansion keeps running, and the extra CoreDNS capacity absorbs the added load on every node.",
      "Set dnsPolicy to Default on the checkout pods, so they read the node's resolv.conf and skip the cluster search list; in-cluster service names then stop resolving, so the checkout code must switch to IP addresses for its database lookups.",
      "Set ndots to 1 cluster-wide in the kubelet configuration, so every pod writes a resolv.conf that tries the absolute name first; this is safe because it changes only names that contain a dot."
    ],
    "answer": 0,
    "why": [
      "Correct: ndots 2 makes the 3-dot partner name go straight to the absolute lookup, which removes the four NXDOMAIN search attempts per record type; limiting the change to one Deployment keeps the blast radius small.",
      "Wrong: caching does not stop the pod from generating the queries; the misconception is that a bigger DNS tier removes the amplification rather than serving it faster.",
      "Wrong: dnsPolicy Default gives the pod the node's resolv.conf without cluster search domains, so in-cluster service names stop resolving; the misconception is that removing search domains is free.",
      "Wrong: ndots is not a kubelet-wide setting; it comes from the Pod's DNS config merged with its DNS policy, and single-label service names still rely on the search list; the misconception is that one global flag is safe."
    ],
    "explanation": "Kubernetes writes a resolv.conf into each pod. It points at the cluster DNS server and carries a search list built from the pod namespace, the cluster domain and any host search domains, plus the default option ndots:5. The resolver counts the dots in a name. If a name has fewer dots than ndots, it is treated as relative: each search suffix is appended and queried in order, and only then is the name tried as written. The name api.partner.example.com has 3 dots, which is fewer than 5, so every lookup walks the search list first. With the four suffixes in this pod, each record type sends four NXDOMAIN queries and then one successful query. The resolver asks for both A and AAAA. In the observed resolver trace for this application, each uncached dual-stack resolution sent four unsuccessful search-path candidates and then the absolute name for each record type, which is 2 x 5 = 10 queries, 8 of them NXDOMAIN. Treat 10 as the observed count per uncached dual-stack resolution, not per outbound call: the measured lookups had no application-level DNS cache, and an application-level cache would send fewer.\n\nTo confirm, read the pod's resolv.conf. Count the queries with resolver or CoreDNS query logging, or with a packet capture on the pod's network namespace filtered to port 53. Check that each uncached lookup shows four NXDOMAIN candidates per record type before the absolute name. If the Corefile enables the log plugin, the CoreDNS logs show each query name, so the command in the list counts them. A getent lookup is only a comparison, and only when it uses the same resolver path as the application; it need not issue both record types. Then resolve the same name with a trailing dot, api.partner.example.com., which is treated as absolute and skips the search list. If the trailing-dot lookup is fast and the plain lookup walks four suffixes, the search path is the cause. CoreDNS exposes coredns_dns_responses_total by rcode on its metrics port, which shows whether NXDOMAIN dominates.\n\nTo fix safely, set dnsConfig options ndots to 2 on the checkout Deployment only, assuming it has no other dnsConfig fields. Names with two or more dots, such as the partner hostname, are then tried as absolute names first, and short service names such as payments.orders still use the search list. Roll it out to this one Deployment, then watch the NXDOMAIN rate and p99 latency before changing other workloads. Avoid dnsPolicy Default, because it removes the cluster service names.\n\nTo prevent, choose an ndots value that matches the naming used in each namespace, and alert on the NXDOMAIN share of CoreDNS responses as a regression signal.",
    "commands": [
      "kubectl exec -n orders deploy/checkout -- cat /etc/resolv.conf",
      "kubectl exec -n orders deploy/checkout -- getent hosts api.partner.example.com",
      "kubectl exec -n orders deploy/checkout -- getent hosts api.partner.example.com.",
      "kubectl -n kube-system logs deploy/coredns --since=10m | grep -c api.partner.example.com",
      "kubectl patch deployment checkout -n orders --type merge -p '{\"spec\":{\"template\":{\"spec\":{\"dnsConfig\":{\"options\":[{\"name\":\"ndots\",\"value\":\"2\"}]}}}}}'",
      "kubectl rollout status deployment/checkout -n orders"
    ],
    "tags": [
      "kubernetes",
      "dns",
      "coredns",
      "ndots"
    ],
    "sources": [
      {
        "title": "DNS for Services and Pods | Kubernetes",
        "url": "https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/"
      }
    ],
    "flow": {
      "title": "ndots search expansion storm",
      "steps": [
        {
          "t": "p99 up and CoreDNS volume tripled",
          "d": "Outbound call latency and DNS query volume rose together after the traffic increase.",
          "k": "check"
        },
        {
          "t": "Read resolv.conf and test both names",
          "d": "Compare the plain name with the trailing-dot name from inside the pod.",
          "k": "cmd"
        },
        {
          "t": "Uncached lookups walk four suffixes",
          "d": "ndots:5 treats a 3-dot name as relative; the observed trace shows 8 of 10 queries per uncached lookup are NXDOMAIN.",
          "k": "bad"
        },
        {
          "t": "Set ndots 2 on checkout only",
          "d": "Patch dnsConfig on one Deployment and roll it out, then watch the NXDOMAIN share.",
          "k": "cmd"
        },
        {
          "t": "NXDOMAIN share and p99 fall",
          "d": "Fewer wasted queries, and outbound latency returns toward the 40 ms baseline.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K27",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "Walmart-style",
    "title": "Node drain stuck behind a PDB with one replica",
    "scenario": "Worker node w-07 needs a kernel patch and was cordoned at 14:00. kubectl drain w-07 --ignore-daemonsets has run for 20 minutes and keeps reporting that the eviction of one inventory-cache pod is still pending. The inventory-cache Deployment in namespace cache has replicas 1, and its PodDisruptionBudget sets minAvailable to 1. The budget status shows disruptionsAllowed 0, currentHealthy 1 and desiredHealthy 1. The other nodes have spare CPU and memory.",
    "question": "What is the safest way to unblock the drain without weakening the protection for the cache?",
    "options": [
      "Delete the PodDisruptionBudget so the eviction is no longer checked, then run kubectl drain with --disable-eviction so the pod is deleted directly; it restarts on another node within seconds, so the cache is cold only briefly and the patch window stays on time.",
      "Add --force to the kubectl drain command, because it overrides the PodDisruptionBudget for pods that have a controller, so the eviction finishes in the same pass and the kernel patch can continue on schedule without touching the cache.",
      "Set maxUnavailable to 100 percent on the PodDisruptionBudget while keeping minAvailable, so the budget allows every pod to be disrupted; the drain then completes, and the budget can be reverted once the node is back in service.",
      "Scale inventory-cache to 2 replicas and wait until the new pod is Ready, so disruptionsAllowed becomes 1; then drain again, which evicts the old pod while the new one serves."
    ],
    "answer": 3,
    "why": [
      "Wrong: deleting the budget and bypassing eviction removes the only guard for a single cache pod and causes an outage; the misconception is that a blocked drain is a bug to route around rather than a safety rule.",
      "Wrong: --force only applies to pods that no controller manages and does not override a PodDisruptionBudget; the misconception is that --force is a general override.",
      "Wrong: a PodDisruptionBudget sets either minAvailable or maxUnavailable, not both, so the API rejects this edit; the misconception is that a budget can be widened by adding a second field.",
      "Correct: a second replica makes currentHealthy 2 against desiredHealthy 1, so one disruption is allowed; the old pod can be evicted while the new pod on another node serves traffic."
    ],
    "explanation": "A PodDisruptionBudget limits voluntary disruptions. Its desired healthy count comes from minAvailable, or from the replica total minus maxUnavailable. The disruption controller counts currentHealthy pods and computes disruptionsAllowed as currentHealthy minus desiredHealthy. In this scenario minAvailable is 1 and there is one healthy pod, so disruptionsAllowed is 1 minus 1, which is 0. The Eviction API must respect that number, so it rejects the eviction of the only pod. kubectl drain works through evictions, so it keeps retrying until its timeout, and the node stays cordoned with the pod still running.\n\nTo confirm, read the budget status with kubectl get pdb and check disruptionsAllowed, currentHealthy and desiredHealthy. Confirm that the Deployment has replicas 1 and that this pod is the only healthy one. Check that the other nodes have room for a second pod, because the fix needs capacity for it.\n\nTo fix safely, add a replica rather than removing protection. Scale the Deployment to 2 and wait for the new pod to be Ready. Confirm that currentHealthy is 2 and disruptionsAllowed is 1. Then run the drain again. The eviction removes the old pod from w-07 while the new pod serves from another node. If the new pod cannot schedule, stop and add capacity first, because the drain is waiting for a safe state rather than failing.\n\nTo prevent, run single-replica workloads with a budget that cannot block drains, or run at least two replicas for any service with a minAvailable of 1. Schedule node maintenance only after checking disruptionsAllowed for every budget on the node. Do not delete the budget, bypass the Eviction API or use --force to get past a budget, because each of those removes the protection the budget exists to give.",
    "commands": [
      "kubectl get pdb inventory-cache -n cache -o jsonpath='{.status}'",
      "kubectl get deploy inventory-cache -n cache",
      "kubectl scale deployment/inventory-cache -n cache --replicas=2",
      "kubectl rollout status deployment/inventory-cache -n cache",
      "kubectl drain w-07 --ignore-daemonsets"
    ],
    "tags": [
      "kubernetes",
      "pdb",
      "drain",
      "eviction"
    ],
    "sources": [
      {
        "title": "Disruptions | Kubernetes",
        "url": "https://kubernetes.io/docs/concepts/workloads/pods/disruptions/"
      }
    ],
    "flow": {
      "title": "Drain blocked by PDB",
      "steps": [
        {
          "t": "Drain stuck on one cache pod",
          "d": "kubectl drain keeps waiting for the eviction of one inventory-cache pod on w-07.",
          "k": "check"
        },
        {
          "t": "Read the PDB status",
          "d": "Check disruptionsAllowed, currentHealthy and desiredHealthy in the budget status.",
          "k": "cmd"
        },
        {
          "t": "One replica, minAvailable 1",
          "d": "disruptionsAllowed is 0, so the Eviction API rejects the only pod.",
          "k": "bad"
        },
        {
          "t": "Scale to 2 and wait for Ready",
          "d": "A second healthy pod raises disruptionsAllowed to 1; confirm the rollout completes.",
          "k": "cmd"
        },
        {
          "t": "Drain completes safely",
          "d": "The old pod is evicted from w-07 and the new pod serves from another node.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K28",
    "cat": "k8s",
    "difficulty": "expert",
    "company": "General",
    "title": "Controller throttled by API server 429 responses",
    "scenario": "An inventory sync controller in namespace platform lists every Pod in the cluster every 2 seconds, without pagination and without a shared informer cache. Since a release last week its logs show 429 Too Many Requests responses with Retry-After headers, and reconciliation of other resources is 40 seconds behind. The API server metric apiserver_flowcontrol_rejected_requests_total is climbing for the workload-low priority level, and apiserver_flowcontrol_current_inqueue_requests is rising with it. The controller's service account maps to that priority level through a FlowSchema.",
    "question": "What is the most effective fix, and what evidence should confirm it?",
    "options": [
      "Restart the kube-apiserver pods, since 429 responses accumulate in the server's memory and a restart clears the queue; then add a second controller replica so the list load is split across two identities and the throttle no longer applies to either one.",
      "Confirm with the rejected-request and queue-wait metrics for workload-low, then change the controller to use a shared informer cache with paginated or watch-based lists and a lower request rate; leave the flow control settings unchanged, since they protect the other clients.",
      "Add a PriorityLevelConfiguration of type Exempt for the controller's service account, so its requests bypass fair queuing and are never rejected; exempt flows are the standard fix for any controller that receives 429 responses, and they remove the throttle for that controller while the cluster keeps running.",
      "Delete the FlowSchema that maps the controller's service account, so its requests match another applicable schema, possibly at a different priority level; then check that the 429 count in the metrics stops rising."
    ],
    "answer": 1,
    "why": [
      "Wrong: 429 responses come from the priority level's concurrency and queue limits, not from memory that a restart clears, and a second replica doubles the list load; the misconception is that a restart or an extra replica fixes a throttle.",
      "Correct: the metrics confirm which priority level throttles, and fixing the request pattern lowers demand without weakening protection for other clients.",
      "Wrong: an Exempt level is never queued or rejected, so a runaway controller can starve every other client of the API server; the misconception is that exemption is a throttle fix rather than a protection bypass.",
      "Wrong: Deleting the matching FlowSchema makes requests match another applicable schema, ultimately the mandatory catch-all. It does not guarantee an unlimited priority level or reduce the controller's request load, and may change isolation for clients matched by that schema; the misconception is that removing a schema removes the throttle."
    ],
    "explanation": "The API server's Priority and Fairness feature sorts incoming requests into flows using FlowSchema objects. Each flow is assigned to a PriorityLevelConfiguration, which has a share of concurrency. When a level gets more requests than its concurrency allows, a Reject type returns HTTP 429 at once, while a Queue type holds the extra requests and shares progress fairly among flows. A controller that lists every Pod every 2 seconds sends a heavy, repeated stream of requests. Each list occupies seats in proportion to the number of objects it returns, so a full unpaginated list of a large cluster takes many seats at once. The workload-low level saturates, and the controller's own reconciles wait in the queue or are rejected.\n\nTo confirm, read apiserver_flowcontrol_rejected_requests_total, apiserver_flowcontrol_current_inqueue_requests and apiserver_flowcontrol_request_wait_duration_seconds from the API server metrics endpoint. These are labelled by flow_schema and priority_level, which shows which level is throttling. Check which FlowSchema matches the controller's service account with kubectl get flowschemas. Confirm that the rejections rise with the controller's list rate rather than with user traffic.\n\nTo fix, change the controller so it reads from a shared informer cache, uses watches instead of repeated full lists, and pages any large list with limit and continue. Lower its request rate too, for example with a longer resync period. These changes reduce seat use at the source. Then watch the rejection counter fall after the release.\n\nTo prevent, review new controllers against API request budgets before release, and alert on rising rejections per priority level. Do not raise the limits on other clients, exempt the controller or delete flow schemas to make the throttle go away, because each of those moves the cost onto everyone else who shares the API server.",
    "commands": [
      "kubectl get --raw /metrics | grep apiserver_flowcontrol_rejected_requests_total",
      "kubectl get flowschemas",
      "kubectl get prioritylevelconfigurations",
      "kubectl logs deploy/inventory-sync -n platform --since=10m | grep -c 429"
    ],
    "tags": [
      "kubernetes",
      "apiserver",
      "flowcontrol",
      "rate-limiting"
    ],
    "sources": [
      {
        "title": "API Priority and Fairness | Kubernetes",
        "url": "https://kubernetes.io/docs/concepts/cluster-administration/flow-control/"
      }
    ],
    "flow": {
      "title": "API server 429 throttling",
      "steps": [
        {
          "t": "Reconciles lag, 429 in logs",
          "d": "The controller logs 429 responses and other resources reconcile 40 seconds late.",
          "k": "check"
        },
        {
          "t": "Read APF rejection and queue metrics",
          "d": "Filter the API server metrics by flow_schema and priority_level for workload-low.",
          "k": "cmd"
        },
        {
          "t": "Full pod list every 2 seconds",
          "d": "Unpaginated full lists take many seats, which saturates the workload-low level.",
          "k": "bad"
        },
        {
          "t": "Move to informer cache and paged lists",
          "d": "Read from a shared cache, use watches and page any remaining large lists.",
          "k": "cmd"
        },
        {
          "t": "Rejections fall, reconciles recover",
          "d": "The rejection counter stops rising and reconciliation catches up.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K29",
    "cat": "k8s",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Pods stuck ContainerCreating after host-local reservations leak",
    "scenario": "Pods scheduled to worker node node-07 have been in ContainerCreating for 35 minutes, while pods on the other 11 nodes start normally. kubectl describe pod shows no image pull errors, and the events include FailedCreatePodSandBox, while the CNI log for the sandbox reports that the host-local range has no free address. The cluster uses host-local IPAM with a 254-address range for each node. On node-07 the files named as IPv4 addresses in the network's reservation directory number 254, but only 61 pods run on that node.",
    "question": "What is the most likely cause, and what is the safe way to recover node-07?",
    "options": [
      "The node's cloud subnet is exhausted, so the VPC cannot give node-07 any new address; add a larger subnet to the node pool and move node-07 into it, because host-local ranges are drawn from the VPC subnet on each node. Other nodes in the same pool would share that exhaustion, so the fault would not be isolated to one node.",
      "Stale host-local reservations fill node-07's range while only 61 pods run; drain the node, prove each reservation is stale against all runtime sandboxes, remove only those using the deployment's supported procedure, then verify capacity before uncordoning.",
      "The kubelet is out of memory on node-07 and cannot start the pause container, so restart the kubelet and raise its memory limit; IP allocation is not involved, because host-network pods on the same node would still start. Its pods would fail with memory messages rather than CNI errors.",
      "The kube-proxy iptables rules are full on node-07, so the sandbox cannot attach to the bridge; flush the nat table with iptables -F on the node and restart kube-proxy to recover the pods quickly. Its kube-proxy logs would show the same error on every node, and Service traffic would fail first."
    ],
    "answer": 1,
    "why": [
      "Wrong: host-local draws addresses from the range in the node's own CNI config, not from the cloud subnet, and the other nodes would show the same failure; the misconception is that every address shortage is a VPC problem.",
      "Correct: host-local keeps its state per node, so leaked reservations can fill one node's range while other nodes still allocate; the count of 254 reservation entries against 61 running pods is a lead, and each reservation must be checked against live sandboxes before removal.",
      "Wrong: a kubelet memory fault does not produce sandbox network failures tied to a full address range; the misconception is that any stuck pod means a node resource problem.",
      "Wrong: kube-proxy programs Service routing rules and does not allocate pod addresses, and flushing the nat table would break Service traffic on the node; the misconception is that sandbox setup needs NAT rules."
    ],
    "explanation": "Kubelet does not load CNI plugins itself. When a pod starts, kubelet asks the container runtime to create the pod sandbox, and the runtime invokes the configured CNI plugin to attach the sandbox to the pod network. The plugin asks an IPAM plugin for an address. With host-local IPAM, each node keeps its own allocation state on its local filesystem, in the plugin's data directory, and hands out addresses round-robin within its configured range. If sandbox setup fails, the sandbox cannot be completed, so the pod stays in ContainerCreating and the events show FailedCreatePodSandBox.\n\nTwo facts make this node-local. Allocation state lives on that node's filesystem, so each node's range is independent of the others. Allocation is loosely round-robin within the range, so a range that is full on one node does not free addresses on another. Here node-07 has 254 entries named as IP addresses but runs only 61 pods, a gap of 193 that is a lead, not proof. One possible source is sandboxes that failed or were torn down without releasing their address. Other causes, such as reservations held by pending or terminating pods, must be ruled out too. This link between the leak and the stuck pods is an inference from these mechanisms and should be confirmed on the node.\n\nTo confirm, list the pods on node-07, describe one stuck pod to read its sandbox events and the CNI error, and read the network name and the data directory setting from the node's CNI network configuration; do not assume a path. Count only the entries named as IP addresses, ignoring other bookkeeping files in that directory (an operational assumption to check against the deployed plugin version), and compare that count with the pods the runtime reports as holding a sandbox, including pending and terminating ones. Check that pods on the other nodes still start, which points at the node rather than the cluster.\n\nTo recover safely, cordon node-07 so no new pods land there, then drain it so its workloads move. Reconcile each reservation owner against all runtime sandboxes, including pending and terminating ones, and remove only the allocations proven stale, using the deployment's supported procedure. Host-local state persists on local disk, so a reboot does not by itself clear stale reservations; reboot only if a separate diagnosis points to a node fault. Verify allocatable address capacity before uncordoning, then watch a test pod reach Running. Do not flush iptables as a first step, because it does not address the reservation count.\n\nTo prevent, alert on the ratio of reserved addresses to running pods per node, and drain any node that shows an unexplained gap before its range is exhausted.",
    "commands": [
      "kubectl get pods -A -o wide --field-selector spec.nodeName=node-07",
      "kubectl describe pod ledger-sync-6c8d4 -n finance",
      "ssh node-07 'sudo cat /etc/cni/net.d/*.conflist'",
      "NET='my-net'; DIR='/data-dir-from-conflist'; ssh node-07 sudo ls -1 $DIR/$NET | grep -cE '^[0-9]+[.][0-9]+[.][0-9]+[.][0-9]+$'",
      "kubectl cordon node-07",
      "kubectl drain node-07 --ignore-daemonsets"
    ],
    "tags": [
      "kubernetes",
      "cni",
      "ipam",
      "networking"
    ],
    "sources": [
      {
        "title": "Network Plugins | Kubernetes",
        "url": "https://kubernetes.io/docs/concepts/extend-kubernetes/compute-storage-net/network-plugins/"
      },
      {
        "title": "host-local IPAM plugin (CNI plugins reference)",
        "url": "https://www.cni.dev/plugins/current/ipam/host-local/"
      }
    ],
    "flow": {
      "title": "Node-local reservation exhaustion (to confirm)",
      "steps": [
        {
          "t": "Pods stuck in ContainerCreating",
          "d": "Only pods on node-07 are stuck, and the events show sandbox creation failures.",
          "k": "check"
        },
        {
          "t": "Describe a stuck pod for events",
          "d": "Read the sandbox events and the CNI log, and confirm they report an address allocation failure, not an image pull failure.",
          "k": "cmd"
        },
        {
          "t": "254 IP entries, 61 pods to check",
          "d": "Many more IP-named reservations than running pods is a lead; each one must be checked.",
          "k": "bad"
        },
        {
          "t": "Cordon and drain node-07",
          "d": "Stop new placements and move the workloads off the node before any cleanup.",
          "k": "cmd"
        },
        {
          "t": "Clear stale state and uncordon",
          "d": "Remove only proven-stale entries, verify allocatable capacity, then uncordon.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "K30",
    "cat": "k8s",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "502s during rolling update before endpoints drain",
    "scenario": "The mailapi Deployment in namespace mail has 12 replicas, and an ingress controller sends traffic to its pods through a Service. Each rolling update returns a burst of 502 responses for roughly 5 seconds per old pod, and the errors stop once the rollout ends. The container has no preStop hook, terminationGracePeriodSeconds is left at its default of 30 seconds, and the readiness probe checks the health endpoint every 10 seconds. The app's tested drain contract is that on SIGTERM it stops accepting new connections and finishes in-flight requests within at most 25 seconds. In the failing rollouts the ingress kept sending new requests to the terminating pod for about 5 seconds, and in tested conditions endpoint updates propagated in under 10 seconds.",
    "question": "What is the most likely cause, and which change fixes it without weakening the rollout?",
    "options": [
      "Raise maxSurge to 100 percent so old and new pods overlap fully, which removes the window in which the ingress holds a dead endpoint; the 502s point to a capacity shortfall during rollouts rather than a shutdown ordering problem.",
      "Set terminationGracePeriodSeconds to 5 so terminating pods are killed sooner and the ingress drops them from its routing table earlier, since a long grace period keeps a terminating endpoint in the EndpointSlice.",
      "Add a liveness probe that fails when the process receives SIGTERM, so kubelet restarts the container and the Service removes the endpoint before the old pod stops serving; liveness probes are what drive endpoint removal.",
      "Add a preStop hook that sleeps about 10 seconds so SIGTERM is delayed while endpoint updates propagate, and raise terminationGracePeriodSeconds to 40, which includes the sleep and leaves about 30 seconds for the 25 second drain; keep the readiness probe in place."
    ],
    "answer": 3,
    "why": [
      "Wrong: maxSurge adds extra new pods during the update, but old pods still terminate and the ingress may still route to them briefly; the misconception is that more capacity hides a shutdown race.",
      "Wrong: a terminating endpoint stays in the EndpointSlice until the pod is gone, and a 5 second grace period sends SIGKILL earlier and cuts off in-flight requests; the misconception is that a short grace period speeds up removal.",
      "Wrong: readiness, not liveness, decides whether a pod is ready to receive traffic, and restarting the container on SIGTERM adds churn without fixing the ordering; the misconception is that liveness controls traffic.",
      "Correct: the preStop sleep delays SIGTERM while endpoint updates propagate, and a 40 second grace period that includes the sleep leaves about 30 seconds for the 25 second drain, which removes the race in tested conditions."
    ],
    "explanation": "Pod termination runs two steps that overlap. On the control plane side, the pod is marked terminating. The EndpointSlice controller then records its endpoint with terminating set to true and ready set to false, so it is normally not eligible for new traffic, while serving may stay true for connections that are still draining. Consumers such as ingress controllers apply these updates on their own timing, so their backend list can lag behind for a short time. On the node side, kubelet runs any preStop hook first, then sends SIGTERM to the container's main process, and sends SIGKILL when the grace period ends. The grace period starts when deletion is requested and includes the hook time. The Kubernetes termination-flow tutorial shows this overlap. Its example pairs a 120 second grace period with a 180 second preStop sleep, to show that the hook is cut short at the grace period.\n\nIn this scenario the app stops accepting new connections as soon as SIGTERM arrives, while the ingress was still sending new requests to that pod for about 5 seconds. Those requests fail at the closed listener, and the ingress reports 502. The likely window is asynchronous propagation between the endpoint change and the ingress backend list, or ingress-specific connection handling; this must be confirmed from ingress logs or observed backend state, not assumed. The errors stop after the rollout because no pod is shutting down then. The default grace period of 30 seconds is not the cause on its own: the failure comes from the process stopping intake before the ingress has stopped sending to it.\n\nTo confirm, read the EndpointSlice for the Service and look for endpoints with terminating set to true and ready set to false. Check the ingress controller logs for 502 lines at the same timestamps. Check the grace period on the Deployment, where an empty value means the default of 30 seconds applies. Describe one old pod to see its termination events, and line up the 502 timestamps with the rollout timestamps.\n\nTo fix safely, add a preStop hook that sleeps about 10 seconds, so SIGTERM is delayed while endpoint updates propagate. The sleep only delays SIGTERM; it does not by itself guarantee graceful completion. Set terminationGracePeriodSeconds to 40, which includes the 10 second hook and leaves about 30 seconds after it for the app's 25 second drain. Keep the readiness probe, so new pods receive traffic only when healthy. Qualify the change only with a load-tested rolling update in staging that shows no 502s beyond the baseline.\n\nTo prevent, make the app stop accepting new work only after the sleep, test rollouts under load in staging, and alert on 502s that line up with deployment events.",
    "commands": [
      "kubectl get endpointslices -n mail -l kubernetes.io/service-name=mailapi -o yaml",
      "kubectl get deploy mailapi -n mail -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}'",
      "kubectl logs -n ingress deploy/ingress-controller --since=30m | grep -c ' 502 '",
      "kubectl describe pod mailapi-7c9f8d6b5-x2k4q -n mail",
      "kubectl edit deployment mailapi -n mail",
      "kubectl rollout status deployment/mailapi -n mail"
    ],
    "tags": [
      "kubernetes",
      "rolling-update",
      "endpoints",
      "graceful-shutdown"
    ],
    "sources": [
      {
        "title": "Pod Lifecycle | Kubernetes",
        "url": "https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/"
      },
      {
        "title": "Explore Termination Behavior for Pods And Their Endpoints | Kubernetes",
        "url": "https://kubernetes.io/docs/tutorials/services/pods-and-endpoint-termination-flow/"
      }
    ],
    "flow": {
      "title": "Rollout 502 burst",
      "steps": [
        {
          "t": "502 burst during each rollout",
          "d": "Errors appear for about 5 seconds per old pod and stop when the rollout ends.",
          "k": "check"
        },
        {
          "t": "Read endpoints and grace period",
          "d": "Look for terminating endpoints and check the grace period on the Deployment.",
          "k": "cmd"
        },
        {
          "t": "Listener closes at SIGTERM, no preStop",
          "d": "The old pod stops accepting connections while the ingress may still route to it.",
          "k": "bad"
        },
        {
          "t": "Add preStop sleep and longer grace",
          "d": "Delay SIGTERM by about 10 seconds, with a 40 second grace period that includes the delay.",
          "k": "cmd"
        },
        {
          "t": "502s stop during rollouts",
          "d": "A load-tested rolling update shows no 502s beyond baseline.",
          "k": "ok"
        }
      ]
    }
  }
]);
