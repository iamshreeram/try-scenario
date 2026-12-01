/* Packet City lessons: sys track, part B (SY06-SY09). ASCII only. */
(window.SRE_LESSONS = window.SRE_LESSONS || []).push(...[
  {
    id: 'SY06',
    module: 'sys',
    track: 'sys',
    order: 6,
    title: 'Block layer, NVMe and queue depth',
    level: 'core',
    minutes: 8,
    hook: '03:12 pager: orders database write latency jumped from 0.5 ms to 6 ms. CPU is 70 percent idle and the NVMe drive shows 100 percent busy.',
    analogy: {
      uses: ['disk', 'block', 'queuedepth', 'latency'],
      story: 'Every write to the Warehouse district first reaches a clerk who sorts the requests and sends them to the Empty shelving that the warehouse manages. The clerk only lets so many trucks into the Loading dock lanes at once, so the rest wait outside. Each truck carries its own Travel time, and that is what the business feels.',
      limits: 'A real NVMe drive is not a warehouse with lanes: it works on many requests inside the drive, and the picture leaves out flash wear, drive caches and firmware. The lanes are also per queue, not one line for the whole city.'
    },
    bigIdea: 'Between a filesystem and a drive, the block layer queues requests. How many are in flight, and how long each one waits, tells you whether the queue or the device is the bottleneck.',
    diagram: {
      title: 'Requests through the block layer',
      alt: 'Four boxes left to right: an application writes data, the block layer sorts and queues requests, NVMe submission queues hand them to the drive in parallel, and SSD flash stores the bytes.',
      spec: {
        w: 940,
        h: 200,
        nodes: [
          { id: 'app', x: 20, y: 70, w: 140, h: 56, label: 'Application', sub: 'writes data', kind: 'actor' },
          { id: 'blk', x: 270, y: 70, w: 140, h: 56, label: 'Block layer', sub: 'sorts and queues', kind: 'core' },
          { id: 'nvme', x: 520, y: 70, w: 140, h: 56, label: 'NVMe queues', sub: 'many in parallel', kind: 'tool' },
          { id: 'flash', x: 770, y: 70, w: 140, h: 56, label: 'SSD flash', sub: 'stores the bytes', kind: 'store' }
        ],
        edges: [
          { from: 'app', to: 'blk', label: 'submits' },
          { from: 'blk', to: 'nvme', label: 'dispatches' },
          { from: 'nvme', to: 'flash', label: 'writes' }
        ]
      }
    },
    diagram2: {
      title: 'When the queue backs up',
      alt: 'The same four boxes. The block layer and the NVMe queues are marked as warnings because requests pile up there. Dashed arrows show requests waiting instead of moving on to the flash.',
      spec: {
        w: 940,
        h: 200,
        nodes: [
          { id: 'app', x: 20, y: 70, w: 140, h: 56, label: 'Application', sub: 'keeps writing', kind: 'actor' },
          { id: 'blk', x: 270, y: 70, w: 140, h: 56, label: 'Block layer', sub: 'queue is full', kind: 'warn' },
          { id: 'nvme', x: 520, y: 70, w: 140, h: 56, label: 'NVMe queues', sub: '120 in flight', kind: 'warn' },
          { id: 'flash', x: 770, y: 70, w: 140, h: 56, label: 'SSD flash', sub: 'slow to answer', kind: 'store' }
        ],
        edges: [
          { from: 'app', to: 'blk', label: 'submits' },
          { from: 'blk', to: 'nvme', label: 'waits', style: 'dashed' },
          { from: 'nvme', to: 'flash', label: 'slow', style: 'dashed' }
        ]
      }
    },
    flow: [
      { t: 'A write leaves the business', d: 'The application hands a write to the filesystem. Depending on the call and the page cache, the drive may not see the data right away.' },
      { t: 'The block layer takes the request', d: 'The request enters the block layer, the kernel part that queues I/O for every disk. It may merge neighbouring requests and, depending on the active scheduler, reorder them.' },
      { t: 'Requests wait for a free lane', d: 'Each queue holds a limited number of requests (nr_requests on current kernels). When the lanes are full, new requests wait here, and that wait shows up as latency.' },
      { t: 'NVMe takes many at once', d: 'NVMe drives expose several submission queues, so the host can keep many requests in flight. The drive works through them in parallel inside the device.' },
      { t: 'Flash stores the bytes', d: 'The drive writes to flash and reports completion. The application only sees the total time from submit to completion, which includes the queue wait.' },
      { t: 'Read the queue and the device together', d: 'Little law links them: requests in flight = IOPS x average latency. A growing queue with a steady device points at queueing; a slower device points at the drive.' }
    ],
    useCase: {
      title: 'Is the queue or the drive the slow part?',
      scenario: 'The orders database on a 4 vCPU host with one NVMe drive, nvme0n1, shows write latency up from 0.5 ms to 6 ms since a deploy at 03:05. Writes stayed near 20,000 per second. CPU is 70 percent idle, so the usual CPU suspects are not the first place to look. The %util column says 100 percent. Before changing anything, decide whether the queue is growing or the drive got slower per request.',
      walkthrough: [
        {
          say: 'Confirm the device is a solid-state drive, not a spinning disk. ROTA 0 means not rotational.',
          cmd: { c: 'lsblk -d -o NAME,ROTA,SIZE,MODEL', d: 'Lists whole block devices (no partitions) with the rotational flag, size and model.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: nvme0n1 with ROTA 0 and SIZE 1.8T.',
          illustrative: true
        },
        {
          say: 'Read the scheduler the block layer uses for this device. The word in brackets is the active one. Replace nvme0n1 with your device name from step 1.',
          cmd: { c: 'cat /sys/block/nvme0n1/queue/scheduler', d: 'Prints the I/O schedulers this device supports. The one in brackets is active.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: [none] mq-deadline kyber bfq',
          illustrative: true
        },
        {
          say: 'Check how many requests the block layer lets queue for this device.',
          cmd: { c: 'cat /sys/block/nvme0n1/queue/nr_requests', d: 'Prints the request queue depth limit for the device.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: 1023',
          illustrative: true
        },
        {
          say: 'Sample the queue (aqu-sz) and the wait per write (w_await) for three seconds. The first report is the average since boot, so -y skips it.',
          cmd: { c: 'iostat -x -y 1 3', d: '-x adds the extended columns, -y skips the since-boot report, and 1 3 means three samples one second apart.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: nvme0n1 about 20000 w/s, aqu-sz about 120, w_await about 6.00 ms, %util 100.00.',
          illustrative: true
        },
        {
          say: 'Apply Little law: 20,000 writes per second at 6 ms each is 20,000 x 0.006 = 120 requests in flight, which matches aqu-sz. Requests are waiting in the queue, but that alone does not name a cause.',
          illustrative: true
        },
        {
          say: 'Look for device errors such as NVMe timeouts or resets in the recent kernel messages.',
          cmd: { c: 'sudo dmesg -T | tail -n 20', d: 'Shows the last 20 kernel messages with readable timestamps.', priv: 'root', effect: 'read-only', caution: 'Needs root on many systems. Kernel messages can include sensitive hardware details, so share them carefully.', bound: 'tail -n 20 keeps the output short' },
          expect: 'Illustrative: no NVMe timeout lines means the drive did not report an error in this window.',
          illustrative: true
        }
      ]
    },
    commands: [
      { c: 'lsblk -d -o NAME,ROTA,SIZE,MODEL', d: 'Lists whole disks with the rotational flag (0 for SSD and NVMe), size and model.', priv: 'none', effect: 'read-only' },
      { c: 'cat /sys/block/nvme0n1/queue/scheduler', d: 'Shows supported I/O schedulers; the bracketed one is active. Replace nvme0n1 with your device name.', priv: 'none', effect: 'read-only' },
      { c: 'cat /sys/block/nvme0n1/queue/nr_requests', d: 'Shows the block layer request queue depth limit for the device.', priv: 'none', effect: 'read-only' },
      { c: 'cat /sys/block/nvme0n1/queue/rotational', d: 'Prints 1 for a spinning disk and 0 for solid state. Read only; the value is set by the kernel.', priv: 'none', effect: 'read-only' },
      { c: 'iostat -x -y 1 3', d: 'Extended per-device stats: aqu-sz, r_await, w_await and %util, three samples, since-boot report skipped.', priv: 'none', effect: 'read-only' },
      { c: 'sudo dmesg -T | tail -n 20', d: 'Last 20 kernel messages, for device timeouts or resets.', priv: 'root', effect: 'read-only', caution: 'Needs root on many systems. Kernel messages can include sensitive hardware details, so share them carefully.', bound: 'tail -n 20 keeps the output short' }
    ],
    pitfalls: [
      'Trusting %util alone. On a drive that works many requests in parallel, 100 percent only says a request was in flight most of the time. Read aqu-sz and the await values with it.',
      'Changing the scheduler during an incident. A scheduler change is a state change; test it on a non-production host first and write down what you changed and when.',
      'Reading one sample. The first iostat report is an average since boot and one second is short; watch several samples to see the trend.'
    ],
    recap: [
      'Requests queue in the block layer before they reach the drive.',
      'In flight = IOPS x latency (Little law): 20,000 x 0.0005 s = 10 requests, and 20,000 x 0.006 s = 120.',
      'Read the queue (aqu-sz) and the device wait (await) together; %util alone is not enough on NVMe.',
      'When a queue grows, find out what changed in the write pattern before blaming the drive.'
    ],
    practice: [],
    sources: [
      { title: 'Linux block layer documentation', url: 'https://docs.kernel.org/block/index.html' },
      { title: 'I/O statistics fields in the kernel admin guide', url: 'https://docs.kernel.org/admin-guide/iostats.html' }
    ],
    check: [
      {
        q: 'iostat shows nvme0n1 at 100 percent %util, aqu-sz 1.2 and w_await 0.4 ms while the app feels fast. What is the most defensible reading?',
        options: [
          'The drive is saturated, so buy a second drive today.',
          'The scheduler is wrong, so switch it to none in production.',
          'The drive was busy most of the time, yet requests barely wait, so the queue is not the limit here.',
          'The %util column is always zero on NVMe, so the number is broken.'
        ],
        answer: 2,
        why: 'Util on a parallel device only says a request was in flight some of the time. A short queue with low await means requests move quickly, so the block layer is not the limit. The buy-a-drive and switch-scheduler options act on a guess, and the broken-column claim is false.'
      },
      {
        q: 'Writes run at 20,000 per second and w_await is 6 ms. About how many requests are in flight, and what is the best next check?',
        options: [
          'About 3 in flight, so the disk is idle and the network is at fault.',
          'About 120 in flight, so check what changed in the write pattern and look for device errors in the kernel log.',
          'About 6000 in flight, so the drive is broken and must be replaced now.',
          'About 120 in flight, so switch the scheduler to none and watch the graph.'
        ],
        answer: 1,
        why: 'Little law gives 20,000 per second times 0.006 s, which is 120 requests in flight, matching aqu-sz. A second signal, such as a write-pattern change or kernel device errors, is needed before naming a cause. Option 0 has the wrong math, option 2 blames the drive from one number, option 3 jumps to a fix.'
      },
      {
        q: 'You need to know whether the block layer is queueing or the device is slow. Which pair of readings separates the two best?',
        options: [
          '%util on its own, because a full bar always means a slow device.',
          'Total RAM and swap size from free -m.',
          'The number of CPU cores and the hostname.',
          'aqu-sz together with r_await and w_await from the same iostat run.'
        ],
        answer: 3,
        why: 'aqu-sz shows how many requests are queued or in service, and await shows how long each takes, queue wait included. A long queue with rising await points at queueing; a short queue with high await points at the device. The other options do not measure I/O, and %util alone cannot tell parallel work from a slow device.'
      }
    ],
    tags: ['block', 'nvme', 'queue']
  },
  {
    id: 'SY07',
    module: 'sys',
    track: 'sys',
    order: 7,
    title: 'Containers are processes with walls and caps',
    level: 'core',
    minutes: 8,
    hook: '23:40 pager: payments-api restarted 4 times in 10 minutes with exit code 137. The node has 6 GB free and nobody changed the host.',
    analogy: {
      uses: ['process', 'namespace', 'cgroup', 'overlayfs', 'container', 'kernel', 'machine'],
      story: 'Inside The City, a Flat is just a business that runs as an ordinary process. Frosted-glass walls mean it sees only its own street map, and a Budget cap limits how many desks and workers it may use. Its files sit on Stacked clear sheets: read-only layers with one writable sheet on top. City Hall is still the one and only kernel for every flat.',
      limits: 'A real container has no City Hall of its own: the host kernel is shared, so a kernel bug affects every container on the node. Real walls are kernel features, not glass, and the kernel enforces the cap.'
    },
    bigIdea: 'A container is a normal Linux process, or a small group of them, that the kernel isolates with namespaces, limits with cgroups and builds from layered files with overlayfs. There is no second kernel.',
    diagram: {
      title: 'One container on one shared kernel',
      alt: 'Left to right: a container process sees only its namespaces, which lead to the host kernel. A cgroup budget cap feeds the same kernel from above, and a stack of image layers sits under the container.',
      spec: {
        w: 680,
        h: 340,
        nodes: [
          { id: 'flat', x: 20, y: 160, w: 150, h: 56, label: 'Container', sub: 'a Flat', kind: 'actor' },
          { id: 'walls', x: 250, y: 160, w: 150, h: 56, label: 'Namespaces', sub: 'Frosted-glass walls', kind: 'core' },
          { id: 'hall', x: 500, y: 160, w: 150, h: 56, label: 'Host kernel', sub: 'City Hall', kind: 'core' },
          { id: 'budget', x: 500, y: 40, w: 150, h: 56, label: 'cgroup limits', sub: 'Budget cap', kind: 'tool' },
          { id: 'layers', x: 20, y: 260, w: 150, h: 56, label: 'Image layers', sub: 'Stacked clear sheets', kind: 'store' }
        ],
        edges: [
          { from: 'flat', to: 'walls', label: 'inside' },
          { from: 'walls', to: 'hall', label: 'shares' },
          { from: 'budget', to: 'hall', label: 'caps' },
          { from: 'layers', to: 'flat', label: 'mounted' }
        ]
      }
    },
    diagram2: {
      title: 'When the walls or caps stop it',
      alt: 'The same layout. The cgroup budget is a warning because memory hit its limit, and a dashed arrow shows City Hall killing a process. The upper writable sheet is a warning too, and a dashed arrow shows the container write failing.',
      spec: {
        w: 680,
        h: 340,
        nodes: [
          { id: 'flat', x: 20, y: 160, w: 150, h: 56, label: 'Container', sub: 'a Flat', kind: 'actor' },
          { id: 'walls', x: 250, y: 160, w: 150, h: 56, label: 'Namespaces', sub: 'Frosted-glass walls', kind: 'core' },
          { id: 'hall', x: 500, y: 160, w: 150, h: 56, label: 'Host kernel', sub: 'City Hall', kind: 'core' },
          { id: 'budget', x: 500, y: 40, w: 150, h: 56, label: 'cgroup limits', sub: 'Limit reached', kind: 'warn' },
          { id: 'layers', x: 20, y: 260, w: 150, h: 56, label: 'Upper layer', sub: 'Writable sheet full', kind: 'warn' }
        ],
        edges: [
          { from: 'flat', to: 'walls', label: 'inside' },
          { from: 'walls', to: 'hall', label: 'shares' },
          { from: 'budget', to: 'hall', label: 'OOM kill', style: 'dashed' },
          { from: 'flat', to: 'layers', label: 'write fails', style: 'dashed' }
        ]
      }
    },
    flow: [
      { t: 'A container is a process', d: 'A container starts as an ordinary process on the host. The host ps lists it with a host PID, the same way it lists any other process.' },
      { t: 'Namespaces limit what it sees', d: 'The kernel gives the process its own views of PID numbers, network interfaces, mount points and hostname. These views are namespaces, the frosted-glass walls.' },
      { t: 'cgroups cap what it uses', d: 'A cgroup counts and limits CPU and memory for a group of processes. If memory goes over the cap, the kernel can kill a process in that cgroup.' },
      { t: 'Layers build the filesystem', d: 'An overlay filesystem stacks read-only image layers under one writable layer. New writes land on the top sheet, and the lower layers stay unchanged.' },
      { t: 'Everyone shares one kernel', d: 'With the usual runc runtime, every container on the node runs on the same host kernel. uname -r inside a container prints the host kernel version.' },
      { t: 'A runtime wires it together', d: 'A container runtime such as containerd, using runc, creates the namespaces, cgroups and mounts, then starts the process. Kubernetes asks the runtime through the CRI.' }
    ],
    useCase: {
      title: 'Find the host process behind a restarting container',
      scenario: 'payments-api restarted four times in ten minutes with exit code 137, which is 128 plus 9, the code for SIGKILL. Its container has a memory limit of 512 MiB. The node has 6 GB free, which is why the first alert looked wrong. Map the container to its host process and cgroup using read-only commands only, and do not restart anything yet.',
      walkthrough: [
        {
          say: 'Confirm the kernel. With the usual runtime, a container prints the host kernel version, because there is only one kernel.',
          cmd: { c: 'uname -r', d: 'Prints the running kernel release.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: 5.15.0-101-generic, the same value on the host and inside the container.',
          illustrative: true
        },
        {
          say: 'See which cgroup this process is charged to. The path names the budget. A 137 with a 512 MiB limit suggests the cap, but confirm it with the cgroup memory counters before you name it.',
          cmd: { c: 'cat /proc/self/cgroup', d: 'Prints the cgroup membership of the reading process. On cgroup v2 there is one line that starts with 0::.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: 0::/kubepods.slice/ followed by the pod and container path.',
          illustrative: true
        },
        {
          say: 'List the namespaces visible on the node. Each row is one namespace with its process count and a sample command.',
          cmd: { c: 'lsns', d: 'Lists namespaces visible to this user. Run as root to see every namespace on the host.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: a pid namespace row with NPROCS 1 next to a node process.',
          illustrative: true
        },
        {
          say: 'Check the walls around this shell. Its own namespace links appear as links under /proc/self/ns, and each one has an inode number.',
          cmd: { c: 'ls -l /proc/self/ns', d: 'Lists the namespace links of the reading process, such as pid:[...] and net:[...].', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: pid:[4026531836] style links, one per namespace type.',
          illustrative: true
        },
        {
          say: 'Run this inside the container shell to see PIDs of this shell in each PID namespace it belongs to: the host PID and the in-container PID. For the app itself, run the same grep on its status file from the host.',
          cmd: { c: 'grep NSpid /proc/self/status', d: 'Prints one PID per PID namespace the reading process belongs to.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: a line with two numbers, the host PID and the in-container PID.',
          illustrative: true
        },
        {
          say: 'On a Kubernetes node, ask the runtime which containers exist and their states. This needs runtime socket access, which usually means root.',
          cmd: { c: 'sudo crictl ps -a', d: 'Lists containers known to the CRI runtime, including exited ones because of -a.', priv: 'root', effect: 'read-only', caution: 'Needs root or runtime socket access. Output shows container names and commands, which can reveal sensitive arguments; share it carefully.', bound: 'Prints one table and exits' },
          expect: 'Illustrative: one row per container with a state column; match the name to the restarting app.',
          illustrative: true
        }
      ]
    },
    commands: [
      { c: 'uname -r', d: 'Kernel release. A container on the usual runtime shows the host value.', priv: 'none', effect: 'read-only' },
      { c: 'cat /proc/self/cgroup', d: 'Cgroup path of the reading process; the path names its budget.', priv: 'none', effect: 'read-only' },
      { c: 'lsns', d: 'Namespaces visible to this user, one row each. Run as root to see all of them.', priv: 'none', effect: 'read-only' },
      { c: 'ls -l /proc/self/ns', d: 'Namespace links of the reading process, one per namespace type.', priv: 'none', effect: 'read-only' },
      { c: 'grep NSpid /proc/self/status', d: 'PID of the reading process in each PID namespace it belongs to.', priv: 'none', effect: 'read-only' },
      { c: 'findmnt -t overlay', d: 'Overlay mounts, the stacked image layers. Empty output means none are visible in this view.', priv: 'none', effect: 'read-only' },
      { c: 'sudo crictl ps -a', d: 'Containers known to the CRI runtime, including exited ones.', priv: 'root', effect: 'read-only', caution: 'Needs root or runtime socket access. Output shows container names and commands, which can reveal sensitive arguments; share it carefully.', bound: 'Prints one table and exits' }
    ],
    pitfalls: [
      'Thinking a container is a small VM. It has no kernel of its own, so kernel patches and kernel bugs belong to the host.',
      'Matching PIDs by number. The container PID 1 is a different number from the host PID; NSpid is the line that links them.',
      'Blaming the node for a cap problem. A container can hit its cgroup memory limit while the node has free RAM, and the kill shows up as exit 137.'
    ],
    recap: [
      'A container is a process with namespaces (walls), cgroups (caps) and overlay layers (sheets).',
      'It shares the host kernel on the usual runtime, so uname -r inside it shows the host kernel.',
      'Exit 137 means SIGKILL (128 plus 9). With a memory limit, check the cgroup cap before blaming the node.',
      'NSpid links the in-container PID to the host PID.'
    ],
    practice: [],
    sources: [
      { title: 'namespaces(7): overview of Linux namespaces', url: 'https://man7.org/linux/man-pages/man7/namespaces.7.html' },
      { title: 'cgroups(7): Linux control groups', url: 'https://man7.org/linux/man-pages/man7/cgroups.7.html' },
      { title: 'Kubernetes: container runtimes', url: 'https://kubernetes.io/docs/setup/production-environment/container-runtimes/' }
    ],
    check: [
      {
        q: 'A container restarts with exit code 137 and an OOMKilled reason. The node still has 6 GB free. What is the most defensible first reading?',
        options: [
          'The container hit its memory cgroup limit and the kernel killed a process, so compare its memory use with that limit.',
          'The image is corrupt, so pull a new one before anything else.',
          'The host kernel crashed, so reboot the node now.',
          'DNS failed, so widen the search path in resolv.conf.'
        ],
        answer: 0,
        why: 'Exit 137 means SIGKILL, and OOMKilled says the kernel killed it for memory. A cgroup cap can be hit while the node has free RAM, so the node total is the wrong number to check. The other options do not explain a memory kill.'
      },
      {
        q: 'The app logs say it is PID 1 inside the container, but the host shows the same app under another PID. Which command links the two numbers for one process?',
        options: [
          'uname -r on the host, which prints the PID mapping.',
          'grep NSpid on the status file of the app process, which lists its PID in each namespace.',
          'lsns alone, because it prints the PID of every process.',
          'kill -HUP on the app to refresh its PID number.'
        ],
        answer: 1,
        why: 'NSpid lists the process PID in each PID namespace it belongs to, so one line shows the host PID and the in-container PID. uname -r reports the kernel, lsns shows one PID per namespace rather than every process, and a HUP signal changes the process without showing any mapping.'
      },
      {
        q: 'A teammate says the container runs its own Linux kernel, so the host kernel patch does not matter for it. What do you tell them?',
        options: [
          'Agreed: a container is a small VM with its own kernel, so the image needs patching.',
          'Agreed: the container has a separate kernel, so only the image matters for this fix.',
          'Disagree: uname -r inside the container usually prints a different version from the host.',
          'Disagree: the container shares the host kernel, so the kernel fix must go to the host.'
        ],
        answer: 3,
        why: 'Containers run on the host kernel and get namespaces and cgroups, not a kernel of their own. On the usual runtime, uname -r inside a container prints the host version, so the host patch is the one that matters. The VM claim and the different-version claim are the mistake this lesson corrects.'
      }
    ],
    tags: ['containers', 'namespaces', 'cgroups']
  },
  {
    id: 'SY08',
    module: 'sys',
    track: 'sys',
    order: 8,
    title: 'The 60-second checklist and the USE method',
    level: 'core',
    minutes: 9,
    hook: '14:05 pager: checkout-api p99 went from 300 ms to 3 s. Nobody has looked at the box yet, so start with a one-minute checklist before anything else.',
    analogy: {
      uses: ['scheduler', 'loadavg', 'cpu', 'memory', 'disk', 'network', 'pagecache'],
      story: 'The Shift manager walks the City with a one-minute checklist. First comes the Queue at the hiring hall, then the Workstations, the Office desks, the Warehouse district and the Roads and post office. At each district the manager asks three questions: how busy is it, how long is the line, and is anything reporting errors? The Front-desk drawer is checked too, because spare papers there can look like missing desks.',
      limits: 'The City has many more districts than this checklist covers, and a one-minute look is a first pass, not a diagnosis. A problem that only appears at peak load may not show up during a quiet minute.'
    },
    bigIdea: 'The USE method checks Utilization, Saturation and Errors for each resource: CPU, memory, disk and network. Run a short, fixed checklist in order, then pick a deeper tool for the district that looks wrong.',
    diagram: {
      title: 'USE for one resource: CPU',
      alt: 'Five boxes left to right: the CPU (workstations), then utilization (busy percent), saturation (run queue), errors (error counters), and a next step that picks a deeper tool. Each arrow is one question you ask in order.',
      spec: {
        w: 960,
        h: 200,
        nodes: [
          { id: 'res', x: 20, y: 70, w: 140, h: 56, label: 'CPU', sub: 'Workstations', kind: 'actor' },
          { id: 'util', x: 215, y: 70, w: 140, h: 56, label: 'Utilization', sub: 'busy percent', kind: 'core' },
          { id: 'sat', x: 410, y: 70, w: 140, h: 56, label: 'Saturation', sub: 'run queue', kind: 'core' },
          { id: 'err', x: 605, y: 70, w: 140, h: 56, label: 'Errors', sub: 'error counters', kind: 'tool' },
          { id: 'next', x: 800, y: 70, w: 140, h: 56, label: 'Next step', sub: 'pick a deeper tool', kind: 'good' }
        ],
        edges: [
          { from: 'res', to: 'util', label: 'reads' },
          { from: 'util', to: 'sat', label: 'then' },
          { from: 'sat', to: 'err', label: 'then' },
          { from: 'err', to: 'next', label: 'act' }
        ]
      }
    },
    diagram2: {
      title: 'When the run queue is the problem',
      alt: 'The same five boxes for the CPU. Saturation is a warning because six runnable workers wait for four workstations, and a dashed arrow shows work waiting before the next step.',
      spec: {
        w: 960,
        h: 200,
        nodes: [
          { id: 'res', x: 20, y: 70, w: 140, h: 56, label: 'CPU', sub: 'Workstations', kind: 'actor' },
          { id: 'util', x: 270, y: 70, w: 140, h: 56, label: 'Utilization', sub: 'busy 88 percent', kind: 'core' },
          { id: 'sat', x: 520, y: 70, w: 140, h: 56, label: 'Saturation', sub: 'r = 6 on 4 vCPUs', kind: 'warn' },
          { id: 'next', x: 770, y: 70, w: 140, h: 56, label: 'Next step', sub: 'pidstat per process', kind: 'tool' }
        ],
        edges: [
          { from: 'res', to: 'util', label: 'reads' },
          { from: 'util', to: 'sat', label: 'then' },
          { from: 'sat', to: 'next', label: 'waits', style: 'dashed' }
        ]
      }
    },
    flow: [
      { t: 'Start with the shift report', d: 'Run uptime first. It shows how long the box has been up and three load averages. Load counts runnable work and some waits on slow devices, so read it as a trend, not a verdict.' },
      { t: 'Check the line at the workstations', d: 'vmstat 1 5 shows the run queue (r). Skip its first line, which is the average since boot. If r stays above the CPU count, workers are waiting for a workstation.' },
      { t: 'Find the busy workstation and process', d: 'mpstat -P ALL 1 3 shows each CPU. Busy share is 100 minus %idle. pidstat 1 3 names the processes that use the most CPU.' },
      { t: 'Look at the desks', d: 'free -m shows memory. Read the available column, not free, because Linux uses spare RAM as cache and a low free column is normal.' },
      { t: 'Look at the warehouse and roads', d: 'iostat -x -y 1 3 shows disk queue and wait. sar -n TCP,ETCP 1 3 shows retransmits and connection errors per second, and sar -n DEV shows traffic per interface.' },
      { t: 'Read the notebook, then go deeper', d: 'dmesg -T shows recent kernel messages. Use the district that looks wrong to pick the next tool, such as a per-process or per-connection view. A checklist points; it does not prove the cause.' }
    ],
    useCase: {
      title: 'Sixty seconds on a slow checkout API',
      scenario: 'At 14:05 the checkout API on a 4 vCPU host goes from about 300 ms to 3 seconds. You have one minute before the on-call call. Run the checklist in order, write down a busy, queued and errors reading for each resource, and do not restart anything.',
      walkthrough: [
        {
          say: 'Start with the load averages. Load 6.42 on 4 vCPUs is a warning sign, but it does not say why. It counts work that wants a CPU and some work stuck on disk.',
          cmd: { c: 'uptime', d: 'Prints the current time, uptime, logged-in users and the 1, 5 and 15 minute load averages.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: 14:05:12 up 41 days, load average: 6.42, 6.10, 5.31',
          illustrative: true
        },
        {
          say: 'Read vmstat from line 2 on. A run queue r of 6 on 4 CPUs means two runnable workers are waiting. The wa column shows waits on disk; here it is 0, so disk is not the story.',
          cmd: { c: 'vmstat 1 5', d: 'Samples memory, swap, I/O, system and CPU every second, five times. The first line is the average since boot.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: r 6 in each sample, us about 84, id about 12, wa 0, st 0.',
          illustrative: true
        },
        {
          say: 'Check each CPU. Busy share is 100 minus %idle, here 88 percent on every CPU, so this is not one stuck core.',
          cmd: { c: 'mpstat -P ALL 1 3', d: 'Per-CPU usage over three samples one second apart.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: each CPU row shows about 88 percent busy and %idle about 12.',
          illustrative: true
        },
        {
          say: 'Name the process. 352 percent CPU across threads is about 88 percent of the 400 percent that four CPUs offer, which matches mpstat.',
          cmd: { c: 'pidstat 1 3', d: 'Per-process CPU use over three samples; the percentages add up across threads.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: one java process near 352 percent CPU; everything else under 5 percent.',
          illustrative: true
        },
        {
          say: 'Check memory. 9.6 GB is available, so the box is not out of desks, even though free is small.',
          cmd: { c: 'free -m', d: 'Shows memory in mebibytes. The available column estimates memory a new program could use.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: Mem total 15958, used 6000, free 300, available 9830 (MiB).',
          illustrative: true
        },
        {
          say: 'Check the warehouse. Two samples with aqu-sz near 1 and small await mean disk is not queuing. Read the second and third samples, not the since-boot line.',
          cmd: { c: 'iostat -x -y 1 3', d: 'Extended disk stats; -y skips the since-boot report, and 1 3 takes three samples.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: busiest device aqu-sz about 0.8 and w_await about 2.1 ms.',
          illustrative: true
        },
        {
          say: 'Check the roads. sar reports per second, so retrans/s of about 0.2 is almost nothing. Save the network view for the next tool if the other districts look clean.',
          cmd: { c: 'sar -n TCP,ETCP 1 3', d: 'TCP activity plus error counters per second over three samples.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: retrans/s about 0.2 with no burst of errors.',
          illustrative: true
        }
      ]
    },
    commands: [
      { c: 'uptime', d: 'Current time, uptime, users and the 1, 5 and 15 minute load averages.', priv: 'none', effect: 'read-only' },
      { c: 'vmstat 1 5', d: 'Run queue (r), memory, I/O wait (wa) and CPU split, five samples. Skip the first line.', priv: 'none', effect: 'read-only' },
      { c: 'mpstat -P ALL 1 3', d: 'Usage for each CPU, three samples.', priv: 'none', effect: 'read-only' },
      { c: 'pidstat 1 3', d: 'Per-process CPU use, three samples.', priv: 'none', effect: 'read-only' },
      { c: 'free -m', d: 'Memory in MiB; read available, not free.', priv: 'none', effect: 'read-only' },
      { c: 'iostat -x -y 1 3', d: 'Per-disk queue (aqu-sz) and wait (await), three samples, since-boot line skipped.', priv: 'none', effect: 'read-only' },
      { c: 'sar -n TCP,ETCP 1 3', d: 'TCP connections and error counters per second; needs sysstat installed.', priv: 'none', effect: 'read-only' },
      { c: 'sudo dmesg -T | tail -n 20', d: 'Last 20 kernel messages with readable timestamps.', priv: 'root', effect: 'read-only', caution: 'Needs root on many systems. Kernel messages can include sensitive hardware details, so share them carefully.', bound: 'tail -n 20 keeps the output short' }
    ],
    pitfalls: [
      'Stopping at one number. Load average, one vmstat line and one iostat sample are clues. Write down each resource, then look for a second signal before naming a cause.',
      'Reading free memory as available memory. Linux uses spare RAM as page cache, so a small free column is normal; compare the available column.',
      'Starting with heavy tools. On a struggling box, begin with the cheap read-only commands above; tracing and profiling come after the checklist points there.'
    ],
    recap: [
      'USE checks Utilization, Saturation and Errors for each resource: CPU, memory, disk and network.',
      'Compare the run queue r with the CPU count: r above the number of CPUs means runnable work is waiting.',
      'Read available memory, not free memory.',
      'The checklist points at a district; a per-process or per-connection tool confirms the cause.'
    ],
    practice: [],
    sources: [
      { title: 'Brendan Gregg: the USE method for Linux', url: 'https://www.brendangregg.com/USEmethod/use-linux.html' },
      { title: 'Brendan Gregg: Linux performance tools and resources', url: 'https://www.brendangregg.com/linuxperf.html' }
    ],
    check: [
      {
        q: 'vmstat shows r = 6 in every sample on a 4 vCPU host, and mpstat shows %idle near 12 on each CPU. What is the best reading?',
        options: [
          'The disk is the bottleneck, so check the warehouse first.',
          'Memory is out, so add RAM to the host now.',
          'Workers are queuing for workstations, so CPU is saturated; next, find the busy process with pidstat.',
          'Load average is zero, so the box is idle and the alert is a false alarm.'
        ],
        answer: 2,
        why: 'r is the run queue: 6 runnable workers on 4 CPUs means 2 are waiting, and about 88 percent busy confirms the CPUs are working. wa 0 rules out a disk wait, and free memory is not the signal here. A zero load average would contradict r = 6.'
      },
      {
        q: 'free -m shows 300 MB free, 9.3 GB of buff/cache and 9.6 GB available on a 15.6 GB host. What is the sound reading?',
        options: [
          'Linux is using spare RAM as cache, and 9.6 GB is still available for new work, so keep checking other resources.',
          'Memory is exhausted, so restart the largest process right away.',
          'Swap must be full, so disable swap to free memory.',
          'The free column is wrong, so ignore memory completely.'
        ],
        answer: 0,
        why: 'Cache is reclaimable, so the available column, which includes it, is the one to compare with demand. Restarting, disabling swap or ignoring memory all act on a misreading of the free column rather than on evidence of memory pressure.'
      },
      {
        q: 'sar -n TCP,ETCP reports retrans/s rising from 0 to 40 while CPU and disk look normal. What is the best next step?',
        options: [
          'Ignore it, because retransmit counters only ever grow and the rate means nothing.',
          'Note the network as a suspect and check a per-connection view such as ss -ti before changing anything.',
          'Add more CPU cores, because retransmits are usually a CPU problem.',
          'Reboot the host to clear the retransmit count.'
        ],
        answer: 1,
        why: 'sar reports a per-second rate, so a rise from 0 to 40 retransmits per second is real evidence of loss on some path. A per-connection view narrows it to peers, and the cause still needs confirming. The other options ignore the rate or change state without evidence.'
      }
    ],
    tags: ['checklist', 'use', 'performance']
  },
  {
    id: 'SY09',
    module: 'sys',
    track: 'sys',
    order: 9,
    title: 'The machine black box: dmesg, journal and crashes',
    level: 'core',
    minutes: 9,
    hook: '02:14 reboot, no alert fired. At 09:00 the on-call asks: was it a clean reboot, a kernel panic, an out-of-memory kill or a power cut?',
    analogy: {
      uses: ['machine', 'kernel', 'dmesg', 'journald', 'oomkiller'],
      story: 'The City Hall incident notebook (dmesg) holds City Hall own warnings, such as a Fire marshal closing a business that ran out of desks. The Licensing office archive (journald) keeps notes on every business it started or stopped. When The City goes quiet at 02:14 and wakes up again, the notebook and the archive together show whether it closed properly, crashed, ran out of desks or lost power mid-sentence.',
      limits: 'A real machine has no paper notebook. The kernel log is a fixed-size buffer, so old lines fall off the end, and a journal kept only in memory is wiped by a reboot. Timestamps can also drift.'
    },
    bigIdea: 'After a reboot, the machine own logs are its black box. The kernel log and the journal show whether the last boot ended with a clean stop, a panic, an out-of-memory kill, or a cut in the middle of writing.',
    diagram: {
      title: 'Reading the previous boot',
      alt: 'The previous boot branches to four outcomes: a clean shutdown with a good marker, and a kernel panic, an out-of-memory kill and a power loss, each drawn as a warning. The labels on the arrows are the log lines that tell them apart.',
      spec: {
        w: 480,
        h: 360,
        nodes: [
          { id: 'boot', x: 20, y: 170, w: 150, h: 56, label: 'Previous boot', sub: 'the one that ended', kind: 'core' },
          { id: 'clean', x: 300, y: 20, w: 150, h: 56, label: 'Clean shutdown', sub: 'stop messages logged', kind: 'good' },
          { id: 'panic', x: 300, y: 105, w: 150, h: 56, label: 'Kernel panic', sub: 'panic message', kind: 'warn' },
          { id: 'oom', x: 300, y: 190, w: 150, h: 56, label: 'Out of memory', sub: 'OOM kill lines', kind: 'warn' },
          { id: 'power', x: 300, y: 275, w: 150, h: 56, label: 'Power loss', sub: 'log ends mid-stream', kind: 'warn' }
        ],
        edges: [
          { from: 'boot', to: 'clean', label: 'stop logged' },
          { from: 'boot', to: 'panic', label: 'panic line' },
          { from: 'boot', to: 'oom', label: 'OOM line' },
          { from: 'boot', to: 'power', label: 'log ends' }
        ]
      }
    },
    diagram2: {
      title: 'When the black box is empty',
      alt: 'Four boxes left to right: a kernel panic, the kernel log in memory, a volatile journal kept only in RAM marked as a warning, and an empty archive after the reboot. Dashed arrows show the record being wiped.',
      spec: {
        w: 940,
        h: 200,
        nodes: [
          { id: 'panic', x: 20, y: 70, w: 140, h: 56, label: 'Kernel panic', sub: 'machine stops', kind: 'actor' },
          { id: 'klog', x: 270, y: 70, w: 140, h: 56, label: 'Kernel log', sub: 'ring buffer', kind: 'core' },
          { id: 'jour', x: 520, y: 70, w: 140, h: 56, label: 'Volatile journal', sub: 'kept in RAM only', kind: 'warn' },
          { id: 'arch', x: 770, y: 70, w: 140, h: 56, label: 'Empty archive', sub: 'nothing to read', kind: 'warn' }
        ],
        edges: [
          { from: 'panic', to: 'klog', label: 'writes' },
          { from: 'klog', to: 'jour', label: 'copies' },
          { from: 'jour', to: 'arch', label: 'reboot wipes', style: 'dashed' }
        ]
      }
    },
    flow: [
      { t: 'The kernel writes its notebook', d: 'While the machine runs, the kernel writes messages into a fixed-size ring buffer. dmesg prints it. Old lines fall off the end when the buffer is full.' },
      { t: 'The journal keeps the history', d: 'systemd-journald stores kernel and service messages with timestamps. journalctl -k shows the kernel part of the journal.' },
      { t: 'Boots are numbered', d: 'journalctl -b shows the current boot and -b -1 shows the one before it. Earlier boots are only kept when the journal is persistent.' },
      { t: 'A clean stop leaves a trail', d: 'On a clean shutdown systemd stops services in order and logs each stop. The log then ends with a shutdown target and the journal stopping. last -x also records a shutdown.' },
      { t: 'Crashes leave named marks', d: 'A kernel panic logs a line that says Kernel panic. A memory kill logs Out of memory or oom-kill lines. Hung tasks and soft lockups name the task or CPU, and hardware errors show as mce or Hardware Error lines.' },
      { t: 'Power loss leaves no ending', d: 'If the power is cut, the last journal lines simply stop with no stop messages. That is a hint, not proof, so check firmware and hardware logs before deciding.' }
    ],
    useCase: {
      title: 'A node rebooted at 02:14 with no alert',
      scenario: 'A worker node came back at 02:14 and nothing paged. At 09:00 the on-call sees the uptime reset and needs to choose between a clean shutdown, a kernel panic, an out-of-memory kill and a power loss. Use read-only commands on the current and previous boot. Do not reboot or clear anything.',
      walkthrough: [
        {
          say: 'Check how long this boot has been up. Six hours 46 minutes matches a boot at 02:14 if the time is now 09:00.',
          cmd: { c: 'uptime', d: 'Prints the current time, the time since boot and the load averages.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: 09:00:03 up 6:46, load average: 0.40, 0.55, 0.61',
          illustrative: true
        },
        {
          say: 'List the boots the journal knows about. If only the current boot is listed, the earlier boot was not kept.',
          cmd: { c: 'journalctl --list-boots', d: 'Lists boot IDs and their first and last log times. Needs read access to the journal, often via the adm or systemd-journal group.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: a line for boot -1 that ends at about 02:14.',
          illustrative: true
        },
        {
          say: 'Read the reboot history. last -x shows shutdown records next to reboots. A reboot with no shutdown record before it can mean a crash or power loss, but treat that as a hint.',
          cmd: { c: 'last -x -n 6', d: 'Shows the last 6 entries of the login and boot history, including shutdown records.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: a shutdown entry just before the reboot entry at 02:14.',
          illustrative: true
        },
        {
          say: 'Read the end of the previous boot. Stop messages near the end mean systemd stopped services in order.',
          cmd: { c: 'journalctl -b -1 -n 20 --no-pager', d: 'Last 20 journal lines of the previous boot, printed without the pager.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: lines such as Reached target Shutdown and journal stopping near the end.',
          illustrative: true
        },
        {
          say: 'Check the previous boot kernel messages at warning level or worse. No panic, OOM or hung task lines here means the kernel did not record a crash in its last lines.',
          cmd: { c: 'journalctl -k -b -1 -p warning -n 20 --no-pager', d: 'Kernel messages of the previous boot at warning level or worse, last 20 lines.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: no lines at warning level or worse in the last 20.',
          illustrative: true
        },
        {
          say: 'Check the current boot kernel notebook for what happened since 02:14, then look for a crash dump folder that kdump may have written.',
          cmd: { c: 'sudo dmesg -T | tail -n 20', d: 'Last 20 kernel messages of this boot with readable timestamps.', priv: 'root', effect: 'read-only', caution: 'Needs root on many systems. Kernel messages can include sensitive hardware details, so share them carefully.', bound: 'tail -n 20 keeps the output short' },
          expect: 'Illustrative: boot lines and normal network bring-up after 02:14.',
          illustrative: true
        }
      ]
    },
    commands: [
      { c: 'uptime', d: 'Current time, time since boot and load averages.', priv: 'none', effect: 'read-only' },
      { c: 'journalctl --list-boots', d: 'Boots the journal remembers. A missing earlier boot means the journal is not persistent.', priv: 'none', effect: 'read-only' },
      { c: 'last -x -n 6', d: 'Recent reboot and shutdown records from the system history.', priv: 'none', effect: 'read-only' },
      { c: 'journalctl -b -1 -n 20 --no-pager', d: 'End of the previous boot, for stop messages or a sudden end.', priv: 'none', effect: 'read-only' },
      { c: 'journalctl -k -b -1 -p warning -n 20 --no-pager', d: 'Kernel warnings and errors of the previous boot, last 20 lines.', priv: 'none', effect: 'read-only' },
      { c: 'ls /var/crash', d: 'Crash dump folders written by kdump, if the host uses it. An error means none exist here.', priv: 'none', effect: 'read-only' },
      { c: 'sudo dmesg -T | tail -n 20', d: 'Last 20 kernel messages of this boot with readable timestamps.', priv: 'root', effect: 'read-only', caution: 'Needs root on many systems. Kernel messages can include sensitive hardware details, so share them carefully.', bound: 'tail -n 20 keeps the output short' }
    ],
    pitfalls: [
      'Reading the current boot for a crash. After a reboot the crash lives in the previous boot, so look at -b -1 and the crash folder, not only at the current dmesg.',
      'Assuming no alert means no fault. A planned update reboot looks like a sudden reset too; the shutdown trail tells you which one it was.',
      'Taking dmesg times as exact. dmesg -T converts times from boot time, and after suspend the readable times can drift. Journal timestamps are the better record.'
    ],
    recap: [
      'dmesg is the kernel notebook of this boot; the journal keeps history only when it is persistent.',
      'A clean shutdown ends the previous boot with stop messages and a shutdown record.',
      'Panic, OOM and hung task messages leave named lines; a power cut leaves the log ending mid-stream.',
      'Logs show what happened on the machine; they do not show who asked for a reboot.'
    ],
    practice: [],
    sources: [
      { title: 'Linux kernel admin guide: bug hunting and kernel messages', url: 'https://www.kernel.org/doc/html/latest/admin-guide/bug-hunting.html' },
      { title: 'journalctl(1): systemd journal query tool', url: 'https://www.freedesktop.org/software/systemd/man/latest/journalctl.html' },
      { title: 'Linux kernel sysctl: kernel.dmesg_restrict', url: 'https://docs.kernel.org/admin-guide/sysctl/kernel.html' }
    ],
    check: [
      {
        q: 'A node rebooted at 02:14 with no alert. The previous boot ends with stop messages and last -x shows a shutdown record. What is the best reading?',
        options: [
          'A clean shutdown was logged; next find who or what requested it, such as an update or an admin action.',
          'A kernel panic, because any reboot without an alert is a panic.',
          'A power loss, because the journal contains no crash lines.',
          'An out-of-memory kill of systemd, which restarts the host by itself.'
        ],
        answer: 0,
        why: 'Stop messages and a shutdown record mean systemd ended services in order. The logs do not say who asked for the reboot, so that is the next question. A panic would leave a panic line, a power cut would leave the log cut off mid-stream, and an OOM kill of systemd would not reboot the host by itself.'
      },
      {
        q: 'dmesg shows INFO: task postgres blocked for more than 120 seconds before the freeze, and no panic line. What is the most useful next step?',
        options: [
          'Restart postgres to see whether the message comes back.',
          'Turn off dmesg restriction and reboot the host.',
          'Treat it as a stuck I/O or lock wait, then compare disk and CPU history from the same minutes before naming a cause.',
          'Assume a network fault, because the message mentions a task.'
        ],
        answer: 2,
        why: 'A hung task message says a task waited longer than the timeout, often on I/O or a lock. It names no root cause on its own, so correlate it with disk and CPU history from the same minutes. Restarting hides the evidence, changing settings is not a diagnosis, and a network fault is a guess the message does not support.'
      },
      {
        q: 'Running dmesg as a normal user prints Operation not permitted on a host. What is the sensible next step?',
        options: [
          'Set kernel.dmesg_restrict to 0 with sysctl so the kernel log opens to everyone.',
          'Give up on kernel messages, since logs are not useful after a reboot.',
          'Clear the ring buffer with dmesg -C so the output fits on screen.',
          'Ask for elevated access, or read the same kernel lines from journalctl -k if the journal has them.'
        ],
        answer: 3,
        why: 'dmesg can be restricted by kernel.dmesg_restrict, which is a security choice. The sensible path is to get the access or read the same kernel messages from the journal. Loosening the setting is a state change, clearing the buffer destroys evidence, and giving up throws away lines that may still be on disk.'
      }
    ],
    tags: ['dmesg', 'journal', 'crash']
  }
]);
