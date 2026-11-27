/* Packet City lessons: start and linux tracks (core module). ASCII only. */
(window.SRE_LESSONS = window.SRE_LESSONS || []).push(...[
  {
    id: 'ST01',
    module: 'core',
    track: 'start',
    order: 1,
    title: 'Welcome to Packet City',
    level: 'starter',
    minutes: 5,
    analogy: {
      uses: ['machine', 'kernel', 'process', 'cpu', 'memory', 'disk', 'network'],
      story: 'Picture one computer as a city called The City. City Hall is the kernel: it makes the rules and runs everything. Each business is a process with its own office. Workstations are CPU cores, office desks are memory, the warehouse is disk, and roads plus the post office are the network.',
      limits: 'Real machines have no citizens or roads. The picture stops at City Hall, because the kernel is code, not a boss, and a real disk or network card is far more complicated than a warehouse.'
    },
    bigIdea: 'Every later lesson zooms into one part of this map: processes, CPU, memory, disk or network.',
    diagram: {
      title: 'Packet City map: one machine',
      alt: 'Map of one City: City Hall (kernel) in the middle, businesses (processes) on the left, workstations above City Hall, office desks and the warehouse below, and a post office sending roads out to other cities on the right.',
      spec: {
        w: 760,
        h: 320,
        groups: [{ label: 'The City (machine)', x: 20, y: 20, w: 520, h: 284 }],
        nodes: [
          { id: 'biz', x: 40, y: 120, w: 140, h: 56, label: 'Businesses', sub: 'processes', kind: 'actor' },
          { id: 'hall', x: 240, y: 120, w: 150, h: 56, label: 'City Hall', sub: 'kernel', kind: 'core' },
          { id: 'ws', x: 240, y: 30, w: 150, h: 56, label: 'Workstations', sub: 'CPU cores', kind: 'tool' },
          { id: 'desk', x: 420, y: 220, w: 110, h: 56, label: 'Office desks', sub: 'memory', kind: 'store' },
          { id: 'wh', x: 40, y: 220, w: 140, h: 56, label: 'Warehouse', sub: 'disk', kind: 'store' },
          { id: 'post', x: 590, y: 120, w: 150, h: 56, label: 'Post office', sub: 'network', kind: 'net' },
          { id: 'out', x: 590, y: 230, w: 150, h: 56, label: 'Other cities', sub: 'other machines', kind: 'actor' }
        ],
        edges: [
          { from: 'biz', to: 'hall', label: 'asks' },
          { from: 'hall', to: 'ws', label: 'assigns' },
          { from: 'hall', to: 'desk', label: 'reserves' },
          { from: 'hall', to: 'wh', label: 'fetches' },
          { from: 'hall', to: 'post', label: 'sends' },
          { from: 'post', to: 'out', label: 'roads' }
        ]
      }
    },
    flow: [
      { t: 'One computer is one city', d: 'A single machine is The City, with its own rules, workers and roads. Nothing outside it runs on its behalf.' },
      { t: 'Businesses ask City Hall', d: 'Each business is a process. For roads, the warehouse and other shared resources it must ask City Hall, the kernel. It works in its own desk space directly.' },
      { t: 'City Hall assigns workstations', d: 'The kernel gives each process a turn on a CPU core, the workstations. Only as many jobs run at once as there are workstations.' },
      { t: 'Desks hold working papers', d: 'Memory, the office desks, holds what is in use right now. It is fast and limited. When a business leaves, its private desk space is handed back, while shared copies of files may stay as cache.' },
      { t: 'The warehouse keeps what lasts', d: 'Files and data that must survive a reboot sit on disk, the warehouse. Reaching it takes longer than reaching a desk.' },
      { t: 'Roads reach other cities', d: 'Network traffic leaves by the post office. A Region is many cities, such as nodes in a Kubernetes cluster, run together by one planning office.' }
    ],
    useCase: {
      title: 'Find the part of the City to inspect',
      scenario: 'An on-call engineer is paged at 02:10 because checkout responses slowed from about 200 ms to 4 seconds. The host has 4 CPU cores, 16 GB of RAM, a root disk that is 93 percent full, and one network interface. Before reading any deep lesson, the engineer checks each district of the City to decide where to look first, without changing anything.',
      walkthrough: [
        {
          say: 'Count the workstations. This tells you how many workers can run at the same instant.',
          cmd: { c: 'nproc', d: 'Prints the number of CPU cores this process may use.', priv: 'none', effect: 'read-only' },
          expect: 'Prints 4 on the host in this scenario.'
        },
        {
          say: 'Check the office desks, which is memory. Look at the Mem row for total and available space.',
          cmd: { c: 'free -h', d: 'Shows total, used and available RAM. The -h flag prints sizes such as 16Gi.', priv: 'none', effect: 'read-only' },
          expect: 'The Mem row shows about 16Gi total.'
        },
        {
          say: 'Check the warehouse. A nearly full disk can slow or stop work that writes data.',
          cmd: { c: 'df -h /', d: 'Shows size and usage of the filesystem that holds the root directory.', priv: 'none', effect: 'read-only' },
          expect: 'The Use% column shows 93% in this scenario.'
        },
        {
          say: 'Check the roads: list network interfaces and their state.',
          cmd: { c: 'ip -brief address', d: 'Lists each interface with its state and addresses in a short table.', priv: 'none', effect: 'read-only' }
        }
      ]
    },
    commands: [],
    pitfalls: [
      'Thinking one machine is one program. A City holds many businesses, each with its own office and permit.',
      'Treating the map as exact. It helps you pick a district, but real kernels, CPUs and networks have many more moving parts.'
    ],
    recap: [
      'One machine is one City: a kernel, processes, CPU, memory, disk and network.',
      'City Hall (the kernel) sets up the desks and controls the warehouse and roads for every business.',
      'Each later lesson zooms into one part of this map.'
    ],
    practice: [],
    sources: [
      { title: 'The Linux kernel documentation (overview of the kernel)', url: 'https://docs.kernel.org/' },
      { title: 'proc(5): per-process information the kernel exposes', url: 'https://man7.org/linux/man-pages/man5/proc.5.html' }
    ],
    tags: ['overview', 'map', 'machine', 'start']
  },
  {
    id: 'LX01',
    module: 'core',
    track: 'linux',
    order: 1,
    title: 'Businesses and the service counter',
    level: 'core',
    minutes: 7,
    analogy: {
      uses: ['process', 'syscall', 'fd', 'kernel', 'machine'],
      story: 'Inside The City, a business is a process with its own office, and it cannot walk into another business. When it needs the roads or the warehouse, it files a form at the Service counter. City Hall, the kernel, checks the form, does the work, and hands back a result or a refusal.',
      limits: 'A real process does not stand in a line, and the kernel is code that never gets tired. Many real processes also share one kernel at the same moment, which a single counter cannot show.'
    },
    bigIdea: 'A process cannot touch disk or network hardware itself. For those it asks the kernel through a system call, which returns a result or an error number. Its own memory is already mapped and used directly.',
    diagram: {
      title: 'One request through the service counter',
      alt: 'Four boxes left to right: a process (a business) sends a system call (the service counter) to the kernel (City Hall), which reads the disk (the warehouse). Each arrow is one step of the request.',
      spec: {
        w: 820,
        h: 200,
        nodes: [
          { id: 'p', x: 20, y: 60, w: 150, h: 56, label: 'Process', sub: 'a business', kind: 'actor' },
          { id: 's', x: 230, y: 60, w: 150, h: 56, label: 'System call', sub: 'service counter', kind: 'tool' },
          { id: 'k', x: 440, y: 60, w: 150, h: 56, label: 'Kernel', sub: 'City Hall', kind: 'core' },
          { id: 'd', x: 650, y: 60, w: 150, h: 56, label: 'Disk', sub: 'warehouse', kind: 'store' }
        ],
        edges: [
          { from: 'p', to: 's', label: 'asks' },
          { from: 's', to: 'k', label: 'passes' },
          { from: 'k', to: 'd', label: 'reads' }
        ]
      }
    },
    flow: [
      { t: 'A business needs a file', d: 'The process wants to read a file or open a connection. Only City Hall can touch the warehouse or the roads.' },
      { t: 'It files a system call', d: 'For file or network work the program calls a library function, which often ends in a system call. The request number and arguments go through the service counter. Libraries may buffer data, so not every read is a system call.' },
      { t: 'City Hall checks and acts', d: 'The kernel checks permissions, then does the work on the disk or network card. The business waits only while that work runs.' },
      { t: 'The answer comes back', d: 'The kernel returns a value. On failure it returns a small negative error code, which the C library turns into errno, such as ENOENT for no such file.' },
      { t: 'Open files get claim tickets', d: 'When a file opens, the kernel returns a file descriptor: a small number such as 3 that names that open file in later calls.' }
    ],
    useCase: {
      title: 'Inspect the claim tickets a process holds',
      scenario: 'A log shipper on a 4 core host reports Too many open files and stops reading new logs. Many systems start processes with a soft limit of 1024 open files. This lesson practises the reads on your own shell, which exposes the same /proc files a real service has. For the real shipper, find its PID with ps and read /proc/PID the same way, without restarting it or changing any setting.',
      walkthrough: [
        {
          say: 'Find the busiest businesses by CPU. The state letter says what each one is doing: R running, S sleeping, D uninterruptible sleep, usually waiting on storage.',
          cmd: { c: 'ps -eo pid,stat,nlwp,comm --sort=-pcpu | head -n 6', d: 'Lists the top processes by CPU with PID, state, thread count and name.', priv: 'none', effect: 'read-only' },
          expect: 'Header row, then up to five rows sorted by CPU use.'
        },
        {
          say: 'Read the status card of this command. /proc/self means the reader itself. Name, State and Threads are the fields to compare for a real service.',
          cmd: { c: "grep -E '^(Name|State|Threads|Pid|Uid):' /proc/self/status", d: 'Prints the status fields for this process: name, state, thread count, PID and user.', priv: 'none', effect: 'read-only' },
          expect: 'Name, State, Threads, Pid and Uid lines.'
        },
        {
          say: 'List the claim tickets this command holds. Tickets 0, 1 and 2 are standard input, output and error. A real service would show its own tickets under /proc/PID/fd.',
          cmd: { c: 'ls -l /proc/self/fd', d: 'Shows each open file descriptor as a symbolic link to the thing it names.', priv: 'none', effect: 'read-only' },
          expect: 'Usually 0, 1 and 2, plus a ticket for the directory that ls opened.'
        },
        {
          say: 'Read the limit on how many tickets this process may hold. For the real service, read /proc/PID/limits the same way.',
          cmd: { c: "grep -i 'open files' /proc/self/limits", d: 'Prints the soft and hard limits on open files for this process.', priv: 'none', effect: 'read-only' },
          expect: 'A line starting with Max open files and two numbers.'
        }
      ]
    },
    commands: [
      { c: 'ps -eo pid,stat,nlwp,comm --sort=-pcpu | head -n 6', d: 'Header plus the five busiest processes by CPU, with state and thread count.', priv: 'none', effect: 'read-only' },
      { c: "grep -E '^(Name|State|Threads|Pid|Uid):' /proc/self/status", d: 'Name, state, threads and ids of the command itself; use /proc/PID for a service.', priv: 'none', effect: 'read-only' },
      { c: 'ls -l /proc/self/fd', d: 'Open file descriptors of the command itself.', priv: 'none', effect: 'read-only' },
      { c: "grep -i 'open files' /proc/self/limits", d: 'Soft and hard limits on open files for the command itself.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Thinking every file read is a system call. Libraries buffer data, and mapped memory is read with no call at all, so one call can serve many reads.',
      'Reading high CPU as only computing. Time spent inside system calls also counts. strace and perf can show that later, but they add cost and belong to a later lesson.'
    ],
    recap: [
      'A process is a business with its own office and permit.',
      'A system call is the door for asking the kernel for shared resources such as files and sockets.',
      'A file descriptor is a numbered claim ticket for something a process has open.'
    ],
    practice: ['L01'],
    sources: [
      { title: 'intro(2): system calls and errno (return values and error numbers)', url: 'https://man7.org/linux/man-pages/man2/intro.2.html' },
      { title: 'proc(5): /proc/PID/fd descriptor links', url: 'https://man7.org/linux/man-pages/man5/proc.5.html' }
    ],
    tags: ['process', 'syscall', 'fd', 'linux']
  },
  {
    id: 'LX02',
    module: 'core',
    track: 'linux',
    order: 2,
    title: 'Workers and the hiring hall',
    level: 'core',
    minutes: 7,
    analogy: {
      uses: ['cpu', 'thread', 'scheduler', 'loadavg', 'process'],
      story: 'Each business is a process, and its workers are threads. Workstations are the CPU cores, and each one seats one worker at a time. The Shift manager, the scheduler, decides who sits down next. Workers who are ready but have no seat wait in the Queue at the hiring hall.',
      limits: 'The picture stops at the hall door. Real load also counts workers stuck on the warehouse, which need no seat at all, yet they still join the queue.'
    },
    bigIdea: 'Load average is a smoothed count of busy and waiting tasks, not a CPU percentage. It can stay high while the CPUs sit idle, because tasks stuck in D state still count.',
    diagram: {
      title: 'Seats, shift manager and the queue',
      alt: 'Five boxes left to right: ready workers ask the shift manager, which seats one worker on a workstation. That worker can enter D state while waiting on storage, and the load average counts it.',
      spec: {
        w: 960,
        h: 200,
        nodes: [
          { id: 'r', x: 15, y: 60, w: 130, h: 56, label: 'Ready workers', sub: 'want a seat', kind: 'actor' },
          { id: 's', x: 215, y: 60, w: 130, h: 56, label: 'Shift manager', sub: 'scheduler', kind: 'core' },
          { id: 'w', x: 415, y: 60, w: 130, h: 56, label: 'Workstation', sub: 'CPU core', kind: 'tool' },
          { id: 'd', x: 615, y: 60, w: 130, h: 56, label: 'Warehouse wait', sub: 'D state', kind: 'warn' },
          { id: 'l', x: 815, y: 60, w: 130, h: 56, label: 'Load average', sub: 'counts the queue', kind: 'core' }
        ],
        edges: [
          { from: 'r', to: 's', label: 'asks' },
          { from: 's', to: 'w', label: 'seats' },
          { from: 'w', to: 'd', label: 'disk' },
          { from: 'd', to: 'l', label: 'counted' }
        ]
      }
    },
    flow: [
      { t: 'Ready workers ask for a seat', d: 'Each thread that wants the CPU is ready to run. It waits until the scheduler has a free workstation for it.' },
      { t: 'The shift manager seats one', d: 'The scheduler gives a free CPU core to a waiting worker for a short time slice. Only as many workers run as there are workstations.' },
      { t: 'A worker may enter D state', d: 'When a worker waits in the kernel for some storage work, it may sleep in uninterruptible state, shown as D. An ordinary socket wait usually sleeps interruptibly, shown as S, and does not count toward load.' },
      { t: 'Load average counts them all', d: 'Linux load is an exponentially smoothed count of running, ready and D-state tasks, shown over 1, 5 and 15 minutes. Stuck tasks therefore raise it too.' },
      { t: 'Idle CPU and high load', d: 'Many D-state workers make the queue long while the workstations sit idle. Check iowait before you blame the CPU.' }
    ],
    useCase: {
      title: 'Load 12 on a 4 core host',
      scenario: 'An alert fires at 14:20 for a build host with 4 CPU cores. The load average is 12, but top shows only 15 percent CPU busy and iowait is high. Builds are slow, and someone suggests adding cores. Before changing anything, the on-call engineer checks whether the queue holds busy workers or workers stuck on disk. All checks are read-only.',
      walkthrough: [
        {
          say: 'Read the load. The three numbers are the 1, 5 and 15 minute averages. A load of 12 on 4 cores means about three workers for every seat.',
          cmd: { c: 'uptime', d: 'Shows the time, uptime and the 1, 5 and 15 minute load averages.', priv: 'none', effect: 'read-only' },
          expect: 'Three load numbers after the words load average.'
        },
        {
          say: 'Count the workstations. nproc prints how many CPU cores this process may use.',
          cmd: { c: 'nproc', d: 'Prints the number of CPU cores available to this process.', priv: 'none', effect: 'read-only' },
          expect: 'Prints 4 in this scenario.'
        },
        {
          say: 'Watch the mix for five seconds. Column r counts ready workers, b counts blocked workers, and wa is time spent waiting on I/O.',
          cmd: { c: 'vmstat 1 5', d: 'Five samples one second apart. Skip the first line, which averages since boot.', priv: 'none', effect: 'read-only' },
          expect: 'In this case r is small, b is high and wa is high while id is high.'
        },
        {
          say: 'Count the D-state tasks, threads included. They sleep uninterruptibly, usually on storage, and are not running.',
          cmd: { c: "ps -eLo stat,tid,comm | grep '^D'", d: 'Lists threads, not only processes, whose state starts with D, with thread IDs.', priv: 'none', effect: 'read-only' },
          expect: 'Rows starting with D, each with a thread ID. Several rows point at storage rather than CPU.'
        },
        {
          say: 'Look at the busiest processes in one batch snapshot. The summary lines show the CPU split, including wa for iowait.',
          cmd: { c: 'top -b -n 1 | head -n 15', d: 'One non-interactive snapshot of the top processes and the CPU summary.', priv: 'none', effect: 'read-only' },
          expect: 'Summary lines with us, sy, id and wa percentages.'
        }
      ]
    },
    commands: [
      { c: 'uptime', d: 'Current load averages over 1, 5 and 15 minutes.', priv: 'none', effect: 'read-only' },
      { c: 'cat /proc/loadavg', d: 'Raw load averages, then running over total tasks and the last PID.', priv: 'none', effect: 'read-only' },
      { c: 'nproc', d: 'Number of CPU cores this process may use.', priv: 'none', effect: 'read-only' },
      { c: 'vmstat 1 5', d: 'Five samples one second apart. Skip the first line, which averages since boot.', priv: 'none', effect: 'read-only' },
      { c: "ps -eLo stat,tid,comm | grep '^D'", d: 'Threads in uninterruptible sleep, shown with the D state and thread ID.', priv: 'none', effect: 'read-only' },
      { c: 'top -b -n 1 | head -n 15', d: 'One batch snapshot of the busiest processes and the CPU summary.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Reading load as a CPU percentage. A load of 12 on 4 cores means many tasks are waiting, not that the CPUs are 300 percent busy.',
      'Assuming high load always means CPU. Tasks stuck in D state raise load while the CPUs sit idle.',
      'Restarting the service first. Check D-state tasks and iowait, because a restart does not make a slow disk faster.'
    ],
    recap: [
      'CPU cores are workstations, threads are workers, and the scheduler is the shift manager.',
      'Load average counts running, ready and D-state tasks over 1, 5 and 15 minutes.',
      'High load with idle CPU usually means tasks are stuck in D state, often on storage.'
    ],
    practice: ['L03'],
    sources: [
      { title: 'proc(5): /proc/loadavg and /proc/PID/stat', url: 'https://man7.org/linux/man-pages/man5/proc.5.html' },
      { title: 'Linux load averages: solving the mystery (Brendan Gregg)', url: 'https://www.brendangregg.com/blog/2017-08-08/linux-load-averages.html' }
    ],
    tags: ['load', 'scheduler', 'cpu', 'linux']
  },
  {
    id: 'LX03',
    module: 'core',
    track: 'linux',
    order: 3,
    title: 'Desks, drawers and the fire marshal',
    level: 'core',
    minutes: 8,
    analogy: {
      uses: ['memory', 'pagecache', 'swap', 'oomkiller', 'cgroup'],
      story: 'Office desks hold the papers a business is using right now. The Front-desk drawer keeps copies of recent papers, and City Hall can clear the clean copies when the desks are needed. The Storage unit across town is overflow: it works, but every trip is slow. When no room is left, the Fire marshal picks one business that can free desks and closes it to save the rest.',
      limits: 'Real memory is not a set of desks, and no marshal judges businesses by hand. Reclaim and swapping overlap instead of running in a fixed order, and dirty copies must be written back before they can go.'
    },
    bigIdea: 'Linux uses spare RAM as cache, so low free memory is normal. Watch MemAvailable, and expect the OOM killer only when memory cannot be reclaimed in the cgroup or host under pressure.',
    diagram: {
      title: 'Pressure responses when the desks fill up',
      alt: 'Five boxes top to bottom: office desks fill, clean cache is reclaimed, overflow goes to swap, when no room is left the fire marshal picks a victim, and that business is closed. Responses can overlap.',
      spec: {
        w: 420,
        h: 480,
        nodes: [
          { id: 'd', x: 60, y: 20, w: 300, h: 56, label: 'Office desks', sub: 'RAM, nearly all in use', kind: 'store' },
          { id: 'e', x: 60, y: 116, w: 300, h: 56, label: 'Front-desk drawer', sub: 'clean cache, can be dropped', kind: 'tool' },
          { id: 'f', x: 60, y: 212, w: 300, h: 56, label: 'Storage unit', sub: 'swap, slow overflow', kind: 'store' },
          { id: 'g', x: 60, y: 308, w: 300, h: 56, label: 'Fire marshal', sub: 'OOM killer scores victims', kind: 'core' },
          { id: 'h', x: 60, y: 404, w: 300, h: 56, label: 'Business closed', sub: 'process killed by SIGKILL', kind: 'warn' }
        ],
        edges: [
          { from: 'd', to: 'e', label: 'reclaim' },
          { from: 'e', to: 'f', label: 'overflow' },
          { from: 'f', to: 'g', label: 'no room' },
          { from: 'g', to: 'h', label: 'kills one' }
        ]
      }
    },
    flow: [
      { t: 'Desks fill up', d: 'A business asks for more memory, and nearly all the RAM is already in use. Linux tries to keep the pages that are used most on the desks.' },
      { t: 'City Hall reclaims clean copies', d: 'Page cache holds copies of files. Clean copies can be dropped at once. Dirty copies must be written back first. Dropped pages are read from disk again later, which costs time but no data.' },
      { t: 'Overflow goes to the storage unit', d: 'Anonymous pages with no file copy can go to swap, if swap exists. Reclaim and swapping often run together. The host keeps working, but each slow access raises latency.' },
      { t: 'The fire marshal scores victims', d: 'When reclaim cannot free enough memory in the affected domain, the OOM killer scores eligible processes by memory use and oom_score_adj, then picks the highest. A cgroup limit defines its own domain.' },
      { t: 'The business is closed', d: 'The chosen process gets SIGKILL and cannot catch it, so its memory returns. Exit code 137 shows SIGKILL, but not by itself that OOM was the cause.' }
    ],
    useCase: {
      title: 'A container killed on a host with free RAM',
      scenario: 'A Java service in a container with a 2 GiB memory limit is killed at 03:40 with exit code 137. The host has 16 GB of RAM and about 6 GB available, so it does not look short of memory. You need to tell whether the host or the container budget ran out. Exit code 137 only says SIGKILL, so you must find who sent it. Every check below only reads state.',
      walkthrough: [
        {
          say: 'Compare total, used and available RAM. Available counts cache the kernel can drop, so it is the number to trust.',
          cmd: { c: 'free -h', d: 'Shows total, used, free, buff/cache and available memory. The -h flag prints sizes such as 6Gi.', priv: 'none', effect: 'read-only' },
          expect: 'Available is about 6Gi in this scenario.'
        },
        {
          say: 'Read the same numbers from the kernel memory file, plus the swap totals. Values are in kB.',
          cmd: { c: "grep -E 'MemAvailable|Cached|SwapTotal|SwapFree' /proc/meminfo", d: 'Prints the memory lines that matter most for pressure and swap.', priv: 'none', effect: 'read-only' },
          expect: 'Lines for MemAvailable, Cached, SwapTotal and SwapFree.'
        },
        {
          say: 'Watch paging for five seconds. Non-zero si and so columns mean memory is moving to and from swap.',
          cmd: { c: 'vmstat 1 5', d: 'Five samples one second apart; the first line averages since boot, so skip it. Columns si and so count swap-in and swap-out.', priv: 'none', effect: 'read-only' },
          expect: 'Zeros in si and so mean no swapping during the sample.'
        },
        {
          say: 'Search the kernel log for OOM kill lines. This may need root and may be restricted on some systems.',
          cmd: { c: "dmesg -T | grep -i 'killed process'", d: 'Prints kernel log lines about killed processes, with readable times.', priv: 'root', effect: 'read-only', caution: 'Reads the kernel ring buffer only, and it may be restricted, so it can fail without root. Nothing is changed by this command.' },
          expect: 'A line such as Memory cgroup out of memory: Killed process. If the buffer has rotated, the line is gone.'
        },
        {
          say: 'Check the badness score of this shell. It describes this command, not the Java service. Higher scores are picked first among eligible processes.',
          cmd: { c: 'cat /proc/self/oom_score', d: 'The OOM badness score of this process, from 0 to 1000.', priv: 'none', effect: 'read-only' },
          expect: 'One number from 0 to 1000 for this process.'
        },
        {
          say: 'Confirm with a time window. Read memory.events twice. A rise in oom_kill plus a matching log line at 03:40 supports OOM. On Kubernetes, read-only: kubectl describe pod my-pod shows Last State, reason OOMKilled and its finish time.',
          cmd: { c: 'cat /sys/fs/cgroup/memory.events', d: 'Cumulative OOM counters; read it twice. Assumes the container sees its own group at /sys/fs/cgroup.', priv: 'none', effect: 'read-only' },
          expect: 'oom_kill rising between the two reads. An old count, or a manual SIGKILL, leaves it unconfirmed.'
        }
      ]
    },
    commands: [
      { c: 'free -h', d: 'Total, used and available RAM. Trust the available column.', priv: 'none', effect: 'read-only' },
      { c: "grep -E 'MemAvailable|Cached|SwapTotal|SwapFree' /proc/meminfo", d: 'Memory and swap lines from the kernel memory file, in kB.', priv: 'none', effect: 'read-only' },
      { c: 'vmstat 1 5', d: 'Five samples; si and so show swap movement.', priv: 'none', effect: 'read-only' },
      { c: 'cat /proc/self/oom_score', d: 'OOM badness score of the command itself, from 0 to 1000.', priv: 'none', effect: 'read-only' },
      { c: "dmesg -T | grep -i 'killed process'", d: 'Kernel log lines about OOM kills, with readable times.', priv: 'root', effect: 'read-only', caution: 'May be restricted on many systems, so it can fail without root. It only reads the kernel log and changes nothing.' },
      { c: "journalctl -k --no-pager | grep -i 'killed process'", d: 'Kernel messages from the journal about killed processes.', priv: 'root', effect: 'read-only', caution: 'Kernel journal access may be restricted, so it can fail without root. It only reads logs and changes nothing.' },
            { c: 'cat /sys/fs/cgroup/memory.events', d: 'OOM counters of this cgroup (cgroup v2), cumulative and may include child groups. Assumes the container sees its own group at /sys/fs/cgroup; else use the LX05 procedure.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Reading low free RAM as a problem. Linux fills spare memory with cache, so check MemAvailable first.',
      'Assuming swap is free speed. Swap keeps work alive, but a host that swaps hard becomes slow for everyone.',
      'Looking only at host memory. A container limit can get it killed while the host still has free RAM.',
      'Reading exit code 137 or an old oom_kill count as proof. 137 means SIGKILL, and counters are cumulative; match a new rise with logs or the Kubernetes reason.'
    ],
    recap: [
      'Free RAM is not the number to watch; MemAvailable is.',
      'Page cache is reclaimable copies; swap is slow overflow.',
      'The OOM killer picks a victim by score; a cgroup limit can trigger it even when the host has spare RAM.'
    ],
    practice: ['L04', 'L07'],
    sources: [
      { title: 'proc(5): /proc/meminfo and /proc/PID/oom_score', url: 'https://man7.org/linux/man-pages/man5/proc.5.html' },
      { title: 'Control Group v2: memory limits and OOM inside a cgroup', url: 'https://docs.kernel.org/admin-guide/cgroup-v2.html' }
    ],
    tags: ['memory', 'oom', 'swap', 'linux']
  },
  {
    id: 'LX04',
    module: 'core',
    track: 'linux',
    order: 4,
    title: 'Claim tickets and shelf cards',
    level: 'core',
    minutes: 8,
    analogy: {
      uses: ['fd', 'inode', 'filesystem', 'disk', 'log'],
      story: 'A Claim ticket is a file descriptor: a business holds it while a file is open. The Shelf label card is an inode, one card per item. The Warehouse filing system is the filesystem. A Diary entry that is deleted still keeps its shelf space while a business holds a claim ticket to it.',
      limits: 'Real files have no paper cards, and a claim ticket can be copied to another business by a fork. The picture also hides that the kernel frees blocks, not shelves, and that inodes and blocks are counted separately.'
    },
    bigIdea: 'Space comes back only after the last name, the last open claim ticket and any memory mapping are gone. Deleting a file that a process still holds frees nothing.',
    diagram: {
      title: 'Deleted but still open: the space stays',
      alt: 'Five boxes left to right: a log file has one name, the name is removed, a process still holds the file open, du cannot see the file, and the space is freed after the last reference goes.',
      spec: {
        w: 960,
        h: 200,
        nodes: [
          { id: 'a', x: 15, y: 60, w: 130, h: 56, label: 'Log file', sub: 'app.log, one inode', kind: 'store' },
          { id: 'b', x: 215, y: 60, w: 130, h: 56, label: 'Name removed', sub: 'link count 0', kind: 'core' },
          { id: 'c', x: 415, y: 60, w: 130, h: 56, label: 'Still open', sub: 'fd or mapping', kind: 'warn' },
          { id: 'd', x: 615, y: 60, w: 130, h: 56, label: 'du misses it', sub: 'counts names only', kind: 'tool' },
          { id: 'e', x: 815, y: 60, w: 130, h: 56, label: 'Space freed', sub: 'after last ref', kind: 'good' }
        ],
        edges: [
          { from: 'a', to: 'b', label: 'unlink' },
          { from: 'b', to: 'c', label: 'held' },
          { from: 'c', to: 'd', label: 'df sees' },
          { from: 'd', to: 'e', label: 'last ref' }
        ]
      }
    },
    flow: [
      { t: 'A log file has a name', d: 'The service writes to app.log. The name is one entry in a directory, and the data sits in one inode with blocks on disk.' },
      { t: 'Someone removes the name', d: 'A rotation script runs rm on app.log. The directory entry goes away, but the service still holds its claim ticket, an open fd.' },
      { t: 'The ticket keeps the blocks', d: 'Linux frees blocks only when no name, no open descriptor and no memory mapping still refers to the file. Until then df counts the space as used.' },
      { t: 'du cannot find the space', d: 'du walks directory names and totals file sizes. It cannot see a file with no name, so its total is far below what df reports.' },
      { t: 'The last reference frees space', d: 'When the last reference goes, usually at process exit, the blocks return and df drops by the freed amount. That need not match du exactly.' }
    ],
    useCase: {
      title: 'Disk 100 percent full after a log delete',
      scenario: 'At 02:10 the 50 GB volume holding /var reads 100 percent full. Log rotation removed a 40 GB app log, but the service never restarted. df says the space is still used, while du -xsh /var totals only about 9 GB on the same filesystem. Confirm a matching deleted but open file before anyone restarts or edits anything. Every command below is read-only.',
      walkthrough: [
        {
          say: 'Check size and use of the volume. Use% near 100 means little room is left.',
          cmd: { c: 'df -h /var', d: 'Shows size, used, available and Use% for the filesystem holding /var.', priv: 'none', effect: 'read-only' },
          expect: 'Use% at 100% and Avail near zero, in this scenario.'
        },
        {
          say: 'Check inodes too. A full inode table can cause no space left even when blocks are free.',
          cmd: { c: 'df -i /var', d: 'Shows inode totals, used and free for the same filesystem.', priv: 'none', effect: 'read-only' },
          expect: 'IUse% is low here, so inodes are not the cause.'
        },
        {
          say: 'Total the named files on the same filesystem, staying inside it with -x. Permission errors would make this total incomplete.',
          cmd: { c: 'du -xsh /var', d: 'Total size of named files under /var, staying on this filesystem and not crossing into other mounts.', priv: 'none', effect: 'read-only' },
          expect: 'About 9G with no permission errors, far below the 50G df reports as used.'
        },
        {
          say: 'List open files that have no name left. Only a large deleted file on this same filesystem explains the gap. Look for lines marked deleted and held by the service.',
          cmd: { c: 'lsof +L1', d: 'Lists open files whose link count is zero. Shows files with no name left.', priv: 'root', effect: 'read-only', caution: 'May need root and can list other users files. Read-only, but treat the output as sensitive and do not paste it publicly.' },
          expect: 'A line for app.log marked deleted, held by the service, about 40G in size.'
        },
        {
          say: 'Look at the descriptors of this shell. A held log would show as a link to a deleted name. On a real service, run the same listing on its own PID.',
          cmd: { c: 'ls -l /proc/self/fd', d: 'Each open descriptor as a link to what it names. Deleted names end in (deleted).', priv: 'none', effect: 'read-only' },
          expect: 'Links to 0, 1, 2 and the directory, with no (deleted) entries here.'
        }
      ]
    },
    commands: [
      { c: 'df -h /var', d: 'Size, used, available and Use% for the filesystem holding /var.', priv: 'none', effect: 'read-only' },
      { c: 'df -i /var', d: 'Inode totals, used and free for the same filesystem.', priv: 'none', effect: 'read-only' },
      { c: 'du -xsh /var', d: 'Total size of named files under /var, staying on this filesystem.', priv: 'none', effect: 'read-only' },
      { c: 'ls -l /proc/self/fd', d: 'Open descriptors of this command; a deleted file shows as (deleted).', priv: 'none', effect: 'read-only' },
      { c: 'ulimit -n', d: 'Soft limit on open files for this shell.', priv: 'none', effect: 'read-only' },
      { c: 'lsof +L1', d: 'Open files with zero links, which means deleted but still held.', priv: 'root', effect: 'read-only', caution: 'May need root and can list other users files. Read-only, but treat the output as sensitive.' }
    ],
    pitfalls: [
      'Deleting the big file and expecting space back. If a process still holds it open, the blocks stay allocated.',
      'Trusting du alone. du only totals names it can see, so a deleted but open file never shows up in it.',
      'Forgetting inodes. A filesystem can run out of inode cards while blocks are free, giving no space left on device.'
    ],
    recap: [
      'A file descriptor is a claim ticket: a numbered handle to something a process has open.',
      'An inode is one shelf card per item; you can run out of cards while shelves are empty.',
      'Space returns only when no name, descriptor or mapping still refers to the file. du cannot see unnamed files.'
    ],
    practice: ['L01', 'L02', 'L06'],
    sources: [
      { title: 'proc(5): /proc/PID/fd and descriptor links', url: 'https://man7.org/linux/man-pages/man5/proc.5.html' },
      { title: 'unlink(2): removing a name; data is freed after the last reference', url: 'https://man7.org/linux/man-pages/man2/unlink.2.html' }
    ],
    tags: ['fd', 'inode', 'disk', 'linux']
  },
  {
    id: 'LX05',
    module: 'core',
    track: 'linux',
    order: 5,
    title: 'Budget caps and frosted glass',
    level: 'core',
    minutes: 8,
    analogy: {
      uses: ['cgroup', 'namespace', 'container', 'process', 'kernel'],
      story: 'A Budget cap is a limit on how many desks and workers one business may use. Frosted-glass walls give a business its own street map and hide the rest of the city. A container is one business with both features, living as a Flat. The Flat sits in an Apartment, but every apartment shares the same City Hall kernel.',
      limits: 'A container is not a small virtual machine: it shares City Hall, the kernel, with every other business. The picture also cannot show that cgroup v1 and v2 use different files, and that a namespace limits nothing by itself.'
    },
    bigIdea: 'A container is an ordinary process put behind two kernel features: cgroups limit what it may use, and namespaces limit what it can see.',
    diagram: {
      title: 'One container, two kernel features',
      alt: 'Four boxes left to right: a normal process is wrapped by namespaces that hide the rest, a cgroup sets its budget, and the kernel enforces those caps.',
      spec: {
        w: 960,
        h: 180,
        nodes: [
          { id: 'p', x: 12, y: 60, w: 160, h: 56, label: 'Process', sub: 'a normal process', kind: 'actor' },
          { id: 'n', x: 272, y: 60, w: 160, h: 56, label: 'Namespaces', sub: 'hide the rest', kind: 'tool' },
          { id: 'c', x: 532, y: 60, w: 160, h: 56, label: 'cgroup', sub: 'budget cap', kind: 'tool' },
          { id: 'k', x: 792, y: 60, w: 160, h: 56, label: 'Kernel', sub: 'enforces the caps', kind: 'core' }
        ],
        edges: [
          { from: 'p', to: 'n', label: 'wrapped' },
          { from: 'n', to: 'c', label: 'limited' },
          { from: 'c', to: 'k', label: 'enforced' }
        ]
      }
    },
    flow: [
      { t: 'Start with a normal process', d: 'A container starts as an ordinary process on the host kernel. No second kernel boots, and the process shares City Hall with every other business.' },
      { t: 'Namespaces hide the view', d: 'Namespaces give the process its own view of network, process IDs, mounts and host name. It cannot see what the walls hide.' },
      { t: 'A cgroup sets the budget', d: 'The process is placed in a cgroup with limits, such as cpu.max and memory.max on cgroup v2. These are the desk and worker caps.' },
      { t: 'The kernel enforces the caps', d: 'The scheduler slows a group that uses more CPU than its quota. The OOM killer ends a process that exceeds its memory limit and cannot be reclaimed.' }
    ],
    useCase: {
      title: 'Find the limits on a running container',
      scenario: 'A checkout container on a 4 core node is slow at peak. kubectl shows a CPU limit of 500m; is the container capped, or is the node busy? Examples assume cgroup v2 with the container group at /sys/fs/cgroup. On a host, that mount holds the hierarchy: add the 0:: path from cat /proc/PID/cgroup to it, so /system.slice/shipper.service becomes /sys/fs/cgroup/system.slice/shipper.service. Hidden ancestors need host access. Nothing changes.',
      walkthrough: [
        {
          say: 'Find which cgroup this process belongs to. The 0:: line gives the group path; on a host, add it to /sys/fs/cgroup as explained in the scenario.',
          cmd: { c: 'cat /proc/self/cgroup', d: 'Shows the cgroup path of this process. A single 0:: line means cgroup v2.', priv: 'none', effect: 'read-only' },
          expect: 'A line starting with 0:: followed by a group path.'
        },
        {
          say: 'List this process namespaces. Each link carries an ID, and processes with the same ID share that namespace.',
          cmd: { c: 'ls -l /proc/self/ns', d: 'One link per namespace type, such as net, mnt, pid and uts, with its ID.', priv: 'none', effect: 'read-only' },
          expect: 'Links such as net, mnt and pid, each with an ID in brackets.'
        },
        {
          say: 'Read this group cpu.max: quota and period. max means no quota here, but a capped parent still throttles this group, so also read the parent directory cpu.max.',
          cmd: { c: 'cat /sys/fs/cgroup/cpu.max', d: 'CPU quota and period in microseconds for this group (cgroup v2). Missing on cgroup v1.', priv: 'none', effect: 'read-only' },
          expect: 'Two numbers, such as 50000 100000 for 500m, or max with a period for no quota at this level.'
        },
        {
          say: 'List the systemd tree to see which groups hold which services. Read-only, and no pager.',
          cmd: { c: 'systemd-cgls --no-pager', d: 'Prints the systemd cgroup tree. Needs a systemd host; read-only.', priv: 'none', effect: 'read-only' },
          expect: 'A tree of slices and services with their cgroup paths.'
        },
        {
          say: 'List the namespaces this user can see. A root user sees more of them.',
          cmd: { c: 'lsns', d: 'Lists namespaces with type, process count, PID and command. Read-only.', priv: 'none', effect: 'read-only' },
          expect: 'Columns NS, TYPE, NPROCS, PID and COMMAND.'
        },
        {
          say: 'Read throttling counters at this group and at its parent. Take two readings a few seconds apart. A rising nr_throttled at either level means the quota is slowing work now.',
          cmd: { c: 'cat /sys/fs/cgroup/cpu.stat', d: 'Usage and throttling counters for this group, including nr_periods, nr_throttled and throttled_usec (cgroup v2). Repeat in the parent directory.', priv: 'none', effect: 'read-only' },
          expect: 'Counters such as nr_periods, nr_throttled and throttled_usec, compared between two readings.'
        }
      ]
    },
    commands: [
      { c: 'cat /proc/self/cgroup', d: 'Cgroup path of this process; one 0:: line on cgroup v2.', priv: 'none', effect: 'read-only' },
      { c: 'ls -l /proc/self/ns', d: 'Namespace links for this process, each with an ID.', priv: 'none', effect: 'read-only' },
      { c: 'cat /sys/fs/cgroup/cpu.max', d: 'CPU quota and period for this group (cgroup v2). Missing on cgroup v1; max means no quota here.', priv: 'none', effect: 'read-only' },
      { c: 'cat /sys/fs/cgroup/memory.max', d: 'Memory cap in bytes, or max for no cap (cgroup v2). Missing on cgroup v1.', priv: 'none', effect: 'read-only' },
      { c: 'cat /sys/fs/cgroup/cpu.stat', d: 'Throttling counters for this group; read twice, and also in the parent directory on a host.', priv: 'none', effect: 'read-only' },
      { c: 'lsns', d: 'Namespaces visible to this user; root sees more. Read-only.', priv: 'none', effect: 'read-only' },
      { c: 'systemd-cgls --no-pager', d: 'Systemd cgroup tree; needs a systemd host. Read-only.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Thinking a container is a small virtual machine. It shares the host kernel, so a kernel bug can affect every container on the host.',
      'Believing namespaces limit resources. Namespaces only change what a process can see; cgroups set the budget.',
      'Assuming one file layout everywhere. cgroup v1 and v2 use different files, so check the version before reading cpu.max.',
      'Reading max as no limit anywhere. A parent cap still limits every child group, so check the ancestors too.'
    ],
    recap: [
      'A container is a process with namespaces (what it sees) and cgroups (what it may use).',
      'Namespaces hide things and cgroups cap them; neither one is a separate kernel.',
      'On cgroup v2 the caps appear in files such as cpu.max and memory.max.'
    ],
    practice: ['K04', 'K05'],
    sources: [
      { title: 'namespaces(7): overview of Linux namespaces', url: 'https://man7.org/linux/man-pages/man7/namespaces.7.html' },
      { title: 'cgroups(7): control groups overview', url: 'https://man7.org/linux/man-pages/man7/cgroups.7.html' },
      { title: 'Control Group v2 (kernel admin guide)', url: 'https://docs.kernel.org/admin-guide/cgroup-v2.html' }
    ],
    tags: ['cgroup', 'namespace', 'container', 'linux']
  },
  {
    id: 'SG01',
    module: 'core',
    track: 'storage',
    order: 1,
    title: 'Empty shelving, filing cabinet, coat-check',
    level: 'starter',
    minutes: 7,
    analogy: {
      uses: ['block', 'filestore', 'object', 'disk'],
      story: 'Block storage is Empty shelving: raw space that you organize yourself. File storage is a Shared filing cabinet that many businesses open at once. Object storage is a Coat-check counter: you hand over an item, get a ticket, and fetch it later with that ticket. All three sit in the Warehouse district.',
      limits: 'A real cabinet does not stretch across a network, and a coat-check ticket is simpler than a real object API. The picture also hides latency, consistency and cost, which often decide the choice more than the shape.'
    },
    bigIdea: 'Pick storage by the access pattern: databases often use block, shared config often uses file, and big blobs and backups usually fit object storage.',
    diagram: {
      title: 'Pick storage by the access pattern',
      alt: 'A choose-storage box at the top points to three boxes: block, often for databases, file for shared config, and object for backups and blobs. Each box is one storage type.',
      spec: {
        w: 760,
        h: 240,
        nodes: [
          { id: 'root', x: 300, y: 20, w: 160, h: 56, label: 'Choose storage', sub: 'access pattern', kind: 'core' },
          { id: 'blk', x: 40, y: 140, w: 160, h: 56, label: 'Block', sub: 'often databases', kind: 'store' },
          { id: 'fil', x: 300, y: 140, w: 160, h: 56, label: 'File', sub: 'shared config', kind: 'store' },
          { id: 'obj', x: 560, y: 140, w: 160, h: 56, label: 'Object', sub: 'backups and blobs', kind: 'store' }
        ],
        edges: [
          { from: 'root', to: 'blk' },
          { from: 'root', to: 'fil' },
          { from: 'root', to: 'obj' }
        ]
      }
    },
    flow: [
      { t: 'Name the access pattern', d: 'Ask how the app reads and writes: many small random writes, shared folders, or whole files fetched by name. The answer picks the storage type.' },
      { t: 'Databases often pick block', d: 'Many databases run best on a block volume: a disk they can format and tune, with low latency for small random writes. Check what your database supports.' },
      { t: 'Shared config wants file', d: 'Several servers that must read the same config or upload folder use file storage, such as NFS. Many clients open the same tree at once over the network.' },
      { t: 'Blobs and backups want object', d: 'Big files that are written once and read whole fit object storage. Each item is put or got through an API with a key, so it scales well but is slower per small change.' }
    ],
    useCase: {
      title: 'Which storage does this host use?',
      scenario: 'A reporting job writes results to /data, then fails when it copies them to an object bucket. The engineer needs to confirm what /data really is: a local block disk, an NFS share, or something else. Read-only checks are enough, and nothing should be remounted or changed during the check.',
      walkthrough: [
        {
          say: 'List block devices and their mount points. Disks and partitions show up as a tree, which is like seeing the shelves.',
          cmd: { c: 'lsblk', d: 'Lists block devices, partitions and where each one is mounted.', priv: 'none', effect: 'read-only' },
          expect: 'A tree of disks and partitions, with mount points at the end of each row.'
        },
        {
          say: 'Ask which filesystem and mount point hold /data, and what type it is.',
          cmd: { c: 'findmnt -T /data', d: 'Shows the mount that contains the path, with source and filesystem type.', priv: 'none', effect: 'read-only' },
          expect: 'FSTYPE names the format, not the location: ext4 can sit on iSCSI or a cloud volume. nfs or nfs4 means a network file share.'
        },
        {
          say: 'Show size, used space and type for every mounted filesystem.',
          cmd: { c: 'df -hT', d: 'Adds a Type column to the usual df view.', priv: 'none', effect: 'read-only' },
          expect: 'A Type column with values such as ext4, xfs or nfs4.'
        },
        {
          say: 'Filter the mount table by filesystem type for NFS only. No output does not rule out SMB or remote block storage.',
          cmd: { c: "awk '$3 ~ /^nfs/' /proc/mounts", d: 'Prints mounts whose filesystem type, the third field, starts with nfs.', priv: 'none', effect: 'read-only' },
          expect: 'Empty output means no NFS mounts. One line per NFS mount otherwise.'
        }
      ]
    },
    commands: [
      { c: 'lsblk', d: 'Block devices, partitions and mount points as a tree.', priv: 'none', effect: 'read-only' },
      { c: 'findmnt -T /data', d: 'The mount that holds a path, with its filesystem type.', priv: 'none', effect: 'read-only' },
      { c: 'df -hT', d: 'Mounted filesystems with size, use and type.', priv: 'none', effect: 'read-only' },
      { c: 'cat /proc/mounts | head -n 15', d: 'Start of the kernel mount table: device, mount point and type.', priv: 'none', effect: 'read-only' },
      { c: "awk '$3 ~ /^nfs/' /proc/mounts", d: 'Only NFS mount lines, matched on the filesystem type field.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Calling an NFS share a local disk. Its reads and writes cross the network, so latency and failures look different.',
      'Putting a busy database on object storage. Object stores replace whole items and are not built for small random writes.',
      'Assuming every object store behaves the same. Consistency, listing and cost rules differ by product, so check the docs.'
    ],
    recap: [
      'Block storage is raw shelves, often used for databases and anything that needs a disk.',
      'File storage is a shared cabinet that many servers open over the network at the same time.',
      'Object storage keeps whole items behind keys: good for big blobs and backups, slow for small changes.'
    ],
    practice: ['E13'],
    sources: [
      { title: 'Kubernetes: Volumes (storage that outlives a container)', url: 'https://kubernetes.io/docs/concepts/storage/volumes/' },
      { title: 'nfs(5) - Linux manual page (NFS mount options)', url: 'https://man7.org/linux/man-pages/man5/nfs.5.html' },
      { title: 'Amazon S3 User Guide: what is object storage', url: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html' }
    ],
    tags: ['block', 'file', 'object', 'storage']
  },
  {
    id: 'SG02',
    module: 'core',
    track: 'storage',
    order: 2,
    title: 'Lockers that outlive apartments',
    level: 'core',
    minutes: 8,
    analogy: {
      uses: ['volume', 'pod', 'node', 'cluster'],
      story: 'A Storage locker and claim ticket is a PV and a PVC: the claim ticket binds to one locker, and the Apartment mounts that locker. The locker outlives any one apartment, so the data stays when a pod is replaced. Each city in The Region has a site manager that mounts the locker.',
      limits: 'Real lockers are not tied to one city. A PV may be a cloud disk, a file share or a local volume bound to one node, and only some of those can attach to any node.'
    },
    bigIdea: 'A PersistentVolume represents provisioned storage, and a PersistentVolumeClaim asks for it. Pods mount the claim, so their data can outlive a pod restart.',
    diagram: {
      title: 'A pod, its claim and the locker',
      alt: 'A pod asks for a PVC claim ticket, which binds to a PV locker. A StorageClass can create the locker, and the node mounts the volume into the pod.',
      spec: {
        w: 660,
        h: 230,
        nodes: [
          { id: 'pod', x: 20, y: 20, w: 160, h: 56, label: 'Pod', sub: 'my-pod', kind: 'actor' },
          { id: 'pvc', x: 240, y: 20, w: 160, h: 56, label: 'PVC', sub: 'claim ticket', kind: 'tool' },
          { id: 'pv', x: 460, y: 20, w: 160, h: 56, label: 'PV', sub: 'locker, any storage', kind: 'store' },
          { id: 'sc', x: 460, y: 140, w: 160, h: 56, label: 'StorageClass', sub: 'makes lockers', kind: 'core' },
          { id: 'node', x: 20, y: 140, w: 160, h: 56, label: 'Node', sub: 'kubelet mounts', kind: 'core' }
        ],
        edges: [
          { from: 'pod', to: 'pvc', label: 'asks' },
          { from: 'pvc', to: 'pv', label: 'binds' },
          { from: 'sc', to: 'pv', label: 'creates' },
          { from: 'node', to: 'pod', label: 'mounts' }
        ]
      }
    },
    flow: [
      { t: 'A pod asks for a claim', d: 'The pod spec names a PVC, the claim ticket, and never a physical disk. The app only sees a mount path inside the container.' },
      { t: 'The claim binds to a locker', d: 'The control plane matches the PVC to a PV with enough capacity and a compatible access mode. If none fits, a StorageClass names a provisioner, such as a CSI driver, that can create one. Binding may wait until a pod is scheduled.' },
      { t: 'The node attaches and mounts it', d: 'Once the pod is scheduled and its claim is Bound, the kubelet asks for attach and mount. Attach and locality depend on the driver and topology. A failure leaves the pod in ContainerCreating with attach or mount events.' },
      { t: 'Data outlives the pod', d: 'Deleting the pod leaves the claim and its data. The reclaim policy decides what happens to the locker when the claim itself is deleted.' }
    ],
    useCase: {
      title: 'Find why a pod and its claim are Pending',
      scenario: 'A StatefulSet pod named my-pod in namespace shop has been Pending for 6 minutes. Its claim, my-claim, is also Pending, and no node has been chosen yet. You want to know whether the claim, the storage class, or the scheduler is blocking it. Only read commands are used, so nothing is deleted or patched. Reading cluster-scoped objects needs RBAC permission to list them.',
      walkthrough: [
        {
          say: 'List the claims in namespace shop. Bound is healthy; Pending means no locker is bound yet.',
          cmd: { c: 'kubectl get pvc -n shop', d: 'Lists PersistentVolumeClaims in namespace shop, read-only.', priv: 'none', effect: 'read-only' },
          expect: 'Rows with a STATUS column. A Pending my-claim is the first suspect.'
        },
        {
          say: 'List the storage classes. The claim names one; a default may or may not exist.',
          cmd: { c: 'kubectl get storageclass', d: 'Cluster-scoped list of StorageClasses with provisioner and reclaim policy. Needs RBAC read access.', priv: 'none', effect: 'read-only' },
          expect: 'Names with PROVISIONER and RECLAIMPOLICY columns. (default) appears only if one exists.'
        },
        {
          say: 'Read the claim. Its Events section says why it is Pending, such as no matching class, no capacity, or a wait for the first consumer.',
          cmd: { c: 'kubectl describe pvc my-claim -n shop', d: 'Shows the claim details and its recent events, read-only.', priv: 'none', effect: 'read-only' },
          expect: 'Events such as ProvisioningFailed, or a wait for the first consumer.'
        },
        {
          say: 'Read the pod. Its events show why it is not scheduled, such as unbound claims. If the claim were Bound instead, look for FailedAttachVolume or FailedMount.',
          cmd: { c: 'kubectl describe pod my-pod -n shop', d: 'Shows the pod, its volumes and its events, read-only.', priv: 'none', effect: 'read-only' },
          expect: 'Events such as FailedScheduling for unbound claims. Attach or mount events appear only after scheduling.'
        },
        {
          say: 'Read the events in namespace shop in time order. The newest events are at the bottom.',
          cmd: { c: 'kubectl get events -n shop --sort-by=.lastTimestamp', d: 'Lists events in namespace shop, oldest first, read-only.', priv: 'none', effect: 'read-only' },
          expect: 'Rows with TYPE, REASON and OBJECT, sorted by time.'
        }
      ]
    },
    commands: [
      { c: 'kubectl get pvc -n shop', d: 'Claims in namespace shop with their STATUS.', priv: 'none', effect: 'read-only' },
      { c: 'kubectl get pv', d: 'Cluster-scoped volumes; needs RBAC read access to PersistentVolumes.', priv: 'none', effect: 'read-only' },
      { c: 'kubectl get storageclass', d: 'Storage classes, their provisioner and reclaim policy.', priv: 'none', effect: 'read-only' },
      { c: 'kubectl describe pvc my-claim -n shop', d: 'One claim with its events; replace my-claim with your claim name.', priv: 'none', effect: 'read-only' },
      { c: 'kubectl describe pod my-pod -n shop', d: 'One pod with volumes and events; replace my-pod with your pod name.', priv: 'none', effect: 'read-only' },
      { c: 'kubectl get events -n shop --sort-by=.lastTimestamp', d: 'Events in namespace shop sorted by time, oldest first.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Treating Pending as an app bug. A Pending claim is usually a missing class, no capacity or a zone mismatch.',
      'Deleting the claim to unstick a pod. The claim holds the data, and the reclaim policy may remove the disk too.',
      'Ignoring access modes. A ReadWriteOnce volume attaches to one node at a time, so a second node cannot mount it.'
    ],
    recap: [
      'A PVC is the claim ticket and a PV is the locker it binds to.',
      'A StorageClass names a provisioner, such as a CSI driver, that creates lockers on demand.',
      'Reclaim policy: Retain keeps the locker after the claim is deleted; Delete removes it.',
      'Access mode: ReadWriteOnce means one node at a time; ReadWriteMany needs driver support.',
      'Pending claims and ContainerCreating pods show their cause in describe and events.'
    ],
    practice: ['K15'],
    sources: [
      { title: 'Kubernetes: Persistent Volumes (PV, PVC, access modes)', url: 'https://kubernetes.io/docs/concepts/storage/persistent-volumes/' },
      { title: 'Kubernetes: Storage Classes (provisioner, reclaim policy)', url: 'https://kubernetes.io/docs/concepts/storage/storage-classes/' }
    ],
    tags: ['kubernetes', 'pv', 'pvc', 'storage']
  },
  {
    id: 'SG03',
    module: 'core',
    track: 'storage',
    order: 3,
    title: 'Photocopies and dated photos',
    level: 'core',
    minutes: 8,
    analogy: {
      uses: ['replication', 'snapshot', 'disk', 'filesystem'],
      story: 'Photocopies in other cities are replication: every change is copied quickly, so a bad change is copied too. A Dated photo of the warehouse is a snapshot, a frozen picture you can restore from, but it often stays in the same city. A backup is a separate copy in another place that you have restored and tested. The Warehouse district holds the data.',
      limits: 'A photo is not a copy that protects against a fire next door, and photocopies do not check whether the original was right. The picture also hides how long each copy takes to make and how old the newest good copy is.'
    },
    bigIdea: 'Replication, snapshots and backups protect against different failures. Only a restored backup in another failure domain proves recovery.',
    diagram: {
      title: 'Three kinds of copy from one source',
      alt: 'Live data on the left. Three arrows lead right: a replica that copies every change at once, a snapshot kept on the same disk, and a backup copied to another site.',
      spec: {
        w: 560,
        h: 260,
        nodes: [
          { id: 'live', x: 20, y: 100, w: 160, h: 56, label: 'Live data', sub: 'the warehouse', kind: 'store' },
          { id: 'rep', x: 300, y: 20, w: 160, h: 56, label: 'Replica', sub: 'copies every change', kind: 'tool' },
          { id: 'snap', x: 300, y: 100, w: 160, h: 56, label: 'Snapshot', sub: 'same disk, past time', kind: 'tool' },
          { id: 'bak', x: 300, y: 180, w: 160, h: 56, label: 'Backup', sub: 'other site, tested', kind: 'good' }
        ],
        edges: [
          { from: 'live', to: 'rep', label: 'copies' },
          { from: 'live', to: 'snap', label: 'frozen' },
          { from: 'live', to: 'bak', label: 'copy away' }
        ]
      }
    },
    flow: [
      { t: 'Live data is the source', d: 'The warehouse holds the data the business uses now. Every protection copy starts from it, so its state decides what the copies contain.' },
      { t: 'Replication copies every change', d: 'A replica applies each write somewhere else, usually within seconds. If someone deletes a table on the source, the replica deletes it too.' },
      { t: 'A snapshot is a dated photo', d: 'A snapshot freezes the disk at one moment, so you can roll back to it. It usually sits on the same system, so losing that system can lose the snapshot too.' },
      { t: 'A backup is restored, not just made', d: 'A backup lives in another failure domain. Its recovery point is the capture time, not the copy finish. Only a tested restore proves it works; compare the measured restore time with your RTO.' }
    ],
    useCase: {
      title: 'Check what protects the orders database',
      scenario: 'A developer ran a bad delete on the orders table at 10:05. This is an illustrative inventory, not real data: a nightly application-consistent snapshot captured at 02:00, copied off-site by 02:40 and kept 14 days; a restore test of that copy that took 3 hours; and a replica that applied the delete within seconds. Targets: RPO 15 minutes, RTO 1 hour. The orders volume uses 1.2 TB of 2 TB. Estimate the loss from the capture time, then compare the restore time with the RTO.',
      walkthrough: [
        {
          say: 'Read the inventory. The best copy was captured at 02:00 and copied off-site by 02:40, so its recovery point is 02:00. Potential loss from the 10:05 delete is 8 h 5 min, above the 15 minute RPO. Only the backup tool can confirm copies.'
        },
        {
          say: 'Compare the measured restore time, 3 hours, with the 1 hour RTO. The plan misses the RTO, so it must change.'
        },
        {
          say: 'Supplementary: confirm the restore target has free blocks and inodes. This does not prove a backup exists or can restore a database.',
          cmd: { c: 'stat -f /', d: 'Filesystem statistics: block size, block counts and inode counts.', priv: 'none', effect: 'read-only' },
          expect: 'Block size, then Blocks Total, Free and Available, then Inodes Total and Free.'
        },
        {
          say: 'Supplementary: preview a file copy with -a and --dry-run. SRC and DEST are placeholders for real paths; nothing is written.',
          cmd: { c: 'rsync -av --dry-run SRC/ DEST/', d: 'Dry run: -v lists the files that would be copied, and nothing is written.', priv: 'none', effect: 'read-only' },
          expect: 'File names that would be copied, then a summary line. No files change.'
        },
        {
          say: 'Supplementary: ctime is the inode change time. It moves on renames and permission changes, so it is not a backup timestamp.',
          cmd: { c: 'ls -l --time=ctime /var/log', d: 'Long listing with the inode change time instead of the modify time.', priv: 'none', effect: 'read-only' },
          expect: 'Dates in the time column for each file.'
        }
      ]
    },
    commands: [
      { c: 'df -h /', d: 'Size, used and available space for the root filesystem.', priv: 'none', effect: 'read-only' },
      { c: 'lsblk -f', d: 'Disks and partitions with filesystem type and UUID.', priv: 'none', effect: 'read-only' },
      { c: 'stat -f /', d: 'Block and inode totals for the root filesystem.', priv: 'none', effect: 'read-only' },
      { c: 'rsync -av --dry-run SRC/ DEST/', d: 'Dry run: -a keeps attributes, -v lists the files that would be copied; SRC and DEST are placeholders and nothing is written.', priv: 'none', effect: 'read-only' },
      { c: 'ls -l --time=ctime /var/log', d: 'Long listing sorted by name, showing the inode change time.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Calling replication a backup. A replica copies a bad delete within seconds, so it cannot undo a human mistake.',
      'Keeping snapshots only on the same disk. A snapshot does not survive the loss of the disk or array it lives on.',
      'Skipping RPO and RTO. RPO is how much data you may lose; RTO is how long you may be down. Set both before picking a copy.',
      'Never restoring a backup. An untested backup is a hope, not a recovery plan.'
    ],
    recap: [
      'Replication copies everything, including mistakes, quickly.',
      'A snapshot is a dated photo that usually lives with the original.',
      'A backup in another failure domain, restored and tested, is the real safety net.',
      'RPO is the most data you may lose; RTO is the longest downtime you allow.'
    ],
    practice: ['S18'],
    sources: [
      { title: 'Google SRE book: Data Integrity (what you read is what you wrote)', url: 'https://sre.google/sre-book/data-integrity/' },
      { title: 'df(1) - Linux manual page', url: 'https://man7.org/linux/man-pages/man1/df.1.html' }
    ],
    tags: ['backup', 'snapshot', 'replication', 'rpo']
  }
]);
