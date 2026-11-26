(window.SRE_Q = window.SRE_Q || []).push(...[
  {
    "id": "O01",
    "cat": "observability",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "High load average with mostly idle CPUs",
    "scenario": "The report-batch service runs on an 8 vCPU VM that writes its output to a network-attached volume. Load average reads 40.2, 39.8 and 38.1 for the 1, 5 and 15 minute windows, while top shows about 25 percent idle CPU, 12 percent user time and 3 percent system time. Request p99 rose from 300 ms to 9 s when the nightly batch started at 02:00. vmstat 1 shows the b column between 14 and 18 and the wa column between 55 and 60 percent.",
    "question": "What does a load average of about 40 on 8 vCPUs with about 25 percent idle CPU most likely indicate, and what should be confirmed next?",
    "options": [
      "CPU is saturated, because load average is a percentage of busy CPU time scaled by the core count, so top's idle figure is a stale sample and the VM needs more vCPUs or the batch moved to a larger instance.",
      "The host is swapping, so the load average reflects memory reclaim work; add RAM to the VM and confirm with free -m, and the load will fall back to the number of vCPUs.",
      "Load average counts runnable tasks plus tasks in uninterruptible sleep (state D, usually waiting on storage or a kernel lock), so 40 with idle CPU points to I/O or lock wait; confirm with the vmstat b and wa columns, D-state tasks listed with their wchan, and /proc/pressure/io if PSI is enabled.",
      "The service runs too many worker threads, so the scheduler queue length is the load average; cutting the worker pool to four threads brings the load back under the core count without changing the storage path or the batch job."
    ],
    "answer": 2,
    "why": [
      "Wrong: load average is not a CPU percentage; it counts runnable and uninterruptible tasks, and top's 25 percent idle, with only 15 percent user and system time, contradicts CPU saturation.",
      "Wrong: nothing in the scenario points to swapping; si and so columns in vmstat would show it, and the observed wait sits in wa on a network volume, so adding RAM is not the lever.",
      "Correct: D-state tasks add to load, and 40 load with idle CPU and high wa means the work is queued on storage or a lock, which the b and wa columns, wchan and PSI all confirm.",
      "Wrong: only runnable or D-state threads add to load; this pool's threads are waiting on the volume, so shrinking the pool just queues the same I/O."
    ],
    "explanation": "Linux load average is not a CPU utilisation percentage. The kernel periodically counts the tasks that are runnable (waiting for a CPU) plus those in uninterruptible sleep (state D), and reports that count averaged over 1, 5 and 15 minutes. Tasks enter D state when they wait on something they cannot be interrupted from, most often block I/O on a slow or contended device, a page fault served from storage, or a kernel lock. A host can therefore show a load of 40 on 8 vCPUs while most CPU time is iowait, because the work is queued on storage rather than on the CPUs.\n\nTo confirm, read the blocked-task column and the wait column together with vmstat 1. In this incident the b column sits between 14 and 18 while wa is 55 to 60 percent, user time is 12 percent and idle is about 25 percent, which is the signature of I/O wait. List the D-state tasks with ps -eo pid,stat,wchan:32,comm and read the wchan column to see whether they sleep in the block layer or on a lock. iostat -x 1 shows await and queue depth per device, and /proc/pressure/io shows how long tasks were stalled on I/O when pressure stall information is enabled in the kernel.\n\nThe fix removes the wait rather than adding CPU. Throttle or reschedule the nightly batch so it stops saturating the network-attached volume, move its output to a faster or local device, or repair the slow storage path, then confirm that b and wa fall and request p99 returns toward 300 ms. Prevent recurrence by alerting on I/O pressure and on the D-state count, not on load average alone, and by load testing batch jobs against the real volume throughput. Adding vCPUs would leave the load and the latency unchanged.",
    "commands": [
      "vmstat 1 5",
      "ps -eo pid,stat,wchan:32,comm | awk '$2 ~ /^D/'",
      "iostat -x 1 3",
      "cat /proc/pressure/io"
    ],
    "tags": [
      "linux",
      "load-average",
      "io-wait",
      "d-state",
      "vmstat"
    ],
    "flow": {
      "title": "High load with idle CPU: find the D-state wait",
      "steps": [
        {
          "t": "Load 40 on 8 vCPUs, CPU 25 percent idle",
          "d": "top shows idle CPU while the load average sits far above the core count.",
          "k": "check"
        },
        {
          "t": "Run vmstat 1 and read b and wa",
          "d": "The b column shows 14-18 blocked tasks and wa shows 55-60 percent I/O wait.",
          "k": "cmd"
        },
        {
          "t": "Tasks stuck in D state on the volume",
          "d": "The nightly batch saturates the network-attached volume, so runnable work queues in uninterruptible sleep.",
          "k": "bad"
        },
        {
          "t": "Confirm with D-state list and iostat",
          "d": "List D-state tasks with wchan and check await and queue depth on the volume.",
          "k": "cmd"
        },
        {
          "t": "Throttle batch, load and p99 recover",
          "d": "Reschedule or throttle the batch, then confirm b and wa fall and p99 returns toward 300 ms.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O02",
    "cat": "observability",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "NVMe at 100 percent util with low throughput",
    "scenario": "The order-ledger database runs on a single NVMe device, nvme0n1. During checkout peaks the application sees write latency spikes to 40 ms at p99. iostat -x 1 on the host shows %util at 100.00 for nvme0n1 with about 23000 write IOPS (w/s 23000, wkB/s 184000, so about 8 KB per write), an average w_await of 0.35 ms and aqu-sz about 8.05. Reads are negligible. The vendor datasheet lists random write limits for this model, which the team has not yet compared with this workload. The on-call engineer wants to replace the drive this afternoon.",
    "question": "What does 100 percent %util on this NVMe device most likely mean, and what should be checked before replacing it?",
    "options": [
      "%util only measures time with at least one request in flight, so 100 percent neither proves nor excludes saturation; check await, aqu-sz and write IOPS against random write limits, then histogram the tail.",
      "The device is saturated and cannot accept more I/O, because %util reaches 100 only when the drive is fully busy, so the drive is the bottleneck and should be replaced with a faster model before the afternoon checkout peak.",
      "The kernel is swapping the database buffer pool onto the same drive, so the busy time is swap traffic; reduce vm.swappiness to 1 and the device will show free capacity for database writes.",
      "The NVMe driver reports %util as a fixed estimate rather than measured busy time, so the figure is unreliable; ignore the device line and let the application logs alone decide when a hardware change is made, since device counters add nothing once the logs are in place."
    ],
    "answer": 0,
    "why": [
      "Correct: %util counts time with at least one request in flight, so it neither establishes nor excludes saturation; the mean hides the tail, and the workload write limit is the reference.",
      "Wrong: the scenario does not establish saturation, because %util is not a capacity measure and a mean w_await of 0.35 ms does not show the tail; replacing the drive is not justified before comparing write IOPS with the limit.",
      "Wrong: nothing in the scenario shows swap activity (vmstat si and so would show it), and changing vm.swappiness does not change how busy the device is.",
      "Wrong: iostat derives util from the kernel io_ticks accounting, so it is measured, not a fixed estimate; ignoring it would hide the device-level evidence the team needs."
    ],
    "explanation": "The %util column in iostat comes from the kernel count of milliseconds in which the device had at least one request in flight, divided by the sample interval. It is a busy-time fraction, not a measure of how much work the device is doing. A device that serves one request at a time and shows 100 percent is close to saturated, because it has no spare capacity. An NVMe drive has many hardware queues and internal parallelism, so it can keep at least one request in flight almost continuously, and 100 percent alone cannot separate a busy healthy device from a saturated one.\n\nRead the other columns for the same interval, but do not let them settle the question in either direction. In this incident the mean w_await is 0.35 ms, yet at 23000 write IOPS the average queue holds about 8 requests, so the queue is not empty, and a mean says nothing about the 40 ms tail. Compare write IOPS and bandwidth with the random write limits published for this model at this block size, not with its sequential read rating, and check drive health with nvme smart-log. The 40 ms latency spikes need a distribution rather than an average, so run a histogram tool such as biolatency from bcc, or a bpftrace histogram on the block I/O tracepoints, to see the tail. Check whether the spikes line up with fsync bursts or checkpoints from the database.\n\nThe fix depends on what the histogram correlates with the tail. If the 40 ms spikes line up with large synchronous writes, flushes or checkpoints, tune those behaviours, batch commits, or move the log to a separate device. If the device is at its random write limit under this workload, the workload or the drive must change. Replacing the drive before this evidence exists costs time and may leave the spikes in place. Prevent recurrence by alerting on latency percentiles and device queue depth together, not on %util alone.",
    "commands": [
      "iostat -x 1 3 nvme0n1",
      "cat /sys/block/nvme0n1/queue/nr_requests",
      "nvme smart-log /dev/nvme0"
    ],
    "tags": [
      "disk",
      "nvme",
      "iostat",
      "util",
      "latency"
    ],
    "flow": {
      "title": "100 percent util on NVMe: measure before replacing",
      "steps": [
        {
          "t": "Checkout p99 spikes to 40 ms",
          "d": "The database write path shows latency spikes during peak checkout traffic.",
          "k": "check"
        },
        {
          "t": "iostat shows %util at 100.00",
          "d": "The device line reads 100 percent at about 23000 write IOPS, which does not settle the question alone.",
          "k": "check"
        },
        {
          "t": "Read w_await 0.35 ms, aqu-sz 8.05",
          "d": "The mean is low, but the queue holds about 8 requests, so the tail still needs checking.",
          "k": "cmd"
        },
        {
          "t": "Histogram of write latency tail",
          "d": "A biolatency style histogram shows whether the 40 ms tail comes from fsync bursts.",
          "k": "bad"
        },
        {
          "t": "Tune correlated flushes or change workload",
          "d": "If the tail correlates with flushes, tune them; if the device is at its write limit, change the workload or drive, then confirm p99 falls.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O03",
    "cat": "observability",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Short-lived outbound connections nobody can attribute",
    "scenario": "The reporting-api pods on node ip-10-0-4-17 open short-lived TCP connections to 203.0.113.44 port 443 about every 20 seconds, and each connection lasts less than 200 ms. By the time an engineer runs ss -tnp the socket is gone. The application logs show nothing about the call, and the traffic may come from a leaked telemetry client or a retry loop. Security wants the owning process name and PID for each connect attempt within the next hour.",
    "question": "What is the most reliable way to capture the PID, command and destination of each connect call as it happens?",
    "options": [
      "Run ss -tnp in a tight shell loop, sampling every 100 ms and logging the output, so the owning process is captured before the short-lived socket closes and matched against 203.0.113.44, with the loop itself adding CPU load on the node for the whole hour.",
      "Run tcpdump on the pod interface filtered to port 443, because the packet capture records the sending process name next to each SYN packet and gives the PID for each connection, so the capture alone identifies the caller on the pod interface.",
      "Run lsof -i after each connection is noticed, since lsof keeps closed TCP sockets for several minutes and lists every process that held a socket to 203.0.113.44 port 443 during the last hour, with the PID of the most recent one.",
      "Trace the connect syscall at entry with eBPF, such as a bpftrace probe on tracepoint:syscalls:sys_enter_connect that prints comm, pid and the decoded destination; it sees failed attempts too, unlike a TCP-only probe."
    ],
    "answer": 3,
    "why": [
      "Wrong: polling at 100 ms can still miss sockets that open and close between samples, and a tight loop adds load to the node without reliably naming the caller.",
      "Wrong: a packet capture shows addresses and ports but not the owning process, because it sits below the socket layer and has no process context.",
      "Wrong: lsof reads the current socket tables, and a socket that closed in under 200 ms is already gone; it cannot show closed sockets after the fact.",
      "Correct: a probe on syscall entry runs in the kernel at the moment of each attempt, so it captures PID, command and destination for failed attempts too, which is the evidence the question asks for."
    ],
    "explanation": "Tools that poll socket state, such as ss, netstat or lsof, only see connections that still exist when they run. A connection that lasts 200 ms and recurs every 20 seconds is usually gone before a human notices it, and a sampling loop only catches it by chance. Packet captures show where the traffic went but not which process created it, because the capture point is below the socket and the process information is not in the frame. The reliable approach is to observe the event itself, the connect system call, at the moment it occurs.\n\nAn eBPF tool does that without stopping the application. The bcc tcpconnect program attaches probes to tcp_v4_connect and tcp_v6_connect and prints the PID, the command name and the destination for each TCP connection it sees start. It does not report connects that fail immediately before reaching that path, so it is not an exhaustive audit of connect() calls. It is packaged as tcpconnect-bpfcc on Debian and Ubuntu, from the bpfcc-tools package, which must be installed on the node first. The probe runs in the kernel and emits one line per event, so the overhead stays low even on a busy node. To confirm, run the tool for a few minutes, look for lines with the destination 203.0.113.44 and port 443, and note the comm and PID. For complete coverage of connect() attempts, attach bpftrace to tracepoint:syscalls:sys_enter_connect and print comm, pid and the destination decoded from the sockaddr in args->uservaddr, which also sees attempts that fail at once. Then match the PID to a container with its cgroup or a container runtime inspection.\n\nThe fix depends on what the caller is. If the process is a leaked telemetry client, disable or patch it; if it is a retry loop after failed calls, fix the error handling and add backoff. Security can keep a rule that blocks egress to the address while the owner is found, but the block should be an explicit policy decision rather than a side effect of the investigation. Prevention is to log outbound destinations from the application or from an egress proxy, so that the next unknown caller is visible without tracing.",
    "commands": [
      "sudo tcpconnect-bpfcc",
      "ss -tnp dst 203.0.113.44",
      "sudo bpftrace -l 'tracepoint:syscalls:sys_enter_connect'"
    ],
    "tags": [
      "ebpf",
      "tcp",
      "connect",
      "troubleshooting",
      "egress"
    ],
    "flow": {
      "title": "Unknown short-lived egress: trace connect in kernel",
      "steps": [
        {
          "t": "Connections to 203.0.113.44 every 20 s",
          "d": "reporting-api pods open short TCP connections to port 443 that last under 200 ms.",
          "k": "check"
        },
        {
          "t": "ss after the fact shows nothing",
          "d": "The socket is gone before the engineer runs ss, so polling cannot name the caller.",
          "k": "bad"
        },
        {
          "t": "Attach eBPF probes to the node",
          "d": "Run tcpconnect for TCP connects, and a sys_enter_connect probe to catch failed attempts too.",
          "k": "cmd"
        },
        {
          "t": "Map PID to container cgroup",
          "d": "Match the PID from the event to the pod that owns it using its cgroup.",
          "k": "cmd"
        },
        {
          "t": "Fix caller, add backoff, log egress",
          "d": "Disable the leaked client or fix the retry loop, then log outbound destinations.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O04",
    "cat": "observability",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "strace on a live checkout process hurts p99",
    "scenario": "The checkout-api process with PID 18342 on host app-07 has p99 latency of 40 ms. An engineer ran strace -f -p 18342 for five minutes to see syscall timings, and during that window p99 rose to 400 ms and throughput dropped by a third. The team still needs per-syscall latency evidence for slow read calls, and cannot restart the process.",
    "question": "Which approach gives per-syscall latency evidence from this running process with the least added latency?",
    "options": [
      "Keep strace attached and add -c, since summary mode only counts calls and so adds no per-call overhead to the traced process while it keeps serving requests.",
      "Use eBPF with in-kernel aggregation, such as a bpftrace or bcc histogram of syscall latency filtered to PID 18342 for a short window, so only summary buckets leave the kernel instead of stopping the process at every call.",
      "Run strace with a lower nice value so the tracer gets CPU sooner, which shortens each stop of the traced process and keeps the added latency small for the checkout requests.",
      "Renice the checkout process to a higher priority and attach strace to its parent shell, since the worker threads then avoid the ptrace stop, the tracer keeps its own ring buffer of events, and the p99 stays near 40 ms on every affected host."
    ],
    "answer": 1,
    "why": [
      "Wrong: -c only changes the printed output; the kernel still stops the tracee on every syscall entry and exit, so the overhead remains.",
      "Correct: in-kernel eBPF aggregation runs at each syscall without stopping the process, so the latency distribution is captured with far less overhead than ptrace.",
      "Wrong: the tracer scheduling priority does not change how often ptrace stops the tracee; the stops still happen, so the tail latency remains.",
      "Wrong: priority changes do not remove ptrace stops, and tracing the parent does not exclude the worker threads that serve the checkout requests."
    ],
    "explanation": "strace is built on ptrace. For each traced system call the kernel stops the tracee at entry and again at exit, the tracer wakes, reads the registers and memory it needs, and then lets the call continue. Each stop is a context switch, so a process making thousands of calls per second is slowed in proportion to its call rate. That is why strace -f on a live service can multiply p99 latency, as the incident shows. The overhead is a property of the mechanism, not of the output options, so -c, filtering or priority changes do not remove it.\n\nTo get the same evidence with little overhead, aggregate in the kernel. eBPF programs run inside the kernel at the syscall tracepoints and can keep per-PID latency histograms in maps, so only the bucket counts are read out. A bpftrace one-liner or a bcc tool can record the time between syscall entry and exit for PID 18342 and print a histogram for read calls. Keep the window short, for example 30 seconds, and check that the process keeps its throughput while the probe runs. perf trace with a PID filter is a lighter alternative for call counts and durations.\n\nIf the histogram shows a long tail in read, the next question is what the reads wait on: the disk, the network socket, or a lock. Pair the histogram with pidstat and the block layer tools to split the time. Prevention is to have syscall latency metrics or an always-on, low-overhead profiler available before an incident, so that nobody needs to attach a tracer to a production process to answer the first question.",
    "commands": [
      "sudo bpftrace -l 'tracepoint:syscalls:sys_enter_read*'",
      "pidstat -t -p 18342 5 3",
      "sudo perf top -p 18342"
    ],
    "tags": [
      "ebpf",
      "strace",
      "ptrace",
      "latency",
      "profiling"
    ],
    "flow": {
      "title": "Syscall evidence without stopping checkout",
      "steps": [
        {
          "t": "p99 40 ms, strace attached for 5 min",
          "d": "With strace -f on PID 18342, p99 rose to 400 ms and throughput fell by a third.",
          "k": "check"
        },
        {
          "t": "ptrace stops every syscall",
          "d": "Each entry and exit is a context switch, so overhead scales with the call rate.",
          "k": "bad"
        },
        {
          "t": "Detach strace, start eBPF probe",
          "d": "Attach a bpftrace histogram filtered to PID 18342 for a 30 second window.",
          "k": "cmd"
        },
        {
          "t": "Read histogram of read latency",
          "d": "The kernel-side buckets show where the slow read calls spend their time.",
          "k": "check"
        },
        {
          "t": "p99 recovers, cause identified",
          "d": "Throughput stays steady and the tail is traced to the wait behind the slow reads.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O05",
    "cat": "observability",
    "difficulty": "hard",
    "company": "General",
    "title": "OOMKilled at 512Mi while kubectl top shows 300Mi",
    "scenario": "The report-worker pod in namespace payments runs one container with a 512Mi memory limit and is OOMKilled roughly every three to four hours. kubectl top pod shows between 180Mi and 300Mi, and Prometheus samples of container_memory_working_set_bytes top out at 298Mi. kubectl describe pod reports Last State: Terminated, Reason: OOMKilled, Exit Code: 137 for the container. The node has 16 GiB free.",
    "question": "Why could a container be OOMKilled at a 512Mi limit when its sampled memory never exceeded about 300Mi, and what evidence should be captured?",
    "options": [
      "The 512Mi value is advisory for Kubernetes, so the kernel does not enforce it, and the kill comes from a node-level memory shortage rather than from the container's own usage, and the restart will have reset whatever the node was measuring for that pod.",
      "Sampled maxima keep gaps, and the limit counts charged memory beyond working set, such as page cache or kernel memory; capture memory.current, memory.events and memory.peak from the cgroup and correlate kernel OOM records.",
      "kubectl top reports exact per-container memory, so the 300Mi figure is the true peak, and the kill must come from a language runtime heap set above the pod limit, which should be cut down, and the heap settings can be checked in the pod spec without any cgroup data.",
      "The kill happens in a sidecar, which kubectl top excludes from the pod total, so the main container is never killed and only the sidecar limit needs changing for the report worker to stop failing, with that limit set separately in the pod spec."
    ],
    "answer": 1,
    "why": [
      "Wrong: the kernel enforces the memory cgroup limit; a container over its limit is OOM killed inside its own cgroup, and free memory on the node does not prevent that.",
      "Correct: sampled maxima can miss short spikes, and the limit counts charged memory beyond working set; these are possible explanations, not established causes, and the cgroup memory.events counters with the kernel OOM record for the same container are what confirm them.",
      "Wrong: kubectl top is a sampled view and not an exact peak, and a runtime heap above the limit is only one possible cause; the scenario does not show a heap setting.",
      "Wrong: the pod runs a single container with no sidecar, and describe output names report-worker as the container that was terminated."
    ],
    "explanation": "Kubernetes enforces the memory limit with the kernel memory cgroup. When a container's charged memory cannot be reclaimed below its limit, the kernel invokes the OOM killer inside that cgroup, the container process receives SIGKILL, and the kubelet records reason OOMKilled with exit code 137, which is 128 plus signal 9. The kill happens within milliseconds of the spike, so the limit is enforced even though nothing else on the node is short of memory.\n\nkubectl top is a sampled view. It reads the metrics API, which is fed by periodic kubelet collection, with a resolution typically in tens of seconds, so a sampled maximum has gaps and can miss a short allocation. The limit is also not the same number as working set: the kernel charges page cache and kernel memory to the cgroup as well, so a container can reach its limit while the working set samples look modest. Neither explanation is established by this data, which shows only a sampled maximum of 298Mi and a kill at 512Mi. To confirm, capture from the node or from retained monitoring while the cgroup exists: memory.current, memory.max, memory.events with its oom and oom_kill counters, and memory.peak where the kernel supports it, using the cgroup v2 path under the pod's kubepods slice. Correlate the kernel OOM records from dmesg or journalctl -k for the same time and container process. A restart resets counters and creates a new cgroup, so the old peak must be read before the restart or from retained node-side data; the new container's counters do not prove what the old one reached.\n\nThe fix is to find the allocation spike, not to raise the limit blindly. Profile the worker around the batch step that runs every few hours, bound its buffer sizes or stream data instead of loading it whole, and only then size the limit from the measured peak plus headroom. Prevention is an alert on the restart reason and on oom_kill events, and a dashboard that uses a max over time of working set rather than the last sample.",
    "commands": [
      "kubectl -n payments describe pod report-worker-7d9f8c6b5-x2k4q",
      "kubectl -n payments get pod report-worker-7d9f8c6b5-x2k4q -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason}'",
      "kubectl -n payments exec report-worker-7d9f8c6b5-x2k4q -- cat /sys/fs/cgroup/memory.events"
    ],
    "tags": [
      "kubernetes",
      "oom",
      "memory",
      "cgroup",
      "limits"
    ],
    "flow": {
      "title": "OOMKilled at 512Mi, top shows 300Mi",
      "steps": [
        {
          "t": "Restart every 3-4 hours, exit 137",
          "d": "describe pod shows Last State OOMKilled for the report-worker container.",
          "k": "check"
        },
        {
          "t": "Sampled max can miss short spikes",
          "d": "Metrics samples have gaps, and top cannot prove the peak the kernel actually reached.",
          "k": "cmd"
        },
        {
          "t": "Cgroup hits 512Mi, kernel kills",
          "d": "The limit counts charged memory, and the kernel OOM killer ends the container when it cannot reclaim enough.",
          "k": "bad"
        },
        {
          "t": "Cgroup counters and kernel OOM records",
          "d": "Capture memory.events and memory.peak from the cgroup, and correlate kernel OOM records for the same time.",
          "k": "cmd"
        },
        {
          "t": "Bound buffers, size limit from peak",
          "d": "Stream the batch step, then set the limit from the measured peak plus headroom.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O06",
    "cat": "observability",
    "difficulty": "hard",
    "company": "General",
    "title": "Flapping rate() alert with a 1 minute window",
    "scenario": "The alert HttpErrorRateHigh evaluates rate(http_requests_total[1m]) against a 60 second scrape interval. Normally the rate returns no data, and an occasional value appears only when scrape jitter places two samples in the window, so the alert flaps between firing and resolved. The series is a counter exported by the checkout service, the target scrapes successfully, and up is 1 for every scrape.",
    "question": "What is the most likely cause of the empty results, and what is the correct fix?",
    "options": [
      "rate() is meant for gauges, so wrap the counter in sum by (job) first; the empty result comes from applying rate to an aggregated series that has too few points.",
      "The Prometheus evaluation interval only sets how often the rule runs; lowering it to one second will fill the window with the scraped samples, so the alert stops flapping.",
      "Replace rate() with the raw counter in the alert expression, since a monotonically increasing counter already shows the request rate and the empty result is a dashboard artefact.",
      "rate() needs at least two samples inside the range, and a 1 minute range with a 60 second scrape interval can contain only one sample; widen the range to several scrape intervals, for example 5m, and keep irate for fast-moving graphs rather than alerts."
    ],
    "answer": 3,
    "why": [
      "Wrong: rate() is designed for counters, which this series is, so the counter type is not the problem; wrapping it in sum first does not add samples to the window.",
      "Wrong: the evaluation interval only sets how often the rule runs; it does not change how many scraped samples lie inside the range, so the flapping remains.",
      "Wrong: the raw counter is a running total, not a rate, so the alert would fire on cumulative count and the empty result would not be explained.",
      "Correct: rate() needs at least two samples in the range, and a range close to the scrape interval can hold only one sample, so a wider range of several scrape intervals makes the result reliable."
    ],
    "explanation": "rate() computes the per-second increase of a counter across the samples that fall inside the range vector. It needs at least two samples in that range. The range here is 1 minute and the scrape interval is 60 seconds, so a window normally holds just one sample and the rate has nothing to compute from; a second sample appears only when scrape jitter places two scrapes inside the window. Prometheus then returns no value for that series, and an alert written with a plain comparison has no result to fire on. The gap is not a bug in the counter; it is a sampling geometry problem.\n\nTo confirm, count the samples in the same window that the rule uses. Run a count_over_time expression over the same selector and range in the expression browser or through the HTTP API, and check how often the result is one. Compare the 1 minute and 5 minute ranges: the wider range should return a value at every evaluation. Also check the scrape interval and the evaluation interval in the Prometheus configuration, because the three values together decide how many samples fall in each window.\n\nThe fix is to widen the range to a value that spans several scrape intervals, commonly four or more, so that every evaluation has enough samples. A 5 minute range with a 60 second interval is a common choice for alerts. Reserve irate for fast-moving dashboard graphs, because it uses only the last two samples and reacts to noise. Prevention is to set the range from the scrape interval when writing alerting rules, and to add a test that checks each alert expression returns a value under normal traffic.",
    "commands": [
      "curl -sG http://prometheus:9090/api/v1/query --data-urlencode 'query=count_over_time(http_requests_total[1m])'",
      "curl -sG http://prometheus:9090/api/v1/query --data-urlencode 'query=count_over_time(http_requests_total[5m])'",
      "curl -sG http://prometheus:9090/api/v1/query --data-urlencode 'query=rate(http_requests_total[5m])'"
    ],
    "tags": [
      "prometheus",
      "rate",
      "alerting",
      "scrape-interval",
      "promql"
    ],
    "flow": {
      "title": "Flapping alert: check the window, then widen it",
      "steps": [
        {
          "t": "Alert flaps, rate returns no data",
          "d": "The 1 minute rate normally gives no value, with occasional values when scrape jitter allows two samples.",
          "k": "check"
        },
        {
          "t": "count_over_time over the same range",
          "d": "Count the samples in the window; most evaluations hold only one sample.",
          "k": "cmd"
        },
        {
          "t": "rate needs two samples, window too short",
          "d": "A 1 minute range with a 60 second scrape interval normally holds only one sample.",
          "k": "bad"
        },
        {
          "t": "Widen range to 5m, check again",
          "d": "Use a range covering several scrape intervals and confirm every evaluation returns a value.",
          "k": "cmd"
        },
        {
          "t": "Alert stable, no empty evaluations",
          "d": "The rule returns a value every time, so the alert no longer flaps.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O07",
    "cat": "observability",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "p99 panel stuck near 0.9 s with a coarse histogram",
    "scenario": "The checkout latency panel uses histogram_quantile(0.99, sum by (le) (rate(http_request_duration_seconds_bucket[5m]))). The histogram has buckets le=0.1, 0.5, 1 and +Inf. Over the last 5 minutes the bucket increases were 1000 for le=0.1, 9500 for le=0.5, 10000 for le=1 and 10000 for +Inf, so the panel reads about 0.9 s all day. Users report that normal requests take about 300 ms and that spikes reach 700 ms, and there is no bucket between 0.5 and 1 second.",
    "question": "Why does the p99 panel read about 0.9 s while users see 300 ms normally, and what change makes the percentile trustworthy?",
    "options": [
      "histogram_quantile interpolates linearly inside the one wide bucket (0.5, 1] that holds the 99th rank, so the value inside that bucket is an estimate; add buckets near the SLO, such as 0.25, 0.3, 0.4, 0.6 and 0.75, or use native histograms, which offer configurable higher-resolution bucket schemas without enumerating every boundary but stay approximate.",
      "Summaries are always more accurate than histograms, so migrate the metric to a client-side summary with a 0.99 quantile and the panel will match what users report.",
      "The 1 s value is the default query timeout in the dashboard, so the result is clipped at that ceiling; raise the panel timeout and the p99 will fall to the real 300 ms.",
      "Averaging the p99 of each pod gives the fleet percentile, so the 0.9 s comes from one slow pod; average the per-pod quantiles over the same window, weighting each pod by its request count, and then compare the result with the slowest pod to find which pod drives the panel; that is still a guess until the same window is checked against the summed bucket counts."
    ],
    "answer": 0,
    "why": [
      "Correct: the 99th rank falls in the (0.5, 1] bucket, so the panel value is a linear estimate inside that bucket; the real latency inside it is unknown, and buckets near the 300 ms to 700 ms range make the estimate meaningful.",
      "Wrong: summaries are not always more accurate and cannot be aggregated across instances; the fault is the bucket layout, which a migration to summaries would not fix for fleet-wide percentiles.",
      "Wrong: 1 s is not a timeout here; the panel value is computed from the bucket counts, and changing the query timeout does not change the interpolation.",
      "Wrong: averaging per-pod quantiles is statistically invalid, because a quantile of a mixture is not the mean of the component quantiles; compute from the summed bucket counts instead."
    ],
    "explanation": "A Prometheus histogram stores cumulative counts for a fixed set of upper bounds. histogram_quantile finds the bucket that contains the requested rank and interpolates linearly between that bucket's lower and upper bounds. With the counts in this incident, 95 percent of requests are at or below 0.5 s, and the 99th rank of 9900 falls in the bucket (0.5, 1]. The interpolation gives 0.5 + (9900 - 9500) / (10000 - 9500) x 0.5 = 0.9 s. That number is the function's estimate, not a measurement of any request, and it says nothing about the shape of the distribution inside a bucket that is half a second wide.\n\nTo confirm, read the raw bucket increases for the same window with a query that sums the rate by le, and check the bucket boundaries against the latency SLO. If almost every request sits in one bucket and the next bucket is far away, the percentile is determined by the interpolation rather than by the data. Compare the result with a finer estimate from another source, such as tracing or request logs, to see the size of the error.\n\nThe fix is a bucket layout that covers the range that matters. Add boundaries near the SLO and near the tail, for example 0.25, 0.3, 0.4, 0.6 and 0.75 seconds, so the 99th rank lands in a narrow bucket. Native histograms, where the backend supports them, use configurable higher-resolution bucket schemas rather than a short list of classic boundaries, but they remain approximate. Percentiles from different instances must be computed from summed buckets, not averaged. Prevention is a review step for new latency histograms that checks the bucket edges against the SLO before the metric ships.",
    "commands": [
      "curl -sG http://prometheus:9090/api/v1/query --data-urlencode 'query=sum by (le) (increase(http_request_duration_seconds_bucket[5m]))'",
      "curl -sG http://prometheus:9090/api/v1/query --data-urlencode 'query=histogram_quantile(0.99, sum by (le) (rate(http_request_duration_seconds_bucket[5m])))'"
    ],
    "tags": [
      "prometheus",
      "histogram",
      "percentiles",
      "slo",
      "buckets"
    ],
    "flow": {
      "title": "p99 0.9 s from a coarse histogram",
      "steps": [
        {
          "t": "Panel p99 about 0.9 s all day",
          "d": "Users see 300 ms normally, so the dashboard percentile does not match experience.",
          "k": "check"
        },
        {
          "t": "Read bucket increases by le",
          "d": "Counts are 1000, 9500, 10000 and 10000 for 0.1, 0.5, 1 and +Inf.",
          "k": "cmd"
        },
        {
          "t": "99th rank falls in bucket (0.5, 1]",
          "d": "Linear interpolation across a half second bucket produces the 0.9 s estimate.",
          "k": "bad"
        },
        {
          "t": "Add buckets near the SLO",
          "d": "Add boundaries such as 0.25, 0.3, 0.4, 0.6 and 0.75 so the tail falls in narrow buckets.",
          "k": "cmd"
        },
        {
          "t": "p99 tracks real tail behaviour",
          "d": "The percentile now reflects the 300 ms baseline and the 700 ms spikes.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O08",
    "cat": "observability",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Logs arrive 40 minutes late during a Sev-1",
    "scenario": "During a Sev-1 the checkout service emits about 40,000 log lines per second. The log pipeline of agents, the logs-raw Kafka topic and the indexers backs up, and the lag of the log-indexer consumer group grows to 40 minutes. Responders searching for recent events see entries from 40 minutes earlier, and debug logs from the payment service make up 70 percent of the volume.",
    "question": "Which change best keeps the logs responders need flowing during overload, without losing error and audit records?",
    "options": [
      "Let every service buffer log lines in memory without a limit, so no record is lost while the pipeline is slow, and the indexers catch up once traffic falls back to normal, while each service keeps its full debug stream in memory for the whole incident and replays it later.",
      "Stop shipping logs from every service for the length of the incident so the pipeline can drain, and reconstruct the timeline afterwards from metrics dashboards and traces, while on-call engineers work from memory and chat until the pipeline is restored and every service is re-enabled.",
      "Bound each agent buffer with backpressure, rate-limit and sample debug and info logs per service, route errors and audit logs on a priority path that is never dropped first, and alert on pipeline lag, keeping host tail or kubectl logs as the emergency path.",
      "Add capacity to the Elasticsearch cluster only, because the indexers are always the bottleneck in an overloaded pipeline, and leave agent and queue settings unchanged."
    ],
    "answer": 2,
    "why": [
      "Wrong: unbounded buffers move the failure into the service; memory grows until the process is OOM killed, and the records are lost anyway.",
      "Wrong: stopping all shipping blinds responders at the moment they need data, and it drops error and audit records that must be kept.",
      "Correct: bounded buffers and rate limits protect the pipeline, priority routing keeps errors and audit records, and lag alerts show the pipeline problem early while responders still have a way to read the host.",
      "Wrong: scaling storage helps only when indexing is the constraint; the scenario lacks that evidence, and it does nothing about agent buffers, queue lag or debug volume."
    ],
    "explanation": "A log pipeline is a chain of buffers: the application writes to a local buffer, the agent batches to the broker, the broker holds the topic, and the indexers consume and write to storage. When the input rate exceeds what the slowest stage can absorb, every stage has to decide what to do with the excess. If nothing bounds the buffers, the excess becomes memory growth in the services or the agents, and the first failure is an OOM kill that loses the records anyway. If nothing sheds load, the lag grows silently until the data arrives too late to use, which is what happened here.\n\nTo confirm where the pipeline is backing up, read the consumer group lag for the indexers, the producer and agent buffer metrics, and the per-service log volume. Here the debug logs of one service are 70 percent of the volume, so the cheapest reduction is to lower their rate or sample them. The emergency path must not depend on the pipeline: kubectl logs and a tail on the host still show the current lines during an overload.\n\nThe design fix is to make overload explicit. Bound each agent buffer and apply backpressure to the application, rate-limit or sample debug and info per service, and route errors and audit records on a priority path that is not dropped first. Alert on pipeline lag and on dropped-line counters, so that the pipeline itself is watched. Prevention is a load test of the logging path at a multiple of peak volume, with the expected behaviour written down before the incident.",
    "commands": [
      "kafka-consumer-groups.sh --bootstrap-server kafka:9092 --describe --group log-indexer",
      "kubectl -n checkout logs deploy/checkout --since=10m --tail=200",
      "kubectl -n logging logs deploy/checkout-agent --tail=100"
    ],
    "tags": [
      "logging",
      "backpressure",
      "sampling",
      "kafka",
      "incident"
    ],
    "flow": {
      "title": "Log pipeline overload: bound, sample, prioritise",
      "steps": [
        {
          "t": "40k lines/s, indexer lag 40 min",
          "d": "Responders see entries that are 40 minutes old during the Sev-1.",
          "k": "check"
        },
        {
          "t": "Check consumer lag and volume split",
          "d": "Debug logs from payment are 70 percent of the volume on the indexed topic.",
          "k": "cmd"
        },
        {
          "t": "Unbounded buffers grow and OOM",
          "d": "Without a bound, agents and services grow in memory and lose the records anyway.",
          "k": "bad"
        },
        {
          "t": "Sample debug, prioritise errors",
          "d": "Apply per-service rate limits and a priority path for error and audit records.",
          "k": "cmd"
        },
        {
          "t": "Lag falls, errors always delivered",
          "d": "Pipeline lag returns toward normal and error and audit logs are not dropped.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O09",
    "cat": "observability",
    "difficulty": "hard",
    "company": "General",
    "title": "Two root spans across a Kafka hop",
    "scenario": "Service A (checkout) publishes an order event to the Kafka topic orders-created, and service B (order-consumer) reads it to reserve stock. In the tracing UI each service shows its own root span: the trace started by A has 5 spans, the trace started by B has 3 spans, and no link joins them. The W3C traceparent header is set on the HTTP request into A, and both services use parent-based sampling at 10 percent.",
    "question": "What most likely causes the two disconnected traces, and what is the fix?",
    "options": [
      "Sampling at 10 percent drops spans at random, so B's spans are missing from the first trace; raising the sampling ratio to 100 percent on both services joins the two halves into one trace.",
      "The clocks on the two hosts differ, so B's span appears to start before A's parent span and the backend splits them; synchronise NTP on both hosts and the traces merge automatically.",
      "Trace context is not carried in the message: A must inject the W3C traceparent and tracestate into the Kafka record headers on publish, B must extract them before starting its consumer span, and any proxy that strips headers must be allowlisted; span links cover batch fan-in.",
      "The collector drops spans beyond a per-trace span limit, so the consumer span is lost and starts a new root; raising the span limit in the collector fixes the split."
    ],
    "answer": 2,
    "why": [
      "Wrong: sampling decides which traces are kept; it does not link spans, and 100 percent sampling still gives two root traces when the context is missing.",
      "Wrong: backends join spans by trace ID and parent span ID, not by timestamps, so clock skew distorts durations but does not split a trace.",
      "Correct: a message queue does not carry the HTTP context by default, so the trace must be propagated in the record headers and extracted by the consumer, which makes B's span a child of A's.",
      "Wrong: a span limit drops spans from a trace, but it cannot create a new root; the missing parent context is why B starts a fresh trace."
    ],
    "explanation": "Distributed tracing links spans by a trace ID and a parent span ID that travel with the request. Across HTTP, the instrumentation injects the W3C traceparent header, which carries the trace ID, the parent span ID and the sampling flag, and tracestate carries vendor data. A message broker is not an HTTP request, so the SDK does not inject anything unless the application or a library does it. If A publishes without injecting the headers, B's consumer has no parent to attach to and starts a new trace, which is exactly the two-root pattern in this incident.\n\nTo confirm, inspect a message on the topic and check whether the record headers contain traceparent. A console consumer with headers printed shows this, for example with print.headers set to true. Then check the consumer logs for the trace ID on each side; if B's log lines carry a different trace ID from A's, the context was lost in transit. Also check whether any proxy in the path strips unknown headers, since HTTP intermediaries sometimes do.\n\nThe fix is explicit propagation. The producer injects the context into the record headers, the consumer extracts it and starts its span as a child, and the headers are allowed through every hop. For batch consumers that process many messages in one span, span links record each originating context without forcing a single parent. Verify with the collector debug exporter that both halves now share one trace ID. Prevention is an integration test that asserts one trace across the queue hop, and a checklist item for new messaging code.",
    "commands": [
      "kafka-console-consumer.sh --bootstrap-server kafka:9092 --topic orders-created --property print.headers=true --max-messages 1",
      "kubectl -n shop logs deploy/order-consumer --tail=200 | grep -i traceparent",
      "kubectl -n shop logs deploy/checkout --tail=200 | grep -i traceparent"
    ],
    "tags": [
      "tracing",
      "opentelemetry",
      "kafka",
      "context-propagation",
      "w3c"
    ],
    "flow": {
      "title": "Two traces for one order: propagate context",
      "steps": [
        {
          "t": "Two root spans for one order",
          "d": "Checkout and order-consumer traces show no link between A and B.",
          "k": "check"
        },
        {
          "t": "Inspect record headers on the topic",
          "d": "Print headers and look for a traceparent entry on orders-created messages.",
          "k": "cmd"
        },
        {
          "t": "No traceparent: context not injected",
          "d": "The producer publishes without injecting context, so the consumer starts a new root.",
          "k": "bad"
        },
        {
          "t": "Inject on publish, extract on consume",
          "d": "Add W3C header injection in A and extraction in B, and allow the headers through proxies.",
          "k": "cmd"
        },
        {
          "t": "One trace across the Kafka hop",
          "d": "Both halves share a trace ID, so the order appears as a single end-to-end trace.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O10",
    "cat": "observability",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Head sampling discards the failing checkouts",
    "scenario": "The payments platform samples traces at a fixed 1 percent in each SDK, which is head-based sampling. Last week 2,100 checkouts timed out on a 12 second call to the card gateway. The trace backend holds 21 of those 2,100 traces, which matches a 1 percent head sample, so 2,079 failing traces were never stored. The team wants to keep the rare slow and failing traces while still reducing what is stored.",
    "question": "What change lets the team keep the rare slow and failing traces while still reducing what is stored?",
    "options": [
      "SDKs export every candidate trace to a tail-sampling tier that keeps all error and slow traces plus a baseline sample, with trace-ID-aware load balancing so every span of a trace reaches the same collector, and a decision wait that covers late spans.",
      "Sample 100 percent of spans in every SDK, since storage is cheap at this scale, so no sampling decision logic is needed and every failing trace is kept without a collector tier, and the dashboards load faster because nothing is filtered at query time, so the team can search every request from the last year.",
      "Use random per-span sampling at 1 percent, since each span is judged on its own duration, so slow spans are kept independently of the request they belong to, and every sampled span from every service can be queried directly in the backend, without assembling them into a request path first.",
      "Lower the SDK exporter timeout so that unfinished traces are flushed sooner, which lets the backend see the error spans before the request ends."
    ],
    "answer": 0,
    "why": [
      "Correct: the SDKs stop head-sampling and export every candidate, and the tail tier decides with spans in view, keeping error and slow traces; trace-ID routing, buffer memory and a decision wait covering late spans make that reliable, though late spans and overload remain limits.",
      "Wrong: it keeps every trace at the SDK with no reduction stage, which the question excludes, and it has no rule for what to keep at volume.",
      "Wrong: judging spans separately breaks the trace, so the kept spans cannot be assembled into the request path that caused the timeout.",
      "Wrong: flushing earlier does not decide which traces to keep; a head sample still discards the trace, and an unfinished trace is incomplete."
    ],
    "explanation": "Head-based sampling decides at the first span of a request, before anything is known about how the request will end. A 1 percent head decision keeps 1 in 100 requests at random, so the rare failures are kept at the same rate as the healthy traffic. Slow and failing requests are a small fraction, which means most of them are discarded. The incident shows it directly: 21 of 2,100 timed-out checkouts were stored, which is just the sampling rate.\n\nTail-based sampling moves the decision to a collector that buffers spans for a decision wait and then applies policies such as keep every trace with an error, keep every trace over a latency threshold, and keep a small random baseline of everything else. The SDKs must stop head-sampling at 1 percent and export every candidate trace to this tier, so storage reduction happens after the tail decision. In the OpenTelemetry collector this is the tail sampling processor, which holds spans in memory for a decision wait period and groups them by trace ID. To make it work, every span of a trace must reach the same collector instance, so a load-balancing exporter routes by trace ID. Without that routing, each collector sees a fragment and makes a wrong decision. decision_wait is a timed wait, not detection that the trace is complete, so set it above the expected span arrival latency, including the 12 second gateway call and export delays. Spans that arrive after the decision, and traces dropped under memory pressure, are limitations, not guarantees that every failure is kept.\n\nTo confirm the change works, compare failing traces in the backend with the failure count from the service metrics, and watch collector memory and the late-span and dropped-trace counts the collector reports, because the number of traces held in memory and the decision wait time both limit what is kept. Size them from the peak trace rate and the longest request duration. Prevention is to set the policies from the SLO, for example keep all traces above the latency objective, and to test the sampler with a synthetic slow request before relying on it during an incident.",
    "commands": [
      "kubectl -n observability get configmap otel-gateway -o yaml",
      "curl -s http://otel-gateway:8888/metrics | grep -i sampl"
    ],
    "tags": [
      "tracing",
      "sampling",
      "tail-sampling",
      "opentelemetry",
      "cost"
    ],
    "flow": {
      "title": "Head sampling loses failures: move to tail",
      "steps": [
        {
          "t": "21 of 2,100 timeouts stored",
          "d": "The backend holds only the 1 percent head sample of failing checkouts.",
          "k": "check"
        },
        {
          "t": "Head decision made before outcome",
          "d": "The SDK decides at the first span, so the slow and failing requests are sampled at random.",
          "k": "bad"
        },
        {
          "t": "Export all candidates, route by trace ID",
          "d": "SDKs stop head-sampling and export every candidate; the load balancer routes by trace ID.",
          "k": "cmd"
        },
        {
          "t": "Keep errors, slow traces, baseline",
          "d": "Tail policies keep failing and slow traces plus a baseline, after a decision wait that covers late spans.",
          "k": "cmd"
        },
        {
          "t": "Failing traces kept, storage reduced",
          "d": "Failing and slow traces are kept and storage falls, with late spans and overload as known limits.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O11",
    "cat": "observability",
    "difficulty": "hard",
    "company": "General",
    "title": "Scrape target flaps; scrape takes 9.8 s",
    "scenario": "The orders-exporter target in namespace shop is listed as up 1 and then 0 on the Prometheus targets page, every few minutes. scrape_duration_seconds for the target is 9.8 s, with scrape_interval 10s and scrape_timeout 10s. scrape_samples_scraped is 480000, and a direct request to the /metrics page from inside the cluster takes about 9 seconds. The exporter pod is at its CPU limit during each collection.",
    "question": "What is the most likely root cause, and what is the correct fix?",
    "options": [
      "A NetworkPolicy intermittently blocks Prometheus from reaching the pod on the scrape port, so the scrape fails and the target drops; adding an allow rule for that port stops the flapping across every namespace that runs the exporter.",
      "Prometheus is running out of disk, so the TSDB write path slows and each scrape waits for the append; expanding the volume will drop scrape_duration_seconds below one second, and the flapping will stop at the next scrape.",
      "Adding Prometheus replicas spreads the targets across more workers, so each target is scraped in less time, which halves the scrape duration for this exporter, and the replicas will share the work of the exporter as the number of targets grows over the next quarter.",
      "The /metrics endpoint is too slow, so scrapes intermittently exceed the 10 s timeout; cut series or expensive collectors and confirm with scrape_duration_seconds, since a longer timeout alone only hides the cost."
    ],
    "answer": 3,
    "why": [
      "Wrong: the scenario points to slow page rendering inside the exporter, which is at its CPU limit during collection; a policy drop would show as connection failures or timeouts, and the observed 9.8 s of work is exporter time, not network waiting.",
      "Wrong: scrape_duration_seconds covers the whole fetch from the target, so it measures the endpoint, not the storage write path, and expanding disk would not change it.",
      "Wrong: each target is scraped by one server per interval, and replicas do not shorten the time the exporter needs to render its page.",
      "Correct: the endpoint renders 480000 samples in about 9 seconds against a 10 second timeout, so scrapes flap; fixing the series count or the expensive collector is the cure, and a longer timeout only hides the cost."
    ],
    "explanation": "Prometheus records the time each scrape takes in scrape_duration_seconds, and the number of samples it received in scrape_samples_scraped. If the target takes longer than scrape_timeout, the scrape is abandoned and up is set to 0 for that round. A target that takes 9.8 seconds against a 10 second timeout will succeed or fail depending on small variations in load, which is exactly the flapping seen here. The timeout must also not exceed the scrape interval, so the room to raise it is limited anyway.\n\nTo confirm, time a direct request to the exporter from a pod in the same cluster, count the series it returns, and watch its CPU while it renders. Here the page takes about 9 seconds, has 480000 samples, and the pod is at its CPU limit during collection, which points at the exporter. Also check the scrape_samples_scraped trend for growth, since a metric that gained labels with high cardinality is a common cause. If the exporter exposes per-collector timings, use them to find the slowest collector.\n\nThe fix is at the source: drop unused series, remove or narrow high-cardinality labels, cache expensive collectors so they run on their own interval, or split the exporter. Raising the timeout alone only hides the cost, because each scrape still spends most of the interval rendering. Prevention is to alert on scrape_duration_seconds approaching the timeout and on sudden jumps in scrape_samples_scraped, so that the next growth is caught before the target flaps.",
    "commands": [
      "time curl -s -o /dev/null http://orders-exporter.shop.svc:9100/metrics",
      "curl -sG http://prometheus:9090/api/v1/query --data-urlencode 'query=scrape_duration_seconds'"
    ],
    "tags": [
      "prometheus",
      "scrape",
      "exporter",
      "cardinality",
      "timeout"
    ],
    "flow": {
      "title": "Flapping target: scrape exceeds timeout",
      "steps": [
        {
          "t": "Target up flips 1 and 0 every few min",
          "d": "scrape_duration_seconds is 9.8 s against a 10 s timeout.",
          "k": "check"
        },
        {
          "t": "Time the endpoint directly",
          "d": "A direct request to orders-exporter takes about 9 seconds in the cluster.",
          "k": "cmd"
        },
        {
          "t": "Exporter renders 480k samples slowly",
          "d": "The pod is at its CPU limit while collecting, so the endpoint is the bottleneck.",
          "k": "bad"
        },
        {
          "t": "Cut series, cache slow collectors",
          "d": "Remove high-cardinality labels and move expensive collectors to their own interval.",
          "k": "cmd"
        },
        {
          "t": "Scrape well under timeout, no flaps",
          "d": "scrape_duration_seconds drops well below the timeout and the target stays up.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O12",
    "cat": "observability",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "200 pages a week, few actionable",
    "scenario": "The platform team receives about 200 pages a week. Most come from two rules: CPU above 80 percent for 5 minutes on any node, and disk above 70 percent on any volume. In the last quarter fewer than 1 in 10 of these pages led to a change, while the checkout error budget burned twice without a page. The on-call rotation wants less noise without missing customer impact.",
    "question": "Which alerting redesign best reduces low-value pages while still catching customer-impacting failures?",
    "options": [
      "Raise every threshold, for example CPU above 95 percent and disk above 90 percent, which should cut the page volume by most of its size without changing any alert logic, and the rule owners can keep the runbooks, dashboards and escalation paths they use today, so nothing else in the process changes.",
      "Page on user-impact symptoms such as error budget burn rate, error rate and latency, send cause signals like CPU and disk to tickets or dashboards, require each page to be urgent and actionable, and review alerts by action rate with grouping and inhibition.",
      "Add a page for every new service and every resource metric, so each failure mode has its own alert and responders get the earliest possible warning of any cause.",
      "Mute all alerts between 22:00 and 07:00 local time, since most CPU spikes come from nightly batch jobs and nothing that fires overnight needs a human before morning."
    ],
    "answer": 1,
    "why": [
      "Wrong: raising thresholds keeps the design that pages on causes, so the rule still fires on nodes with no user impact, and the budget burn is still missed.",
      "Correct: paging on symptoms ties the page to user impact, the cause signals still reach people without waking them, and action-rate review keeps the rules honest.",
      "Wrong: more cause-level pages multiply the noise and make the one real symptom harder to find among them.",
      "Wrong: muting overnight silences real customer-facing failures, and an error budget burn does not wait for morning."
    ],
    "explanation": "Most alert fatigue comes from paging on causes instead of symptoms. CPU above 80 percent on a node is a cause signal: a busy node can be healthy, and a quiet node can serve errors. Disk above 70 percent is a capacity signal that changes over days, so it belongs in a ticket with a forecast. Neither tells the on-call engineer whether customers are affected, and the checkout error budget burned twice without a page, which means the paging rules were measuring the wrong thing.\n\nTo confirm, export the last quarter of pages and mark each one with the action taken: no action, ticket, or change. Compute the action rate per rule, and compare with the error budget burn events that did not page. The alertmanager API shows the active alerts and silences, which helps find rules that fire constantly without a human response. A rule with a low action rate is a candidate for demotion, not for a higher threshold alone.\n\nThe redesign is to page on SLO burn rate for the user-facing objectives, for example a fast and a slow burn window, plus error rate and latency symptoms. Send CPU and disk rules to tickets or dashboards, and use grouping and inhibition so that one incident produces one page. Require each page to be urgent, actionable and needing a human now, and review the action rate each month. Prevention is a written paging policy that new rules must satisfy before they can page anyone.",
    "commands": [
      "curl -s http://alertmanager:9093/api/v2/alerts",
      "curl -s http://alertmanager:9093/api/v2/silences"
    ],
    "tags": [
      "alerting",
      "slo",
      "on-call",
      "burn-rate",
      "alert-fatigue"
    ],
    "flow": {
      "title": "Alert noise: page on symptoms, ticket causes",
      "steps": [
        {
          "t": "About 200 pages a week",
          "d": "Most pages come from CPU and disk cause rules, and few lead to action.",
          "k": "check"
        },
        {
          "t": "Compute action rate per rule",
          "d": "Count pages per rule that led to a change, using the last quarter of history.",
          "k": "cmd"
        },
        {
          "t": "Cause rules page, budget burn missed",
          "d": "The checkout error budget burned twice without any page reaching on-call.",
          "k": "bad"
        },
        {
          "t": "Page on burn rate, ticket causes",
          "d": "Page on user-impact SLO burn, route CPU and disk to tickets, group and inhibit.",
          "k": "cmd"
        },
        {
          "t": "Pages drop, budget burn now paged",
          "d": "The weekly page count falls and real user-impact burns page the rotation.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O13",
    "cat": "observability",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Collector gateway OOMKilled and dropping spans",
    "scenario": "The otel-gateway deployment runs three collector pods, each with a 2 GiB memory limit. Under load the exporter send-failure counter rises, the processor refused-span counter climbs with it, and pods are OOMKilled about every 20 minutes (exit code 137). The configuration runs the batch processor first, then the exporter with an in-memory sending queue of 5000 batches and retry enabled, and the memory_limiter processor is placed last in the pipeline.",
    "question": "Which change best fixes the dropped spans and the OOM kills on this gateway?",
    "options": [
      "Remove the memory_limiter processor, since it drops spans under load, and let the gateway buffer everything in memory until the backlog clears, with the pod limit raised to 8 GiB.",
      "Put memory_limiter first with limits below the 2 GiB container limit and GOMEMLIMIT set, then batch and a bounded retrying queue, and fix why exports fail.",
      "Increase the batch processor size to 100000 spans so fewer exports happen, which removes the send failures and stops memory growth inside the collector process, and keeps each pod steady under load.",
      "Set the sending queue to unlimited so no span is ever dropped, and keep the current memory limit because the queue spills to disk automatically under pressure, so the pods will not need a restart during the incident."
    ],
    "answer": 1,
    "why": [
      "Wrong: unbounded buffering moves the failure to a bigger pod, which will be OOM killed later, and the memory_limiter exists to protect exactly this case.",
      "Correct: memory_limiter first sheds load before the process reaches its limit and a bounded queue keeps memory predictable; refusals signal overload to investigate, backpressure holds only with a compatible receiver and retrying senders, and the exporter failure cause still has to be fixed.",
      "Wrong: a larger batch holds more data per export and increases memory per in-flight batch, so it worsens the OOM rather than fixing it.",
      "Wrong: an unlimited in-memory queue grows until the process is OOM killed, and the sending queue does not spill to disk unless a persistent storage extension is configured."
    ],
    "explanation": "The OpenTelemetry Collector is a pipeline of receivers, processors and exporters, and memory is held wherever data waits: in processor batches, in exporter sending queues, and in retry buffers. Under load, every one of those can grow. The memory_limiter processor watches process memory against a soft and a hard limit, and when usage is above them it refuses new data and forces garbage collection. Its effect only holds if it sits at the front of the pipeline, because any stage ahead of it has already accepted the data. Here the limiter sits last, so the batch processor accepted everything first. A batch is an asynchronous boundary: the receiver has already acknowledged the data, so a later refusal cannot reach the original sender, and the batch can be lost if the downstream exporter keeps failing.\n\nTo confirm, check the collector pod memory against its limit, the refused and send-failure counters, and the pipeline order in the configuration. The counter names vary by collector version, often with a _total suffix, so search for refused and send_failed in the self-metrics on port 8888. Refusals are a sign of overload to investigate, not a success measure: they show the limiter is protecting memory, but they do not fix the reason the exports fail, and whether senders back off depends on the receiver and retry setup. Set GOMEMLIMIT a little below the container limit so that the Go runtime collects before the kernel kills the process.\n\nThe fix is an ordering and bounds change: memory_limiter first with its limits well under 2 GiB, then batch, then a sending queue with a fixed queue size and retry_on_failure. Find the exporter failure cause from the collector logs, such as the backend endpoint, authentication or backend errors. Scale out the gateway horizontally only when the downstream backend has spare capacity, since more collectors pushing into a saturated backend only move the failure. Backpressure works only when the receiving side returns errors to the sender and the sender retries; bounded retention in the queue sets how long an outage can be absorbed. Prevention is an alert on memory use against the limit and on the refused counter, plus a load test before the configuration reaches production.",
    "commands": [
      "kubectl -n observability logs deploy/otel-gateway --tail=200",
      "curl -s http://otel-gateway:8888/metrics | grep -E 'refused|send_failed'",
      "kubectl -n observability get pod -l app=otel-gateway -o wide"
    ],
    "tags": [
      "opentelemetry",
      "collector",
      "memory-limiter",
      "backpressure",
      "oom"
    ],
    "flow": {
      "title": "Gateway OOM and dropped spans: fix pipeline order",
      "steps": [
        {
          "t": "Pods OOMKilled every 20 min, exit 137",
          "d": "The gateway has 2 GiB limits and drops spans as the send failures rise.",
          "k": "check"
        },
        {
          "t": "Check refused and send-failed counters",
          "d": "Read the collector self metrics on port 8888 for refused and send_failed counts.",
          "k": "cmd"
        },
        {
          "t": "Limiter last: batch grows unbounded",
          "d": "Batch accepts data before the limiter, so refusals cannot reach senders and memory grows until the pod is killed.",
          "k": "bad"
        },
        {
          "t": "Limiter first, bounded queue, fix exports",
          "d": "Set memory_limiter first with GOMEMLIMIT, bound the queue and find why exports fail.",
          "k": "cmd"
        },
        {
          "t": "No OOM kills, exports drain",
          "d": "Pods stay under their limits, refusals are treated as overload, and exports reach the backend.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O14",
    "cat": "observability",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Node CPU 90 percent, containers only 50 percent",
    "scenario": "node_exporter reports 90 percent CPU busy on worker node ip-10-0-7-22 for 20 minutes, but the sum of container CPU from cAdvisor on that node is about 50 percent of the node cores. The node runs a network-heavy ingress proxy with about 2 Gbit/s of inbound traffic. mpstat -P ALL 5 1 shows %soft at about 31 percent on several CPUs.",
    "question": "What most likely accounts for the 40 point gap, and how should the team attribute it?",
    "options": [
      "node_exporter double-counts CPU on every core, so the 90 percent is a known exporter fault; ignore the node panel and trust the sum of container usage as the true node utilisation.",
      "cAdvisor under-reports because cgroup counters sample only every ten seconds, so the container sum should be scaled up by the ratio to the node figure before it is compared.",
      "Hyperthreading makes each logical CPU look busy when its sibling is active, so the node figure is inflated; disable SMT on the workers to make node and container metrics agree.",
      "Much of the CPU is spent outside container cgroups, mostly softirq work for network receive plus interrupts, ksoftirqd and kernel threads; check mpstat -P ALL for %irq and %soft, /proc/softirqs for NET_RX growth, and pidstat or perf top for the rest."
    ],
    "answer": 3,
    "why": [
      "Wrong: node_exporter reads the kernel aggregate CPU counters, which do not double-count, and the softirq split in mpstat confirms the time is real.",
      "Wrong: cAdvisor reads cgroup CPU accounting rather than sampled values, and scaling it by a ratio would hide the kernel-side work that is missing from the containers.",
      "Wrong: SMT changes how much work each core does, not which context consumes CPU time, so it cannot move 40 points of busy time into or out of containers.",
      "Correct: CPU charged to softirq, interrupts and kernel threads is counted in the node total but belongs to no container cgroup, and mpstat, /proc/softirqs and pidstat can attribute it."
    ],
    "explanation": "node_exporter reports CPU time from the kernel aggregate counters for each mode: user, system, iowait, irq, softirq, idle and so on. cAdvisor reports CPU time that the kernel charged to each container cgroup. The two cover different sets of work. Interrupt handling and softirq processing, including the network receive path, run in the kernel and are charged to the context that was running or to ksoftirqd, and kernel threads and system daemons are not inside any container. A network-heavy node can therefore spend a large share of its CPU on receive processing that no container metric contains.\n\nTo confirm, run mpstat -P ALL 5 1 and read the %irq and %soft columns for each CPU. Here several CPUs show about 31 percent in %soft, which is far more than a container would produce by itself. Then read /proc/softirqs and check whether the NET_RX row grows fastest over an interval, which matches the inbound traffic. pidstat -u 5 1 and perf top show whether kernel threads or the ingress proxy account for the rest.\n\nThe fix depends on the source. Spread receive interrupts across CPUs with irqbalance or RPS and RSS settings, check the NIC driver and ring sizes, and consider whether the ingress proxy needs more nodes. Attribute the remainder explicitly by adding a node-level series for softirq and irq in the dashboard, so that the gap is visible rather than debated. Prevention is to read container CPU and node CPU together, and to alert on node softirq share, not on node CPU alone.",
    "commands": [
      "mpstat -P ALL 5 1",
      "cat /proc/softirqs",
      "pidstat -u 5 1"
    ],
    "tags": [
      "cpu",
      "softirq",
      "node-exporter",
      "cadvisor",
      "network"
    ],
    "flow": {
      "title": "Node CPU gap: find time outside containers",
      "steps": [
        {
          "t": "Node 90 percent, containers 50 percent",
          "d": "node_exporter and the sum of cAdvisor container CPU disagree by 40 points.",
          "k": "check"
        },
        {
          "t": "mpstat shows %soft near 31 percent",
          "d": "Several CPUs spend a large share of time in softirq handling.",
          "k": "cmd"
        },
        {
          "t": "Receive path outside any container",
          "d": "Network receive softirq and kernel threads run in no container cgroup.",
          "k": "bad"
        },
        {
          "t": "Check NET_RX and spread IRQs",
          "d": "Read /proc/softirqs, then spread receive interrupts with RSS, RPS or irqbalance.",
          "k": "cmd"
        },
        {
          "t": "Node CPU attributed, gap explained",
          "d": "The node softirq share falls and the remaining gap is attributed to kernel work.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O15",
    "cat": "observability",
    "difficulty": "hard",
    "company": "General",
    "title": "Log lines out of order: one host is 8 s off",
    "scenario": "Engineers are correlating logs from 14 hosts after a failover. The merged timeline shows the replica log entry lock acquired 8 seconds before the primary log entry lock requested, which is impossible. chronyc tracking on app-03 reports the system time 8.012 seconds slow of NTP time with leap status Normal, while the other hosts are within 2 ms of their sources.",
    "question": "What is the right fix for correlating these events across hosts?",
    "options": [
      "Fix clock sync with chrony or timedatectl and confirm offsets with chronyc tracking, correlate events with propagated request or trace IDs, and measure durations with a monotonic clock.",
      "Sort the merged stream by ingestion timestamp at the log collector, since arrival time comes from one clock and therefore gives the true order of the events on every host, and the collector stamps every line on arrival so the order is consistent across the fleet.",
      "Increase log retention to 90 days so the missing lines reappear from older hosts when the logs are reindexed, which restores the correct order over the failover window.",
      "Convert each host timestamps to UTC using its local time zone, which removes the eight second skew, because the offset is part of the zone rule."
    ],
    "answer": 0,
    "why": [
      "Correct: clock sync fixes timestamps going forward, propagated IDs correlate lines across hosts without relying on clocks, and monotonic clocks give durations that cannot go negative; causal order across hosts needs explicit links or sequence numbers.",
      "Wrong: collector arrival time reflects network delay and batching, so it reorders events; it does not reveal the order in which they happened.",
      "Wrong: retention keeps the same skewed timestamps, and reindexing cannot correct a clock that was eight seconds off.",
      "Wrong: time zones change only how a timestamp is displayed; the eight second error is in the clock itself, so converting to UTC keeps the error."
    ],
    "explanation": "Wall-clock timestamps on different hosts are only as good as those hosts' clock discipline. chronyd steers the system clock toward its time sources, and chronyc tracking shows the current offset, the frequency error and whether the clock is synchronised. A host 8 seconds slow will record events in its own past, so its entries sort before events that happened earlier elsewhere. That explains an entry that appears to precede its own cause. The first step is to restore synchronisation: check the sources with chronyc sources -v and the status with timedatectl status, then fix the time source or the network path to it.\n\nTo confirm, compare the offset on every host against the same reference, and check that the skewed host is the only one outside a few milliseconds. Here app-03 is 8.012 seconds slow and the others are within 2 ms, which identifies the host. Also check whether the correlation problem exists on hosts that are in sync, since a timeline built from synchronised clocks still reorders events that are close together.\n\nThe lasting fix is correlation without relying on wall clocks. Propagate a request or trace ID through every hop, so that each log line can be joined to its request regardless of the timestamp. This gives correlation, not ordering: causal order across hosts needs explicit structure such as parent and child spans, send and receive links, per-stream sequence numbers or logical clocks. Concurrent events on unrelated hosts may have no knowable total order, so tooling should show them as concurrent rather than sorting them into a false sequence. Measure durations with a monotonic clock within one process, because a wall-clock step during an NTP correction can make a duration negative. Prevention is an alert on chrony offset and on unsynchronised status, and a rule that tooling does not sort cross-host events by wall-clock time alone.",
    "commands": [
      "chronyc tracking",
      "timedatectl status",
      "chronyc sources -v"
    ],
    "tags": [
      "time",
      "ntp",
      "chrony",
      "log-correlation",
      "clock-skew"
    ],
    "flow": {
      "title": "Impossible log order: clock skew on one host",
      "steps": [
        {
          "t": "Replica entry precedes primary by 8 s",
          "d": "The merged timeline shows an effect before its cause across the failover.",
          "k": "check"
        },
        {
          "t": "Run chronyc tracking on app-03",
          "d": "The host reports its system time 8.012 seconds slow of NTP time.",
          "k": "cmd"
        },
        {
          "t": "Clock drift makes wall time wrong",
          "d": "app-03 records events in its own past, so sorting by timestamp misorders them.",
          "k": "bad"
        },
        {
          "t": "Resync clock, correlate by request ID",
          "d": "Fix chrony sources and join log lines by propagated request ID, not wall time.",
          "k": "cmd"
        },
        {
          "t": "Offsets within 2 ms, IDs join events",
          "d": "All hosts sit within a few milliseconds and cross-host correlation uses IDs.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O16",
    "cat": "observability",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Latency up while service RED looks flat: find the saturated resource",
    "scenario": "A catalog search tier runs on 12 nodes behind a load balancer. The RED dashboard shows request rate flat at about 3,100 requests per second, an error ratio of 0.1 percent, and p95 duration climbing from 180 ms to 640 ms over 40 minutes. Average node CPU is 55 percent. On two nodes the data volumes show a growing queue and device busy time near 100 percent, while the other ten nodes look normal.",
    "question": "Which approach best finds the bottleneck and fits the evidence?",
    "options": [
      "Keep RED as the main view and add a p95 alert, since request duration already captures every bottleneck, so the per-node disk metrics can wait until the incident review.",
      "Replace RED with USE for the whole tier, dropping request rate and duration, and infer user latency from resource utilization across every node, since a service is only the sum of its resources and its devices.",
      "Keep RED to confirm the user symptom, then apply USE to each resource on the request path: utilization, saturation (queue depth or wait) and errors per device, starting with the two nodes whose volumes queue.",
      "Compare RED latency with the 55 percent average CPU across all twelve nodes, which rules out saturation on the nodes, so the delay must come from an upstream dependency that is not yet instrumented in the tier."
    ],
    "answer": 2,
    "why": [
      "Wrong: RED shows the symptom at service level but cannot say which resource is saturated; duration alone hides the device queue that causes it.",
      "Wrong: USE is a resource method and does not replace service views; dropping request rate and duration removes the user-facing signal.",
      "Correct: RED confirms the user-visible symptom, and USE checks each resource for utilization, saturation and errors, which points at the two nodes where the device queue builds.",
      "Wrong: a tier-wide CPU average cannot rule out saturation on one node or device; averaged evidence does not exclude the bottleneck."
    ],
    "explanation": "RED and USE answer different questions. RED (rate, errors, duration) is a request-centric model for a service: it tells you whether users are seeing a problem. USE (utilization, saturation, errors) is a resource-centric model: for each CPU, memory, disk and network device it asks how busy the device is, how much work is queued or waiting, and whether it reports errors. The two are complementary. In this incident RED has done its job. Latency rose while the request rate and error ratio stayed steady, so the symptom is real and not a traffic spike. The tier-wide CPU average of 55 percent is an average over twelve nodes and cannot show that one device is saturated, so it is not evidence against a bottleneck. USE starts with the two nodes where the data volumes queue. Device busy time near 100 percent is utilization. A queue that keeps growing is saturation. Errors on the same device complete the check. Assumption: iostat comes from sysstat, where the extended output includes utilization and queue columns. Once the bottleneck is named, the fix is at the device or at the workload that drives it, and RED is used again to confirm that p95 returns to its baseline.",
    "commands": [
      "iostat -x 1 3",
      "vmstat 1 5",
      "dmesg | grep -i 'i/o error' | tail -20"
    ],
    "tags": [
      "use-method",
      "red-method",
      "saturation",
      "methodology"
    ],
    "sources": [
      {
        "title": "The USE Method",
        "url": "https://www.brendangregg.com/usemethod.html"
      },
      {
        "title": "The RED Method: How to Instrument Your Services | Grafana Labs",
        "url": "https://grafana.com/blog/the-red-method-how-to-instrument-your-services/"
      }
    ],
    "flow": {
      "title": "Latency up, RED flat: walk the USE checks",
      "steps": [
        {
          "t": "RED shows latency, not cause",
          "d": "p95 rose from 180 ms to 640 ms while rate and error ratio stayed flat.",
          "k": "check"
        },
        {
          "t": "Average CPU hides the device",
          "d": "A tier-wide CPU average of 55 percent cannot show one saturated disk.",
          "k": "bad"
        },
        {
          "t": "iostat -x on the two nodes",
          "d": "Read utilization and queue per device, not averages across the tier.",
          "k": "cmd"
        },
        {
          "t": "Queue builds on data volumes",
          "d": "Sustained queue growth with device busy near 100 percent is saturation.",
          "k": "check"
        },
        {
          "t": "Bottleneck named, RED re-checked",
          "d": "Fix the device or workload, then confirm p95 returns to baseline.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O17",
    "cat": "observability",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Exemplars: connect a slow histogram bucket to one trace",
    "scenario": "A mail delivery API exports a request duration histogram. During a Monday peak the p99 panel shows a spike, and the on-call engineer wants one concrete slow request to inspect in the tracing backend. Current scrapes contain only bucket, sum and count samples with no trace references. The team runs Prometheus 2.x with default settings, and the services are instrumented with an OpenTelemetry SDK that holds the active trace IDs.",
    "question": "What is the most appropriate change so the team can jump from the spike to a trace?",
    "options": [
      "Add a trace_id label to every histogram bucket series so the dashboard can filter buckets by trace, which gives a per-request link without exemplar support, at the cost of one series per trace.",
      "Convert the histogram to a summary, since summaries carry a trace ID for each quantile by default, so the p99 panel can read the trace ID directly from the quantile series.",
      "Enable exemplar storage behind its feature flag and have the services attach trace IDs as exemplars on histogram samples, so a point in the spike opens its trace; keep each exemplar label set within the size limit.",
      "Scrape the histogram every second, since exemplars are created by the scrape loop from the most recent request timestamp, so a faster scrape pairs each bucket with the trace of the slowest request."
    ],
    "answer": 2,
    "why": [
      "Wrong: a trace ID label gives each trace its own series, which is unbounded cardinality, and it skips the exemplar mechanism designed for trace references.",
      "Wrong: summaries do not carry a trace ID per quantile by default, and changing the metric type breaks the bucket-based histogram_quantile view.",
      "Correct: exemplars are references to data outside the metric set, usually trace IDs, attached to samples; with exemplar storage enabled, a point in the spike can link to a trace within the label size limit.",
      "Wrong: exemplars are supplied by the instrumented application, not created by the scrape loop; a faster scrape only adds samples and adds no trace references."
    ],
    "explanation": "A histogram answers how many requests were slow, and a trace answers why one request was slow. Exemplars are the bridge between them. An exemplar is a small label set and value, usually carrying a trace ID, attached to a sample so that a dashboard point can link to a concrete request. The label set has a size limit of 128 UTF-8 code points for names plus values, which keeps exemplars small. In Prometheus, exemplar storage is behind a feature flag (assumption: Prometheus 2.x, enabled with the exemplar-storage entry in --enable-feature). Stored exemplars live in a fixed-size in-memory circular buffer, roughly 100 bytes each when they carry only a trace ID, and they are appended to the write-ahead log for the retention period. Adding a trace ID as a regular label is a different design: each trace would create a new series, which is the cardinality explosion exemplars avoid. Before relying on the link, verify three things: the SDK or exporter emits standards-compliant histogram exemplars, the scrape negotiates a format that carries exemplars (OpenMetrics), and the dashboard maps exemplar trace IDs to the tracing backend. Then confirm with one known slow request that the spike point opens the expected trace.",
    "commands": [
      "curl -s -G localhost:9090/api/v1/query_exemplars --data-urlencode 'query=http_request_duration_seconds_bucket'",
      "curl -s localhost:9090/api/v1/status/flags | grep -i exemplar",
      "grep -n 'enable-feature' /etc/systemd/system/prometheus.service"
    ],
    "tags": [
      "exemplars",
      "histograms",
      "tracing",
      "prometheus"
    ],
    "sources": [
      {
        "title": "Feature flags | Prometheus",
        "url": "https://prometheus.io/docs/prometheus/latest/feature_flags/"
      },
      {
        "title": "OpenMetrics 1.0 | Prometheus",
        "url": "https://prometheus.io/docs/specs/om/open_metrics_spec/"
      }
    ],
    "flow": {
      "title": "Spike to trace via exemplars",
      "steps": [
        {
          "t": "p99 spike, no trace reference",
          "d": "Bucket, sum and count samples show slowness but never name a request.",
          "k": "check"
        },
        {
          "t": "Trace ID as a label",
          "d": "One series per trace is unbounded cardinality and the wrong tool.",
          "k": "bad"
        },
        {
          "t": "Check exemplar storage flag",
          "d": "Confirm the feature flag is on in the running server.",
          "k": "cmd"
        },
        {
          "t": "Services attach trace IDs",
          "d": "Instrumented histogram samples carry exemplars with trace references.",
          "k": "check"
        },
        {
          "t": "Open the trace from the spike",
          "d": "query_exemplars returns a trace ID that opens the slow request.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O18",
    "cat": "observability",
    "difficulty": "hard",
    "company": "Walmart-style",
    "title": "Dashboard takes 40 seconds: precompute with a recording rule",
    "scenario": "A platform team overview dashboard has 24 panels. Each panel shows a 30 day range of p99 request latency, computed as histogram_quantile(0.99, sum by (le) (rate(http_request_duration_seconds_bucket[5m]))) across 900 instances. Every refresh re-runs that expression at the panel step, and the page takes about 40 seconds to load. The same expression appears in six dashboards, and on-call engineers say the page is unusable during incidents. The Prometheus server has spare CPU outside peak hours.",
    "question": "What is the most appropriate fix that keeps the dashboards accurate?",
    "options": [
      "Add a recording rule that stores that exact 5m p99 expression, named with a level:metric:operations style such as job:http_request_duration_seconds:p99_5m; validate it with promtool check rules, load it through rule_files, reload Prometheus, backfill the history it needs, and switch the panels only after they agree.",
      "Raise the dashboard refresh interval to one hour and let each browser cache the panel results, since the query cost is paid by the browser and the cache removes repeated work for every viewer on every shift during the incident response window, and for every on-call rotation that opens the page, including weekend and holiday rotations.",
      "Move the panels to raw queries against each exporter, since every exporter can answer quantile questions locally, so no server-side aggregation across 900 instances is needed, and the dashboard can show each instance separately without any extra rule files or reload steps, and no backfill or agreement check is needed before the switch.",
      "Store the quantile as a label on the histogram series so panels read it directly without histogram_quantile, which removes the need for rules and keeps all six dashboards identical."
    ],
    "answer": 0,
    "why": [
      "Correct: a recording rule computes the 5m p99 on a schedule and stores the result as a new series, so refreshes read a cheap stored value; because a new rule starts with no history, the backfill and an agreement check come before the switch.",
      "Wrong: the query runs on the Prometheus server, not in the browser, so caching in the browser does not change server cost and the panel still waits on the query.",
      "Wrong: exporters expose per-instance samples and do not compute cluster-wide quantiles, so the aggregation still has to happen in Prometheus.",
      "Wrong: a quantile label on bucket series is not how histograms work; it adds series and cardinality and does not remove the need for histogram_quantile."
    ],
    "explanation": "Dashboards are slow here for a structural reason: every refresh re-runs an expensive expression over 900 instances at the panel step. A recording rule moves that work to the server on a fixed interval. The rule stores the 5 minute p99 as a new series, which the panels read instead: histogram_quantile(0.99, sum by (le) (rate(http_request_duration_seconds_bucket[5m]))). The 30 day span is the display range of the panels, not a calculation window inside the rule; the rule evaluates the 5m rate at each evaluation step and stores the result. A new rule only writes from the moment it is loaded, so it has no history for the past 30 days. Backfill it with promtool tsdb create-blocks-from rules over a fixed historical interval, writing to a separate output directory, and check that the new blocks do not overlap blocks already in the data directory. Move them in only as the backfill procedure for that Prometheus version describes. Keep the historical raw-query panels until the replacement covers the whole 30 day interval. Then compare the two at fixed timestamps. The stored series should agree with the raw expression within about one evaluation step, and that is the tolerance to accept. Use the level:metric:operations name so readers can tell what the aggregation means. Assumption: Prometheus 2.x with promtool from the same release, and rule reload by SIGHUP or by the reload endpoint if lifecycle support is enabled. Switch the six dashboards one at a time.",
    "commands": [
      "promtool check rules /etc/prometheus/rules/overview.yml",
      "promtool tsdb create-blocks-from rules --start 2026-10-27T00:00:00Z --end 2026-11-26T00:00:00Z --url http://localhost:9090 --output-dir /tmp/backfill /etc/prometheus/rules/overview.yml",
      "curl -s localhost:9090/api/v1/rules | head -c 400",
      "kill -HUP $(pgrep -x prometheus)"
    ],
    "tags": [
      "recording-rules",
      "grafana",
      "promql",
      "performance"
    ],
    "sources": [
      {
        "title": "Defining recording rules | Prometheus",
        "url": "https://prometheus.io/docs/prometheus/latest/configuration/recording_rules/"
      },
      {
        "title": "Recording rules | Prometheus",
        "url": "https://prometheus.io/docs/practices/rules/"
      }
    ],
    "flow": {
      "title": "Slow dashboard: precompute, backfill, then switch",
      "steps": [
        {
          "t": "Page takes 40 seconds",
          "d": "Each refresh re-runs the 5m p99 over 900 instances at the panel step.",
          "k": "check"
        },
        {
          "t": "Longer refresh, browser cache",
          "d": "The cost is paid on the Prometheus server, so this does not fix it.",
          "k": "bad"
        },
        {
          "t": "promtool check rules",
          "d": "Syntax-check the 5m p99 rule before anything loads it.",
          "k": "cmd"
        },
        {
          "t": "Backfill history, then compare",
          "d": "Create non-overlapping blocks for 30 days, then compare at fixed timestamps.",
          "k": "cmd"
        },
        {
          "t": "Panels switch after agreement",
          "d": "Panels read the stored series once it agrees within one evaluation step.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O19",
    "cat": "observability",
    "difficulty": "expert",
    "company": "General",
    "title": "Remote write endpoint down for 75 minutes: protect the WAL backlog",
    "scenario": "A Prometheus server ships samples to a long-term storage endpoint with remote_write. The endpoint was unreachable for 75 minutes during a storage migration and has just come back. prometheus_remote_storage_samples_pending shows about 4.1 million samples buffered in the shard queues, the local TSDB is healthy, and the shard count has stayed at 8. Memory on the host is at 78 percent of its limit. Assumption: Prometheus 2.51, where the per-destination timestamp metrics used below are exposed; verify the names on your version output before relying on them.",
    "question": "What is the best next step?",
    "options": [
      "Delete the wal directory on the Prometheus host so the queue starts empty, since the pending samples already exist in the long-term store and resending them only duplicates data.",
      "Raise the maximum shard count to 200 right away so the backlog drains within minutes, since shard count is the only limit on throughput and it does not change memory use at all.",
      "Disable remote_write and rely on local storage for the next two weeks, since the local TSDB is the only copy that matters and the queue can be replayed later from the local blocks.",
      "Verify per-destination timestamp lag shrinks and the outage interval is in the store; keep memory headroom and do not delete the WAL or raise shards blindly."
    ],
    "answer": 3,
    "why": [
      "Wrong: the WAL is the only local copy of samples not yet sent; deleting it destroys data the endpoint never received, and local history goes with it.",
      "Wrong: shard memory scales with shard count times per-shard capacity and batch size, so 200 shards could exceed memory headroom and add load to the endpoint.",
      "Wrong: the endpoint is healthy again, and dropping remote write leaves the long-term store with a gap; local retention is not a replacement for the long-term copy.",
      "Correct: the lag between the highest appended and highest sent timestamps shows how far the queue trails; recovery is declared only after sustained catch-up, shrinking lag and backend coverage over the outage interval, inside the roughly two hour loss risk window."
    ],
    "explanation": "Each remote_write destination has its own queue. Samples are read from the WAL, buffered in per-shard in-memory queues, and sent to the endpoint. The pending gauge prometheus_remote_storage_samples_pending counts samples sitting in those shard queues, not the whole unread WAL, so it is a queue-pressure signal rather than the size of the backlog. When one shard queue fills, Prometheus stops reading the WAL for all shards, so a slow endpoint produces backpressure rather than immediate drops. Failed sends are retried while the endpoint stays unavailable. The source material puts the retry window at about two hours: if the endpoint stays down longer, the WAL can be compacted and unsent data is lost. Treat roughly two hours as a loss risk, not a guarantee. Data can also age out while the receiver is recovering, or if catch-up throughput is too low to clear the backlog in time. For progress, compare, per destination, the highest timestamp appended to the WAL (prometheus_remote_storage_highest_timestamp_in_seconds) with the highest timestamp successfully sent (prometheus_remote_storage_queue_highest_sent_timestamp_seconds). The difference is the timestamp lag, which should shrink under sustained throughput. Recovery is declared only after the lag is shrinking and the long-term store is verified to hold the outage interval, for example by querying that interval there and comparing its sample coverage with a healthy period. Shards cost memory, so raising them is a trade-off on a host at 78 percent of its limit. Deleting the WAL would destroy the only local copy of unsent samples.",
    "commands": [
      "curl -s localhost:9090/metrics | grep -E 'prometheus_remote_storage_(highest_timestamp_in_seconds|queue_highest_sent_timestamp_seconds|samples_pending|shards)'",
      "journalctl -u prometheus --since '2 hours ago' | grep -i remote | tail -20",
      "watch -n 30 'curl -s localhost:9090/metrics | grep queue_highest_sent'"
    ],
    "tags": [
      "remote-write",
      "wal",
      "backpressure",
      "long-term-storage"
    ],
    "sources": [
      {
        "title": "Remote write tuning | Prometheus",
        "url": "https://prometheus.io/docs/practices/remote_write/"
      }
    ],
    "flow": {
      "title": "Endpoint back: verify catch-up, then declare recovery",
      "steps": [
        {
          "t": "Endpoint down for 75 minutes",
          "d": "Samples queue while remote_write retries; the WAL still holds unsent data.",
          "k": "check"
        },
        {
          "t": "Delete WAL or raise shards",
          "d": "Deleting the WAL loses unsent data; 200 shards can exceed memory headroom.",
          "k": "bad"
        },
        {
          "t": "Compare timestamp lag per destination",
          "d": "Read highest appended and highest sent timestamps and compute the lag.",
          "k": "cmd"
        },
        {
          "t": "Verify catch-up and coverage",
          "d": "Lag must shrink under sustained throughput and the store must hold the outage interval.",
          "k": "check"
        },
        {
          "t": "Recovery declared after checks",
          "d": "Only verified coverage and shrinking lag close the incident; the loss window is watched until then.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O20",
    "cat": "observability",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Prometheus restart: 25 minute WAL replay ends in an OOM kill",
    "scenario": "A single-node Prometheus with about 9 million active series was restarted for a kernel patch. Startup spent 25 minutes replaying the write-ahead log, memory climbed to the container limit during replay, and the process was OOM-killed twice before it finished. Restart loops now delay every alert. The host has a 16 GB limit and the team keeps the default storage layout.",
    "question": "Which action best addresses the slow start and the OOM risk without losing data?",
    "options": [
      "Delete the wal directory so Prometheus starts with an empty head, since replay is the only cause of slow starts and data is scraped again within minutes.",
      "Confirm from the logs and the head series metric that replay is the slow step, size memory for the head series with headroom for replay, keep the WAL intact, and enable memory-snapshot-on-shutdown so future clean restarts replay less.",
      "Move to a clustered Prometheus with two replicas, since replicated local storage splits the WAL across nodes so each one replays only half the samples.",
      "Set the WAL segment size to 1 MB so replay reads segments in parallel, since smaller units let the reads overlap and the total replay time falls with the number of segments, and the head stays the same size for the whole restart window on the host."
    ],
    "answer": 1,
    "why": [
      "Wrong: the WAL holds samples not yet compacted into blocks, so deleting it loses recent data, and re-scraping restores only current values, not the lost history.",
      "Correct: replay is the slow step, the head series count drives memory during replay, the snapshot flag stores in-memory state for clean restarts, and the WAL must stay to protect the data.",
      "Wrong: local storage is single-node and is not clustered or replicated; a second replica does not split one node's WAL, and the data directory is not shared.",
      "Wrong: segment size does not change how much data replay must read; the same samples sit in the WAL either way, so the total replay work is unchanged."
    ],
    "explanation": "After a restart, Prometheus must rebuild its in-memory head, which holds the newest series and their samples, before it can serve queries again. Without a memory snapshot, that state is restored by replaying the write-ahead log, which is why startup can be slow. The WAL keeps raw samples that have not yet been compacted into two-hour blocks, so it is much larger than the block files, and the server keeps at least three WAL files. Memory during replay follows the number of active series in the head, so a 9 million series server needs headroom well above its steady state. Diagnose first: read the logs for the replay progress, check the head series count on a healthy run with the prometheus_tsdb_head_series metric, and measure the WAL directory with du. Then fix. Size the memory limit for the head series with headroom, keep the WAL intact, and enable the memory-snapshot-on-shutdown feature (assumption: Prometheus 2.x), which writes in-memory chunks and series information to disk at shutdown so that later restarts replay only the part the snapshot does not cover. Reduce the series count separately, through a cardinality review, and do not rely on a restart as a fix.",
    "commands": [
      "du -sh /var/lib/prometheus/wal",
      "curl -s localhost:9090/metrics | grep prometheus_tsdb_head_series",
      "journalctl -u prometheus --since '30 minutes ago' | tail -40"
    ],
    "tags": [
      "wal",
      "restart",
      "memory",
      "tsdb"
    ],
    "sources": [
      {
        "title": "Feature flags | Prometheus",
        "url": "https://prometheus.io/docs/prometheus/latest/feature_flags/"
      },
      {
        "title": "Storage | Prometheus",
        "url": "https://prometheus.io/docs/prometheus/latest/storage/"
      }
    ],
    "flow": {
      "title": "Slow restart: diagnose replay, then size memory",
      "steps": [
        {
          "t": "Replay takes 25 minutes",
          "d": "Startup rebuilds the head from the WAL before queries are served.",
          "k": "check"
        },
        {
          "t": "Delete the WAL to start fast",
          "d": "Removing the WAL discards samples that exist nowhere else.",
          "k": "bad"
        },
        {
          "t": "Read head series and WAL size",
          "d": "Compare the head series count and WAL directory with a healthy run.",
          "k": "cmd"
        },
        {
          "t": "Size memory, enable snapshot",
          "d": "Add headroom for replay and enable memory-snapshot-on-shutdown.",
          "k": "check"
        },
        {
          "t": "Restart completes without OOM",
          "d": "Replay fits in memory and later restarts replay less.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O21",
    "cat": "observability",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "Partition floods on-call with 400 pages: fix grouping and inhibition",
    "scenario": "A regional network partition isolated one cluster and fired about 400 per-instance alerts within two minutes. The Alertmanager route groups by instance with group_wait set to 10 seconds, and there is no inhibition rule. On-call received 400 pages and could not see the single cause. The cluster-unreachable alert was firing the whole time and carries the cluster label.",
    "question": "Which change most directly reduces the page storm while keeping the cause visible?",
    "options": [
      "Set group_wait to 0s so each new group first notifies immediately, which leaves less time for related alerts and the inhibiting source alert to arrive; it does not merge the 400 instance groups.",
      "Group by cluster and alertname, add an inhibit rule so the cluster-unreachable alert mutes dependent alerts for that cluster, and tune group_wait.",
      "Silence each per-instance alert by hand from the Alertmanager UI, one at a time, since silences are the only mechanism that suppresses notifications while an outage lasts, and each silence needs an expiry.",
      "Set repeat_interval to 24h so the 400 alerts are spread across a day of notifications, which keeps the on-call load under control while the partition is handled by the network team."
    ],
    "answer": 1,
    "why": [
      "Wrong: a zero group_wait sends the first notification at once, so related alerts and the inhibiting source alert may not arrive in time; it does not merge the 400 instance groups.",
      "Correct: grouping by cluster and alertname collapses the per-instance alerts, and inhibition mutes dependents while the source fires; the single page holds only if the source alert arrives before its dependents and the target matchers cover the intended alerts.",
      "Wrong: silences are manual and per matcher, so they do not scale to a partition; inhibition is the automatic mechanism meant for a known dependency like this one.",
      "Wrong: repeat_interval controls how often a still-firing group is re-notified; it does not spread or merge the initial notifications, so the first 400 pages still arrive."
    ],
    "explanation": "Alertmanager receives alerts and routes them. A route groups alerts by chosen labels, so that alerts sharing those labels become one notification. The first notification for a new group waits for group_wait, later changes to the group wait for group_interval, and a still-firing group is re-sent after repeat_interval. Here the route grouped by instance, so each of the 400 instances formed its own group and paged separately. Grouping by cluster and alertname merges the per-instance alerts of one cluster into one notification; group_by controls only the grouping. Inhibition is a separate step: while the cluster-unreachable alert fires, it suppresses notifications for alerts whose labels match the target matchers, and equal labels such as cluster tie the two together. The single page holds only if the source alert arrives before its dependents, and the target matchers cover the intended alerts and no others. A zero group_wait sends each new group first notification immediately, which leaves less time for related alerts and the source alert to arrive, and it does not merge groups. Assumption: Alertmanager 0.22 or later, which uses source_matchers and target_matchers. Use a short but non-zero group_wait, and check the change with amtool before rollout, so the routing tree and inhibit rules are proven on current alerts. Silences and repeat_interval are useful, but they do not fix how notifications are structured.",
    "commands": [
      "amtool check-config /etc/alertmanager/alertmanager.yml",
      "amtool alert query --active",
      "amtool config routes show --config.file=/etc/alertmanager/alertmanager.yml"
    ],
    "tags": [
      "alertmanager",
      "grouping",
      "inhibition",
      "on-call"
    ],
    "sources": [
      {
        "title": "Alertmanager | Prometheus",
        "url": "https://prometheus.io/docs/alerting/latest/alertmanager/"
      },
      {
        "title": "Configuration | Prometheus",
        "url": "https://prometheus.io/docs/alerting/latest/configuration/"
      }
    ],
    "flow": {
      "title": "Partition page storm: group, inhibit, verify",
      "steps": [
        {
          "t": "400 pages in two minutes",
          "d": "Grouping by instance turned one cluster outage into 400 notifications.",
          "k": "check"
        },
        {
          "t": "Zero wait does not merge groups",
          "d": "Each new group notifies immediately, leaving less time for related alerts or inhibition; the 400 instance groups remain separate.",
          "k": "bad"
        },
        {
          "t": "amtool check-config",
          "d": "Validate the new route and inhibit rules before reloading.",
          "k": "cmd"
        },
        {
          "t": "Group by cluster, inhibit",
          "d": "Grouping is by cluster and alertname; inhibition suppresses matching dependents.",
          "k": "check"
        },
        {
          "t": "One page, if timing and matchers hold",
          "d": "If the source alert arrives first and the matchers cover only the intended alerts, responders see one cause.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O22",
    "cat": "observability",
    "difficulty": "expert",
    "company": "Walmart-style",
    "title": "CPU up 35 percent after a release: read the profile before the code",
    "scenario": "A ranking service's CPU per request rose about 35 percent after release 4.8 while traffic was unchanged. A continuous profiler collects stack samples from every replica. The team has profiles from the day before and the day after the release, for the same traffic hours. Host dashboards show higher CPU, and no other process on the hosts changed.",
    "question": "What is the most defensible next step?",
    "options": [
      "Read the x-axis of the flame graph as a timeline, since the widest frame at the right edge is the most recent CPU use and points straight at the function added in release 4.8.",
      "Count the stack depth of each flame graph, since a deeper graph after the release means more CPU work, and the release that added the most frames is the regression.",
      "Trust the host CPU graph, which proves the regression is in the application because host CPU rose right after the deploy and no other process changed.",
      "Compare before and after profiles for the same workload, read the widest top frames and their ancestors, then confirm the suspected path with a benchmark or canary, since a sampled profile shows where CPU went but not on its own why."
    ],
    "answer": 3,
    "why": [
      "Wrong: the flame graph x-axis is the sorted sample population, not time, so a wide frame on the right edge carries no recency meaning.",
      "Wrong: stack depth does not measure CPU; a profile can be deeper with less CPU, and frame width, not depth, reflects each frame's share of samples.",
      "Wrong: host CPU shows the machine is busier but not which code path used the time, and timing alone does not prove the application caused it.",
      "Correct: comparing matched profiles isolates the frames whose share grew, and a targeted check confirms the cause; sampled data shows where time went, not a proof by itself."
    ],
    "explanation": "A continuous profiler samples the call stacks of running processes over time and aggregates them. In a flame graph, the y-axis is stack depth, the x-axis is the sorted sample population rather than time, and the width of each frame is the share of samples that included it. The top edge shows what was on CPU, with its callers below it. That makes a flame graph good at saying where CPU time went in one profile. A regression needs two profiles: one from before the release and one from after, for the same traffic hours, so that a change in traffic mix does not look like a code change. Compare the frames whose share grew, then read their ancestors to find the code path. A sampled profile is evidence of where time went, not proof of why it went there, so confirm the suspected path with a benchmark or a canary with the release reverted or split. Assumption for the commands: the service is written in Go and its profiles are stored as pprof files. The host CPU graph shows that the machine is busier, which is useful context but cannot isolate the code path by itself.",
    "commands": [
      "go tool pprof -top -nodecount=20 after.pb.gz",
      "go tool pprof -top -diff_base before.pb.gz after.pb.gz",
      "kubectl get deploy ranking -n search -o jsonpath='{.spec.template.spec.containers[0].image}'"
    ],
    "tags": [
      "profiling",
      "flame-graph",
      "regression",
      "cpu"
    ],
    "sources": [
      {
        "title": "Flame Graphs",
        "url": "https://www.brendangregg.com/flamegraphs.html"
      },
      {
        "title": "Google-Wide Profiling: A Continuous Profiling Infrastructure for Data Centers",
        "url": "https://research.google/pubs/google-wide-profiling-a-continuous-profiling-infrastructure-for-data-centers/"
      }
    ],
    "flow": {
      "title": "CPU up after release: profile, then verify",
      "steps": [
        {
          "t": "CPU per request up 35 percent",
          "d": "Traffic is unchanged, so the extra work is inside the service.",
          "k": "check"
        },
        {
          "t": "Read the x-axis as time",
          "d": "The flame graph x-axis is sorted samples, not time; the reading is wrong.",
          "k": "bad"
        },
        {
          "t": "Diff before and after profiles",
          "d": "Compare matched traffic hours and read the frames whose share grew.",
          "k": "cmd"
        },
        {
          "t": "Confirm with benchmark or canary",
          "d": "Check the suspected path in isolation before deciding on a rollback.",
          "k": "check"
        },
        {
          "t": "Path confirmed, fix scoped",
          "d": "The regression is tied to a named code path and a reversible change.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O23",
    "cat": "observability",
    "difficulty": "hard",
    "company": "General",
    "title": "Synthetic probe green, mobile checkout failing: measurement point",
    "scenario": "A synthetic probe runs from a data-center VM every minute against the checkout homepage and a test cart. It reports 200 OK in about 120 ms, and its SLO panel stays green. Real-user monitoring from the mobile app shows 6 percent of checkout attempts failing on one carrier network in one region, with normal results for desktop users in other regions.",
    "question": "What is the most accurate interpretation, and what should the team do?",
    "options": [
      "The two signals measure different things at different points: the probe checks one path from one network, while real-user data samples many users across carriers, devices and regions; segment RUM errors by those dimensions and add vantage-point probes.",
      "The probe is wrong and should be removed, since real-user monitoring is always more accurate than any synthetic check and the two sources measure the same thing.",
      "Add more application-internal counters, since internal metrics are the only signal that reflects what a customer experiences.",
      "The real-user data must be broken, because a single 200 OK from a working probe proves that the checkout flow works for every customer on every carrier, device and network path, so the app data should be discarded as noise from the field and the segmentation effort should stop."
    ],
    "answer": 0,
    "why": [
      "Correct: black-box probes check externally visible behaviour along one path, while user data samples the real population; the disagreement is a coverage gap that segmentation and vantage-point probes address.",
      "Wrong: real-user data is not always more accurate, and the two views are complementary; the SRE approach combines heavy white-box monitoring with modest but critical black-box monitoring.",
      "Wrong: white-box internals show what the service does, but they cannot see failures on one carrier network before requests reach the service, so they do not reflect the edge experience.",
      "Wrong: one 200 OK on one path from one network is a single observation; it cannot prove that every customer path works, and it does not outweigh segmented user data."
    ],
    "explanation": "Black-box monitoring tests externally visible behaviour as a user would see it. It is symptom-oriented and reports problems that are happening now. White-box monitoring inspects internals such as logs, endpoints and instrumentation, and can predict problems before they appear. The SRE approach uses both: heavy white-box monitoring, and modest but critical black-box monitoring. A probe that runs from a data-center VM measures the path from that network to the checkout pages, which shares little with a mobile client on a carrier network in one region. The probe can be green while failures concentrate on that carrier path, which is exactly the 6 percent that real-user monitoring shows. The right response is to treat the disagreement as a measurement-point gap, not as a broken signal. Segment the real-user errors by carrier, region, app version and device class to find the concentration. Then add probes from vantage points that resemble the failing population, if they can be run safely, and keep the existing probe, because it still shows that the homepage and test cart respond. Compare the failure codes on the carrier path with the probe's results before drawing a conclusion about the cause.",
    "commands": [
      "curl -s -o /dev/null -w '%{http_code} %{time_total}' https://shop.example/checkout/test",
      "dig +short checkout.shop.example",
      "kubectl get pods -n shop -o wide"
    ],
    "tags": [
      "blackbox",
      "rum",
      "synthetic-monitoring",
      "measurement"
    ],
    "sources": [
      {
        "title": "Google SRE: SRE Responsibilities and Management Frameworks",
        "url": "https://sre.google/sre-book/monitoring-distributed-systems/"
      }
    ],
    "flow": {
      "title": "Probe green, users failing: segment and extend",
      "steps": [
        {
          "t": "Probe green, RUM shows 6 percent",
          "d": "One carrier network in one region fails while the probe passes.",
          "k": "check"
        },
        {
          "t": "Remove the probe as wrong",
          "d": "The probe shows one path from one network; removing it hides that path.",
          "k": "bad"
        },
        {
          "t": "Probe the homepage and cart",
          "d": "Confirm the probe path responds, and check DNS from the same vantage.",
          "k": "cmd"
        },
        {
          "t": "Segment RUM by carrier and region",
          "d": "Find the population that fails and the failure codes it sees.",
          "k": "check"
        },
        {
          "t": "Vantage probes match the failure",
          "d": "Add probes that resemble the failing population and keep the old probe.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O24",
    "cat": "observability",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Load balancer shows 99.95 percent; clients see 98.7 percent",
    "scenario": "A mobile API's SLI is computed from load balancer access logs, where availability over 28 days is 99.95 percent. The mobile app's own telemetry, measured on the device around each call, shows 98.7 percent successful calls over the same period. The gap is largest at peak hours in regions with weaker networks, where requests time out or fail TLS handshakes before the load balancer logs them.",
    "question": "Which statement best explains the gap and what should change?",
    "options": [
      "The load balancer number is the true availability, because availability is the fraction of requests the load balancer sees succeed, and client-side timeouts sit outside the service boundary, so they should not count toward the SLO for any customer segment.",
      "Client-side measurement is always wrong because phones have unreliable clocks and networks, so the load balancer figure should stay as the SLO without comparing the two.",
      "The load balancer SLI is a server-side proxy that cannot see requests failing before they reach it, such as DNS, connect or TLS failures and client timeouts, so measure the SLI closer to the user and keep the gap as a signal.",
      "Move the SLI to the database layer, since every successful user request writes to the database, so the database success rate is the best proxy for what the user experienced in every region, on every client platform, and across every shard that the team already operates."
    ],
    "answer": 2,
    "why": [
      "Wrong: that definition hides failures the user feels; a boundary that excludes client timeouts measures the service's own view, not the user's experience.",
      "Wrong: client measurements can be noisy, but they are often the more user-relevant measure; discarding them removes the signal that exposes the gap.",
      "Correct: the load balancer SLI is a proxy for the user-facing SLI, failures before the load balancer logs them are invisible to it, and the gap is itself a finding to act on.",
      "Wrong: database writes happen for only some requests, and the database cannot see failures in DNS, TLS or the network path, so it is a weaker proxy."
    ],
    "explanation": "An SLI should measure the service level of interest directly, but teams often use a proxy when the true measure is hard to obtain. Here the load balancer logs are a proxy: availability is the fraction of well-formed requests that succeed, and the load balancer only counts requests that reach it. Arithmetic on the two numbers: the load balancer failure rate is 100 minus 99.95, which is 0.05 percent, and the client failure rate is 100 minus 98.7, which is 1.3 percent. The client figure is 1.3 divided by 0.05, or 26 times, the failure rate of the server view. Failures from DNS lookups, connection setup, TLS handshakes and client-side timeouts can all happen before a request is logged at the load balancer, so the server-side number cannot see them. Client-side latency is often the more user-relevant measurement, but measuring it at the client may be harder to make reliable, which is why the server number is used. The right change is to measure closer to the user, for example with client telemetry or synthetic checks from the affected networks, and to keep both numbers, because the gap between them shows where users fail before the service sees the request. Assumption: the device telemetry uses the same success definition as the SLO.",
    "commands": [
      "curl -sS -o /dev/null -w '%{http_code} %{time_total}' https://api.example.com/v1/cart",
      "dig +short api.example.com",
      "openssl s_client -connect api.example.com:443 -servername api.example.com < /dev/null"
    ],
    "tags": [
      "sli",
      "slo",
      "load-balancer",
      "measurement"
    ],
    "sources": [
      {
        "title": "Google SRE - Defining slo: service level objective meaning",
        "url": "https://sre.google/sre-book/service-level-objectives/"
      }
    ],
    "flow": {
      "title": "Server SLI high, client SLI low: find the gap",
      "steps": [
        {
          "t": "LB says 99.95, clients 98.7",
          "d": "Server-side availability disagrees with device telemetry over the same period.",
          "k": "check"
        },
        {
          "t": "Trust the LB number as truth",
          "d": "The proxy cannot see failures before the load balancer logs a request.",
          "k": "bad"
        },
        {
          "t": "Probe DNS and TLS from the edge",
          "d": "Check resolution and handshake on the path the failing clients use.",
          "k": "cmd"
        },
        {
          "t": "Measure closer to the user",
          "d": "Add client telemetry or synthetic checks from the weaker networks.",
          "k": "check"
        },
        {
          "t": "Both SLIs kept, gap tracked",
          "d": "The gap becomes a signal for where users fail before the service sees them.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O25",
    "cat": "observability",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Java stack traces split into dozens of log records",
    "scenario": "A Java order service writes exceptions to a plain application log file on a virtual machine. Fluent Bit 1.9 tails that file with a plain tail input and no multiline parser, and it ships each line as a separate record to the log store. A single NullPointerException now appears as 30 or more records, the first holding the message and the rest holding only stack frames, so searches for the exception return fragments.",
    "question": "What is the correct fix?",
    "options": [
      "Raise buffer_max_size on the tail input to 10 MB so the input can hold the whole exception, since the multiline buffer is limited by that setting and a larger buffer lets each trace fit in one record.",
      "Set skip_long_lines on the tail input so stack frames are dropped instead of split, which keeps each exception in one record and avoids the need for any multiline rule.",
      "Set multiline.parser java on the tail input, which needs Fluent Bit 1.8 or later, check it against a sample file with one exception, and watch memory, since the multiline buffer is not capped by buffer_max_size.",
      "Add a Lua filter that joins each line with the previous record, since joining neighbouring lines needs no event boundary rules and keeps the pipeline simple."
    ],
    "answer": 2,
    "why": [
      "Wrong: buffer_max_size does not cap the multiline buffer, so raising it does not change how the lines are grouped into events.",
      "Wrong: skip_long_lines is not applied to multiline messages, and dropping frames would destroy the stack trace the team needs.",
      "Correct: the java multiline parser groups the start line and its continuation lines into one event on the tail input; because the buffer is not capped by buffer_max_size, memory must be watched.",
      "Wrong: blind concatenation of neighbouring lines has no event boundaries, so it can merge unrelated records and cannot tell where one exception ends."
    ],
    "explanation": "A stack trace spans several lines, but a log shipper treats every line as an event unless told otherwise. Fluent Bit multiline parsing combines lines that belong to one event. A rule set has a start state, a regex matching the first line, and continuation states with regexes matching the following lines; each rule names a state, a regex and the next state. Fluent Bit includes built-in parsers for Java, so the tail input here gets multiline.parser java. Assumption: Fluent Bit 1.8 or later, where the multiline.parser option is available on the tail input; the team runs 1.9. This scenario reads a plain file, so the tail input path points at the application log. Container logs are a different case: they carry runtime-format wrappers (docker or cri) that need that handling before Java assembly is applied. Fluent Bit also has a multiline filter that can reassemble records, but the input parser is the direct fit when the tail input reads the file. Verify with a sample that holds one exception before rollout, because a start rule that is too loose will still split or merge the wrong lines. The docs list limits: the multiline buffer is not capped by buffer_max_size, skip_long_lines is not applied to multiline messages, and the time key cannot be read from inside a multiline body. Memory for an unusually long trace therefore has to be watched rather than assumed bounded by the input buffer setting. Dropping long lines or raising the buffer does not reassemble records that are already split.",
    "commands": [
      "tail -n 60 /var/log/orders/app.log",
      "fluent-bit --version",
      "journalctl -u fluent-bit -n 50"
    ],
    "tags": [
      "fluent-bit",
      "multiline",
      "stack-trace",
      "logging"
    ],
    "sources": [
      {
        "title": "Multiline parsing | Fluent Bit: Official Manual",
        "url": "https://docs.fluentbit.io/manual/data-pipeline/parsers/multiline-parsing"
      }
    ],
    "flow": {
      "title": "Split stack traces: add a multiline parser",
      "steps": [
        {
          "t": "One exception, 30 records",
          "d": "The tail input emits each line as its own event, so searches return fragments.",
          "k": "check"
        },
        {
          "t": "Raise buffer_max_size",
          "d": "The multiline buffer is not capped by that setting; the grouping is unchanged.",
          "k": "bad"
        },
        {
          "t": "Read one exception in the log",
          "d": "Inspect the start line and its continuation lines to write the rule.",
          "k": "cmd"
        },
        {
          "t": "Set multiline.parser java",
          "d": "Group lines into one event on the tail input and test with a sample file.",
          "k": "check"
        },
        {
          "t": "Exception in one record",
          "d": "Searches return the full trace; memory use of long traces is watched.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O26",
    "cat": "observability",
    "difficulty": "expert",
    "company": "Walmart-style",
    "title": "Span explosion: attribute and event growth in a batch loop",
    "scenario": "A batch reconciliation service adds one span event per item and attaches the full SQL text as a span attribute. A single trace now has 5,000 events on one span, and the SDK warns that events and attributes are being dropped. The tracing backend bill has doubled, and slow reconciliation runs are missing from trace search because most traces are sampled at the head with a flat 10 percent rate.",
    "question": "Which change best controls cost while keeping the traces you need?",
    "options": [
      "Bound span growth with one summary event per batch and no SQL text in attributes, then for the selected service replace the restrictive 10 percent head policy so complete candidate traces reach a collector tail sampler, preserving parent-based behaviour; route each trace ID to one collector instance or load-balancing exporter and size decision_wait and num_traces for the load, because upstream sampling limits what the tail sampler can see.",
      "Raise the span attribute and event limits to 10,000 so no data is discarded, since the default limits exist only to protect development systems and production should have no limit for every service in the batch fleet, across all environments and regions, and every reconciliation run should keep its full per-item history for audit purposes, and retain every per-item event for the full reconciliation history without any sampling of batches or items at all.",
      "Turn off tracing for this service and rely on logs, since logs contain the same per-item detail at lower cost and the trace data adds no value for batch jobs.",
      "Switch the SDK to head sampling at 100 percent, since head sampling sees every span and so keeps every error, which removes the need for any decision at the collector, and the collector can stay exactly as it is today with no tuning or extra pipeline stages to maintain, while every trace is kept in full for the whole retention period of the backend, and the tracing bill would stay flat as traffic grows across every service in the fleet and every team that owns one."
    ],
    "answer": 0,
    "why": [
      "Correct: bounding span size at the source, and replacing the head policy so complete candidate traces reach one tail-sampling decision point, keeps error and slow traces that a 10 percent head decision would drop; routing and buffer sizing make the decision reliable.",
      "Wrong: the default limits protect memory and backend cost; raising them to 10,000 increases the data kept per span and does not stop the growth.",
      "Wrong: logs and traces answer different questions; turning off tracing removes the causal view across services, and logs do not replace span timing.",
      "Wrong: head sampling decides before the outcome is known, so 100 percent keeps everything and does not reduce cost; a head decision cannot select traces by error or latency."
    ],
    "explanation": "The OpenTelemetry SDK applies span limits to protect memory and backend cost: caps on attribute count, event count and link count, plus per-event and per-link attribute counts, with defaults of 128 each in the spec. When an attribute, event or link is discarded, the SDK should log a message, at most once per span. That warning is the first clue. The growth comes from the code: one event per item across 5,000 items, and the full SQL text on every span. Bound it at the source with one summary event per batch and no SQL text in attributes. Sampling is the second lever, and the order matters. A head decision is made when the trace starts, so a flat 10 percent keeps about one trace in ten regardless of outcome. A tail sampler in the collector can keep error and slow traces, but only for traces it receives. A trace dropped by the SDK head decision never reaches the collector, so tail sampling cannot recover it. For the selected service, replace the restrictive head policy so that complete candidate traces are sent onward, while keeping parent-based behaviour so that child spans follow their parent decision. Tail sampling decides after considering all or most spans of a trace, so every span of a trace must reach one decision point: route by trace ID to a single collector instance, or use a load-balancing exporter keyed on trace ID. Plan capacity for the buffered traces and set decision_wait and num_traces so the buffer is bounded; spans that arrive after the wait expires are decided on partial data. Upstream sampling limits what the tail sampler can see, so count what arrives. Check the collector accepted, refused and exported span counters at its telemetry endpoint before and after the change. Test with controlled slow, error and normal traces that have known IDs: all of them should reach one decision point, and the policy-eligible ones should be retained. Assumption: the collector is the contrib distribution with the tail sampling processor, and its telemetry endpoint is set in its service telemetry configuration.",
    "commands": [
      "kubectl logs deploy/reconciler -n batch --tail=200 | grep -i dropped",
      "curl -s http://otel-collector.batch.svc:8888/metrics | grep -E 'otelcol_(receiver_accepted|receiver_refused|exporter_sent)_spans'",
      "kubectl get deploy reconciler -n batch -o jsonpath='{.spec.template.spec.containers[0].env}'"
    ],
    "tags": [
      "opentelemetry",
      "span-limits",
      "tail-sampling",
      "cost"
    ],
    "sources": [
      {
        "title": "Tracing SDK | OpenTelemetry",
        "url": "https://opentelemetry.io/docs/specs/otel/trace/sdk/"
      },
      {
        "title": "Sampling | OpenTelemetry",
        "url": "https://opentelemetry.io/docs/concepts/sampling/"
      }
    ],
    "flow": {
      "title": "Span explosion: bound growth, then sample completely",
      "steps": [
        {
          "t": "5,000 events on one span",
          "d": "The SDK warns that events and attributes are being dropped.",
          "k": "check"
        },
        {
          "t": "Raise the limits to 10,000",
          "d": "Higher caps store more per span and grow the bill; growth continues.",
          "k": "bad"
        },
        {
          "t": "Read accepted, refused, exported",
          "d": "Compare receiver and exporter span counters at the collector telemetry endpoint.",
          "k": "cmd"
        },
        {
          "t": "Head policy replaced, routing set",
          "d": "Complete candidate traces reach one tail-sampling decision point with bounded buffers.",
          "k": "check"
        },
        {
          "t": "Controlled traces behave as expected",
          "d": "Known slow and error traces reach one decision point and are kept; normal ones are sampled.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O27",
    "cat": "observability",
    "difficulty": "hard",
    "company": "General",
    "title": "Series vanishes from graphs after pod restart: staleness",
    "scenario": "A per-pod queue depth gauge is graphed on an on-call dashboard. After a rolling restart, each old pod line stops at the moment it was replaced, and the new pods appear with new labels. The alert on queue depth has for: 5m, so it fires only after its condition has been true for five minutes, and that condition stays true for the new series. A colleague says the old series should still be there until retention runs out.",
    "question": "Which statement correctly describes the behaviour?",
    "options": [
      "Series disappear only when retention expires, so a replaced pod keeps answering instant queries at current timestamps for the full retention period, and the alert keeps reading stale values until then.",
      "Prometheus fills gaps by drawing a straight line between the last and next sample, so the graph never shows a true drop, and absent-style alerts cannot fire on a replaced pod, even when the series has been missing for a long time.",
      "A series disappears when its label set changes, so the new pod label creates a new series, and the old one keeps answering instant queries at the current time for fifteen days, and every alert rule that selects it.",
      "When a target stops returning a series, Prometheus marks it stale, so instant selectors stop carrying its last value forward; history stays queryable until retention removes it."
    ],
    "answer": 3,
    "why": [
      "Wrong: retention removes stored history, but a series that stopped being returned is marked stale, so instant selectors no longer carry its value forward at current timestamps.",
      "Wrong: Prometheus does not interpolate across a stale series; a graph shows a drop after the last sample, so absent-style alerts can fire on replacement.",
      "Wrong: a new label set creates a new series, but the old series does not keep answering instant queries at current timestamps; it goes stale when its target stops returning it.",
      "Correct: staleness ends the carry-forward of the last value at later timestamps, the lookback window only limits how far back a selector looks, and historical samples remain queryable until retention removes them."
    ],
    "explanation": "Prometheus does not store a value for every timestamp. For each evaluation time, an instant selector uses the newest sample within a lookback period, which defaults to five minutes and can be changed with a flag or the lookback_delta parameter. The lookback window only limits how far back that search looks; it is not a retention setting. Staleness is a separate mechanism. When a target stops returning a series it previously returned, the series is marked stale, and a removed target series go stale soon after removal. From that point, instant selectors stop carrying the last value forward, so the graph ends at the last sample the old pod produced. The stored samples are not erased at that moment: they remain in storage and stay queryable at their historical timestamps until retention removes them. The new pod has a new label set and therefore a new series, which begins when its samples arrive. The series API is the wrong diagnostic here, because it returns label sets only, with no timestamped samples or liveness, and it can return series that are already stale. Use timestamped instant queries instead: evaluate the explicit old pod selector at a time before the restart and again well after the stale marking. The first should return a value and the second should return no value. Then run a range-vector query over the old selector around the replacement time to see the retained samples. The alert has for: 5m. Its predicate stays true for the new series, so the five-minute wait is the for duration; it is not caused by staleness or the lookback window. Assumption: the metric is scraped directly from each pod, not pushed through a gateway.",
    "commands": [
      "curl -s -G localhost:9090/api/v1/query --data-urlencode 'query=orders_queue_depth{pod=\"order-worker-7f9c\"}' --data-urlencode 'time=2026-11-26T10:00:00Z'",
      "curl -s -G localhost:9090/api/v1/query --data-urlencode 'query=orders_queue_depth{pod=\"order-worker-7f9c\"}' --data-urlencode 'time=2026-11-26T10:30:00Z'",
      "curl -s -G localhost:9090/api/v1/query --data-urlencode 'query=orders_queue_depth{pod=\"order-worker-7f9c\"}[30m]' --data-urlencode 'time=2026-11-26T10:30:00Z'",
      "kubectl get pods -n orders -l app=order-worker -o wide"
    ],
    "tags": [
      "staleness",
      "lookback",
      "gaps",
      "alerting"
    ],
    "sources": [
      {
        "title": "Querying basics | Prometheus",
        "url": "https://prometheus.io/docs/prometheus/latest/querying/basics/"
      }
    ],
    "flow": {
      "title": "Graph ends at replacement: staleness, not retention",
      "steps": [
        {
          "t": "Old pod line stops at restart",
          "d": "The per-pod series ends at its last scrape during the rollout.",
          "k": "check"
        },
        {
          "t": "Blame retention",
          "d": "Retention removes stored history; it is not what ends the line on the graph.",
          "k": "bad"
        },
        {
          "t": "Timestamped queries, before and after",
          "d": "Evaluate the old pod selector before the restart and well after stale marking.",
          "k": "cmd"
        },
        {
          "t": "Carry-forward stops, history stays",
          "d": "Instant queries return no value; the range query still shows retained samples.",
          "k": "check"
        },
        {
          "t": "Alert timing explained",
          "d": "The alert waits for its for: 5m clause while its predicate stays true.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O28",
    "cat": "observability",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Thanos downsampling: 5m retention shorter than the hourly pass",
    "scenario": "A team runs Thanos with compactor retention set by --retention.resolution-raw=3d, --retention.resolution-5m=7d and --retention.resolution-1h=1y. The deployment has been running for more than 10 days, so 5m data has existed well past its 7 day retention. The one-year hourly view for capacity planning returns no points at all, even though the raw and 5 minute views show data. Bucket inspection finds no 1h blocks. The compactor runs normally and logs no errors.",
    "question": "What is the most likely cause, and what is the right fix?",
    "options": [
      "Nothing is wrong: downsampling mainly saves disk space, so 7 days at 5 minute resolution is harmless because the hourly copy is built from raw blocks in parallel by the store gateway.",
      "The 5m retention of 7 days deletes data before compaction can build a block spanning the roughly 10 day range the hourly pass needs, so no 1h block is produced; set --retention.resolution-5m above that span with margin and verify 1h blocks later.",
      "Downsampled blocks reproduce every raw query exactly, so the hourly view should match raw queries; an empty view means the query frontend cache is stale.",
      "The compactor downsamples blocks at ingestion, so the retention flags have no effect on the stored resolutions; the one-year window applies only to raw data and the hourly view is a query-side problem across every tenant, region and query frontend in the fleet, for each team that uses it."
    ],
    "answer": 1,
    "why": [
      "Wrong: downsampling is not mainly a storage-saving feature; here the hourly pass needs 5m data that retention has already removed.",
      "Correct: 5m blocks are deleted at 7 days, before compaction can build a 5m block spanning the roughly 10 day range the hourly pass needs, and raw data kept only 3 days cannot re-create that history; bucket inspection shows no 1h blocks.",
      "Wrong: downsampled blocks keep aggregates such as count, sum, min and max per interval, not the exact raw sample sequence, so not every raw query is reproduced exactly; the empty view is about missing 1h blocks, not a cache.",
      "Wrong: the compactor works on stored blocks, and the retention settings decide which resolutions survive; ingestion does not downsample."
    ],
    "explanation": "Thanos compactor downsamples in two passes. Compaction works on blocks, and the downsampling thresholds concern the time span a block covers, not only the age of its samples: per the Thanos downsampling documentation, a raw block spanning about 40 hours can be downsampled to 5 minute resolution, and a 5 minute block spanning about 10 days can be downsampled to 1 hour resolution. These numbers are approximate; verify the thresholds for your Thanos version. Each resolution has its own retention, set with --retention.resolution-raw, --retention.resolution-5m and --retention.resolution-1h. Here raw data is kept 3 days, which covers the roughly 40 hour span needed, so 5m blocks can be created from it while that raw data lasts. The 5m retention is 7 days, so 5m data is deleted once it is about 7 days old. Compaction needs 5m blocks that together span roughly 10 days before the hourly pass can build a 1h block, and that span is never retained, so no 1h block is produced. Raw data kept only 3 days cannot re-create the older 5m coverage. The compactor therefore never has the 5m input it needs for 1h, and after the deployment has run beyond 10 days, bucket inspection finds no 1h blocks. Keep two things apart. A missing stored 1h block is a storage fact: check it with thanos tools bucket inspect or the bucket web UI. Query resolution selection is different: the query layer picks a resolution from the time range and step, and with no 1h blocks there is nothing for it to pick. Downsampled data is also lossy by design. Each interval keeps aggregates such as count, sum, min, max and counter aggregates, not the exact raw sample sequence or the precise timing of samples inside each interval. A fine spike shape is not reconstructed, while extremes can still be read through aggregate-aware queries. Fix by raising the 5m retention above the roughly 10 day span with margin, for example --retention.resolution-5m=14d. Changing retention does not recover coverage that was already deleted; it only protects data from now on. Verify 1h blocks after enough retained data has accumulated and compaction and downsampling have completed. Assumption: a Thanos release that has these retention flags, and an object store the compactor can reach.",
    "commands": [
      "thanos tools bucket inspect --objstore.config-file=/etc/thanos/bucket.yml",
      "kubectl -n monitoring logs deploy/thanos-compact --tail=100",
      "kubectl -n monitoring get deploy thanos-compact -o jsonpath='{.spec.template.spec.containers[0].args}'"
    ],
    "tags": [
      "thanos",
      "downsampling",
      "retention",
      "long-term-storage"
    ],
    "sources": [
      {
        "title": "Thanos - Highly available Prometheus setup with long term storage capabilities",
        "url": "https://thanos.io/tip/components/compact.md/"
      },
      {
        "title": "Storage | Prometheus",
        "url": "https://prometheus.io/docs/prometheus/latest/storage/"
      }
    ],
    "flow": {
      "title": "Empty hourly view: 5m deleted before the pass",
      "steps": [
        {
          "t": "Hourly view returns nothing",
          "d": "Raw and 5 minute views show data, but the one-year hourly view is empty.",
          "k": "check"
        },
        {
          "t": "Blame the query cache",
          "d": "The cache does not explain missing 1h blocks in storage.",
          "k": "bad"
        },
        {
          "t": "Inspect blocks by resolution",
          "d": "List raw, 5m and 1h blocks in the bucket; no 1h blocks appear.",
          "k": "cmd"
        },
        {
          "t": "5m deleted at 7d, pass at 10d",
          "d": "5m data is gone before a block spanning about 10 days can exist.",
          "k": "check"
        },
        {
          "t": "Retention raised past pass age",
          "d": "Raise --retention.resolution-5m with margin; verify 1h blocks once compaction completes on retained data.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O29",
    "cat": "observability",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Blackbox probe up while checkout fails for users",
    "scenario": "A blackbox exporter runs an http_2xx probe against the shop homepage and its health endpoint, and the alert is based on probe_success. The probe has reported 1 for three weeks. Meanwhile customer support reports checkout failing for about 4 percent of orders, because a payment call on the checkout path fails intermittently. The probe does not call the checkout path.",
    "question": "What does probe_success equal 1 actually establish, and what should change?",
    "options": [
      "The blackbox exporter must be broken, since probe_success can return 1 only when the exporter itself is healthy, which means the metric carries no information about the targets it checks.",
      "probe_success only shows that one check against one target and module passed; the health endpoint does not exercise checkout, so add probes that follow the user journey.",
      "Probes are judged only on the HTTP status code, so a 200 response with a broken body passes; switch the module to a ping check so that real failures show up across the whole fleet of blackbox probes.",
      "Lower the probe frequency to once an hour, since probes that run often add load to the checkout path and hide failures among the normal traffic in the logs, and the alert would simply wait for the next scheduled run."
    ],
    "answer": 1,
    "why": [
      "Wrong: the exporter reports on its probes; probe_success equal to 1 reflects the result of a check on a target, so the metric is meaningful for that path.",
      "Correct: a probe is one check against a chosen target and module, and the health endpoint may not touch the payment call that fails; add probes along the user journey.",
      "Wrong: HTTP modules can check status codes and response bodies, and an ICMP ping does not exercise the checkout path at all.",
      "Wrong: lowering the frequency slows detection and does not change what the probe covers; it leaves the checkout path unmeasured."
    ],
    "explanation": "The blackbox exporter probes endpoints over HTTP, HTTPS, DNS, TCP, ICMP and gRPC, and returns metrics for each probe. A probe is a single check against a chosen target and module, and probe_success reports whether that check succeeded. So probe_success equal to 1 establishes exactly one thing: the module's check passed for that target at that time. It does not show that the payment call works, because the probe does not make it. The health endpoint may return 200 from a process that is fine while a downstream call fails for some users. Debug output and timing metrics show how much of the probe timeout was used and help diagnose the probe, but they describe only that probe's path. The fix is to add probes that follow the user journey, such as a scripted checkout test or a probe of the checkout path, with the body check where it is meaningful. Then compare probe results with the user-side error data, so that a green probe next to a failing user rate is treated as a coverage gap. Keep the existing probe, because it still shows the homepage responds. Assumption: the module is http_2xx with the default settings of the installed exporter version.",
    "commands": [
      "curl -s 'http://blackbox-exporter:9115/probe?target=https://shop.example/healthz&module=http_2xx' | grep -E '^probe_(success|duration_seconds)'",
      "curl -s 'http://blackbox-exporter:9115/probe?target=https://shop.example/checkout/test&module=http_2xx&debug=true' | tail -20",
      "kubectl -n monitoring get pods -l app=blackbox-exporter -o wide"
    ],
    "tags": [
      "blackbox",
      "probes",
      "user-journey",
      "coverage"
    ],
    "sources": [
      {
        "title": "GitHub - prometheus/blackbox_exporter: Blackbox prober exporter \u00b7 GitHub",
        "url": "https://github.com/prometheus/blackbox_exporter"
      }
    ],
    "flow": {
      "title": "Probe up, checkout down: cover the user path",
      "steps": [
        {
          "t": "probe_success is 1 for 3 weeks",
          "d": "The homepage and health endpoint respond while checkout fails for 4 percent.",
          "k": "check"
        },
        {
          "t": "Blame the exporter",
          "d": "The exporter reports its probes correctly; the probe simply does not cover checkout.",
          "k": "bad"
        },
        {
          "t": "Probe the health endpoint",
          "d": "Run the http_2xx module and read probe_success and duration output.",
          "k": "cmd"
        },
        {
          "t": "Add user-journey probes",
          "d": "Cover the checkout path and compare with user-side error data.",
          "k": "check"
        },
        {
          "t": "Checkout covered by a probe",
          "d": "The probe fails when the payment path fails, matching what users see.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "O30",
    "cat": "observability",
    "difficulty": "expert",
    "company": "Walmart-style",
    "title": "Error counter increase() returns 12.6 for integer increments",
    "scenario": "An engineer plots increase(http_errors_total[1h]) for an order service and reads 12.6 errors in the last hour. The counter increments only by whole numbers. Halfway through the hour a process inside the same pod restarted, which reset its counter to zero, while the scrape series labels stayed the same. Another panel uses rate(http_errors_total[5m]) and shows no negative values. The engineer is unsure whether the decimal means samples were lost.",
    "question": "What is the correct explanation?",
    "options": [
      "The counter was corrupted by the restart, so the fractional value shows lost samples; delete the series and let the counter rebuild over a full hour before trusting any panel.",
      "rate() cannot handle restarts, so a reset makes it return a negative value that the dashboard should clamp to zero with max(); increase() inherits the same flaw.",
      "irate() is the right function for this counter over one hour, because it uses the last two points and gives the exact integer count of increments within the window.",
      "increase() corrects for counter resets and extrapolates its result to the full range, so a non-integer like 12.6 is expected and does not mean samples were lost; rate() also corrects for resets and reports a per-second value."
    ],
    "answer": 3,
    "why": [
      "Wrong: a reset is a normal counter event that Prometheus adjusts for, and deleting the series would discard the history the team needs.",
      "Wrong: rate() adjusts for breaks in monotonicity such as resets, so it does not return negative values; the clamp is a workaround for a problem that is not there.",
      "Wrong: irate() uses only the last two points, so it does not count increments over the whole hour and cannot give the window total.",
      "Correct: the reset adjustment and the extrapolation to the full window together explain a non-integer result; the value is an estimate of the window increase, not a count."
    ],
    "explanation": "Prometheus counters only go up, but they reset to zero when the process that exposes them restarts. rate() computes the per-second rate from the range vector and adjusts for breaks in monotonicity such as counter resets, so a restart in the window does not produce a negative value. increase() also adjusts for resets, but its result is extrapolated to cover the full range window. Extrapolation is why the answer can be non-integer even though the counter only increments by whole numbers: the value is an estimate of the increase across the window, not a count of events. The example here is a process restart inside the same pod, so the scrape series keeps its labels and the reset is handled as a counter reset. A new pod would create a new series, which is a different case. delta() works the same way on gauges, and irate() uses only the last two points, so it suits spiky graphs rather than window totals. A fractional increase alone is not evidence of loss. To test for loss, query the raw counter over the same hour and compare the samples on either side of the restart with the increments you expect. Assumption: the series is scraped directly from the pod, so the reset is visible in its samples.",
    "commands": [
      "curl -s -G localhost:9090/api/v1/query --data-urlencode 'query=increase(http_errors_total[1h])'",
      "curl -s -G localhost:9090/api/v1/query --data-urlencode 'query=rate(http_errors_total[5m])'",
      "kubectl get pods -n orders -o wide"
    ],
    "tags": [
      "counters",
      "rate",
      "increase",
      "reset"
    ],
    "sources": [
      {
        "title": "Query functions | Prometheus",
        "url": "https://prometheus.io/docs/prometheus/latest/querying/functions/"
      }
    ],
    "flow": {
      "title": "Decimal error count: reset plus extrapolation",
      "steps": [
        {
          "t": "increase() reads 12.6",
          "d": "An integer counter shows a fractional result across a window with a restart.",
          "k": "check"
        },
        {
          "t": "Delete the series as corrupted",
          "d": "A reset is normal; deleting the series discards the history.",
          "k": "bad"
        },
        {
          "t": "Query raw counter over the hour",
          "d": "Compare samples on either side of the restart in the range query.",
          "k": "cmd"
        },
        {
          "t": "Reset adjusted, window extrapolated",
          "d": "increase() corrects the reset and scales to the full window.",
          "k": "check"
        },
        {
          "t": "Decimal explained; loss not established",
          "d": "The non-integer is an estimate; loss needs evidence from raw samples, not the decimal alone.",
          "k": "ok"
        }
      ]
    }
  }
]);