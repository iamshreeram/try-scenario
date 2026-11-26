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
  }
]);
