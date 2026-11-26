(window.SRE_Q = window.SRE_Q || []).push(...[
  {
    "id": "L01",
    "cat": "linux",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Disk full but du cannot find the space",
    "scenario": "Your payments-api host pages at 02:10 with a disk-full alert. df -h / reports Size 50G, Used 50G, Avail 0, Use% 100%. Running du -xsh /var/log /var/lib/app gives about 12G in total, so roughly 38G is unaccounted for. The log rotation script removed app.log with rm while the service kept writing to it, and the service was never restarted.",
    "question": "Which explanation best accounts for the 38G that df reports as used but du cannot see, and what is the correct way to reclaim it?",
    "options": [
      "Filesystem corruption left orphaned blocks, so running fsck on the root volume is the only way to reclaim the 38G that du cannot see.",
      "The 5 percent of blocks reserved for root are being consumed by the application, so raising the reserve with tune2fs -m 10 on the root volume is the correct fix for the full disk.",
      "A log file was unlinked while a process still held it open, so its blocks stay allocated until the descriptor closes or the file is truncated through /proc/PID/fd/N, and df drops as soon as the truncate runs.",
      "A separate filesystem is mounted over a subdirectory, so writes land in a hidden directory that du never counts, and unmounting that mount is the correct fix."
    ],
    "answer": 2,
    "why": [
      "Wrong: fsck repairs structural damage. Nothing in the scenario points to corruption, and an unlinked but open file is a normal state, not a filesystem error.",
      "Wrong: reserved blocks are a fixed slice kept for root. Raising the reserve would not explain a 38G gap between df and du, and it hides the real consumer.",
      "Correct: lsof +L1 lists files with a link count of zero that are still held open. Their blocks are freed only when the last descriptor closes, or when the file is truncated through /proc/PID/fd/N, which irreversibly discards the contents and should follow a reopen attempt and a check of the owner and O_APPEND flag.",
      "Wrong: a file hidden under a mount point can cause a df and du mismatch, but findmnt would reveal a shadowing mount. The rotation pattern in this incident points to a deleted open file."
    ],
    "explanation": "Linux frees a file's data blocks only when its last hard link is removed and no process holds it open. Deleting a name with rm, or rotating a log by removing it while the writer keeps its descriptor, leaves the inode and its blocks allocated. df asks the filesystem how many blocks are in use, so it still counts the space, while du walks the directory tree and only sees names that still exist. That gap is the signature of a deleted but open file.\n\nTo confirm, run lsof +L1 on the host. It lists open files whose link count is zero, and the SIZE column for app.log should be around 38G. You can also run ls -l /proc/PID/fd and grep for deleted. Use du -xsh on the same mount point, because -x keeps du on one filesystem and avoids mixing in a different mount.\n\nTo fix it, prefer the application's documented reopen mechanism. If the service reopens its log file on SIGHUP or through a reload command, send that signal so it closes and reopens app.log, which frees the blocks without touching the data. If no reopen mechanism exists, restart the owning service so it closes the descriptor. Truncating through the descriptor with : > /proc/PID/fd/N is a last resort: it irreversibly discards the log contents, so get approval to discard them first, and confirm that the PID owns fd N and that the writer opens the file with O_APPEND, because a non-append writer keeps its old offset and can leave a sparse hole. Afterwards, df and du should agree again.\n\nTo prevent recurrence, use copytruncate in logrotate or have the application reopen its log file on SIGHUP, rather than deleting a file that is still being written. Add an alert for deleted-but-open files and for df usage that disagrees with du on the same mount.",
    "commands": [
      "df -h /",
      "du -xsh /var/log /var/lib/app",
      "sudo lsof +L1 | grep -i deleted",
      "ls -l /proc/PID/fd | grep deleted",
      "stat -L /proc/PID/fd/4",
      "cat /proc/PID/fdinfo/4"
    ],
    "tags": [
      "linux",
      "disk",
      "lsof",
      "deleted-file",
      "storage"
    ],
    "flow": {
      "title": "Deleted-but-open log keeps blocks allocated",
      "steps": [
        {
          "t": "df -h shows / at 100 percent",
          "d": "The root filesystem reports zero available space on a 50G volume.",
          "k": "check"
        },
        {
          "t": "du -xsh totals only about 12G",
          "d": "A directory walk accounts only for files that still have a name.",
          "k": "cmd"
        },
        {
          "t": "sudo lsof +L1 lists app.log",
          "d": "lsof reports a file with link count 0 still held open by PID 4121.",
          "k": "cmd"
        },
        {
          "t": "logrotate removed app.log, writer kept fd",
          "d": "The unlinked file keeps its blocks allocated until the last descriptor closes.",
          "k": "bad"
        },
        {
          "t": "Reopen via SIGHUP, or restart the owner",
          "d": "Use the documented reopen mechanism; verify fd 4 and O_APPEND before any truncation.",
          "k": "cmd"
        },
        {
          "t": "df drops to about 62 percent used",
          "d": "Blocks are freed, df and du agree, and the writer logs to a fresh file.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L02",
    "cat": "linux",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "No space left on device with free blocks",
    "scenario": "A mail-queue worker on a Yahoo-style fleet starts failing at 03:10 with write error: No space left on device. df -h /var/spool shows Size 200G, Used 81G, Avail 119G, Use% 41%. df -i /var/spool reports Inodes 13107200, IUsed 13107200, IFree 0, IUse% 100%. The spool stores one small file per queued message, and retention was raised from 1 day to 14 days last month.",
    "question": "What is the most likely cause of the ENOSPC errors, and what should be done to fix it?",
    "options": [
      "The filesystem ran out of inodes: df -i shows IUse% 100 percent because millions of small spool files used every inode, although block space is still free.",
      "The disk hit its user quota for the spool account, which blocks writes while df -h still reports free blocks on the filesystem, so the quota should be raised.",
      "The ext4 journal is full, so new file creation fails with ENOSPC until the journal is checkpointed and cleared by remounting the filesystem.",
      "The spool volume is failing and remapping bad sectors, so the kernel reports no space while the free block count stays inaccurate, so the disk should be replaced."
    ],
    "answer": 0,
    "why": [
      "Correct: every file consumes one inode regardless of its size, so ext4 can refuse new files with ENOSPC while blocks remain free. The fix is to remove or archive expired files and to size the inode table for the workload.",
      "Wrong: quotas produce EDQUOT, disk quota exceeded, and are tracked per user. The scenario shows a shared spool and df -i is the signal, so confusing quotas with inode exhaustion is the trap.",
      "Wrong: a full journal shows up as journal errors in the kernel log, not as IUse 100 percent in df -i. Remounting would not free any inodes.",
      "Wrong: bad sectors produce I/O errors and SMART warnings. They do not make df -i report full inodes, and treating every ENOSPC as a disk-health problem is the misconception here."
    ],
    "explanation": "Every file, directory and symlink on an ext4 filesystem consumes one inode, and the number of inodes is fixed when the filesystem is created. df -h reports block usage, while df -i reports inode usage. A filesystem can therefore be 41 percent full by bytes and still refuse new files because the inode table is exhausted. Millions of tiny files, such as a message queue with one file per message, are the classic way to hit this limit.\n\nTo confirm, compare df -h and df -i on the same mount. Then find the directory that holds most of the entries with a per-directory count, for example by running find on each subdirectory and counting files. A retention change that multiplies the number of retained small files, like going from 1 to 14 days, is a strong hint.\n\nTo fix it, delete or archive expired spool files so inodes are freed, which takes effect immediately and does not require a reformat. Confirm that IFree rises and that the worker can create files again. If the workload really needs more files than the filesystem was created for, it has to be rebuilt with more inodes, for example with a lower bytes-per-inode ratio at mkfs time.\n\nTo prevent recurrence, alert on inode usage as well as block usage, add a cleanup job for expired messages, and size inode counts during capacity planning for small-file workloads.",
    "commands": [
      "df -h /var/spool",
      "df -i /var/spool",
      "for d in /var/spool/mq/*; do find $d -type f | wc -l; done | sort -n | tail -5",
      "find /var/spool/mq -xdev -type f -mtime +14 | head -20"
    ],
    "tags": [
      "linux",
      "inodes",
      "filesystem",
      "enospc",
      "capacity"
    ],
    "flow": {
      "title": "ENOSPC with free blocks: inode exhaustion",
      "steps": [
        {
          "t": "Writes fail: No space left on device",
          "d": "The mail worker logs ENOSPC while df -h still shows 41 percent used.",
          "k": "check"
        },
        {
          "t": "df -i shows IUse 100 percent",
          "d": "The inode table is full, which is independent of block usage.",
          "k": "cmd"
        },
        {
          "t": "Count files per spool subdirectory",
          "d": "A per-directory count reveals a bucket holding millions of tiny message files.",
          "k": "cmd"
        },
        {
          "t": "Retention raised from 1 to 14 days",
          "d": "Small-file accumulation exhausted the inode count after the retention change.",
          "k": "bad"
        },
        {
          "t": "Delete or archive expired spool files",
          "d": "Removing expired files frees inodes immediately, with no reformat needed.",
          "k": "cmd"
        },
        {
          "t": "IFree recovers, writes succeed",
          "d": "New message files are created again and cleanup runs on a schedule.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L03",
    "cat": "linux",
    "difficulty": "expert",
    "company": "General",
    "title": "Load 38 on an idle 8-core host",
    "scenario": "After an NFS server reboot, batch workers on an 8-core host stop responding. uptime shows load average 38.21 38.04 36.90, yet top reports 95 percent idle CPU. vmstat 1 5 shows the b column at about 22 while r stays at 0 or 1. ps shows roughly 30 processes in state D with WCHAN nfs_wait_on_request.",
    "question": "What explains a load average of 38 on an 8-core host whose CPUs are 95 percent idle?",
    "options": [
      "The host is CPU saturated by the batch workers, so the fix is adding cores or lowering worker concurrency to bring the load average under the core count.",
      "A memory leak in the workers is forcing heavy page reclaim, which inflates the load average through kswapd activity even though the CPUs look idle.",
      "The load average is stale because it is a 15-minute average, so the 95 percent idle CPU proves the spike is a historical artifact that no longer matters.",
      "Load average includes tasks in uninterruptible sleep (state D), so processes blocked on the hung NFS mount raise the load with almost no CPU use."
    ],
    "answer": 3,
    "why": [
      "Wrong: CPU-bound workers would show high user time and a large run queue in r. Here r is near zero and the CPUs are idle, so adding cores would not change the symptom.",
      "Wrong: reclaim pressure appears in the si and so columns and in PSI memory stalls, not as a blocked b column with idle CPU. Blaming memory for any load spike is the misconception.",
      "Wrong: the 1, 5 and 15 minute averages all stay high, and a 15-minute average would not explain a live hang. Idle CPU does not make a load spike unimportant.",
      "Correct: Linux counts D-state tasks in the load average. Confirm with ps state D, the vmstat b column and the NFS wait stacks, because the blocked tasks use no CPU."
    ],
    "explanation": "The Linux load average is the number of tasks that are runnable or in uninterruptible sleep, averaged over one, five and fifteen minutes. Uninterruptible sleep, state D, is used while a task waits for I/O that cannot be interrupted, such as a read from an NFS server that has disappeared. Those tasks consume no CPU but still count toward the load. A high load average with idle CPUs therefore means many tasks are blocked on something outside the CPU.\n\nTo confirm, run vmstat 1 5 and look at the b column, which counts blocked tasks, while r and the CPU idle figure stay low. List the tasks with ps -eo stat,pid,wchan:30,cmd and filter for state D. Their WCHAN values point at the wait location, here an NFS request wait. Check the mount with nfsstat -m and confirm that the server is unreachable.\n\nTo fix it, restore the NFS server or the network path. Tasks blocked on a hard NFS mount stay in D state until the server answers, so killing them usually does not work. Once the I/O completes, they leave D state and the load average falls.\n\nTo prevent recurrence, review mount options deliberately and decide between hard and soft mounts with suitable timeouts for each workload. Alert on the count of D-state tasks, not only on load average, so a storage stall is recognised for what it is.",
    "commands": [
      "uptime",
      "vmstat 1 5",
      "ps -eo stat,pid,wchan:30,cmd | awk '$1 ~ /^D/'",
      "cat /proc/PID/stack",
      "nfsstat -m"
    ],
    "tags": [
      "linux",
      "load-average",
      "nfs",
      "d-state",
      "io"
    ],
    "flow": {
      "title": "Load 38 on idle CPU: D-state tasks",
      "steps": [
        {
          "t": "Load average 38 on an 8-core host",
          "d": "Load is far above the core count while top reports 95 percent idle CPU.",
          "k": "check"
        },
        {
          "t": "vmstat 1 5 shows b column near 22",
          "d": "Blocked tasks are counted separately while the run queue r stays near zero.",
          "k": "cmd"
        },
        {
          "t": "ps lists about 30 tasks in state D",
          "d": "Processes sleep uninterruptibly with WCHAN showing an NFS request wait.",
          "k": "cmd"
        },
        {
          "t": "NFS server down, hard mount hung",
          "d": "Workers block on I/O to the unreachable NFS server and cannot be interrupted.",
          "k": "bad"
        },
        {
          "t": "nfsstat -m and check server path",
          "d": "Confirm the mount options and that the server path is down.",
          "k": "cmd"
        },
        {
          "t": "NFS restored, D-state tasks clear",
          "d": "Blocked I/O completes, tasks leave D state and the load average falls.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L04",
    "cat": "linux",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Java killed by global OOM with free-looking heap",
    "scenario": "A Java order-matching service on a dedicated 32G host with no swap is killed roughly every 40 minutes, and systemd records exit status 137. dmesg -T shows a line reading constraint=CONSTRAINT_NONE followed by Out of memory: Killed process 4121 (java) total-vm:36104232kB, anon-rss:28517740kB. The JVM is started with -Xmx24g, yet the process RSS climbs steadily from 6G after startup.",
    "question": "What does this kill tell you, and what is the correct way to address it?",
    "options": [
      "The Java process crashed by itself on an unhandled native error, and the kernel only logged the kill afterwards, so the fix is to add a crash handler to the service.",
      "The kernel could not reclaim enough memory for an allocation, so the global OOM killer ran; measure heap versus non-heap growth before deciding what to bound.",
      "systemd sent SIGTERM because of a MemoryMax limit, so the fix is to raise MemoryMax in the unit file, which removes the kill entirely.",
      "Overcommit settings are too strict for the JVM, so setting vm.overcommit_memory to 1 lets the heap reserve memory and stops the kill."
    ],
    "answer": 1,
    "why": [
      "Wrong: exit status 137 is 128 plus SIGKILL, and the kernel log records the kill, so the process did not crash on its own. Assuming any sudden exit is an application crash is the misconception.",
      "Correct: constraint=CONSTRAINT_NONE marks a global OOM, which fires when the kernel cannot reclaim enough memory for an allocation. RSS above -Xmx only shows that memory exists outside the heap, so measure heap versus non-heap growth before attributing it.",
      "Wrong: a cgroup limit would log constraint=CONSTRAINT_MEMCG and a memory cgroup out-of-memory message, not CONSTRAINT_NONE. Raising the limit would only postpone the same growth.",
      "Wrong: overcommit only changes whether allocations are accepted. The kill happens because real pages were touched, and forcing overcommit hides the symptom while risking worse failures."
    ],
    "explanation": "When the kernel cannot reclaim enough memory to satisfy an allocation, the OOM killer selects a victim, primarily by its oom_score, which reflects memory use adjusted by oom_score_adj. The kernel log line tells you the domain. A constraint of CONSTRAINT_NONE means a global OOM across the host, while a memory cgroup OOM reports CONSTRAINT_MEMCG. Here the host had 32G with no swap and the java process held 28G of anonymous RSS, which left the kernel little to reclaim for the next allocation.\n\nTo confirm, run dmesg -T | grep -i 'killed process' and read the constraint field. Then compare the process RSS with the heap. RSS above -Xmx only shows that memory exists outside the heap; it does not by itself prove native growth, because a JVM has stable native overhead from threads, metaspace and the code cache. Remember that an explicit -Xmx overrides -XX:MaxRAMPercentage. Start the JVM with -XX:NativeMemoryTracking=summary, then compare jcmd PID VM.native_memory summary at two points in time, together with pmap -x PID or /proc/PID/smaps_rollup, to see whether the heap or a non-heap category is growing.\n\nTo fix it, attribute the growth before changing anything. If the heap itself is growing, check for a leak or an unbounded cache. If a non-heap category is growing, bound that category, for example with direct buffer limits, fewer threads or a smaller code cache. Then reduce the fixed -Xmx so that heap plus measured native memory fits comfortably in the host or container budget, or remove -Xmx and size the heap as a percentage of available memory. Do not simply disable the OOM killer.\n\nTo prevent recurrence, budget memory per service including native overhead, alert on RSS against the limit, and run native memory tracking in staging under load so growth shows up before production.",
    "commands": [
      "dmesg -T | grep -i 'killed process'",
      "journalctl -k -b | grep -i oom",
      "ps -o pid,rss,cmd -p 4121",
      "cat /proc/4121/oom_score",
      "jcmd 4121 VM.native_memory summary"
    ],
    "tags": [
      "linux",
      "oom",
      "memory",
      "java",
      "jvm"
    ],
    "flow": {
      "title": "Global OOM kill of the JVM",
      "steps": [
        {
          "t": "Service exits 137 every 40 minutes",
          "d": "systemd records a SIGKILL exit, which came from outside the process.",
          "k": "check"
        },
        {
          "t": "dmesg -T shows Killed process 4121",
          "d": "The kernel OOM killer selected the java process as its victim.",
          "k": "cmd"
        },
        {
          "t": "constraint=CONSTRAINT_NONE: global OOM",
          "d": "No cgroup limit was involved; the kernel could not reclaim enough memory for an allocation.",
          "k": "check"
        },
        {
          "t": "Anon RSS 28G on 32G host, no swap",
          "d": "RSS above the -Xmx cap shows memory outside the heap exists, leaving the kernel little to reclaim.",
          "k": "bad"
        },
        {
          "t": "jcmd 4121 VM.native_memory summary",
          "d": "Compare heap and non-heap categories across two snapshots; NMT must be enabled at startup.",
          "k": "cmd"
        },
        {
          "t": "Growing category bounded, RSS in budget",
          "d": "After attribution the growing category is bounded and RSS stays under the host limit.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L05",
    "cat": "linux",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "One core pinned at 100 percent",
    "scenario": "A Java ad-serving frontend on a 16-core box runs at about 40 percent overall CPU, but one core is pinned and p99 latency doubled after a deploy. top in summary view shows the java process at 100 percent, which does not say which thread is responsible. top -H -p 4121 puts TID 4138 at the top with 99.7 percent CPU while the other worker threads sit idle.",
    "question": "What is the fastest reliable way to find the code responsible for the pinned thread in production?",
    "options": [
      "Run strace -c against the whole process for a minute, because the syscall histogram will show which thread is spinning on the hot core.",
      "Find the hot TID with top -H -p, convert it to hex and match the jstack nid, or sample it with perf record -t.",
      "Restart the service so the scheduler redistributes the threads, then compare CPU again, since a single pinned core is almost always a scheduler artifact.",
      "Send kill -3 once and read the full thread dump, because the hot thread is always listed first in the dump output."
    ],
    "answer": 1,
    "why": [
      "Wrong: strace -c counts syscalls for every thread and slows the service. It does not show which user code path is burning CPU in a spin loop.",
      "Correct: top -H reports CPU per thread ID, the jstack nid field is the hexadecimal form of the thread's TID, and perf can sample the stacks of one thread.",
      "Wrong: a restart hides the evidence, and a spinning thread stays hot after the restart. Treating single-core saturation as a scheduling artifact is the misconception.",
      "Wrong: a thread dump lists stacks for all threads but not their CPU usage. Dump order is not CPU order, so ranking by position is the misconception."
    ],
    "explanation": "Linux schedules threads, and each thread has its own kernel task ID, TID. Process-level CPU in top hides which thread is busy. top -H -p PID breaks the CPU usage down per thread, so you can find the one TID that is saturated. In a JVM, jstack prints each thread's native ID as nid in hexadecimal, so the TID must be converted with printf before you can match it to a stack.\n\nTo confirm, run top -H -p 4121 and note the hot TID. Convert it with printf '%x\\n' 4138, which gives 102a. Then run jstack 4121 and look for nid=0x102a, which should be in RUNNABLE state with a stack in a hot code path. For native code, perf record -g -t 4138 -- sleep 15 followed by perf report samples where that single thread spends its time.\n\nTo fix it, change the code that the stack points to. In this case a regular expression was being compiled inside the per-request path after a deploy. Move the compilation to a cached or static location and redeploy. Verify that the thread's CPU drops and that p99 latency returns to its baseline.\n\nTo prevent recurrence, keep per-thread profiling tools and runbooks ready for production, and add a canary check for regressions in CPU usage per request, not only in overall throughput.",
    "commands": [
      "top -H -p 4121",
      "printf '%x\\n' 4138",
      "jstack 4121 | grep -A 15 'nid=0x102a'",
      "perf record -g -t 4138 -- sleep 15",
      "perf report --stdio"
    ],
    "tags": [
      "linux",
      "threads",
      "cpu",
      "jstack",
      "profiling"
    ],
    "flow": {
      "title": "One core pinned: find the hot thread",
      "steps": [
        {
          "t": "p99 doubled, one core at 100 percent",
          "d": "Overall CPU is 40 percent, so a single thread is saturating its core.",
          "k": "check"
        },
        {
          "t": "top -H -p 4121 lists TID 4138",
          "d": "The per-thread view attributes the CPU to one thread ID.",
          "k": "cmd"
        },
        {
          "t": "printf gives 4138 as hex 0x102a",
          "d": "jstack reports native thread IDs in hexadecimal.",
          "k": "cmd"
        },
        {
          "t": "jstack shows nid=0x102a RUNNABLE",
          "d": "The thread stack points at the ad-scoring code path.",
          "k": "cmd"
        },
        {
          "t": "Pattern compiled per request in loop",
          "d": "A deploy moved the regex compilation into the per-request path.",
          "k": "bad"
        },
        {
          "t": "Pattern cached, latency returns to baseline",
          "d": "Compiling once restores the per-request cost and p99 drops back.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L06",
    "cat": "linux",
    "difficulty": "hard",
    "company": "General",
    "title": "Too many open files after a ulimit fix",
    "scenario": "After a rollout, the ingest service logs Too many open files within minutes and then stops accepting connections. The on-call engineer SSHs in, runs ulimit -n 1048576 in that shell and restarts the unit with systemctl restart ingest, but the error continues. cat /proc/PID/limits still shows Max open files 1024 4096 files, and ls /proc/PID/fd | wc -l reports 1024.",
    "question": "Why did the ulimit change not affect the running service, and how should the limit be raised?",
    "options": [
      "Add the nofile entries to /etc/security/limits.conf, because that file sets the open file limit for every service, including those started by systemd.",
      "Raise fs.file-max with sysctl, because that value is the per-process descriptor cap that the kernel applies when a service starts.",
      "The restart inherited the shell's ulimit, so the fix is to run systemctl restart from a session where ulimit -n has already been raised.",
      "Set LimitNOFILE= in the unit with a systemctl edit drop-in, then run daemon-reload and restart, since the service limit comes from its unit, and confirm with grep 'open files' /proc/PID/limits."
    ],
    "answer": 3,
    "why": [
      "Wrong: limits.conf is applied through PAM login sessions, so services started by the systemd manager do not read it. The misconception is that it governs all services.",
      "Wrong: fs.file-max is the system-wide cap on open files across all processes. It is not a per-process limit and raising it would not change this unit's 1024 soft limit.",
      "Wrong: systemd starts services from the manager, not from the caller's shell, so the ulimit set in an SSH session never reaches the unit's process.",
      "Correct: systemd applies rlimits from LimitNOFILE in the unit, or from DefaultLimitNOFILE in the manager configuration. Verify the result with /proc/PID/limits after the restart."
    ],
    "explanation": "A shell's ulimit is a per-process resource limit inherited by that shell and its children. A daemon started by systemd does not inherit from an SSH session. Instead, the systemd manager sets resource limits for each unit from its LimitNOFILE setting, or from DefaultLimitNOFILE in the manager configuration if the unit does not set one. That is why changing the limit in the admin's session had no effect on the running service.\n\nTo confirm, run systemctl show ingest -p LimitNOFILE and grep 'open files' /proc/PID/limits. Both show the effective limit of the running process. Count the descriptors in use with ls /proc/PID/fd | wc -l to see how close the process is to the cap.\n\nTo fix it, create a drop-in with sudo systemctl edit ingest and add a [Service] section setting LimitNOFILE=1048576. Then run sudo systemctl daemon-reload and restart the unit. Check /proc/PID/limits again. The value should now match the drop-in, and the descriptor count should stay well below it under normal load.\n\nTo prevent recurrence, keep the limit in version-controlled unit configuration rather than in an interactive shell. Alert on descriptor usage as a fraction of the limit, and include the limit check in the rollout runbook.",
    "commands": [
      "systemctl show ingest -p LimitNOFILE",
      "grep 'open files' /proc/PID/limits",
      "ls /proc/PID/fd | wc -l",
      "sudo systemctl edit ingest",
      "sudo systemctl daemon-reload"
    ],
    "tags": [
      "linux",
      "systemd",
      "file-descriptors",
      "ulimit",
      "limits"
    ],
    "flow": {
      "title": "ulimit in shell does not reach systemd",
      "steps": [
        {
          "t": "Too many open files after minutes",
          "d": "The service stops accepting connections once its descriptors run out.",
          "k": "check"
        },
        {
          "t": "ulimit -n 1048576 in SSH shell",
          "d": "This raises the limit only for that interactive shell and its children.",
          "k": "cmd"
        },
        {
          "t": "systemctl restart ingest",
          "d": "systemd starts the unit from the manager, not from the SSH shell.",
          "k": "cmd"
        },
        {
          "t": "Unit LimitNOFILE still 1024",
          "d": "The new process in /proc/PID/limits still shows a soft limit of 1024.",
          "k": "bad"
        },
        {
          "t": "systemctl edit ingest, daemon-reload",
          "d": "A drop-in sets LimitNOFILE in the unit and reloads the manager.",
          "k": "cmd"
        },
        {
          "t": "Restart: open files limit 1048576",
          "d": "The process limit matches the unit and descriptor use stays under the cap.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L07",
    "cat": "linux",
    "difficulty": "hard",
    "company": "General",
    "title": "Low free memory is not a problem",
    "scenario": "A Postgres replica shows this in free -m: total 31972, used 15802, free 183, buff/cache 15987, available 14981, swap total 0. A junior engineer proposes restarting the database to free memory before the morning batch. vmstat 5 3 shows si and so at 0, and cat /proc/pressure/memory reports some avg10=0.00 and full avg10=0.00.",
    "question": "What is the correct interpretation of this memory state, and what action is appropriate?",
    "options": [
      "Nothing is wrong: MemAvailable of about 14 GB is reclaimable page cache, and zero si/so and zero PSI stalls in vmstat confirm there is no shortage.",
      "The 183 MB free value shows a memory leak in the replica, so the fix is to restart the database and watch free until it grows back above 4 GB.",
      "The buff/cache has to be dropped with echo 3 into drop_caches to recover the memory, because the page cache is hoarding RAM that the database needs.",
      "The host has no swap configured, which means the kernel will kill the database under pressure, so the only safe fix is to create a swap file now."
    ],
    "answer": 0,
    "why": [
      "Correct: the available column estimates memory usable without swapping, and buff/cache is reclaimable. si, so and PSI confirm there is no pressure, so no action is needed.",
      "Wrong: low free memory is normal on Linux because idle RAM is used for cache. Reading free as real headroom is the misconception.",
      "Wrong: drop_caches forces re-reads from disk and can hurt latency. The kernel already reclaims cache when memory is actually needed.",
      "Wrong: swap is a safety valve, not a requirement. With no pressure in the data, creating swap now would not change the cache behaviour, and the misconception is that every host needs swap."
    ],
    "explanation": "Linux uses spare RAM as page cache to speed up file access, so free memory stays low on a healthy host. The MemAvailable value, shown as available by free, estimates how much memory can be given to new work without swapping, and it includes reclaimable cache. Judging memory by the free column therefore produces false alarms. The reliable signals are available memory, swap activity, and pressure stall information.\n\nTo confirm, run free -m and read the available column rather than free. Check vmstat 5 3 and look at the si and so columns, which show swapping in and out. Read /proc/pressure/memory, which reports the share of time tasks stalled waiting for memory. Zero values across all three mean the system is not short of memory.\n\nTo fix it, there is nothing to fix here. Restarting the database would discard its warm buffers and cause a latency spike, and dropping caches would force unnecessary disk reads. Let the batch run as scheduled and keep monitoring the signals above.\n\nTo prevent a false alarm, build dashboards and alerts on available memory, swap activity and PSI stalls, not on free memory, so on-call engineers are not misled by normal cache use.",
    "commands": [
      "free -m",
      "grep -E 'MemTotal|MemAvailable' /proc/meminfo",
      "vmstat 5 3",
      "cat /proc/pressure/memory"
    ],
    "tags": [
      "linux",
      "memory",
      "page-cache",
      "psi",
      "postgres"
    ],
    "flow": {
      "title": "free shows low RAM: read available instead",
      "steps": [
        {
          "t": "free -m shows 183 MB free",
          "d": "Free memory looks alarming at first glance.",
          "k": "check"
        },
        {
          "t": "available 14981 MB, cache 15987 MB",
          "d": "Most of the memory that looks used is reclaimable page cache.",
          "k": "check"
        },
        {
          "t": "vmstat 5 3 shows si and so at 0",
          "d": "No swapping means there is no memory pressure at the moment.",
          "k": "cmd"
        },
        {
          "t": "cat /proc/pressure/memory is zero",
          "d": "PSI confirms that tasks are not stalling while waiting for memory.",
          "k": "cmd"
        },
        {
          "t": "Misread: restart DB to free memory",
          "d": "A restart would drop the warm cache and cause a latency spike for no benefit.",
          "k": "bad"
        },
        {
          "t": "No action: headroom confirmed",
          "d": "The batch runs normally and the dashboards track available memory.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L08",
    "cat": "linux",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Thousands of zombies under one supervisor",
    "scenario": "A Python supervisor that launches image-resize workers has been running for 41 days on a fleet host. ps -eo pid,ppid,stat,cmd shows about 3,000 entries with STAT Z and PPID 18822, which is the supervisor. kill -9 on several of the zombie PIDs returns success, but they stay in the process list. The supervisor calls subprocess.Popen for each job and never calls wait or poll on children that have exited.",
    "question": "What is a zombie process, and how should this backlog be cleared?",
    "options": [
      "Each zombie holds several megabytes of memory until it is freed, so the fleet must be rebooted to release the RAM that the zombies consume.",
      "Use kill -9 on each zombie PID, because the SIGKILL forces the kernel to release the process table entry even though the parent never reaps the child.",
      "Zombies are exited children whose parent never collected their exit status, so only the parent can reap them: fix or restart the parent.",
      "Send SIGCHLD to the zombies, which makes them exit and be cleaned up by the kernel, so the supervisor needs no code change at all."
    ],
    "answer": 2,
    "why": [
      "Wrong: a zombie keeps only its process table entry and exit status, not its memory. Rebooting is unnecessary, and believing zombies leak memory is the misconception.",
      "Wrong: a zombie has already exited, so signals have no effect on it. Believing kill -9 works on any process is the misconception.",
      "Correct: a zombie waits for its parent to call wait. The fix is to reap children in the supervisor, or restart it so that init adopts and reaps the orphans.",
      "Wrong: SIGCHLD is only a notification to the parent. It does not remove zombies by itself, and the parent still has to collect the exit status."
    ],
    "explanation": "When a process exits, the kernel keeps a small record of it in the process table, including its exit status, until the parent calls wait or waitpid. A process in that state is a zombie, shown as STAT Z. It uses no CPU and almost no memory, but each zombie consumes a process table slot, and thousands of them can exhaust the PID space. Because the zombie is already dead, no signal can remove it. Only the parent can collect it, and if the parent dies, init or a designated subreaper adopts the orphan and reaps it.\n\nTo confirm, list zombies with ps -eo pid,ppid,stat,cmd and filter for STAT Z, then check that every zombie shares the same parent. Look at the supervisor's code path around process creation and confirm that exited children are never collected. A process that calls Popen but never calls wait, poll or communicate is the usual cause.\n\nTo fix the backlog, change the supervisor so it reaps children, for example by calling waitpid with WNOHANG in its loop or by using the library's wait and poll calls. Then restart the supervisor, which lets init reap the existing zombies because their parent exits. Confirm that the zombie count returns to zero.\n\nTo prevent recurrence, add a test that counts zombies over a long run, and alert on the count of defunct processes per host. In containers, make sure PID 1 reaps children, for example with tini or docker run --init.",
    "commands": [
      "ps -eo pid,ppid,stat,cmd | awk '$3 ~ /Z/' | head",
      "ps -o pid,ppid,cmd -p 18822",
      "ps -eo stat | grep -c Z",
      "sudo systemctl restart resize-supervisor"
    ],
    "tags": [
      "linux",
      "zombie-process",
      "process-table",
      "wait",
      "supervisor"
    ],
    "flow": {
      "title": "Zombie buildup from missing wait()",
      "steps": [
        {
          "t": "3,000 defunct processes listed",
          "d": "ps shows STAT Z entries that all have the same parent.",
          "k": "check"
        },
        {
          "t": "ps -o pid,ppid,cmd -p 18822",
          "d": "All the zombies share the supervisor as their parent process.",
          "k": "cmd"
        },
        {
          "t": "kill -9 on a zombie has no effect",
          "d": "A zombie is already dead, so signals do nothing to it.",
          "k": "cmd"
        },
        {
          "t": "Supervisor never calls wait or poll",
          "d": "Exited children stay in the process table until the parent reaps them.",
          "k": "bad"
        },
        {
          "t": "Add reaping loop, restart supervisor",
          "d": "Collect the exit status of every child, then restart to clear the backlog.",
          "k": "cmd"
        },
        {
          "t": "Zombie count returns to zero",
          "d": "Children are reaped as they exit and the process table stays small.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L09",
    "cat": "linux",
    "difficulty": "expert",
    "company": "General",
    "title": "Service stuck in start-limit-hit",
    "scenario": "The telemetry-agent unit restarts every 2 seconds after a bad config push. The journal shows status=1/FAILURE five times, then Start request repeated too quickly, then Failed with result start-limit-hit. systemctl status reports the unit as failed, and the unit has Restart=always and RestartSec=2 configured. Since then, systemd refuses every start request, so the agent has stayed down for 20 minutes.",
    "question": "Why does systemd refuse to start the unit now, and what is the correct recovery?",
    "options": [
      "This is a systemd defect, so the host must be rebooted to clear the internal counter that blocks new starts for the unit.",
      "Set StartLimitIntervalSec=0 permanently in the unit, because the rate limit is itself the fault and should never block a restarting service.",
      "Fix the crash cause shown in the journal, run systemctl reset-failed to clear the start-limit state, then start the unit and confirm with systemctl status that it stays active.",
      "Increase RestartSec to one hour, which makes the restart counter reset, because the start limit is only counted within a single restart delay."
    ],
    "answer": 2,
    "why": [
      "Wrong: the start limit is a documented protection, and its state is cleared by reset-failed or by the interval expiring. No reboot is needed.",
      "Wrong: removing the limit lets a crash loop run unbounded and hides the underlying fault. Limits should be tuned deliberately, not disabled as a first response.",
      "Correct: start-limit-hit is a safety state. Find the failing config in the journal, correct it, clear the state with reset-failed, then start the unit.",
      "Wrong: the window is set by StartLimitIntervalSec and is unrelated to RestartSec. A longer delay only slows recovery, so treating RestartSec as the counting window is the misconception."
    ],
    "explanation": "systemd protects the system from crash loops. When a unit with a restart policy fails too many times within StartLimitIntervalSec, systemd counts the attempts against StartLimitBurst, and once the burst is exceeded it stops trying and marks the unit failed with the result start-limit-hit. Restart=always and RestartSec control how often attempts happen, but the rate limit is a separate mechanism that decides when to give up.\n\nTo confirm, run systemctl status telemetry-agent.service and journalctl -u telemetry-agent.service -b --no-pager | tail -40. The journal shows the real error from each failed attempt, which is the place to find the bad config line. Validate the unit file with systemd-analyze verify /etc/systemd/system/telemetry-agent.service as well.\n\nTo recover, correct the bad config and roll it back if needed. Then clear the failed state with sudo systemctl reset-failed telemetry-agent.service, which resets the start-limit counter, and start the unit with sudo systemctl start telemetry-agent.service. Confirm that it stays active rather than restarting.\n\nTo prevent recurrence, validate configuration in the deploy pipeline before rollout, use a canary for config pushes, and keep the start limit in place so a broken config fails fast and visibly.",
    "commands": [
      "systemctl status telemetry-agent.service",
      "journalctl -u telemetry-agent.service -b --no-pager | tail -40",
      "systemd-analyze verify /etc/systemd/system/telemetry-agent.service",
      "sudo systemctl reset-failed telemetry-agent.service",
      "sudo systemctl start telemetry-agent.service"
    ],
    "tags": [
      "linux",
      "systemd",
      "restart-policy",
      "start-limit",
      "journalctl"
    ],
    "flow": {
      "title": "start-limit-hit after bad config push",
      "steps": [
        {
          "t": "Unit restarts every 2 seconds",
          "d": "Restart=always keeps retrying a unit that exits immediately after starting.",
          "k": "check"
        },
        {
          "t": "journalctl -u telemetry-agent -b",
          "d": "The log shows status=1/FAILURE on each attempt with the config error.",
          "k": "cmd"
        },
        {
          "t": "Bad config: burst limit exceeded",
          "d": "Five failures within the interval exceed StartLimitBurst.",
          "k": "bad"
        },
        {
          "t": "Result start-limit-hit, unit failed",
          "d": "systemd stops retrying and keeps the unit in the failed state.",
          "k": "check"
        },
        {
          "t": "Fix config, systemctl reset-failed",
          "d": "Clearing the failed state resets the start-limit counter.",
          "k": "cmd"
        },
        {
          "t": "telemetry-agent active and stable",
          "d": "The corrected config starts and the rate limit no longer triggers.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L10",
    "cat": "linux",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Latency from a saturated NVMe queue",
    "scenario": "The orders database on a bare-metal host sees p99 write latency rise from 2 ms to 180 ms. iostat -x 1 3 shows for nvme0n1: %util 100.00, r_await 35.2, w_await 2.9, aqu-sz 40.3, and total throughput of about 20 MB/s. top shows CPU at 22 percent user and 4 percent iowait. A checkpoint job issues small 4 KB random writes.",
    "question": "What do these device metrics show, and what is the bottleneck?",
    "options": [
      "The NVMe queue is saturated, with about 40 requests waiting and 35 ms reads, so storage IO from small random writes is the bottleneck, not CPU or network.",
      "The CPU is the bottleneck: iowait is low but the checkpoint job burns its time in kernel code, so add cores or set the cpupower governor to performance to fix it.",
      "The network is throttling the replication stream, which makes writes wait for acknowledgements and shows up as high await on the local device. Raising the replication ack timeout and bonding a second NIC would fix it.",
      "A %util of 100 always means the disk has reached maximum throughput, so the fix is a faster volume with higher sequential bandwidth limits."
    ],
    "answer": 0,
    "why": [
      "Correct: a deep queue combined with high await means requests are waiting on the device. Confirm with per-process IO tools and device health, and check any cloud IOPS caps.",
      "Wrong: CPU is only 22 percent busy and iowait is low, so the CPU is not saturated. Equating kernel time with CPU bound work is the misconception.",
      "Wrong: replication waits do not produce per-device r_await or aqu-sz values. Blaming the network for local queue depth is the misconception.",
      "Wrong: %util on devices with parallel queues is not a throughput ceiling. 20 MB/s is far below bandwidth, so the limit here is IOPS and latency, not sequential throughput."
    ],
    "explanation": "Block devices accept many requests in parallel, and iostat reports the average queue size, aqu-sz, and the average time a request spends waiting, await. When the queue is deep and await is high, the device is the bottleneck. Small random writes are expensive on flash and on cloud volumes, which cap IOPS, so a workload of 18,000 small writes per second can saturate the queue while throughput looks modest. %util alone is not meaningful on NVMe, because a device with parallel queues can show near 100 percent utilisation while still having headroom.\n\nTo confirm, read iostat -x 1 3 and focus on await and aqu-sz rather than %util. Use sudo iotop -o -b -n 3 or pidstat -d 1 5 to identify the process issuing the writes. Check device health with sudo smartctl -a /dev/nvme0n1 and the queue depth with cat /sys/block/nvme0n1/queue/nr_requests. On a cloud volume, compare the observed IOPS with the provisioned limit.\n\nTo fix it, reduce the number of small synchronous writes by batching or rescheduling the checkpoint job, or throttle it so foreground traffic is protected. If the workload legitimately needs more IOPS, move it to a device or volume tier that provides them. Verify that await and aqu-sz fall and that p99 returns toward its baseline.\n\nTo prevent recurrence, alert on await and queue size per device, separate batch IO from latency-sensitive databases, and use cgroup IO controls where the platform supports them.",
    "commands": [
      "iostat -x 1 3",
      "sudo iotop -o -b -n 3",
      "pidstat -d 1 5",
      "sudo smartctl -a /dev/nvme0n1",
      "cat /sys/block/nvme0n1/queue/nr_requests"
    ],
    "tags": [
      "linux",
      "io",
      "nvme",
      "iostat",
      "latency"
    ],
    "flow": {
      "title": "NVMe queue saturation, not CPU",
      "steps": [
        {
          "t": "p99 write latency 2 ms to 180 ms",
          "d": "Database write latency jumped after the checkpoint job started.",
          "k": "check"
        },
        {
          "t": "iostat -x 1 3 for nvme0n1",
          "d": "The device shows await and queue size with throughput of only about 20 MB/s.",
          "k": "cmd"
        },
        {
          "t": "aqu-sz 40 with r_await 35 ms",
          "d": "Requests queue on the device, so storage IO is the bottleneck.",
          "k": "check"
        },
        {
          "t": "iotop -o identifies checkpoint writer",
          "d": "The checkpoint job issues tiny 4 KB random writes.",
          "k": "cmd"
        },
        {
          "t": "Small random writes saturate queue",
          "d": "The access pattern drives the device IOPS limit and the queue to its ceiling.",
          "k": "bad"
        },
        {
          "t": "Batched writes and IO cap, p99 recovers",
          "d": "Larger batches and a throttle shorten the queue and restore latency.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L11",
    "cat": "linux",
    "difficulty": "hard",
    "company": "General",
    "title": "Root cannot delete a 777 lock file",
    "scenario": "A stale lock file at /var/lib/app/lock blocks the batch scheduler from starting. As root, rm -f /var/lib/app/lock prints rm: cannot remove '/var/lib/app/lock': Operation not permitted. ls -l shows -rw-r--r-- 1 app app 0 for the file, ls -ld /var/lib/app shows drwxrwxrwt, and the filesystem is a local ext4 volume. getenforce reports Disabled.",
    "question": "Why can root not remove this file, and how should it be removed?",
    "options": [
      "SELinux is denying the unlink, so the fix is to switch to permissive mode with setenforce 0 and then delete the lock file.",
      "The sticky bit on the directory forbids root from removing files it does not own, so the fix is to chown the lock file to root first.",
      "NFS root squash maps root to nobody, so the fix is to remove the file from the NFS server as the real root user instead.",
      "The immutable attribute is set, so check lsattr and clear it with chattr -i before removing the file."
    ],
    "answer": 3,
    "why": [
      "Wrong: SELinux is disabled according to getenforce, and an SELinux denial would not be reported as a plain EPERM from the unlink. Treating SELinux as the default cause is the misconception.",
      "Wrong: root bypasses sticky-bit restrictions, so the sticky bit alone never blocks root. Believing root is subject to ownership rules is the misconception.",
      "Wrong: root squash applies only to NFS exports, and this is a local ext4 volume. Applying network rules to local files is the misconception.",
      "Correct: the immutable flag blocks unlink, rename and write even for root. lsattr shows the i flag, and chattr -i clears it, which requires the CAP_LINUX_IMMUTABLE capability that root holds."
    ],
    "explanation": "Linux file attributes set with chattr add protections on top of the normal permission model. The immutable attribute, shown as i in lsattr output, prevents a file from being modified, renamed, linked or deleted, and this applies even to root. Because the check happens in the filesystem layer, file mode 777 and root privileges do not help. The append-only attribute, shown as a, is a related protection that allows only appends.\n\nTo confirm, run ls -l /var/lib/app/lock and lsattr /var/lib/app/lock. An i in the attribute column explains the failure. Also check getenforce and the audit log to rule out a mandatory access control denial, and check the directory's sticky bit, which is not the cause for root. The presence of the flag means someone or some script set it deliberately, so find out why before clearing it.\n\nTo fix it, run sudo chattr -i /var/lib/app/lock to clear the flag, then sudo rm -f /var/lib/app/lock to remove the file. Confirm that the batch scheduler starts. Document the reason for the lock and make sure the job that created it does not leave the flag set on the next run.\n\nTo prevent recurrence, make cleanup scripts check and clear attributes they set, record attribute changes in configuration management, and monitor for immutable flags on paths that automation is expected to manage.",
    "commands": [
      "ls -l /var/lib/app/lock",
      "lsattr /var/lib/app/lock",
      "sudo chattr -i /var/lib/app/lock",
      "sudo rm -f /var/lib/app/lock",
      "getenforce"
    ],
    "tags": [
      "linux",
      "file-attributes",
      "chattr",
      "lock-file",
      "permissions"
    ],
    "flow": {
      "title": "rm denied as root: check immutable flag",
      "steps": [
        {
          "t": "rm as root: Operation not permitted",
          "d": "Root is normally allowed to unlink, so the denial is unusual.",
          "k": "check"
        },
        {
          "t": "ls -l: 0-byte lock, mode 644",
          "d": "Ownership and mode look harmless, which rules out a simple permission problem.",
          "k": "check"
        },
        {
          "t": "lsattr /var/lib/app/lock shows i",
          "d": "The immutable attribute blocks unlink and write for every user, including root.",
          "k": "cmd"
        },
        {
          "t": "Flag set by an earlier job script",
          "d": "A previous step marked the lock immutable and never cleared it.",
          "k": "bad"
        },
        {
          "t": "sudo chattr -i, then rm -f",
          "d": "Clearing the flag requires CAP_LINUX_IMMUTABLE, which root holds.",
          "k": "cmd"
        },
        {
          "t": "Scheduler starts, lock cleared",
          "d": "The batch scheduler proceeds and the flag is no longer set on the file.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L12",
    "cat": "linux",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Cron job that works in the terminal",
    "scenario": "A nightly backup runs fine when you type it in your terminal, but the crontab entry 0 * * * * backup.sh $(date +%F) has produced no output and no backups for three days. The script calls tar and aws without absolute paths. grep CRON /var/log/syslog shows CMD lines for the job, but no output is captured anywhere because the entry has no redirection.",
    "question": "What is the most likely cause of the silent failure, and how should the crontab entry be fixed?",
    "options": [
      "Cron always loads the user's .bashrc before running commands, so the failure is the alias that backup.sh depends on being missing from the cron shell.",
      "Unescaped percent signs in a crontab line turn the rest into stdin, so escape them and use absolute paths with a log redirect, then check the next run.",
      "The cron daemon is not running, because it writes nothing to syslog when jobs produce no output, so restarting crond makes the job run.",
      "The job runs in UTC while the terminal runs in local time, so the date argument is wrong and the backup silently writes its file under a different date."
    ],
    "answer": 1,
    "why": [
      "Wrong: cron starts a non-interactive shell with a minimal environment and does not source .bashrc. Copying the interactive login environment into cron is the misconception.",
      "Correct: an unescaped percent sign ends the command, and the text after it becomes standard input, so the date substitution is cut. Escape each percent sign, use absolute paths and capture output.",
      "Wrong: the CMD lines in syslog show cron runs the job, so the daemon is working. Taking silence in the output as proof that the daemon is dead is the misconception.",
      "Wrong: time zone differences shift when a job runs but do not stop the command from executing. Treating the time zone as the cause of a silent failure is the misconception."
    ],
    "explanation": "cron runs each job with a minimal environment, usually a short PATH and a non-interactive shell, so it does not read your login profile or interactive aliases. Inside a crontab entry, the percent sign has a special meaning: the first unescaped percent turns the rest of the line into standard input for the command. The date substitution therefore becomes a truncated command, and the backup script never runs as intended, with no error shown to anyone.\n\nTo confirm, run grep CRON /var/log/syslog | tail -5 to see that cron starts the job. Then reproduce the minimal environment with env -i /bin/sh -c 'echo $PATH' and compare it with your terminal. Add a redirect to a log file so the next run captures any error output, because a silent job hides exactly this kind of problem.\n\nTo fix it, escape each percent sign in the crontab line with a backslash, call the script by its absolute path, and set any PATH the script needs at the top of the crontab or inside the script. Redirect standard output and error to a log file, for example with >> and 2>&1. Check the next scheduled run in the log.\n\nTo prevent recurrence, test cron entries under the same minimal environment before deploying them, put jobs in scripts that set their own PATH, and alert when a scheduled backup does not produce its expected output file.",
    "commands": [
      "crontab -l",
      "grep CRON /var/log/syslog | tail -5",
      "journalctl -u cron --since today --no-pager | tail -20",
      "env -i /bin/sh -c 'echo $PATH'",
      "/usr/local/bin/backup.sh >> /var/log/backup.log 2>&1"
    ],
    "tags": [
      "linux",
      "cron",
      "crontab",
      "environment",
      "backup"
    ],
    "flow": {
      "title": "Cron job silent: unescaped percent sign",
      "steps": [
        {
          "t": "No backup output for three days",
          "d": "The script works in a terminal, so the failure is specific to the scheduled run.",
          "k": "check"
        },
        {
          "t": "grep CRON /var/log/syslog shows CMD",
          "d": "Cron starts the job, so the daemon runs and parses the entry.",
          "k": "cmd"
        },
        {
          "t": "Unescaped % makes the rest stdin",
          "d": "The date substitution is cut at the first percent sign and the job fails.",
          "k": "bad"
        },
        {
          "t": "env -i shows minimal PATH",
          "d": "Cron's PATH is minimal, so bare command names may not resolve.",
          "k": "cmd"
        },
        {
          "t": "Escape %, absolute paths, log output",
          "d": "The crontab line is rewritten with escapes and output redirected to a log.",
          "k": "cmd"
        },
        {
          "t": "Backup output appears in the log",
          "d": "The job runs unattended and its output is captured for review.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L13",
    "cat": "linux",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Emergency mode after removing a data disk",
    "scenario": "A data disk was detached from a VM in the hypervisor, but the guest's /etc/fstab still contains UUID=5f1c2a9e /data ext4 defaults 0 2. The VM rebooted into a console that says You are in emergency mode. After logging in, the journal shows Dependency failed for /data and a local-fs.target start job failing with result dependency. The root filesystem mounted normally.",
    "question": "What caused the boot to stop, and what is the correct fix?",
    "options": [
      "A kernel panic in the initramfs stopped the boot, so the fix is to rebuild the initramfs with dracut and regenerate the grub configuration.",
      "systemd treats a local mount as required, so a missing device fails local-fs.target and drops to emergency mode; add nofail.",
      "The grub kernel command line points at the old disk, so the fix is to edit grub and remove the root= parameter that references the detached data disk.",
      "NFS and local mounts behave identically in fstab, so the detached disk's entry should be moved into the NFS section to stop it blocking emergency mode."
    ],
    "answer": 1,
    "why": [
      "Wrong: the journal shows systemd reaching local-fs.target, so the kernel and initramfs had already finished. Treating any boot failure as a kernel problem is the misconception.",
      "Correct: a required mount whose device is absent makes local-fs.target fail. nofail lets boot continue without the device, and a device timeout bounds how long systemd waits for it.",
      "Wrong: the root filesystem mounted successfully, so the failure occurs after root. Changing grub would not alter an fstab entry for a data disk.",
      "Wrong: local and network mounts are ordered under different targets, local-fs.target and remote-fs.target, and have different timeouts. Moving a local device into the NFS section does not make it optional."
    ],
    "explanation": "At boot, systemd turns each fstab entry into a mount unit. Local mounts are ordered under local-fs.target, and by default a local mount that cannot be satisfied makes that target fail. When local-fs.target fails, the system cannot reach its normal target and drops to emergency mode. This is why removing a disk without removing its fstab line produces an emergency shell rather than a normal boot. Network mounts are ordered under remote-fs.target and handled with their own timeouts, which is a different path.\n\nTo confirm, run journalctl -xb -p err --no-pager and systemctl --failed from the emergency shell. The output names the failing mount unit and the dependency failure. Use findmnt --verify to check fstab for problems, and blkid to confirm which UUIDs are actually present.\n\nTo fix it from the emergency shell, remount the root filesystem read-write with mount -o remount,rw /, edit /etc/fstab and add nofail to the data disk's entry. Optionally add x-systemd.device-timeout to bound the wait. Then run systemctl daemon-reload, mount -a and findmnt --verify, and reboot to confirm a normal boot.\n\nTo prevent recurrence, add a step to the decommissioning checklist that removes the fstab entry, mark non-critical disks nofail in configuration management, and validate fstab in the change pipeline before a reboot.",
    "commands": [
      "journalctl -xb -p err --no-pager",
      "systemctl --failed",
      "findmnt --verify",
      "sudo mount -o remount,rw /",
      "sudo systemctl daemon-reload",
      "sudo mount -a"
    ],
    "tags": [
      "linux",
      "systemd",
      "fstab",
      "boot",
      "emergency-mode"
    ],
    "flow": {
      "title": "Emergency mode after removing a disk",
      "steps": [
        {
          "t": "Boot stops in emergency mode",
          "d": "The machine waits at a console login instead of reaching the default target.",
          "k": "check"
        },
        {
          "t": "journalctl -xb -p err --no-pager",
          "d": "The logs show Dependency failed for /data and the local-fs.target failure.",
          "k": "cmd"
        },
        {
          "t": "systemctl --failed",
          "d": "Confirms that the mount unit for the detached disk is the failing unit.",
          "k": "cmd"
        },
        {
          "t": "fstab line without nofail",
          "d": "The required mount cannot be satisfied, so local-fs.target fails.",
          "k": "bad"
        },
        {
          "t": "Remount rw, add nofail, daemon-reload",
          "d": "The entry is marked optional and systemd reloads its view of fstab.",
          "k": "cmd"
        },
        {
          "t": "findmnt --verify clean, boot completes",
          "d": "mount -a succeeds and the system reaches its default target.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L14",
    "cat": "linux",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Identify what a blocked file descriptor is",
    "scenario": "A checkout worker is hung. strace -p 2210 shows read(7, with no further output for ten minutes, and the process is the Java worker. You want to know what descriptor 7 is without restarting the process. ls -l /proc/2210/fd/7 prints lrwx------ 1 app app 64 ... /proc/2210/fd/7 -> socket:[9148812].",
    "question": "What is the correct way to find out what the worker is waiting on?",
    "options": [
      "Read /proc/2210/cmdline, since the descriptor number maps to the command line arguments of the process that opened it.",
      "Assume descriptor 7 is port 7 on the host, which is the echo service, so the worker is waiting for an echo reply from a dependency.",
      "Run netstat -i to list the interfaces, which shows the peer of descriptor 7 because each descriptor is bound to one network interface.",
      "Read the /proc/2210/fd/7 symlink, then match its socket inode 9148812 in ss -tanpe output to find the blocking peer, and confirm the type with lsof -p 2210 -a -d 7 first."
    ],
    "answer": 3,
    "why": [
      "Wrong: cmdline holds the program arguments, not the open descriptors. Mixing process metadata with the descriptor table is the misconception.",
      "Wrong: file descriptor numbers are not port numbers. Equating descriptor 7 with TCP port 7 is the misconception.",
      "Wrong: netstat -i lists interfaces and packet counters and does not map a descriptor to its peer. Confusing interfaces with connections is the misconception.",
      "Correct: lsof confirms the descriptor is a socket, the socket symlink carries its inode, and ss with extended output ties that inode to the connected peer."
    ],
    "explanation": "Each open file descriptor in a process is a numbered entry in its descriptor table. Under /proc/PID/fd, each number is a symbolic link to the object it refers to. For a regular file that link shows a path, and for a socket it shows socket:[inode], where the inode uniquely identifies the kernel socket. A process blocked in read on a socket is waiting for data from the peer on the other end of that socket, so identifying the peer identifies the dependency.\n\nTo confirm, run ls -l /proc/2210/fd/7 to read the socket inode, then lsof -p 2210 -a -d 7 to confirm that the descriptor is a TCP socket. Use ss -tanpe and filter for the inode, for example with grep 9148812, to get the local and remote addresses and the process that owns the socket. The remote address is the service the worker is waiting on.\n\nTo fix the hang, work on the dependency. Here the inventory service had stopped answering, so the worker's read never returned. Restore that service, or add a read timeout in the client so a dead peer cannot block a checkout forever. Confirm that the read returns and that checkout requests complete.\n\nTo prevent recurrence, set timeouts on every network call, expose a per-dependency health metric, and make runbooks include the fd-to-peer lookup so on-call engineers can identify the blocked dependency without a restart.",
    "commands": [
      "ls -l /proc/2210/fd/7",
      "lsof -p 2210 -a -d 7",
      "ss -tanpe | grep 9148812",
      "strace -p 2210 -e trace=read"
    ],
    "tags": [
      "linux",
      "file-descriptors",
      "sockets",
      "strace",
      "debugging"
    ],
    "flow": {
      "title": "Identify a hung fd from its socket inode",
      "steps": [
        {
          "t": "strace shows read(7 blocked 10 min",
          "d": "The worker is stuck in one blocking read on descriptor 7.",
          "k": "check"
        },
        {
          "t": "ls -l /proc/2210/fd/7",
          "d": "The symlink target reads socket:[9148812], which identifies the socket.",
          "k": "cmd"
        },
        {
          "t": "lsof -p 2210 -a -d 7 confirms TCP",
          "d": "lsof reports the descriptor as an IPv4 TCP socket.",
          "k": "cmd"
        },
        {
          "t": "ss -tanpe | grep 9148812",
          "d": "The socket inode maps to the remote address and port of the peer.",
          "k": "cmd"
        },
        {
          "t": "Peer is inventory service, hung",
          "d": "The worker waits for a reply that the inventory service never sends.",
          "k": "bad"
        },
        {
          "t": "Inventory restored, worker unblocks",
          "d": "Once the dependency responds, the read returns and checkout continues.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L15",
    "cat": "linux",
    "difficulty": "hard",
    "company": "General",
    "title": "Certificate not yet valid after snapshot restore",
    "scenario": "A payments service was restored from a hypervisor snapshot taken six weeks ago. Its outbound HTTPS calls to partner.example.com:443 now fail with x509: certificate has expired or is not yet valid. openssl s_client -connect partner.example.com:443 -servername partner.example.com reports verify error:num=9:certificate is not yet valid for the partner's certificate, whose notBefore is Apr 2 2025. date -u on the restored VM prints Fri Mar 14 2025, while the same calls from other hosts succeed.",
    "question": "Why does this one host reject a certificate that other hosts accept, and what is the correct fix?",
    "options": [
      "The restored VM's clock is behind the partner certificate's notBefore date, so its local validator rejects the cert as not yet valid; sync time with chrony and step the clock.",
      "The intermediate CA is missing from the restored host's chain, so the fix is to reinstall the CA bundle, restart the client service and retry the partner handshake, then check the expiry date again.",
      "The certificate has been revoked, so the fix is to request a new certificate from the CA and deploy it to the restored VM.",
      "SNI is misconfigured on the restored VM, so the fix is to set the client TLS server name to match the certificate's common name."
    ],
    "answer": 0,
    "why": [
      "Correct: the validator on the restored VM compares the partner's notBefore date with its own stale clock, so the handshake fails there while hosts with correct time succeed; step the clock with chrony.",
      "Wrong: a missing intermediate produces an unable to get local issuer certificate error, not a not yet valid message. Blaming the chain is the misconception.",
      "Wrong: revocation errors name the revocation status, and other hosts with the same certificate work. Replacing certificates to fix a clock problem is the misconception.",
      "Wrong: SNI only tells the server which name is requested and does not change a certificate's validity dates. Confusing name matching with date checks is the misconception."
    ],
    "explanation": "A TLS client accepts a server certificate only when the current time, as seen by its own clock, falls between notBefore and notAfter. The check runs on the machine that receives the certificate, so a restored VM with a stale clock rejects a valid partner certificate while hosts with correct time succeed. A VM restored from a snapshot can come back with a clock that reflects the snapshot time or has not been corrected since, so it believes it is earlier than the certificate's start date. The same reasoning applies to Kerberos, TOTP and distributed databases, which all depend on accurate time.\n\nTo confirm, run date -u and timedatectl on the restored VM and compare with a known-good host. Reproduce the failure with openssl s_client -connect partner.example.com:443 -servername partner.example.com, which prints verify error:num=9:certificate is not yet valid while the local clock is too early. Read the partner certificate's dates by piping that output to openssl x509 -noout -startdate -enddate. Then check synchronisation with chronyc tracking and chronyc sources to see whether the clock has a valid NTP source and how far it is off.\n\nTo fix it, step the clock with sudo chronyc makestep, which corrects a large offset immediately, and confirm that the chrony service is enabled and reaching its sources. Rerun the s_client check, which should now report verify return code 0 (ok) for the partner certificate, and retry the outbound calls. Restart the client service only if it caches its validation state.\n\nTo prevent recurrence, include time synchronisation in the snapshot-restore runbook, alert on clock offset from NTP, and use the hypervisor's guest time sync only in line with your platform's guidance, with chrony running in the guest.",
    "commands": [
      "date -u",
      "timedatectl",
      "chronyc tracking",
      "sudo chronyc makestep",
      "openssl s_client -connect partner.example.com:443 -servername partner.example.com </dev/null 2>/dev/null | openssl x509 -noout -startdate -enddate"
    ],
    "tags": [
      "linux",
      "tls",
      "certificates",
      "ntp",
      "clock-skew"
    ],
    "flow": {
      "title": "x509 not yet valid on the restored client",
      "steps": [
        {
          "t": "Outbound calls fail: not yet valid",
          "d": "Only the restored VM rejects the partner certificate; other hosts succeed.",
          "k": "check"
        },
        {
          "t": "openssl s_client shows verify num=9",
          "d": "The local validator reports that the partner certificate is not yet valid.",
          "k": "cmd"
        },
        {
          "t": "date -u shows Mar 14 2025",
          "d": "The host clock is behind the partner certificate's notBefore date of April 2 2025.",
          "k": "cmd"
        },
        {
          "t": "Snapshot restored with stale clock",
          "d": "The guest did not resynchronise time after the restore, so its validator uses a stale clock.",
          "k": "bad"
        },
        {
          "t": "chronyc tracking, chronyc makestep",
          "d": "Chrony checks the offset and steps the clock to the NTP source.",
          "k": "cmd"
        },
        {
          "t": "Clock synced, partner calls succeed",
          "d": "The s_client check returns verify return code 0 and outbound calls succeed.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L16",
    "cat": "linux",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "RSS alarm on a process with huge VSZ",
    "scenario": "A caching daemon triggers an alarm because its RSS grew from 2.1 GB to 9.4 GB over seven days. ps reports its VSZ at 40.2 GB, yet free -m shows only about 6 GB used across the whole host. The daemon maps a shared index file that three sibling processes also map. pmap -x 9120 | tail -1 reports a total of 42103552 Kbytes, most of it in shared mappings.",
    "question": "Which metric should be used to judge this process's true memory use, and what does VSZ actually measure?",
    "options": [
      "VSZ is the right leak indicator here, because it grows with every mapping the daemon creates, so the 40 GB figure is the real memory footprint to alert on.",
      "free -m is the best per-process measure, because it breaks memory down by process and subtracts shared libraries, so its used column shows the daemon's true size.",
      "Use PSS from /proc/9120/smaps_rollup or smem, which splits shared pages across processes that map them, and use pmap -x to see which mappings are growing.",
      "Swap used is the reliable indicator, because the kernel moves an idle leak into swap first, so swap growth shows the real memory consumed by the daemon."
    ],
    "answer": 2,
    "why": [
      "Wrong: VSZ is the address space that is reserved and mapped, including untouched and shared mappings, so it overstates real use. Equating virtual size with consumption is the misconception.",
      "Wrong: free is a host-wide summary and is not per-process accounting. Using host numbers as process figures is the misconception.",
      "Correct: PSS divides each shared page among the processes that map it, while RSS counts the full shared page in every process; comparing per-mapping Rss and Pss over time shows which mappings grow.",
      "Wrong: swap is host-level, and this host is not swapping in the scenario. Swap does not measure the resident memory of a single process, and equating swap with leaks is the misconception."
    ],
    "explanation": "Linux reports three different sizes for a process. VSZ is the virtual address space the process has mapped, which can be far larger than what it actually uses. RSS is the resident set, the pages currently in physical memory, and it counts shared pages fully in every process that maps them. PSS, the proportional set size, divides each shared page by the number of processes sharing it, so the sum over all processes equals real physical use. Only PSS and the private dirty pages reflect what this daemon really adds to memory pressure.\n\nTo confirm, run ps -o pid,vsz,rss,cmd -p 9120 to see the three numbers side by side, and grep -E 'Rss|Pss' /proc/9120/smaps_rollup for the aggregate totals only. For per-mapping accounting, save the full mapping list twice: cat /proc/9120/smaps > /tmp/smaps.t0 now, and cat /proc/9120/smaps > /tmp/smaps.t1 after a day or more. Each mapping's block in smaps lists its own Rss, Pss, Shared_Clean, Shared_Dirty, Private_Clean, Private_Dirty and Anonymous counters under the mapping header, so the awk command prints those counters per mapping from the later file. Growth in the shared index mapping, with Shared_Clean rising, means file pages are becoming resident, which is not by itself a leak. Growth in a private anonymous mapping, with Private_Dirty or Anonymous rising, means the daemon itself is allocating memory and is the pattern to chase. pmap -x 9120 is used only to rank mappings by RSS and Dirty, because it does not report the shared and private split.\n\nTo fix it, decide from the measurement rather than the headline number. If private anonymous mappings grow, investigate the daemon's heap or allocation tooling and fix the leak in the code. If only the shared index mapping grows, the cost is file residency: check whether the index itself is expanding, and make the alarm use PSS for the daemon.\n\nTo prevent recurrence, alert on PSS or private memory per process rather than on VSZ or raw RSS, and document in the team's dashboards that shared-library and shared-mapping residency can raise RSS without a leak.",
    "commands": [
      "ps -o pid,vsz,rss,cmd -p 9120",
      "grep -E 'Rss|Pss' /proc/9120/smaps_rollup",
      "cat /proc/9120/smaps > /tmp/smaps.t0",
      "cat /proc/9120/smaps > /tmp/smaps.t1",
      "awk '/^[0-9a-f]+-[0-9a-f]+ /{m=$0} /^(Shared_Clean|Private_Dirty|Anonymous):/{print m, $0}' /tmp/smaps.t1",
      "pmap -x 9120 | sort -k3 -n | tail -5"
    ],
    "tags": [
      "linux",
      "memory",
      "rss",
      "pss",
      "vsz"
    ],
    "flow": {
      "title": "Use PSS, not VSZ or RSS, for memory growth",
      "steps": [
        {
          "t": "Alarm: RSS grows 2.1 to 9.4 GB",
          "d": "The dashboard tracks RSS, which counts shared pages in every process.",
          "k": "check"
        },
        {
          "t": "VSZ 40 GB but host used only 6 GB",
          "d": "Virtual size counts reserved address space, not actual consumption.",
          "k": "check"
        },
        {
          "t": "grep Pss /proc/9120/smaps_rollup",
          "d": "PSS totals account shared pages fairly; per-mapping detail needs smaps.",
          "k": "cmd"
        },
        {
          "t": "smaps saved at t0 and t1",
          "d": "cat /proc/PID/smaps at two times gives each mapping Shared_Clean and Private_Dirty.",
          "k": "cmd"
        },
        {
          "t": "RSS sums double count shared index pages",
          "d": "Summing RSS over sibling processes counts the same shared pages repeatedly.",
          "k": "bad"
        },
        {
          "t": "Decide by private vs shared growth",
          "d": "Private anonymous growth is fixed as a leak; shared index residency is accounted with PSS.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L17",
    "cat": "linux",
    "difficulty": "hard",
    "company": "General",
    "title": "nginx 403 after moving content",
    "scenario": "After moving the docs site from the deploy user's home directory /home/deploy/site to /data/www on a RHEL host, nginx returns 403 Forbidden for every page. The config root is /data/www, the directories are mode 755, the files are mode 644, and the error log says open() /data/www/index.html failed (13: Permission denied). Running setenforce 0 makes the site load immediately.",
    "question": "What is the real cause of the 403 errors, and what is the correct fix that keeps SELinux enforcing?",
    "options": [
      "Disable SELinux permanently by setting SELINUX=disabled in /etc/selinux/config, because the policy cannot understand custom data directories and must be turned off for any non-default web root.",
      "Use chmod 777 recursively on /data/www, because the nginx user needs world write access to read files outside the default web root.",
      "The moved files kept their old SELinux labels, so add an httpd_sys_content_t file-context rule and run restorecon -Rv, keeping SELinux enforcing, then confirm with ls -Z /data/www that the type is httpd_sys_content_t.",
      "Change the root directive in nginx.conf back to /home/deploy/site, which restores the default labels that nginx is allowed to read."
    ],
    "answer": 2,
    "why": [
      "Wrong: disabling SELinux removes a protection layer, and the real problem is a file label. Treating SELinux as an obstacle to disable is the misconception.",
      "Wrong: world-writable permissions do not fix a type denial and create a security risk. Believing chmod resolves a label mismatch is the misconception.",
      "Correct: a move keeps the security context of each file, and the files still carry the home directory label. Adding a persistent file-context rule and running restorecon applies the web content type while SELinux stays enforcing.",
      "Wrong: moving the root back avoids the symptom and leaves the migration unfinished. Believing the path matters more than the label is the misconception."
    ],
    "explanation": "SELinux attaches a security context to every file, and access is decided by policy against the type in that context. A file moved from a user's home directory keeps the home directory type, so the web server's process type is not allowed to read it, even though the Unix permissions look correct. The 13: Permission denied error in nginx's log is the symptom, and the cause is in the label. Setting SELinux to permissive hides the denial, which is why the site loaded.\n\nTo confirm, run ls -Z /data/www | head to see the current labels, and sudo ausearch -m avc -ts recent to read the denials that SELinux recorded for nginx. Check getenforce to confirm the mode. The denial should name the source context of the nginx process and the target type of the file.\n\nTo fix it, add a persistent file-context rule with sudo semanage fcontext -a -t httpd_sys_content_t \"/data/www(/.*)?\" and then apply it with sudo restorecon -Rv /data/www. The rule survives relabelling. Then restore enforcing mode with sudo setenforce 1 and confirm it with getenforce, which must print Enforcing. Retry the request and confirm that pages return 200, while checking for new denials with sudo ausearch -m avc -ts recent, which should show none for nginx.\n\nTo prevent recurrence, include restorecon in the content deployment runbook, check labels after any move, and treat setenforce 0 as a diagnostic step only: never leave SELinux permissive, and never use it as the fix.",
    "commands": [
      "ls -Z /data/www | head",
      "sudo ausearch -m avc -ts recent | tail -5",
      "sudo semanage fcontext -a -t httpd_sys_content_t \"/data/www(/.*)?\"",
      "sudo restorecon -Rv /data/www",
      "sudo setenforce 1",
      "getenforce"
    ],
    "tags": [
      "linux",
      "selinux",
      "nginx",
      "labels",
      "403"
    ],
    "flow": {
      "title": "nginx 403 after moving content: SELinux label",
      "steps": [
        {
          "t": "nginx 403, permission denied in log",
          "d": "Modes are 755 and 644, so the mismatch is not a classic permission problem.",
          "k": "check"
        },
        {
          "t": "setenforce 0 makes the site load",
          "d": "Changing enforcement changes the outcome, which points at SELinux.",
          "k": "cmd"
        },
        {
          "t": "ls -Z /data/www shows home label",
          "d": "Moved files keep their original context, which is not httpd_sys_content_t.",
          "k": "cmd"
        },
        {
          "t": "Files labelled user_home_t",
          "d": "The policy denies the web server reading files labelled as home directory content.",
          "k": "bad"
        },
        {
          "t": "semanage fcontext, then restorecon -Rv",
          "d": "A persistent file-context rule relabels the tree.",
          "k": "cmd"
        },
        {
          "t": "setenforce 1, then getenforce",
          "d": "Enforcing mode is restored and getenforce must print Enforcing.",
          "k": "cmd"
        },
        {
          "t": "Retry request; ausearch shows no new AVC",
          "d": "No new denials for nginx should appear after the relabel.",
          "k": "check"
        },
        {
          "t": "Site serves 200 in enforcing mode",
          "d": "The labels match policy, the audit log stays quiet and SELinux stays enforcing.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L18",
    "cat": "linux",
    "difficulty": "expert",
    "company": "Apple-style",
    "title": "Tracing syscalls in a live service",
    "scenario": "A payments gateway adds about 40 ms per request in one syscall path, and the team needs to see which syscalls take the time in production. An engineer proposes running strace -f -p 4312 for two minutes. The service handles 9,000 requests per second with 300 threads. A pilot on a staging copy showed throughput fall from 9,000 to under 900 requests per second while strace was attached.",
    "question": "Which approach gives production-safe visibility into the slow syscalls?",
    "options": [
      "Use low-overhead eBPF or perf tracing, such as perf trace -s or bpftrace, which hook kernel events without stopping the target process.",
      "strace -f is safe for production because it only follows child threads, so it adds negligible overhead; its output can also be sent to a file with -o at no measurable cost.",
      "Attach gdb to the process and set breakpoints on read and write, because breakpoints give syscall timing without the overhead of ptrace.",
      "Use ltrace on the process, because it traces library calls and therefore reports the same syscall latency with far less overhead."
    ],
    "answer": 0,
    "why": [
      "Correct: eBPF and perf attach to kernel tracepoints and aggregate in kernel context, which avoids the stop and context switch per syscall that ptrace-based strace incurs.",
      "Wrong: -f traces every thread, and each traced syscall still stops the target; logging to a file with -o does not remove that stop. Believing that following threads or redirecting output limits the cost is the misconception.",
      "Wrong: breakpoints stop the process and are more intrusive than strace. Believing debuggers are lightweight is the misconception.",
      "Wrong: ltrace also uses ptrace and has similar stop overhead on library calls. It does not report kernel syscall latency reliably, so the misconception is treating it as a low-cost alternative."
    ],
    "explanation": "strace works through ptrace. For every system call the traced process makes, the kernel stops the process, hands control to strace, and resumes it after strace reads the arguments and result. At 9,000 requests per second across 300 threads, that stop and resume cycle is enough to collapse throughput, as the staging pilot showed. The overhead is in the tracing mechanism itself, not in the amount of output, so it cannot be tuned away by filtering.\n\nTo confirm the cost before using a tool in production, measure throughput with and without a short, controlled trace on a staging copy. Then use kernel-side tools. perf trace -s -p 4312 prints per-syscall summaries with much lower overhead. bpftrace runs small programs in the kernel, and sudo bpftrace -l 'tracepoint:syscalls:sys_enter_*' lists the available probes so you can choose one. The one-line raw_syscalls count shows which command issues the most syscalls.\n\nTo act on the findings, identify the slow syscall path from the summary and fix the code or its dependency, for example by batching or by removing a blocking call. Confirm the change with the same low-overhead tool and check that the 40 ms cost is gone.\n\nTo prevent recurrence, keep a pre-approved set of low-overhead probes and a runbook for production tracing, and rate-limit any tracing so it can be stopped quickly.",
    "commands": [
      "sudo perf trace -s -p 4312",
      "sudo bpftrace -l 'tracepoint:syscalls:sys_enter_*' | head",
      "sudo bpftrace -e 'tracepoint:raw_syscalls:sys_enter { @[comm] = count(); }'",
      "strace -c -p 4312"
    ],
    "tags": [
      "linux",
      "tracing",
      "ebpf",
      "strace",
      "performance"
    ],
    "flow": {
      "title": "Use eBPF or perf, not strace, in production",
      "steps": [
        {
          "t": "Need syscall latency on 9,000 rps",
          "d": "The question is which syscall path adds 40 ms, with no restart allowed.",
          "k": "check"
        },
        {
          "t": "strace -f -p 4312 proposed for 2 min",
          "d": "The proposed tool stops the process at every syscall it makes.",
          "k": "cmd"
        },
        {
          "t": "Pilot: throughput drops to under 900 rps",
          "d": "ptrace stops per syscall, which cripples throughput on a live service.",
          "k": "bad"
        },
        {
          "t": "perf trace -s -p 4312 summary",
          "d": "Kernel-side tracing summarises syscall counts and times without stops.",
          "k": "cmd"
        },
        {
          "t": "bpftrace counts syscalls by process",
          "d": "eBPF aggregates in the kernel, so only summaries leave the kernel.",
          "k": "cmd"
        },
        {
          "t": "Slow syscall found, fix shipped",
          "d": "The hot syscall path is identified with negligible overhead on live traffic.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L19",
    "cat": "linux",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "Redis latency spikes tied to THP",
    "scenario": "A Redis cache serving session lookups shows p99 spikes of 150 to 400 ms every 10 to 20 minutes. redis-server logged at startup: WARNING you have Transparent Huge Pages (THP) support enabled in your kernel. cat /sys/kernel/mm/transparent_hugepage/enabled prints [always] madvise never. BGSAVE snapshots run every 15 minutes, and redis-cli info stats reports latest_fork_usec 221734.",
    "question": "What is the most likely cause of the spikes, and what should be changed?",
    "options": [
      "The node needs more RAM, because THP always consumes memory for huge pages and the spikes come from running out of physical memory during snapshots.",
      "Set vm.swappiness to 0, because THP stalls are caused by the kernel swapping anonymous pages, and swappiness 0 keeps Redis memory resident.",
      "Enable hugepages with always, because larger pages reduce TLB misses and make Redis latency more predictable under memory pressure.",
      "Set THP to never, because THP compaction stalls and copy-on-write during fork-based snapshots inflate memory, as Redis recommends."
    ],
    "answer": 3,
    "why": [
      "Wrong: THP stalls come from page allocation and compaction, not from running out of RAM. Blaming capacity for the spikes is the misconception.",
      "Wrong: swappiness controls how readily anonymous pages are swapped out. It does not address THP compaction or fork copy-on-write, so conflating swap with THP is the misconception.",
      "Wrong: huge pages can increase latency spikes for Redis, not reduce them. Believing that larger pages always help is the misconception.",
      "Correct: setting THP to never stops future huge page allocations, which cuts compaction stalls and copy-on-write growth during BGSAVE; huge pages already held may need a controlled Redis restart, as Redis recommends."
    ],
    "explanation": "Transparent Huge Pages let the kernel back anonymous memory with 2 MB pages. When it cannot find a free huge page, the kernel may compact memory synchronously, which stalls the allocating thread. Redis is particularly sensitive to this, because a fork for BGSAVE uses copy-on-write: with huge pages, each write to a shared page can copy a 2 MB page rather than a 4 KB page, which inflates memory and adds latency. Redis documentation therefore recommends setting THP to never. This is Redis-specific guidance, and other databases may recommend different settings.\n\nTo confirm, run cat /sys/kernel/mm/transparent_hugepage/enabled and check that it shows always. Run redis-cli latency doctor to see the reported latency events, and redis-cli --intrinsic-latency 100 to measure the baseline latency of the host itself. Use redis-cli INFO stats to read latest_fork_usec, and grep -E 'thp_fault_alloc|compact_stall' /proc/vmstat to see whether huge page allocation and compaction are happening.\n\nTo fix it, set the THP mode to never with echo never into the enabled file, and make the setting persist across reboots through a boot-time unit or kernel command line that your platform supports. Be precise about the effect: disabling THP stops future eligible allocations from using huge pages, but huge pages the running Redis process already holds are not split retroactively. Check the remaining exposure with grep AnonHugePages /proc/PID/smaps_rollup for the Redis PID. If the value is nonzero, plan a controlled Redis restart or failover so the memory is reallocated with normal pages. Then watch the p99 latency and latest_fork_usec over several subsequent snapshot cycles before concluding the fix worked.\n\nTo prevent recurrence, make THP settings part of the host baseline in configuration management, check the Redis startup warning in deployment checks, and alert on fork latency and on latency spikes that line up with snapshot times.",
    "commands": [
      "cat /sys/kernel/mm/transparent_hugepage/enabled",
      "redis-cli --intrinsic-latency 100",
      "redis-cli latency doctor",
      "redis-cli INFO stats | grep latest_fork_usec",
      "grep AnonHugePages /proc/PID/smaps_rollup",
      "grep -E 'thp_fault_alloc|compact_stall' /proc/vmstat"
    ],
    "tags": [
      "linux",
      "redis",
      "thp",
      "latency",
      "memory"
    ],
    "flow": {
      "title": "Redis latency spikes: THP setting",
      "steps": [
        {
          "t": "p99 spikes 150 to 400 ms every 15 min",
          "d": "The spikes line up with the BGSAVE fork schedule.",
          "k": "check"
        },
        {
          "t": "cat transparent_hugepage/enabled",
          "d": "The output shows [always], which Redis warns about at startup.",
          "k": "cmd"
        },
        {
          "t": "INFO stats: latest_fork_usec 221734",
          "d": "The last fork took about 220 ms, a sign of costly copy-on-write setup.",
          "k": "cmd"
        },
        {
          "t": "THP always: compaction and CoW bloat",
          "d": "Huge page compaction stalls and copy-on-write amplification cause the spikes.",
          "k": "bad"
        },
        {
          "t": "echo never into enabled, persist at boot",
          "d": "Future allocations stop using THP; memory already held as huge pages remains.",
          "k": "cmd"
        },
        {
          "t": "grep AnonHugePages /proc/PID/smaps_rollup",
          "d": "A nonzero value means existing huge pages remain and need a controlled restart.",
          "k": "check"
        },
        {
          "t": "Controlled Redis restart or failover",
          "d": "Restarting reallocates the memory with normal pages once THP is set to never.",
          "k": "cmd"
        },
        {
          "t": "p99 and fork metrics flat over snapshots",
          "d": "Latency and latest_fork_usec stay flat over several snapshot cycles.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L20",
    "cat": "linux",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Container ignores docker stop",
    "scenario": "A container runs a Python worker as PID 1 through an exec-form ENTRYPOINT, and the script is a plain loop with no signal handlers. docker stop api-worker takes exactly 10 seconds every time, and the container exits with code 137. Inside the container, cat /proc/1/status shows SigCgt: 0000000000000000, and the worker logs show no shutdown message at all.",
    "question": "Why does the worker ignore the stop signal, and what is the correct fix?",
    "options": [
      "SIGTERM requires root privileges inside the container, and the worker runs as a non-root user, so the signal is dropped before it reaches the process.",
      "As PID 1 it ignores SIGTERM without a handler, so docker stop waits out the stop timeout and SIGKILLs it; add a handler or use docker run --init.",
      "Docker has a bug where docker stop never delivers SIGTERM to containers that run Python, so the fix is to upgrade the Docker engine.",
      "SIGKILL is always what docker stop sends first, so the worker can never shut down cleanly, and the timeout should be removed."
    ],
    "answer": 1,
    "why": [
      "Wrong: the engine sends the stop signal on the container's behalf, and it does not require the worker to have root privileges. Confusing privilege with signal delivery is the misconception.",
      "Correct: a process with PID 1 in its namespace has default signal dispositions ignored, and SigCgt of zero confirms no handler is installed. Fix it in the code or with an init, and control the grace period with docker stop -t.",
      "Wrong: the engine delivers SIGTERM correctly. Blaming the tooling when the kernel's rules for PID 1 explain the behaviour is the misconception.",
      "Wrong: SIGKILL is sent only after the grace period expires. Believing SIGKILL is the first signal is the misconception."
    ],
    "explanation": "Inside a PID namespace, the process with PID 1 has special treatment for signals. The kernel does not apply the default action to signals sent to init, so a signal whose disposition is the default, such as SIGTERM for a process that never installed a handler, is ignored. In a container, the entrypoint is PID 1, which is why a Python worker with no handler never exits on SIGTERM. Runtimes that install their own handlers may behave differently, so the check is always whether the process has a handler.\n\nTo confirm, run docker exec api-worker cat /proc/1/status and read the SigCgt line, which lists the signals the process catches. A value of zero means no handled signals. Then run docker exec api-worker kill -TERM 1 and observe that nothing happens, and check the exit code with docker inspect -f '{{.State.ExitCode}}' api-worker.\n\nTo fix it, either have the application install a SIGTERM handler that performs a clean shutdown, or run an init process as PID 1 that forwards signals to the worker and reaps its children. Tini is a small init for this purpose, and docker run --init provides one. Use the exec form of ENTRYPOINT or an exec in wrapper scripts so the application itself receives the signal. Verify the fix by checking the stop time and the exit status separately: docker stop should return before the grace deadline with no forced SIGKILL, and the container exit status should be 143 for an unchanged Python worker that dies from the forwarded SIGTERM, which is the normal signal termination status. Exit status 0 is expected only when a handler deliberately exits 0 after cleanup.\n\nTo prevent recurrence, test shutdown behaviour in CI by running docker stop on each image and checking the exit time, and standardise on an init for images that run application processes as PID 1.",
    "commands": [
      "docker exec api-worker cat /proc/1/status",
      "docker exec api-worker kill -TERM 1",
      "docker stop -t 30 api-worker",
      "docker inspect -f '{{.State.ExitCode}}' api-worker",
      "docker run --init --rm api-worker:latest"
    ],
    "tags": [
      "linux",
      "containers",
      "signals",
      "pid1",
      "docker"
    ],
    "flow": {
      "title": "PID 1 ignores SIGTERM without a handler",
      "steps": [
        {
          "t": "docker stop waits 10 s, exit 137",
          "d": "The container is killed by SIGKILL only after the grace period runs out.",
          "k": "check"
        },
        {
          "t": "docker exec cat /proc/1/status",
          "d": "SigCgt is zero, so the process has no caught signal handlers.",
          "k": "cmd"
        },
        {
          "t": "kill -TERM 1 inside has no effect",
          "d": "Inside the namespace the default SIGTERM action is ignored for PID 1.",
          "k": "cmd"
        },
        {
          "t": "Worker is PID 1 with no handler",
          "d": "The Python script never installs a SIGTERM handler.",
          "k": "bad"
        },
        {
          "t": "Run with --init or add a handler",
          "d": "tini forwards signals to the worker and reaps any children.",
          "k": "cmd"
        },
        {
          "t": "docker stop returns before timeout, no SIGKILL",
          "d": "Exit status is 143 for default SIGTERM termination, or 0 only if a handler exits cleanly.",
          "k": "ok"
        }
      ]
    }
  },
  {
    "id": "L21",
    "cat": "linux",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Relay refuses new connections at night",
    "scenario": "A pool of SMTP relays sits behind a TCP load balancer. From about 23:00 each night, roughly one in five new connections is refused or never gets a response, and service recovers by morning. Each relay logs kernel messages saying the connection tracking table is full. sysctl net.netfilter.nf_conntrack_count reads 262139 and net.netfilter.nf_conntrack_max reads 262144. Most entries belong to idle sessions from clients that vanished without a FIN, and net.netfilter.nf_conntrack_tcp_timeout_established still has its default of 432000 seconds.",
    "question": "What is the most likely cause, and what is the safest first step?",
    "options": [
      "The NIC drops packets under load at night, so the fix is to enlarge the ring buffers and disable GRO on every relay in the pool and retune its IRQ affinity.",
      "The conntrack table is full of idle flows, so compare count with max, then trim the idle timeout or raise the limit in measured steps.",
      "The mail daemon hit its file descriptor limit, so the fix is to raise ulimit -n for the service and restart all relays at once, without draining live sessions first.",
      "A SYN flood fills the backlog at night, so the fix is to disable SYN cookies on the relays and block the whole client subnet immediately."
    ],
    "answer": 1,
    "why": [
      "Wrong: the counters point at a full connection tracking table, not at NIC drops. Blaming the hardware without reading nf_conntrack_count is the misconception.",
      "Correct: count sitting at max, with the kernel's table-full messages, points at conntrack. Idle entries can be held for up to 5 days by default, so measure first, then trim timeouts and raise the limit with a memory check.",
      "Wrong: the descriptor limit is per process and shows as EMFILE errors, not as conntrack messages. Restarting every relay also drops live sessions, which is the misconception to avoid.",
      "Wrong: the scenario shows table occupancy, not a half-open SYN backlog. Turning off SYN cookies weakens flood protection and frees no conntrack entries, which is the misconception."
    ],
    "explanation": "Linux netfilter keeps a connection tracking entry for each flow that NAT and stateful firewall rules need. The table has a fixed ceiling set by nf_conntrack_max, and the kernel counts live entries in nf_conntrack_count. When the count reaches the ceiling, the kernel cannot create state for a new flow, so new connections are dropped and the kernel logs messages about the table being full. Established TCP entries stay until the protocol timeout expires, and the default for established TCP is 432000 seconds, which is 5 days. A client that vanished without a FIN leaves an idle entry that lingers for days, so the table fills gradually and the nightly batch of new connections pushes it over the ceiling.\n\nTo confirm, compare the two values with sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max. A count within a few entries of max is the signature. Then run conntrack -S from conntrack-tools, and check whether the drop and insert_failed counters grow across two samples taken a minute apart. Check the idle policy with sysctl net.netfilter.nf_conntrack_tcp_timeout_established. Read the NIC counters with ethtool -S only after the conntrack evidence, so the hardware is not blamed without data.\n\nTo fix it in steps, first confirm memory headroom with free -m, because each tracked entry costs kernel memory. Raise nf_conntrack_max in one step with sysctl -w, then persist it in a file under /etc/sysctl.d. If idle entries are the real waste, consider a lower established timeout, but only after checking the application's keepalive interval, since a timeout shorter than a legitimate idle period breaks long sessions. Do not disable connection tracking on the relays, because NAT and stateful rules depend on it.\n\nTo prevent recurrence, graph count against max on every relay, alert at 80 percent of the ceiling, and review the timeout whenever the client keepalive setting changes.",
    "commands": [
      "sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max",
      "conntrack -S",
      "sysctl net.netfilter.nf_conntrack_tcp_timeout_established",
      "free -m",
      "sudo sysctl -w net.netfilter.nf_conntrack_max=524288",
      "echo 'net.netfilter.nf_conntrack_max = 524288' | sudo tee /etc/sysctl.d/90-conntrack.conf"
    ],
    "tags": [
      "linux",
      "netfilter",
      "conntrack",
      "networking",
      "nat"
    ],
    "flow": {
      "title": "Conntrack table full at night",
      "steps": [
        {
          "t": "Relays refuse about one in five new connections",
          "d": "Refusals cluster in the 23:00 window and recover by morning.",
          "k": "check"
        },
        {
          "t": "sysctl: count 262139, max 262144",
          "d": "The table is at its ceiling, so new flows have no state slot.",
          "k": "cmd"
        },
        {
          "t": "conntrack -S: drop counters rising",
          "d": "Growing drop and insert_failed counts confirm new flows are refused.",
          "k": "cmd"
        },
        {
          "t": "Blame the NIC ring buffers first",
          "d": "NIC tuning does not free conntrack slots, so the symptom persists.",
          "k": "bad"
        },
        {
          "t": "Check established timeout: 432000 s",
          "d": "Idle entries from vanished clients hold a slot for five days.",
          "k": "cmd"
        },
        {
          "t": "Raise max in one measured step",
          "d": "Check free memory, set the new max live, then persist it in sysctl.d.",
          "k": "cmd"
        },
        {
          "t": "Count stays below max through the night",
          "d": "Drops stop and the counters stop growing across the next nightly peak.",
          "k": "ok"
        }
      ]
    },
    "sources": [
      {
        "title": "Netfilter Conntrack Sysfs variables \u2014 The Linux Kernel documentation",
        "url": "https://www.kernel.org/doc/html/latest/networking/nf_conntrack-sysctl.html"
      }
    ]
  },
  {
    "id": "L22",
    "cat": "linux",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "ENOSPC while df shows free space",
    "scenario": "An ingest node for a device-telemetry fleet fails uploads with No space left on device, yet df -h /var/lib/telemetry shows 43 percent used and 110G available on a 200G ext4 volume. The producer writes one small file per device event into a spool directory, and the node has run for seven months with no cleanup job. The ingest log shows ENOSPC on every new file create, but writes to files that already exist still succeed.",
    "question": "Which explanation accounts for the errors, and what is the correct fix?",
    "options": [
      "The reserved five percent for root is full, so raising the reserve with tune2fs -m 10 on the volume is the correct fix.",
      "The ext4 journal is corrupted and makes the disk look full, so the correct fix is an offline fsck of the whole data volume.",
      "The upload client exceeded its quota setting, so the correct fix is to restart the client after raising its quota value in the config.",
      "The spool has used every inode on the volume, so df -i shows zero free; the fix is to batch the producer's output, then clean up the spool only after uploads are verified."
    ],
    "answer": 3,
    "why": [
      "Wrong: the reserve only applies to blocks, and the scenario shows 110G available. Raising the reserve would also hide the producer that is creating the files.",
      "Wrong: nothing in the scenario points to journal damage, and df reports free blocks correctly. An offline fsck is the misconception here, because it risks the data it is meant to protect.",
      "Wrong: the scenario gives no quota, and the failure is an inode count, not a quota. Restarting the client frees no inodes, which is the misconception.",
      "Correct: ENOSPC is returned when either blocks or inodes run out. df -i shows the inode table is full, so batching the producer and cleaning up only after verification removes the real cause."
    ],
    "explanation": "A filesystem has two separate budgets. Data blocks hold file contents, and inodes hold file metadata. Every file, directory and symlink consumes one inode, and the total is fixed when the filesystem is created. The kernel reports ENOSPC, No space left on device, when either budget runs out. The statfs system call returns separate counters for blocks and inodes, which is why the two can run out independently of each other.\n\nThe df command shows block usage by default, so a volume can look half empty while every inode is taken. Running df -i switches the output to inode counts, and IFree of zero is the signature of this failure. Here the producer writes one tiny file per device event, so a few million small files consume the inode table long before the 200G of blocks are used.\n\nTo confirm, run df -h and df -i on the same mount point and compare the two. Read the inode total with tune2fs -l on the device. Then find where the files live with a count per directory, which shows the producer's spool. Do not delete anything yet, because the spool may hold events that have not been uploaded.\n\nTo fix it in order, first slow or pause the producer if ingest is still failing, which protects the node. Change the producer to append events into batch files, so one file holds many events. Confirm the uploads for the old files, then remove them in batches, and keep a manifest so you can show nothing was lost. The inode count of an existing ext4 filesystem is set when it is created, so a lasting increase usually means a larger or re-created filesystem, which is a planned migration rather than an emergency step.\n\nTo prevent recurrence, alert on inode use as well as block use, for example at 80 percent of IUse, and treat one-file-per-event spool layouts as a design review item.",
    "commands": [
      "df -h /var/lib/telemetry",
      "df -i /var/lib/telemetry",
      "sudo tune2fs -l /dev/sdb1 | grep -i 'inode count'",
      "sudo find /var/lib/telemetry/spool -xdev -type f -printf '%h\\n' | sort | uniq -c | sort -rn | head -5"
    ],
    "tags": [
      "linux",
      "filesystems",
      "inodes",
      "ext4",
      "storage"
    ],
    "flow": {
      "title": "Inode exhaustion with free blocks",
      "steps": [
        {
          "t": "Uploads fail with No space left on device",
          "d": "ENOSPC appears on new file creates, while writes to existing files still succeed.",
          "k": "check"
        },
        {
          "t": "df -h shows 43 percent used",
          "d": "Block usage looks healthy, so the block view alone hides the cause.",
          "k": "cmd"
        },
        {
          "t": "df -i shows IFree 0",
          "d": "The inode table is full, which also returns ENOSPC.",
          "k": "cmd"
        },
        {
          "t": "Raise the root reserve with tune2fs -m",
          "d": "Reserved blocks do not explain a volume with 110G of free blocks.",
          "k": "bad"
        },
        {
          "t": "Count files per spool directory",
          "d": "One producer directory holds millions of single-event files.",
          "k": "cmd"
        },
        {
          "t": "Batch the producer, verify uploads, archive",
          "d": "Stop the growth first, then remove old files only after confirming uploads.",
          "k": "cmd"
        },
        {
          "t": "IUse falls and new files create again",
          "d": "Inode use drops and uploads succeed over the next ingest cycles.",
          "k": "ok"
        }
      ]
    },
    "sources": [
      {
        "title": "df(1) - Linux manual page",
        "url": "https://man7.org/linux/man-pages/man1/df.1.html"
      },
      {
        "title": "statfs(2) - Linux manual page",
        "url": "https://man7.org/linux/man-pages/man2/statfs.2.html"
      }
    ]
  },
  {
    "id": "L23",
    "cat": "linux",
    "difficulty": "expert",
    "company": "Walmart-style",
    "title": "Proxy outbound connects fail at peak",
    "scenario": "A store-edge API proxy calls a pricing service on port 8443 and opens about 600 new outbound connections per second at the peak of a retail sale, with no keepalive pooling. Around the peak, connect() fails with Cannot assign requested address, but the pricing service is healthy. ss -s shows about 27400 sockets in TIME-WAIT, and sysctl net.ipv4.ip_local_port_range reads 32768 60999. The pricing service's own logs show no errors.",
    "question": "What is the most likely cause, and what is the safest first change?",
    "options": [
      "Closed connections sit in TIME-WAIT and exhaust the ephemeral ports to one destination, so pool and reuse keepalive connections first, and widen ip_local_port_range only as a bounded step.",
      "The proxy needs larger socket buffers, so the fix is to double the tcp_rmem and tcp_wmem maximums on every node in the store fleet.",
      "The pricing service stopped listening on 8443, so the fix is to restart it and then retry the failed connections from the proxy.",
      "Reverse path filtering drops the return packets, so the fix is to set net.ipv4.conf.all.rp_filter to 0 on the proxy and reboot it during the next window, then confirm connect errors stop across every store-edge proxy node."
    ],
    "answer": 0,
    "why": [
      "Correct: each outbound connection needs a free local port for its destination, and sockets in TIME-WAIT keep theirs for about 60 seconds. At 600 connects per second, the 28232 ports in the range run short, so pooling cuts churn and a bounded range change adds headroom.",
      "Wrong: socket buffer sizes control throughput and memory per connection. They do not allocate ephemeral ports, so raising them leaves the connect error unchanged, which is the misconception.",
      "Wrong: a stopped listener returns connection refused, and the scenario says the pricing service is healthy. Blaming the server for a client-side port error is the misconception.",
      "Wrong: reverse path filtering affects inbound packets, and the connect error comes from the local port table before any reply arrives. Disabling it would be an unsafe change with no effect on the error."
    ],
    "explanation": "A TCP connection is identified by four values: source address, source port, destination address and destination port. When a client opens a connection, the kernel picks a free ephemeral source port from ip_local_port_range. The default range runs from 32768 to 60999, which is 28232 ports for one local address. When no port is free for the chosen destination, connect() fails with Cannot assign requested address.\n\nPorts are not freed the moment the application closes its socket. The side that closes first enters TIME-WAIT, which keeps the four-value tuple so that late packets are not mistaken for a new connection. On Linux that state lasts a fixed period, commonly 60 seconds. The arithmetic is short: 28232 ports divided by 60 seconds gives about 470 new connections per second to one destination before the pool runs dry. The peak here is about 600, so the pool runs out during the peak and recovers after it.\n\nTo confirm, run ss -s and read the TIME-WAIT count, which here is about 27400 against 28232 ports. Then run ss -tan state time-wait with a destination filter to see the tuples. Check sysctl net.ipv4.ip_local_port_range and net.ipv4.tcp_tw_reuse. Confirm that the errors line up with the peak, and that the pricing service itself is healthy.\n\nTo fix it in steps, the safest first change is to stop the churn. Keep connections alive and pool them in the proxy, so each request reuses an open connection instead of opening a new one. That cuts the rate of new tuples without touching kernel settings. If headroom is still short, widen the range in one bounded step, for example 15000 60999, which gives one even and one odd bound as the kernel documentation recommends. Leave tcp_tw_reuse alone unless a network expert has reviewed it, because the kernel documentation says it should not be changed without expert advice.\n\nTo prevent recurrence, alert on the TIME-WAIT count against the port range, and load test the proxy at the peak request rate before each sale event.",
    "commands": [
      "ss -s",
      "ss -tan state time-wait '( dport = :8443 )'",
      "sysctl net.ipv4.ip_local_port_range net.ipv4.tcp_tw_reuse",
      "sudo sysctl -w net.ipv4.ip_local_port_range='15000 60999'"
    ],
    "tags": [
      "linux",
      "tcp",
      "ephemeral-ports",
      "time-wait",
      "networking"
    ],
    "flow": {
      "title": "Ephemeral port pool exhausted at peak",
      "steps": [
        {
          "t": "connect fails: Cannot assign requested address",
          "d": "Errors cluster at peak traffic while the pricing service stays healthy.",
          "k": "check"
        },
        {
          "t": "ss -s: about 27400 TIME-WAIT",
          "d": "Closed sockets still hold their port tuples to the destination.",
          "k": "cmd"
        },
        {
          "t": "Port range 32768 to 60999 is 28232 ports",
          "d": "About 470 connects per second is the ceiling at a 60 second hold.",
          "k": "cmd"
        },
        {
          "t": "Raise tcp_rmem and tcp_wmem",
          "d": "Socket buffers do not allocate ports, so the connect error stays.",
          "k": "bad"
        },
        {
          "t": "Enable keepalive pooling in the proxy",
          "d": "Reusing connections cuts the rate of new tuples to the pricing service.",
          "k": "cmd"
        },
        {
          "t": "Widen port range in one bounded step",
          "d": "Set 15000 60999 with checks, and leave tcp_tw_reuse for expert review.",
          "k": "cmd"
        },
        {
          "t": "TIME-WAIT stays low, no connect errors",
          "d": "Port use stays under the range through the next peak event.",
          "k": "ok"
        }
      ]
    },
    "sources": [
      {
        "title": "IP Sysctl \u2014 The Linux Kernel documentation",
        "url": "https://www.kernel.org/doc/html/latest/networking/ip-sysctl.html"
      }
    ]
  },
  {
    "id": "L24",
    "cat": "linux",
    "difficulty": "hard",
    "company": "General",
    "title": "API slows with no code change, steal high",
    "scenario": "A JSON API runs on an 8 vCPU cloud virtual machine. Over three weeks the code path has not changed, but p95 latency rose from 80 ms to 260 ms. vmstat 1 5 shows the st column between 18 and 24, while us and sy look normal. The application's cgroup shows no CPU throttling, and the team's dashboards show no new traffic.",
    "question": "What is the most likely cause, and what is the right first action?",
    "options": [
      "The last release added a garbage collection regression, so roll back the release and tune the heap size of the runtime to restore the old latency, then compare p95 against the previous build on the same hosts.",
      "Disk I/O wait is inflating latency, so the fix is to move the database to a larger volume tier and add read replicas to the same VM family.",
      "The hypervisor is withholding CPU from this VM, so steal time rises with no code change; confirm it on every vCPU, then move the workload to another host rather than tuning the app.",
      "Steal time is the guest's own idle time, so it can be ignored, and the fix is to lower the CPU request for the pod until the scheduler packs it tighter onto the same node pool, with fewer neighbours to compete with."
    ],
    "answer": 2,
    "why": [
      "Wrong: a code regression would raise user time, and the scenario shows us and sy normal with no release in three weeks. Blaming the code is the misconception.",
      "Wrong: iowait is a separate column from st, and the scenario reports no disk waits. Reading steal as disk latency is the misconception.",
      "Correct: steal counts time a vCPU had work but the hypervisor ran something else, so a rising st with flat code paths points at the host. Confirm on every vCPU, then move the workload instead of tuning the app.",
      "Wrong: steal is time a vCPU was runnable but not running, and idle time is not counted as steal. Lowering the request does not give the VM more host CPU, which is the misconception."
    ],
    "explanation": "On a virtual machine, the guest kernel accounts CPU time in categories such as user, system, idle, iowait and steal. Steal is the time a virtual CPU had work it could run, but the hypervisor ran some other tenant or host task on the physical CPU instead. The guest cannot run during that time, so every request that needs the CPU waits longer, even though the guest code has not changed. The /proc/stat file exposes steal in its cpu lines, and the KVM steal-time structure counts steal in nanoseconds only while the virtual CPU had work to do, so idle time is not reported as steal.\n\nThe pattern in this scenario is the signature: latency rose, the code path is unchanged, user and system time look normal, and st is high. To confirm, run vmstat 1 5 and read the st column, then run mpstat -P ALL 1 5 to see whether steal is high on every vCPU or only on one. Uniform steal across vCPUs points at the host. Also check for throttling with cat /sys/fs/cgroup/cpu.stat, because a cgroup CPU limit is a different cause. Throttling comes from your own quota, while steal comes from the hypervisor, and the two need different fixes.\n\nTo fix it, first measure and record the steal percentage, so you can show the provider the evidence. The safest action on the workload is to move it: replace the instance from its image in another placement, or use the provider's tooling to move the VM to a host with less contention, then re-measure. Do not tune the application to compensate, because the app is not the cause, and a lower CPU request does not give the VM more physical CPU time.\n\nTo prevent recurrence, alert on steal percentage as well as on latency, and treat sustained steal above your agreed threshold as a platform issue to escalate. Consider a larger or dedicated instance type for latency-sensitive services.",
    "commands": [
      "vmstat 1 5",
      "mpstat -P ALL 1 5",
      "grep '^cpu ' /proc/stat",
      "cat /sys/fs/cgroup/cpu.stat",
      "top -bn1 | head -5"
    ],
    "tags": [
      "linux",
      "virtualization",
      "cpu",
      "steal-time",
      "cloud"
    ],
    "flow": {
      "title": "Steal time from the hypervisor",
      "steps": [
        {
          "t": "p95 rose from 80 ms to 260 ms",
          "d": "Latency rose with no code change and no new traffic.",
          "k": "check"
        },
        {
          "t": "vmstat 1 5: st between 18 and 24",
          "d": "Steal is high while us and sy look normal.",
          "k": "cmd"
        },
        {
          "t": "cat cpu.stat shows no throttling",
          "d": "The cgroup limit is not what holds the process back.",
          "k": "cmd"
        },
        {
          "t": "Roll back and tune the GC heap",
          "d": "The code path is unchanged, so rolling back changes nothing.",
          "k": "bad"
        },
        {
          "t": "mpstat -P ALL: steal on every vCPU",
          "d": "Uniform steal across vCPUs points at the host, not one thread.",
          "k": "cmd"
        },
        {
          "t": "Move the VM workload to another host",
          "d": "Replace the instance in another placement, then re-measure steal.",
          "k": "cmd"
        },
        {
          "t": "st near zero, p95 back near 80 ms",
          "d": "Latency returns to baseline once the VM gets its full CPU time.",
          "k": "ok"
        }
      ]
    },
    "sources": [
      {
        "title": "The /proc Filesystem \u2014 The Linux Kernel documentation",
        "url": "https://www.kernel.org/doc/html/latest/filesystems/proc.html"
      },
      {
        "title": "KVM-specific MSRs \u2014 The Linux Kernel documentation",
        "url": "https://www.kernel.org/doc/html/latest/virt/kvm/x86/msr.html"
      }
    ]
  },
  {
    "id": "L25",
    "cat": "linux",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Service hits Too many open files after an hour",
    "scenario": "A device-gateway service runs as a systemd unit and logs Too many open files (EMFILE) about an hour after each restart, when the connection count climbs under load. An engineer checks ulimit -n in an interactive shell and sees 1048576, so the limit looks fine. cat /proc/PID/limits for the service's main process shows Max open files with a soft limit of 1024 and a hard limit of 524288. The unit file sets no LimitNOFILE.",
    "question": "Why does the service hit the limit when the shell limit is high, and what is the correct fix?",
    "options": [
      "The shell limit is wrong, so the fix is to add ulimit -n 1048576 to /etc/profile and log in again on the host.",
      "The kernel fs.file-max setting is too low, so raising fs.file-max with sysctl is the correct fix for this one process.",
      "The service gets its limits from its unit, not from the interactive shell, so it runs with the soft default of 1024; set LimitNOFILE= in a drop-in, then daemon-reload and restart the unit.",
      "The service runs as root, so the descriptor limit should not apply, and the fix is to confirm that the unit runs as root."
    ],
    "answer": 2,
    "why": [
      "Wrong: the interactive shell limit does not apply to a systemd service, so editing a profile changes nothing for it. Assuming the shell and the service share limits is the misconception.",
      "Wrong: fs.file-max caps descriptors system-wide, and the failure is the per-process soft limit of 1024. Raising the system total leaves this process unchanged, which is the misconception.",
      "Correct: RLIMIT_NOFILE is set per process, and systemd applies LimitNOFILE= to the executed service. A drop-in changes only this unit, and a restart applies it to the new main process, so the check after the restart is the proof.",
      "Wrong: root is not exempt from the soft descriptor limit, so the unit still gets 1024 descriptors. Believing root bypasses per-process limits is the misconception."
    ],
    "explanation": "Every process has resource limits, and RLIMIT_NOFILE caps how many file descriptors it can hold open. Each limit has a soft value, which the kernel enforces, and a hard value, which the soft value cannot go above. When a process opens more descriptors than its soft limit allows, the call fails with EMFILE, Too many open files. The limit belongs to the process, so whatever starts the process sets it.\n\nAn interactive shell's ulimit -n only changes that shell and the commands started from it. A systemd service is started by the service manager, which applies the unit's LimitNOFILE= setting, or the manager default if the unit sets none. So the shell value tells you nothing about the service. The systemd documentation describes LimitNOFILE= as setting the soft and hard limits for the executed process, with the shell equivalent being ulimit -n. The value can be one number, which sets both, or a soft colon hard pair.\n\nTo confirm, read the running process rather than the shell. Get its PID with systemctl show -p MainPID, then check grep 'Max open files' on the limits file for that PID, and count open descriptors with ls /proc/PID/fd | wc -l. A count that climbs steadily toward the soft limit under load fits the failure. Also run systemctl show -p LimitNOFILE to see what the unit requests.\n\nTo fix it, add a drop-in for this unit only, with sudo systemctl edit device-gateway.service and a [Service] section that sets LimitNOFILE=65536. Then run sudo systemctl daemon-reload and restart the unit in a planned window, because the new limit applies only to the new main process. Verify with the limits file of the new PID. Do not raise fs.file-max as the fix, since that changes the system-wide total and not this process's soft limit.\n\nTo prevent recurrence, put descriptor counts on a dashboard with alerts at 70 percent of the soft limit, and check whether the count grows without bound, which would point to a leak rather than a low limit.",
    "commands": [
      "ulimit -n",
      "systemctl show -p LimitNOFILE device-gateway.service",
      "grep 'Max open files' /proc/$(systemctl show -p MainPID --value device-gateway.service)/limits",
      "sudo systemctl edit device-gateway.service",
      "sudo systemctl daemon-reload && sudo systemctl restart device-gateway.service"
    ],
    "tags": [
      "linux",
      "systemd",
      "file-descriptors",
      "ulimit",
      "limits"
    ],
    "flow": {
      "title": "Service soft limit 1024 under systemd",
      "steps": [
        {
          "t": "EMFILE after an hour under load",
          "d": "New connections fail once the service runs out of descriptors.",
          "k": "check"
        },
        {
          "t": "ulimit -n in the shell shows 1048576",
          "d": "That value belongs to the login shell, not to the running service.",
          "k": "cmd"
        },
        {
          "t": "Max open files: soft 1024, hard 524288",
          "d": "The service process has the soft default from its unit, not the shell value.",
          "k": "cmd"
        },
        {
          "t": "Raise fs.file-max system-wide",
          "d": "fs.file-max is the system total, so this process's soft limit stays at 1024.",
          "k": "bad"
        },
        {
          "t": "Add LimitNOFILE=65536 in a drop-in",
          "d": "The drop-in changes this unit only and leaves other services alone.",
          "k": "cmd"
        },
        {
          "t": "daemon-reload, then restart the unit",
          "d": "The restart applies the new limit to the new main process.",
          "k": "cmd"
        },
        {
          "t": "Open descriptors steady below 65536",
          "d": "The count stays well under the new limit through several peak hours.",
          "k": "ok"
        }
      ]
    },
    "sources": [
      {
        "title": "systemd.exec",
        "url": "https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html"
      }
    ]
  },
  {
    "id": "L26",
    "cat": "linux",
    "difficulty": "hard",
    "company": "Yahoo-style",
    "title": "Workers stuck in D state after NFS failover",
    "scenario": "Fourteen batch workers read a corpus from an NFS export mounted at /mnt/corpus with the options rw,hard,proto=tcp,timeo=600,retrans=2. At 03:12 the NFS server failed over, and the outage lasted about 90 seconds. Afterwards the job made no progress. ps shows fourteen worker processes in state D, and the kernel log repeats messages saying the NFS server is not responding and the client is still trying. A TCP connect to port 2049 succeeds again, but the workers have not resumed.",
    "question": "Why are the workers stuck, and what is the safest response?",
    "options": [
      "Hard mounts retry timed-out NFS requests indefinitely, so workers may sit in D; confirm fresh NFS operations complete and retransmits stop growing, then let pending calls finish before disruptive recovery.",
      "The workers ran out of memory during failover, so the kernel froze them, and the fix is to raise the memory limit on the job.",
      "The NFS client cache filled up during the outage, so the fix is to unmount the corpus and remount it with a larger cache size immediately, even while the workers still hold open files, and restart the workers after it.",
      "The hard option corrupted the corpus during failover, so the fix is to switch the mount to soft and rerun the whole job from the first file after the remount completes, with the new settings and no checksum check."
    ],
    "answer": 0,
    "why": [
      "Correct: a hard mount retries timed-out requests without limit, so workers may show D while they wait on NFS. D alone does not prove a signal would fail, so restore and verify real service first; disruptive recovery is a later step.",
      "Wrong: the scenario shows no memory pressure or OOM events, and the processes are waiting for NFS I/O, not for memory. Blaming memory is the misconception.",
      "Wrong: the NFS client cache is not what makes a process wait on a server. Unmounting while processes hold open files fails or hangs, so the remedy would make the outage worse, which is the misconception.",
      "Wrong: the hard option retries and does not corrupt data, while soft is the setting that can cause silent corruption on writes. Switching to soft mid-job and rerunning is the misconception."
    ],
    "explanation": "NFS is a network filesystem: a read or write is a request to the server, and the client kernel waits for the reply. The mount option that decides what happens when the server stops answering is hard or soft. With the hard option, which is also the default when no recovery option is given, the client retries timed-out requests and does not give up on its own, so the calling process waits until the server responds or the mount is changed. That is the intended behaviour for data integrity, because a request is not silently dropped.\n\nWith soft or softerr, the client gives up after the number of retransmissions set by retrans and returns an error to the application. For soft that error is EIO, and for softerr it is ETIMEDOUT. The nfs man page warns that a soft timeout can cause silent data corruption, because an application may not check the error and may treat a failed write as complete. So soft trades integrity for responsiveness, which makes it the wrong default for a corpus job that must read every file exactly.\n\nIn this incident the outage lasted about 90 seconds, and the hard setting meant the workers kept retrying through it. While it waits, a worker may show state D in ps, which means it is in a kernel wait on NFS. Whether a signal can end such a wait depends on the specific kernel path, so D alone does not prove that SIGKILL would be ineffective. The first step is therefore to restore the server path, not to escalate to kills or unmounts.\n\nTo confirm, run findmnt on the mount point to read the live options, and nfsstat -m for the client view of the mount. Check TCP reachability with nc -zv to port 2049, but treat that only as reachability. An ordinary read of a file on the mount may be served from the client cache, so it proves nothing about server health. Look instead for fresh server operations: kernel log lines saying the server is not responding and then OK, per-mount timeout and retransmit counters from nfsiostat or the mount entry in /proc/self/mountstats that stop growing, and a fresh uncached operation such as creating and removing a small probe file in a scratch directory on the export. Run any such access in an isolated diagnostic process under timeout -k 5 10, which sends TERM and then KILL. Even so, a process stuck in an unkillable kernel wait cannot be given an absolute userspace deadline, so timeout alone never guarantees a bounded check.\n\nTo fix it safely, restore the NFS server or its failover target, verify fresh service with the probe and with retry counters that have stopped growing, and wait for the workers to leave D. Do not declare recovery because a cached read such as head succeeds. Only if they stay stuck after fresh NFS operations succeed should a disruptive recovery be considered, planned with the job owners. Do not switch the mount to soft as a quick fix. After the job completes, check each output file against its source checksum, because any write interrupted at failover must be verified.\n\nTo prevent recurrence, monitor server reachability and mount response time, plan failover windows with the job owners, and decide whether a read-only corpus could use a different mount strategy.",
    "commands": [
      "findmnt -t nfs4 -o TARGET,SOURCE,OPTIONS",
      "nfsstat -m",
      "nc -zv nfs-server.corp 2049",
      "nfsiostat 5 3 /mnt/corpus",
      "grep -A 40 'mounted on /mnt/corpus' /proc/self/mountstats | head -40",
      "timeout -k 5 10 sh -c 'touch /mnt/corpus/tmp-probe/p.$$ && rm -f /mnt/corpus/tmp-probe/p.$$'; echo exit=$?",
      "ps -eo pid,stat,wchan:32,cmd | awk '$2 ~ /^D/'",
      "sudo dmesg | grep -i nfs | tail -5"
    ],
    "tags": [
      "linux",
      "nfs",
      "mounts",
      "hung-tasks",
      "storage"
    ],
    "flow": {
      "title": "Hard NFS mount holds workers",
      "steps": [
        {
          "t": "14 workers stop after the 90 s failover",
          "d": "The job makes no progress even after TCP connects to port 2049 again.",
          "k": "check"
        },
        {
          "t": "findmnt shows the mount is hard",
          "d": "A hard mount retries indefinitely, so the client keeps waiting for replies.",
          "k": "cmd"
        },
        {
          "t": "ps shows 14 processes in state D",
          "d": "D shows a kernel wait on NFS; it does not prove a signal would fail.",
          "k": "cmd"
        },
        {
          "t": "Remount soft to fail fast",
          "d": "Soft returns EIO and risks silent corruption on in-flight writes.",
          "k": "bad"
        },
        {
          "t": "nc -zv to port 2049 connects",
          "d": "TCP reachability only; pending NFS requests may still wait or fail.",
          "k": "cmd"
        },
        {
          "t": "Fresh probe on the mount completes",
          "d": "A create and remove under timeout -k returns, and retry counters stop growing.",
          "k": "cmd"
        },
        {
          "t": "D state clears and the job resumes",
          "d": "Workers leave D state, and checksums match after the job completes.",
          "k": "ok"
        }
      ]
    },
    "sources": [
      {
        "title": "nfs(5) - Linux manual page",
        "url": "https://man7.org/linux/man-pages/man5/nfs.5.html"
      }
    ]
  },
  {
    "id": "L27",
    "cat": "linux",
    "difficulty": "expert",
    "company": "Walmart-style",
    "title": "Write latency stalls every 30 seconds",
    "scenario": "An inventory write service on a 64 GiB host has p99 write latency spikes of 1.5 to 2 seconds that recur about every 30 seconds, regardless of traffic. The host runs vm.dirty_ratio at 20 and vm.dirty_background_ratio at 10, with vm.dirty_bytes and vm.dirty_background_bytes both at 0, so the ratios are in effect. The team computed the effective limits from dirtyable memory of about 47 GiB: roughly 9.4 GiB for forced writeback at dirty_ratio, and roughly 4.7 GiB for background flushing. During spikes, /proc/meminfo Dirty samples reach 9.6 to 11.6 GiB and Writeback rises, vmstat shows processes in I/O wait, and stalled writer stacks show balance_dirty_pages. Swap-in and swap-out counters stay at zero.",
    "question": "What is the most likely cause of the stalls, and what is the safest first change?",
    "options": [
      "Swap is thrashing because swappiness is set too high on the inventory hosts, so the fix is to set vm.swappiness to 0 on every host immediately and restart the inventory writers.",
      "The kernel is compacting memory to build huge pages, so the fix is to disable transparent huge pages on the host and reboot it in the next maintenance window.",
      "The RAID controller write cache is full, so the fix is to replace the battery backup unit on the controller and rebuild the array before the next peak.",
      "Dirty data crossed dirty_ratio, so writers flush synchronously; verify the limit, then trial a lower background threshold if storage keeps up."
    ],
    "answer": 3,
    "why": [
      "Wrong: the scenario shows zero swap-in and swap-out, so swap is not involved. Reaching for swappiness is the misconception here.",
      "Wrong: compaction shows up as allocation stalls, but the stalled stacks show balance_dirty_pages, which is writer throttling on dirty data. Disabling THP is the misconception in this case.",
      "Wrong: no controller or battery signal appears in the scenario, and dirty pages are a host page cache state, not a controller queue. Replacing hardware without evidence is the misconception.",
      "Correct: Dirty samples passed the computed dirty_ratio limit, so writers were forced to flush and stalled. A lower background threshold starts flushing earlier, but it helps only if storage can keep up, so it is a staged experiment, not a guaranteed cure."
    ],
    "explanation": "When an application writes a file, the kernel usually copies the data into the page cache and marks those pages dirty. The write call returns quickly, and background flusher threads write the dirty pages to disk later. Two thresholds control this. The background ratio sets the level, as a percentage of available memory, at which flusher threads start writing dirty data out. The dirty ratio is a higher level. Once dirty data passes it, a process that is generating writes must start writeback itself, so that writer stalls until the level drops.\n\nThe effective limits come from dirtyable memory, the free plus reclaimable pages the kernel can use for file data, rather than from total RAM. In this scenario the team measured about 47 GiB of dirtyable memory. With vm.dirty_bytes and vm.dirty_background_bytes at 0, the ratios are in effect: dirty_ratio 20 gives a forced-writeback limit of about 9.4 GiB, and dirty_background_ratio 10 gives a background start point of about 4.7 GiB. Dirty samples of 9.6 to 11.6 GiB are above the forced limit, so writers that generate writes are made to flush themselves, and their stacks show balance_dirty_pages. The stall repeats each time dirty data climbs back over the limit. Large batches also mean the device sees long bursts of writes, which queue every other write behind them.\n\nTo confirm, read grep -E 'Dirty|Writeback' on /proc/meminfo in a loop during a spike, read the sysctl values including the byte settings, and check vmstat 1 10 for blocked processes and wa. Use iostat -x 1 5 for device utilisation and await, and sample the stalled stacks for balance_dirty_pages. If the stalls line up with Dirty samples above the computed forced limit, the cause is confirmed. Swap counters at zero rule out swap.\n\nTo fix it in steps, first measure what the storage can sustain. If device throughput is below the write rate, a lower background threshold only starts the same backlog earlier. If storage keeps up, trial a lower threshold on one host, for example vm.dirty_background_bytes at 1073741824 (1 GiB) in place of the ratio, since the byte form replaces the ratio and the two are not set together. Watch the spike pattern for a full day before changing other hosts, then persist the value in a file under /etc/sysctl.d once it is proven. The benefit depends on the storage, so this is not a guaranteed cure.\n\nTo prevent recurrence, graph Dirty against the limits computed from dirtyable memory, and alert when Dirty stays near the forced-writeback limit for several minutes.",
    "commands": [
      "grep -E 'Dirty|Writeback:' /proc/meminfo",
      "sysctl vm.dirty_ratio vm.dirty_background_ratio vm.dirty_bytes vm.dirty_background_bytes",
      "vmstat 1 10",
      "iostat -x 1 5",
      "sudo sysctl -w vm.dirty_background_bytes=1073741824"
    ],
    "tags": [
      "linux",
      "memory",
      "writeback",
      "page-cache",
      "latency"
    ],
    "flow": {
      "title": "Dirty page writeback stalls writers",
      "steps": [
        {
          "t": "Write p99 spikes 1.5 to 2 s every 30 s",
          "d": "Stalls recur on a fixed cycle, independent of traffic peaks.",
          "k": "check"
        },
        {
          "t": "meminfo: Dirty samples up to 11.6 GiB",
          "d": "Dirty samples pass the computed dirty_ratio limit of about 9.4 GiB.",
          "k": "cmd"
        },
        {
          "t": "vmstat 1 10 shows wa and blocked tasks",
          "d": "Processes sit in I/O wait while the flush drains dirty pages.",
          "k": "cmd"
        },
        {
          "t": "Lower swappiness to 0",
          "d": "Swap counters are zero, so swap is not what stalls the writers.",
          "k": "bad"
        },
        {
          "t": "Trial background limit if storage keeps up",
          "d": "Check device throughput first, then try 1 GiB on one host.",
          "k": "cmd"
        },
        {
          "t": "Stalls gone; Dirty stays below the limit",
          "d": "Writer latency stays flat across several 30 second cycles.",
          "k": "ok"
        }
      ]
    },
    "sources": [
      {
        "title": "Documentation for /proc/sys/vm/ \u2014 The Linux Kernel documentation",
        "url": "https://www.kernel.org/doc/html/latest/admin-guide/sysctl/vm.html"
      }
    ]
  },
  {
    "id": "L28",
    "cat": "linux",
    "difficulty": "expert",
    "company": "Yahoo-style",
    "title": "Shard memory access slow after restart",
    "scenario": "Query workers for search shard 7 run on a two-socket host with NUMA nodes 0 and 1. After a restart, p99 query latency rose by about 35 percent, while CPU load and network traffic stayed flat. vmstat shows no swap activity. numastat -p for the shard process reports about 14.2 GiB of its memory on node 0 and about 0.3 GiB on node 1. The index loader ran on node 0 cores at startup, and a launch script pins the query workers to node 1 cores.",
    "question": "Why is the shard slower after the restart, and what is the safest fix?",
    "options": [
      "The host is swapping to node 1 under load, so the fix is to add swap space on node 1 and raise vm.swappiness to 60.",
      "The index was loaded on node 0, so its pages sit there, while query workers on node 1 read it across the interconnect; pin workers and memory to one node, or restart the loader on node 1 in a controlled rollout.",
      "The host has hyperthreading enabled, so sibling threads share caches, and the fix is to disable SMT on every shard server and reboot the whole fleet at once.",
      "The NIC interrupts are pinned to node 0, so the network softirqs compete with the loader, and the fix is to move every IRQ queue's affinity to node 1 across the whole fleet at once and to retune the NIC ring sizes on every host."
    ],
    "answer": 1,
    "why": [
      "Wrong: vmstat shows no swap activity, and the symptom is where memory is placed across nodes, not swap pressure. Adding swap misreads a locality problem as a capacity problem.",
      "Correct: with local allocation, pages go to the node where the allocating thread ran, so the loader placed the index on node 0. Workers on node 1 reach it across the interconnect, which is slower, and binding workers and memory to one node removes that cross-node path.",
      "Wrong: SMT shares core resources between sibling threads, but it does not decide which NUMA node holds the index. Disabling SMT across the fleet is the misconception, and it would also cut capacity.",
      "Wrong: the network stayed flat, and interrupt placement does not move the index pages. A fleet-wide IRQ change touches a different subsystem from the one showing the symptom, which is the misconception."
    ],
    "explanation": "A NUMA host has several memory nodes, and each CPU socket has local memory that it reaches quickly. Memory on another node is still reachable, but the access crosses the interconnect between sockets and takes longer. A thread that repeatedly reads remote pages therefore sees higher latency, with the same CPU and network load. Under Linux's default policy during normal running, a page is allocated on the node where the allocating thread is running, and falls back to another node only when the local one cannot satisfy the request. So where the data lands depends on which thread first touches it.\n\nIn this incident the index loader ran on node 0 cores and touched the index, so most of the memory sits on node 0. The query workers were later pinned to node 1 cores, so each lookup reads across the interconnect. numastat -p for the shard process shows the split: about 14.2 GiB on node 0 and about 0.3 GiB on node 1. The numa_hit, numa_miss and numa_foreign counters in system numastat count allocations, not reads, so they help spot allocation drift but not the read path. The per-process layout is the key evidence here.\n\nTo confirm, run numactl --hardware to see the nodes, the CPUs on each node and the distance table, and lscpu for the NUMA topology. Use numastat -p with the shard PID to see the memory split, and taskset -pc PID to see the CPU affinity of the process. A large share of the memory on a node the workers never run on confirms the mismatch.\n\nTo fix it, the safest route is to bind the workers and their memory to the same node, using numactl --cpunodebind and --membind in the launch script, and to verify with numastat -p after a restart. The alternative is to restart the loader while pinned to node 1, so the index is first touched there. Either change means a controlled restart of one shard at a time, with latency measured before and after. Interleaving pages across nodes is another option for a shared index, but it changes the latency profile for every thread, so test it first.\n\nTo prevent recurrence, record each shard's node placement in the launch configuration, and add a post-restart check that numastat -p shows the expected node split before the shard takes traffic.",
    "commands": [
      "numactl --hardware",
      "lscpu | grep -i numa",
      "numastat -p 4312",
      "taskset -pc 4312",
      "sudo numactl --cpunodebind=1 --membind=1 ./index-server --shard 7"
    ],
    "tags": [
      "linux",
      "numa",
      "memory",
      "latency",
      "performance"
    ],
    "flow": {
      "title": "Index pages on the wrong NUMA node",
      "steps": [
        {
          "t": "Shard 7 p99 up about 35 percent",
          "d": "Latency rose after a restart while CPU, network and swap stayed flat.",
          "k": "check"
        },
        {
          "t": "numastat -p: 14.2 GiB on node 0",
          "d": "Most of the index sits on node 0, away from the workers.",
          "k": "cmd"
        },
        {
          "t": "taskset shows workers on node 1 CPUs",
          "d": "The query threads run on node 1 and read the index across the interconnect.",
          "k": "cmd"
        },
        {
          "t": "Add swap and raise swappiness",
          "d": "No swap activity is reported, so swap does not explain the slowdown.",
          "k": "bad"
        },
        {
          "t": "Bind workers and memory to node 1",
          "d": "Restart the shard with cpunodebind and membind in one controlled rollout.",
          "k": "cmd"
        },
        {
          "t": "numastat -p shows index on one node",
          "d": "Memory placement matches the workers and p99 returns to baseline.",
          "k": "ok"
        }
      ]
    },
    "sources": [
      {
        "title": "NUMA Memory Policy \u2014 The Linux Kernel documentation",
        "url": "https://www.kernel.org/doc/html/latest/admin-guide/mm/numa_memory_policy.html"
      },
      {
        "title": "numastat(8) - Linux manual page",
        "url": "https://man7.org/linux/man-pages/man8/numastat.8.html"
      }
    ]
  },
  {
    "id": "L29",
    "cat": "linux",
    "difficulty": "hard",
    "company": "General",
    "title": "Manual start refused after restart loop",
    "scenario": "A device-sync service is set to Restart=always with RestartSec=1, StartLimitIntervalSec=30 and StartLimitBurst=5. Its binary reads a configuration file at startup. After a config push removed that file, the application exited with status 1 on every start. Starts at about 0, 1, 2, 3 and 4 seconds all failed, and the attempt near 5 seconds was rejected, so systemctl status now shows failed with Result start-limit-hit. At about 20 seconds an engineer restored the file and ran systemctl start device-sync.service, which failed at once with Start request repeated too quickly.",
    "question": "Why does the manual start fail immediately, and what is the right sequence?",
    "options": [
      "The unit file is corrupt and cannot be parsed, so the fix is to delete the unit, recreate it from a blank template, and reload systemd before any start attempt is made on the host.",
      "The start limit also covers manual starts, so fix the fault, then run systemctl reset-failed before starting again; a bigger burst only hides the failure.",
      "The host has run out of process IDs, so the fix is to reboot the machine to clear the process table, then start the unit once by hand with systemctl start and watch the journal.",
      "Restart=always stops manual starts from working, so the fix is to change Restart to no, wait for a timer to run the unit, and avoid systemctl start entirely on this host."
    ],
    "answer": 1,
    "why": [
      "Wrong: the status shows start-limit-hit, not a parse failure, and a blank replacement unit would drop the real settings. Deleting unit files in an incident is the misconception.",
      "Correct: systemd counts starts in the window, and a manual start counts too. Fix the crash cause first, verify it, then reset-failed clears the counter so the unit can start; raising the burst only hides a fault that repeats. A manual start after the window expires can succeed without it.",
      "Wrong: the scenario shows a rate limit inside systemd, not process table exhaustion, and rebooting a host is not needed to clear it. Assuming a reboot clears a unit rate limit is the misconception.",
      "Wrong: Restart= controls automatic restarts, but it does not exempt manual starts from the limit. Changing it to no and waiting for a timer is the misconception, and it leaves the fault in place."
    ],
    "explanation": "systemd can restart a service when it exits. Restart= controls automatic restarts, and RestartSec= sets the pause between them. To stop a service from spinning forever, systemd also applies a start rate limit. StartLimitIntervalSec sets the window, and StartLimitBurst sets how many starts are allowed inside it. This unit sets 30 seconds and 5 starts explicitly; the systemd defaults are 10 seconds and 5 starts. Once a unit exceeds the burst within the window, systemd refuses further starts and marks the unit failed with the result start-limit-hit.\n\nThe limit counts every start, including a manual one, not only the restarts that Restart= triggers. Here the automatic restarts used the five allowed starts at about 0, 1, 2, 3 and 4 seconds, and the attempt near 5 seconds was refused. The restore and the manual start at about 20 seconds fell inside the 30 second window, so systemd refused that start with Start request repeated too quickly, even though the file was back. The rate counter is held in memory and is cleared by systemctl reset-failed. A manual start after the 30 seconds have expired can succeed without reset-failed, but inside the window reset-failed is the reliable step. A timer or socket can also start the unit once the window has passed, but waiting it out is not a fix.\n\nTo confirm, run systemctl status device-sync.service and read the Active and Result lines. Then read the journal for the real crash with journalctl -u device-sync.service -n 50 --no-pager, which here shows the application's own exit with status 1 after it failed to read its configuration file. Check the limit settings with systemctl show -p Restart -p RestartUSec -p StartLimitBurst -p StartLimitIntervalUSec device-sync.service, so the window and count are known.\n\nTo fix it in order, restore the configuration file from configuration management, and confirm the fault is gone with a foreground run of the same command, watching for a clean start. Then clear the counter with sudo systemctl reset-failed device-sync.service and start the unit again. Check that it stays active and that the journal shows no new restart attempts. Do not raise StartLimitBurst to hide a crash that repeats on every start, because the loop would then keep consuming resources without ever succeeding.\n\nTo prevent recurrence, make config pushes validate required files before deploy, and review the restart policy of each unit so a fast-failing service does not loop at all.",
    "commands": [
      "systemctl status device-sync.service",
      "journalctl -u device-sync.service -n 50 --no-pager",
      "systemctl show -p Restart -p RestartUSec -p StartLimitBurst -p StartLimitIntervalUSec device-sync.service",
      "sudo systemctl reset-failed device-sync.service",
      "sudo systemctl start device-sync.service && systemctl is-active device-sync.service"
    ],
    "tags": [
      "linux",
      "systemd",
      "restart",
      "rate-limit",
      "services"
    ],
    "flow": {
      "title": "systemd start-limit-hit after a restart loop",
      "steps": [
        {
          "t": "Unit failed with start-limit-hit",
          "d": "The restart loop used its burst of 5 starts inside 30 seconds.",
          "k": "check"
        },
        {
          "t": "journalctl: app cannot read its config",
          "d": "The application itself exits with status 1 after failing to read its configuration file.",
          "k": "cmd"
        },
        {
          "t": "Show Restart and StartLimitBurst values",
          "d": "Restart=always with RestartSec=1 and a 30 second window explains the burst.",
          "k": "cmd"
        },
        {
          "t": "Raise StartLimitBurst to 100",
          "d": "A bigger burst hides a crash that repeats on every start.",
          "k": "bad"
        },
        {
          "t": "Restore config file, verify in foreground",
          "d": "Fix the fault first, then confirm one clean run of the same command.",
          "k": "cmd"
        },
        {
          "t": "reset-failed, then start the unit",
          "d": "reset-failed clears the rate counter so the manual start is allowed.",
          "k": "cmd"
        },
        {
          "t": "Unit stays active with no new restarts",
          "d": "The journal shows no repeated start attempts after the fix.",
          "k": "ok"
        }
      ]
    },
    "sources": [
      {
        "title": "systemd.unit",
        "url": "https://www.freedesktop.org/software/systemd/man/latest/systemd.unit.html"
      }
    ]
  },
  {
    "id": "L30",
    "cat": "linux",
    "difficulty": "hard",
    "company": "Apple-style",
    "title": "Alert says memory low, but nothing is short",
    "scenario": "A telemetry aggregator fleet of 64 GiB hosts fires an alert when free memory drops below 5 percent. On one host, free -h shows total 64Gi, used 6.0Gi, free 1.2Gi, buff/cache 56.8Gi and available 56Gi. /proc/meminfo shows Cached at 55.9 GiB and Buffers at 0.9 GiB. Swap is unused, and no OOM kills appear in the kernel log for the last 24 hours.",
    "question": "Is the host short of memory, and what should change?",
    "options": [
      "Yes, the host is out of memory, so add RAM to every node in the pool right away.",
      "Yes, drop caches every hour with echo 3 into drop_caches on each host to restore free memory.",
      "No, but enable swap and set vm.swappiness to 100 so the kernel pushes cache out early.",
      "No: MemAvailable is 56 GiB because most of the 56.8 GiB cache is reclaimable; change the alert to MemAvailable and watch PSI, swap-in and OOM events for real pressure."
    ],
    "answer": 3,
    "why": [
      "Wrong: free memory is low by design, since the page cache uses spare RAM, and MemAvailable says 56 GiB is usable. Buying RAM for a MemFree alert is the misconception.",
      "Wrong: dropping caches frees memory, but it throws away reclaimable cache that reads would reuse. A routine hourly drop is the misconception, and it slows reads.",
      "Wrong: swap is unused here, and the cache is reclaimable anyway, so more swap or a higher swappiness changes nothing useful. Adding swap to fix a low-free alert is the misconception.",
      "Correct: MemFree excludes cache, but the kernel's MemAvailable estimate shows 56 GiB usable for new applications without swapping. Alerting on MemAvailable and checking PSI, swap-in and OOM events separates real pressure from normal cache use."
    ],
    "explanation": "Linux uses spare RAM as page cache: file data read from disk is kept in memory in case it is needed again. Cached and Buffers therefore grow to fill memory that nothing else is using. The counter MemFree holds only pages that are completely unused, so on a busy host it is naturally small, even when the machine has plenty of memory it could give to a new application. An alert on MemFree therefore reads normal cache use as a shortage.\n\nThe kernel provides MemAvailable for this purpose. It is an estimate of how much memory a new application could take without swapping. It is calculated from MemFree, the reclaimable slab, the file LRU lists that hold cache, and the zone low watermarks, which keep a reserve for the kernel. The estimate accounts for the page cache the system needs to run well, and for slab items that cannot be reclaimed because they are in use. On this host, free -h shows 1.2 GiB free but 56 GiB available, which is the normal state of a cache-heavy host.\n\nTo confirm, read free -h and grep MemTotal, MemFree, MemAvailable and Cached in /proc/meminfo, then do the arithmetic: 56 GiB of 64 GiB available is about 87 percent. Next look for real pressure, which shows up as a falling MemAvailable together with activity in other signals: swap-in and swap-out in vmstat 1 5, memory pressure stalls in /proc/pressure/memory, and OOM kills in the kernel log through journalctl -k. None of these appear here, so there is no shortage.\n\nTo fix it, change the alert to MemAvailable as a percentage of MemTotal, for example below 10 percent for 15 minutes, and add a pressure alert based on PSI. Do not drop caches as a routine, because that discards useful data and makes reads slower until the cache refills. If real pressure appears later, respond with capacity and workload limits rather than cache tricks.\n\nTo prevent recurrence, relabel the dashboard panel so it shows available memory, and document that a low MemFree is expected on these hosts.",
    "commands": [
      "free -h",
      "grep -E 'MemTotal|MemFree|MemAvailable|^Cached' /proc/meminfo",
      "vmstat 1 5",
      "cat /proc/pressure/memory",
      "journalctl -k --since '24 hours ago' | grep -i 'out of memory'"
    ],
    "tags": [
      "linux",
      "memory",
      "page-cache",
      "alerting",
      "meminfo"
    ],
    "flow": {
      "title": "MemFree alert versus MemAvailable",
      "steps": [
        {
          "t": "Alert fires: free memory below 5 percent",
          "d": "The alert reads MemFree, which excludes reclaimable page cache.",
          "k": "check"
        },
        {
          "t": "free -h: 1.2Gi free, 56Gi available",
          "d": "MemAvailable is the kernel's estimate of memory new apps can use.",
          "k": "cmd"
        },
        {
          "t": "vmstat 1 5: si and so stay at 0",
          "d": "No swap-in or swap-out activity means no real memory pressure.",
          "k": "cmd"
        },
        {
          "t": "Drop caches on a schedule",
          "d": "Dropping caches discards cache that would be reused and slows reads.",
          "k": "bad"
        },
        {
          "t": "Check PSI and kernel OOM events",
          "d": "Stalls and OOM kills would be the real signs of exhaustion; neither appears.",
          "k": "cmd"
        },
        {
          "t": "Alert uses MemAvailable percent",
          "d": "Alerts fire only when available memory falls, which marks real pressure.",
          "k": "ok"
        }
      ]
    },
    "sources": [
      {
        "title": "The /proc Filesystem \u2014 The Linux Kernel documentation",
        "url": "https://www.kernel.org/doc/html/latest/filesystems/proc.html"
      }
    ]
  }
]);
