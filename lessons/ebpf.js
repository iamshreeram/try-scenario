/* Packet City lessons: eBPF and Tracing Lab (ebpf module). ASCII only. */
(window.SRE_LESSONS = window.SRE_LESSONS || []).push(...[
  {
    id: 'EB01',
    module: 'ebpf',
    track: 'ebpf',
    order: 1,
    title: 'Why look inside City Hall?',
    level: 'starter',
    minutes: 7,
    analogy: {
      uses: ['ebpf', 'kernel', 'verifier', 'syscall'],
      story: 'City Hall is the kernel, and it is busy all day. The Service counter shows which forms arrive, but not why a business waits. Inspector cameras inside City Hall are small programs that watch its work. A Safety inspector checks each camera before it is switched on.',
      limits: 'Real eBPF programs run at fixed hook points in the kernel, not in a city. Some program types can also change behavior, which a camera cannot do.'
    },
    bigIdea: 'When metrics say the app is slow, eBPF lets you ask the kernel which system calls and waits take the time, using small checked programs that do not change the app.',
    diagram: {
      title: 'How an eBPF program watches the kernel',
      alt: 'Five boxes left to right: You, who see slow metrics; a Verifier that checks the program; a Hook point at a system call; an eBPF map that holds counts; and your tool that reads the counts.',
      spec: {
        w: 960,
        h: 180,
        nodes: [
          { id: 'you', x: 12, y: 60, w: 120, h: 56, label: 'You', sub: 'metrics say slow', kind: 'actor' },
          { id: 'ver', x: 216, y: 60, w: 120, h: 56, label: 'Verifier', sub: 'safety check', kind: 'core' },
          { id: 'hook', x: 420, y: 60, w: 120, h: 56, label: 'Hook point', sub: 'syscall entry', kind: 'tool' },
          { id: 'map', x: 624, y: 60, w: 120, h: 56, label: 'eBPF map', sub: 'counts', kind: 'store' },
          { id: 'read', x: 828, y: 60, w: 120, h: 56, label: 'Your tool', sub: 'reads results', kind: 'good' }
        ],
        edges: [
          { from: 'you', to: 'ver', label: 'loads' },
          { from: 'ver', to: 'hook', label: 'attaches' },
          { from: 'hook', to: 'map', label: 'counts' },
          { from: 'map', to: 'read', label: 'read' }
        ]
      }
    },
    flow: [
      { t: 'Metrics say slow, not why', d: 'A dashboard shows checkout latency jumped from 200 ms to 4 s, but a total cannot say which system call or kernel wait caused it.' },
      { t: 'A small program is loaded', d: 'You load an eBPF program. The verifier checks it first and accepts only programs it can prove follow its rules for memory, loops and helper calls. Passing is not a promise of zero bugs or low cost.' },
      { t: 'It attaches to a hook point', d: 'The program is attached to an event such as the entry of a system call. When the event fires, the program runs inside the kernel.' },
      { t: 'It updates a map', d: 'The program adds to counts in a shared map. It does not stop the business or change its code.' },
      { t: 'You read the results', d: 'A user-space tool reads the map and shows which calls, processes or waits take the most time.' }
    ],
    useCase: {
      title: 'Find which system call makes checkout slow',
      scenario: 'Checkout p99 latency on a 4 core host went from 200 ms to 4 seconds after a deploy at 14:05. CPU is only 30 percent busy, so the usual graphs cannot say what the service waits for. The on-call engineer wants a first look at what the kernel sees, without restarting the service or changing any setting.',
      walkthrough: [
        {
          say: 'Check the kernel release. Modern eBPF features depend on a recent kernel, so start by reading the version.',
          cmd: { c: 'uname -r', d: 'Prints the running kernel release string.', priv: 'none', effect: 'read-only' },
          expect: 'A release string such as 6.8.0 followed by a build suffix. The exact text depends on the host.'
        },
        {
          say: 'Check whether the kernel publishes BTF type data. BTF lets one compiled program adapt to different kernel builds.',
          cmd: { c: 'ls /sys/kernel/btf/vmlinux', d: 'Lists the BTF file for the running kernel. Listing only reads the file entry.', priv: 'none', effect: 'read-only' },
          expect: 'The path is printed when BTF is present. An error means this kernel has no BTF file.'
        },
        {
          say: 'Check the sysctl that limits loading by users without privileges. A nonzero value disables unprivileged loading, while a privileged process can still load supported program types. Zero does not allow every program type.',
          cmd: { c: 'cat /proc/sys/kernel/unprivileged_bpf_disabled', d: 'Prints the sysctl value that controls loading by users who are not root.', priv: 'none', effect: 'read-only' },
          expect: 'A single number such as 0, 1 or 2. The file may be absent on some kernels.'
        },
        {
          say: 'Check the kernel build options for BPF support. The file may be missing on some systems, and then zcat prints an error.',
          cmd: { c: "zcat /proc/config.gz | grep -E 'CONFIG_BPF=|CONFIG_BPF_SYSCALL='", d: 'Reads the compressed kernel config and keeps the two BPF lines.', priv: 'none', effect: 'read-only' },
          expect: 'Lines such as CONFIG_BPF_SYSCALL=y. Nothing or an error means the config file is not exposed here.'
        }
      ]
    },
    commands: [
      { c: 'uname -r', d: 'Kernel release. eBPF features depend on it.', priv: 'none', effect: 'read-only' },
      { c: 'ls /sys/kernel/btf/vmlinux', d: 'Shows whether BTF type data is available.', priv: 'none', effect: 'read-only' },
      { c: 'cat /proc/sys/kernel/unprivileged_bpf_disabled', d: 'Shows whether users who are not root may load eBPF programs.', priv: 'none', effect: 'read-only' },
      { c: 'bpftool version', d: 'Prints bpftool and libbpf versions. It only reads version data.', priv: 'none', effect: 'read-only' },
      { c: "zcat /proc/config.gz | grep -E 'CONFIG_BPF=|CONFIG_BPF_SYSCALL='", d: 'Checks the kernel build for BPF support. The file may be absent.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Thinking eBPF is a plugin that can do anything. Programs are checked, run only at hook points and may call only approved helpers.',
      'Assuming every kernel works the same. Features differ by version, so check uname -r and BTF before you plan a trace.',
      'Believing observing is always free. Even read-only programs cost some CPU, and some program types, such as XDP, LSM and TC, can change behavior.'
    ],
    recap: [
      'eBPF runs small, checked programs inside the kernel at hook points.',
      'Programs write results to maps, and a user-space tool reads them.',
      'Some program types only watch; others can act, so privilege matters.'
    ],
    practice: ['L18'],
    sources: [
      { title: 'ebpf.io: What is eBPF?', url: 'https://ebpf.io/what-is-ebpf/' },
      { title: 'Linux kernel docs: BPF', url: 'https://docs.kernel.org/bpf/' }
    ],
    tags: ['ebpf', 'kernel', 'observability', 'tracing']
  },
  {
    id: 'EB02',
    module: 'ebpf',
    track: 'ebpf',
    order: 2,
    title: 'Official mounts and clip-on cameras',
    level: 'core',
    minutes: 7,
    analogy: {
      uses: ['tracepoint', 'kprobe', 'uprobe', 'ebpf'],
      story: 'Inside City Hall, an Official camera mount is a documented spot built in on purpose. When no mount exists, a Clip-on camera can be fixed to almost any City Hall function. A Camera inside a business office watches one business instead of City Hall. Use the official mount first.',
      limits: 'Real mounts are fixed hardware, but kernel functions can be renamed or inlined between versions. A tracepoint is documented, yet its fields can still change, so it is not a permanent contract.'
    },
    bigIdea: 'Choose the probe by where the event lives: a documented tracepoint first, a kprobe when none exists, and a uprobe or USDT probe for code inside a program.',
    diagram: {
      title: 'Choosing a probe type',
      alt: 'Four boxes left to right: the event you need, then a check whether a tracepoint exists. Yes leads to the tracepoint box, the official mount. No leads to the kprobe box, the clip-on camera.',
      spec: {
        w: 760,
        h: 200,
        nodes: [
          { id: 'q', x: 20, y: 70, w: 150, h: 56, label: 'Event you need', sub: 'what to watch', kind: 'actor' },
          { id: 'dec', x: 240, y: 70, w: 150, h: 56, label: 'Tracepoint exists?', sub: 'official hook', kind: 'core' },
          { id: 'tp', x: 460, y: 14, w: 150, h: 56, label: 'Tracepoint', sub: 'official mount', kind: 'good' },
          { id: 'kp', x: 460, y: 130, w: 150, h: 56, label: 'kprobe', sub: 'clip-on camera', kind: 'tool' }
        ],
        edges: [
          { from: 'q', to: 'dec', label: 'check' },
          { from: 'dec', to: 'tp', label: 'yes' },
          { from: 'dec', to: 'kp', label: 'no' }
        ]
      }
    },
    flow: [
      { t: 'Name the event you need', d: 'For example, a process making a network connect call. Write down what you want to count or time before picking a hook.' },
      { t: 'Prefer an official tracepoint', d: 'If the kernel documents a tracepoint for that event, use it. It is more stable than a clip-on, though fields can still change.' },
      { t: 'Use a kprobe when none exists', d: 'A kprobe attaches to almost any kernel function. It is flexible, but it may break when the function is renamed, inlined or removed.' },
      { t: 'Use uprobes or USDT for user code', d: 'A uprobe watches a function inside a program. USDT is a probe the program author placed on purpose. fentry and fexit are faster modern kernel options.' }
    ],
    useCase: {
      title: 'Count connect calls without changing the app',
      scenario: 'A Java payment worker on a 4 core host shows slow calls to the payment API. The team wants to count how often each process calls connect, for two minutes, without a code change or restart. Before picking a probe, the engineer checks for an official tracepoint on this kernel.',
      walkthrough: [
        {
          say: 'Look at the official mounts for system calls. On some systems the same folder is under /sys/kernel/debug/tracing instead.',
          cmd: { c: 'ls /sys/kernel/tracing/events/syscalls', d: 'Lists one folder per syscall tracepoint group, read-only.', priv: 'root', effect: 'read-only', caution: 'Read-only listing of the tracing folder. It is usually root-only and turns no probe on, so it adds no overhead.' },
          expect: 'Folders such as sys_enter_connect and sys_exit_connect appear in the list.'
        },
        {
          say: 'Read the list of available events and keep the first 15 lines. Reading the file does not switch anything on.',
          cmd: { c: 'cat /sys/kernel/tracing/available_events | head -n 15', d: 'Prints the first 15 event names that the kernel offers.', priv: 'root', effect: 'read-only', caution: 'Read-only: reading event names changes nothing. Names are not secret, but the folder is root-only, so run it only as root.' },
          expect: 'Lines such as syscalls:sys_enter_connect.'
        },
        {
          say: 'List the matching probe names with bpftrace. The -l flag lists probes only and attaches nothing.',
          cmd: { c: "bpftrace -l 'tracepoint:syscalls:sys_enter_*' | head -n 15", d: 'Lists syscall entry tracepoints. head keeps only 15 lines.', priv: 'root', effect: 'trace', caution: 'Listing attaches nothing, so overhead is near zero, but later traces can show sensitive data. Use a disposable lab or low-traffic host.', bound: 'Listing ends at once; head -n 15 keeps 15 lines.' },
          expect: 'Up to 15 names beginning with tracepoint:syscalls:sys_enter_.'
        },
        {
          say: 'Check the kernel release so the names can be matched to this version.',
          cmd: { c: 'uname -r', d: 'Prints the kernel release that the tracepoint names belong to.', priv: 'none', effect: 'read-only' }
        }
      ]
    },
    commands: [
      { c: 'uname -r', d: 'Kernel release, to match tracepoint names to a version.', priv: 'none', effect: 'read-only' },
      { c: 'ls /sys/kernel/tracing/events/syscalls', d: 'One folder per syscall tracepoint. Read-only; path may be under /sys/kernel/debug on older systems.', priv: 'root', effect: 'read-only', caution: 'Read-only listing of tracefs. It is root-only on most systems and enables no probe, so no overhead is added.' },
      { c: 'cat /sys/kernel/tracing/available_events | head -n 15', d: 'First 15 event names the kernel offers.', priv: 'root', effect: 'read-only', caution: 'Read-only: names are read and nothing is switched on. The folder is root-only, so run it as root on a trusted host.' },
      { c: "bpftrace -l 'tracepoint:syscalls:sys_enter_*' | head -n 15", d: 'Lists probe names only. head keeps 15 lines.', priv: 'root', effect: 'trace', caution: 'Listing attaches nothing, so overhead is near zero; traces built from these names can expose sensitive data. Use a disposable lab or low-traffic host.', bound: 'Ends when the list ends; head -n 15 caps output.' }
    ],
    pitfalls: [
      'Picking a kprobe first because it can hook anything. Look for an official tracepoint first, since it is more stable.',
      'Believing a tracepoint never changes. Its name or fields can change between kernel versions, so test on the kernel you run.',
      'Attaching a kprobe to an inlined or renamed function. It may attach to nothing, or break after a kernel update.'
    ],
    recap: [
      'Tracepoints are documented hooks, so prefer them.',
      'kprobes and uprobes are clip-on cameras: flexible, but more likely to break.',
      'USDT probes are placed on purpose by the program author.'
    ],
    practice: ['O03'],
    sources: [
      { title: 'Linux kernel docs: Tracepoints', url: 'https://www.kernel.org/doc/html/latest/trace/tracepoints.html' },
      { title: 'Linux kernel docs: Kprobes', url: 'https://www.kernel.org/doc/html/latest/trace/kprobes.html' },
      { title: 'Linux kernel docs: Uprobe tracer', url: 'https://www.kernel.org/doc/html/latest/trace/uprobetracer.html' }
    ],
    tags: ['tracepoint', 'kprobe', 'uprobe', 'usdt']
  },
  {
    id: 'EB03',
    module: 'ebpf',
    track: 'ebpf',
    order: 3,
    title: 'The safety inspector',
    level: 'advanced',
    minutes: 9,
    analogy: {
      uses: ['verifier', 'bpfmap', 'ringbuf', 'ebpf'],
      story: 'Before any Inspector camera is switched on, the Safety inspector reads its program and checks each step. Counts go onto a Shared notice board that people read from outside City Hall. A Conveyor belt of footage streams events out to a reader, one event at a time.',
      limits: 'The inspector narrows risk but does not prove a program is cheap: a checked program can still use CPU. The picture also hides the JIT, which turns the checked program into machine code for this CPU.'
    },
    bigIdea: 'The verifier checks each eBPF program before it may load, maps hold shared state, ring buffers stream events out, and CO-RE with BTF lets one build run on many kernels.',
    diagram: {
      title: 'From program to kernel hook to results',
      alt: 'Five boxes left to right: your program, the verifier check, the JIT compiler, the kernel hook that runs per event, and a map or ring buffer that holds results for a reader.',
      spec: {
        w: 960,
        h: 180,
        nodes: [
          { id: 'prog', x: 12, y: 60, w: 140, h: 56, label: 'Your program', sub: 'C compiled to BPF', kind: 'actor' },
          { id: 'ver', x: 212, y: 60, w: 140, h: 56, label: 'Verifier', sub: 'safety rules', kind: 'warn' },
          { id: 'jit', x: 412, y: 60, w: 140, h: 56, label: 'JIT compiler', sub: 'when enabled', kind: 'core' },
          { id: 'hook', x: 612, y: 60, w: 140, h: 56, label: 'Kernel hook', sub: 'runs per event', kind: 'tool' },
          { id: 'store', x: 812, y: 60, w: 140, h: 56, label: 'Map / ring buf', sub: 'results out', kind: 'store' }
        ],
        edges: [
          { from: 'prog', to: 'ver', label: 'loads' },
          { from: 'ver', to: 'jit', label: 'passes' },
          { from: 'jit', to: 'hook', label: 'runs' },
          { from: 'hook', to: 'store', label: 'writes' }
        ]
      }
    },
    flow: [
      { t: 'You write a small program', d: 'You write a restricted C program and compile it to eBPF bytecode. With CO-RE and BTF, one build can read kernel fields on many kernel versions.' },
      { t: 'The verifier checks it', d: 'Before loading, the verifier checks that loops are bounded, memory access is allowed and each helper call is permitted. It rejects what it cannot prove safe. Passing narrows risk; it does not prove the program is cheap or bug-free.' },
      { t: 'The JIT often makes it native', d: 'If the program passes and the JIT is available and enabled, the compiler turns the bytecode into machine code for this CPU. Otherwise the kernel interprets it, which is usually slower.' },
      { t: 'Results go to maps or rings', d: 'The program keeps counts in a map, a shared notice board. Events can go through a ring buffer, a conveyor belt that a reader drains.' }
    ],
    useCase: {
      title: 'Check a fleet before rolling out one eBPF tool',
      scenario: 'A platform team plans to roll one eBPF tool to 300 hosts that run three kernel builds, 5.15, 6.1 and 6.8. Rebuilding the tool for each kernel is slow. Before the rollout, the on-call engineer checks one canary host for loaded programs, maps and the JIT setting, changing nothing.',
      walkthrough: [
        {
          say: 'List the eBPF programs already loaded on the canary. The output shows each program id, type and name.',
          cmd: { c: 'bpftool prog show', d: 'Lists loaded eBPF programs. Read-only, but it needs root.', priv: 'root', effect: 'read-only', caution: 'Read-only listing of loaded programs. It needs root and can show program names, so use it on trusted hosts only.' },
          expect: 'Zero or more lines, each starting with an id number and a program type.'
        },
        {
          say: 'List the maps, the shared notice boards, with their ids, types and sizes.',
          cmd: { c: 'bpftool map show', d: 'Lists eBPF maps that are loaded on this host. Read-only.', priv: 'root', effect: 'read-only', caution: 'Read-only listing of maps. It needs root and shows map names, which may hint at sensitive tools; run it on trusted hosts.' },
          expect: 'Lines with map id, type such as hash or array, and key and value sizes.'
        },
        {
          say: 'Look for pinned objects. Pinned programs and maps can stay after their loader exits, so check for leftovers here.',
          cmd: { c: 'ls /sys/fs/bpf', d: 'Lists pinned eBPF objects in the bpf filesystem.', priv: 'root', effect: 'read-only', caution: 'Read-only listing of the bpf filesystem. It usually needs root and changes nothing, so it adds no overhead.' },
          expect: 'An empty list is normal. Names here are objects that were pinned on purpose.'
        },
        {
          say: 'Check the BPF JIT setting. The file sits under net/core for historical reasons but controls BPF programs in general. It may be absent on some systems.',
          cmd: { c: 'cat /proc/sys/net/core/bpf_jit_enable', d: 'Prints the BPF JIT setting. Historical path under net/core.', priv: 'none', effect: 'read-only' },
          expect: 'A single number: 0 off, 1 on, or 2 on with debug output.'
        },
        {
          say: 'Record the kernel release. Compare it with the other two builds before you roll out.',
          cmd: { c: 'uname -r', d: 'Prints the running kernel release.', priv: 'none', effect: 'read-only' }
        }
      ]
    },
    commands: [
      { c: 'uname -r', d: 'Kernel release for the build you are checking.', priv: 'none', effect: 'read-only' },
      { c: 'cat /proc/sys/net/core/bpf_jit_enable', d: 'BPF JIT setting (historical net/core path).', priv: 'none', effect: 'read-only' },
      { c: 'bpftool prog show', d: 'Loaded eBPF programs. Read-only, root needed.', priv: 'root', effect: 'read-only', caution: 'Read-only listing of loaded programs. It needs root and can show program names; use it on trusted hosts only.' },
      { c: 'bpftool map show', d: 'Loaded eBPF maps. Read-only, root needed.', priv: 'root', effect: 'read-only', caution: 'Read-only listing of maps. It needs root and can reveal tool names; run it on trusted hosts, not shared machines.' },
      { c: 'ls /sys/fs/bpf', d: 'Pinned eBPF objects that survive their loader.', priv: 'root', effect: 'read-only', caution: 'Read-only listing of the bpf filesystem. It usually needs root and changes nothing, so it adds no overhead.' }
    ],
    pitfalls: [
      'Thinking the verifier makes a program free. A checked program can still use CPU, and loading still needs privilege.',
      'Assuming one compiled program runs on every kernel. CO-RE helps, but the kernel still needs BTF data and the fields the program reads.',
      'Forgetting pinned objects. A loader can exit while its maps stay under /sys/fs/bpf, so check for leftovers after a trace.'
    ],
    recap: [
      'The verifier checks loops, memory access and helper calls, and rejects what it cannot prove safe.',
      'Maps are shared notice boards; ring buffers stream events to a reader.',
      'CO-RE with BTF lets one build adapt to many kernel versions.'
    ],
    practice: [],
    sources: [
      { title: 'Linux kernel docs: BPF verifier', url: 'https://docs.kernel.org/bpf/verifier.html' },
      { title: 'Linux kernel docs: BPF ring buffer', url: 'https://docs.kernel.org/bpf/ringbuf.html' },
      { title: 'libbpf overview (CO-RE and BTF)', url: 'https://docs.kernel.org/bpf/libbpf/libbpf_overview.html' }
    ],
    tags: ['verifier', 'maps', 'ringbuf', 'co-re', 'btf']
  },
  {
    id: 'EB04',
    module: 'ebpf',
    track: 'ebpf',
    order: 4,
    title: 'Sticky-note camera scripts',
    level: 'core',
    minutes: 8,
    analogy: {
      uses: ['bpftrace', 'bpfmap', 'syscall', 'process'],
      story: 'A Sticky-note camera script is one line that installs a camera fast. It watches each Service counter visit, and the business that made it is named on the card. The camera counts visits on a Shared notice board, and the board is read when the shift ends.',
      limits: 'A real one-liner is text, not a sticky note: it has exact syntax, costs CPU while it runs, and only stops when it exits or is timed out. The counts are not kept after the run.'
    },
    bigIdea: 'A bpftrace one-liner has a probe, an optional filter and an action. Keep it read-only, count by name, and bound it so it always stops.',
    diagram: {
      title: 'Anatomy of a bpftrace one-liner',
      alt: 'Four boxes left to right: a probe that picks a syscall entry, a filter that keeps matching events, an action that counts into a map, and an exit that prints the map.',
      spec: {
        w: 940,
        h: 180,
        nodes: [
          { id: 'probe', x: 12, y: 60, w: 160, h: 56, label: 'Probe', sub: 'syscall entry', kind: 'tool' },
          { id: 'filter', x: 262, y: 60, w: 160, h: 56, label: 'Filter', sub: 'slash test', kind: 'core' },
          { id: 'act', x: 512, y: 60, w: 160, h: 56, label: 'Action', sub: 'count into map', kind: 'store' },
          { id: 'exit', x: 762, y: 60, w: 160, h: 56, label: 'Exit and print', sub: 'table at 10 s', kind: 'good' }
        ],
        edges: [
          { from: 'probe', to: 'filter', label: 'then' },
          { from: 'filter', to: 'act', label: 'if true' },
          { from: 'act', to: 'exit', label: 'at end' }
        ]
      }
    },
    flow: [
      { t: 'Pick a probe', d: 'The probe names the event, such as entry to any system call: tracepoint:raw_syscalls:sys_enter. Nothing runs until a probe fires.' },
      { t: 'Filter the events', d: 'An optional filter in slashes keeps only matching events, for example read calls that returned data, so the counts stay small.' },
      { t: 'Run the action', d: 'The action in braces updates a map, such as @[comm] = count(). comm is the process name, so counting happens inside the kernel.' },
      { t: 'Print the map at exit', d: 'exit() ends the program after a set time. bpftrace then prints each map as a table or histogram and detaches its probes.' }
    ],
    useCase: {
      title: 'Find which process makes the most system calls',
      scenario: 'A build server with 8 CPU cores has a load average of 14, but its disk is idle. On a low-traffic staging copy with the same image, you want to know which process names make the most system calls in 10 seconds. You run one bounded read-only one-liner and read the table.',
      walkthrough: [
        {
          say: 'Check the kernel release first. The probe names used here exist on current kernels.',
          cmd: { c: 'uname -r', d: 'Prints the kernel release of this host.', priv: 'none', effect: 'read-only' }
        },
        {
          say: 'Count system calls by process name for 10 seconds. The program exits by itself, so it cannot run on forever.',
          cmd: { c: "timeout 20 bpftrace -e 'tracepoint:raw_syscalls:sys_enter { @[comm] = count(); } interval:s:10 { exit(); }'", d: 'Counts each syscall entry under the process name, then exits after 10 s and prints the table. timeout 20 is a backstop.', priv: 'root', effect: 'trace', caution: 'Adds overhead to every system call on the host, and the table names processes, which can be sensitive. Use a disposable lab or low-traffic host. It detaches when the program exits after 10 s.', bound: 'exit() after 10 s; timeout 20 backstop.' },
          expect: 'A table of process names with a count for each, printed when the 10 s end.'
        },
        {
          say: 'Look at the sizes returned by read calls as a histogram. Only sizes are kept, not the data itself.',
          cmd: { c: "timeout 15 bpftrace -e 'tracepoint:syscalls:sys_exit_read /args->ret > 0/ { @bytes = hist(args->ret); } interval:s:5 { exit(); }'", d: 'Builds a histogram of bytes returned by successful read calls for 5 s.', priv: 'root', effect: 'trace', caution: 'Adds overhead to every read on the host. Only byte counts are kept, but read sizes can hint at sensitive content. Use a disposable lab or low-traffic host. It detaches when the program exits after 5 s.', bound: 'exit() after 5 s; timeout 15 backstop.' },
          expect: 'A histogram with power-of-two buckets such as [4K, 8K).'
        },
        {
          say: 'Count successful exec events by task name. Arguments and file paths are not collected here, but names can be sensitive and are truncated to 15 characters.',
          cmd: { c: "timeout 40 bpftrace -e 'tracepoint:sched:sched_process_exec { @new[comm] = count(); } interval:s:30 { exit(); }'", d: 'Counts successful exec events per task name for 30 s, then exits and prints the table.', priv: 'root', effect: 'trace', caution: 'Adds overhead to every exec on the host. Task names are kept and can be sensitive, so share them carefully. Use a disposable lab or low-traffic host. It exits after 30 s, which detaches the probe.', bound: 'exit() after 30 s; timeout 40 backstop.' },
          expect: 'A table of task names with exec event counts. An exec replaces a process image; it is not a fork, so this is not a count of new processes.'
        }
      ]
    },
    commands: [
      { c: 'uname -r', d: 'Kernel release for this host.', priv: 'none', effect: 'read-only' },
      { c: "timeout 20 bpftrace -e 'tracepoint:raw_syscalls:sys_enter { @[comm] = count(); } interval:s:10 { exit(); }'", d: 'Syscalls counted per process name for 10 s. Single quotes keep the program intact.', priv: 'root', effect: 'trace', caution: 'Adds overhead to every system call, and the table holds process names that can be sensitive. Use a disposable lab or low-traffic host. It detaches when the program exits after 10 s.', bound: 'exit() after 10 s; timeout 20 backstop.' },
      { c: "timeout 15 bpftrace -e 'tracepoint:syscalls:sys_exit_read /args->ret > 0/ { @bytes = hist(args->ret); } interval:s:5 { exit(); }'", d: 'Histogram of bytes returned by read calls for 5 s.', priv: 'root', effect: 'trace', caution: 'Adds overhead to every read on the host. Only byte counts are kept, though sizes can hint at sensitive content. Use a disposable lab or low-traffic host. It detaches when the program exits after 5 s.', bound: 'exit() after 5 s; timeout 15 backstop.' },
      { c: "timeout 40 bpftrace -e 'tracepoint:sched:sched_process_exec { @new[comm] = count(); } interval:s:30 { exit(); }'", d: 'Counts exec events by task name for 30 s; no arguments are collected.', priv: 'root', effect: 'trace', caution: 'Adds overhead to every exec on the host. Task names are kept and can be sensitive. Use a disposable lab or low-traffic host. It exits after 30 s, which detaches the probe.', bound: 'exit() after 30 s; timeout 40 backstop.' }
    ],
    pitfalls: [
      'Leaving a probe running. Always bound it with exit() or timeout, or it keeps adding overhead after you forget it.',
      'Recording arguments or file paths. Command lines and file names can hold secrets, so count by comm and syscall name instead.',
      'Expecting output while it runs. Maps are printed when the program exits, not during the run.'
    ],
    recap: [
      'A one-liner is a probe, an optional filter in slashes, then an action in braces.',
      '@name is a map: counts stay in the kernel and print at exit.',
      'Bound every trace and run it only on a disposable lab or low-traffic host.'
    ],
    practice: ['O04'],
    sources: [
      { title: 'bpftrace project repository', url: 'https://github.com/bpftrace/bpftrace' },
      { title: 'bpftrace reference guide', url: 'https://github.com/bpftrace/bpftrace/blob/master/docs/reference_guide.md' }
    ],
    tags: ['bpftrace', 'one-liner', 'syscall', 'tracing']
  },
  {
    id: 'EB05',
    module: 'ebpf',
    track: 'ebpf',
    order: 5,
    title: 'Stopwatch and flight recorder',
    level: 'core',
    minutes: 8,
    analogy: {
      uses: ['perf', 'ftrace', 'cpu', 'process'],
      story: 'An Inspector stopwatch checks the Workstations at fixed intervals and notes which business is at each one. Many notes for one business mean more time spent there. City Hall also keeps a City Hall flight recorder, a built-in log of function calls.',
      limits: 'A sampling stopwatch misses very short bursts, and its numbers show shares of samples, not exact durations. The flight recorder can slow City Hall when many functions are logged.'
    },
    bigIdea: 'perf samples where CPU time goes, and ftrace is the kernel built-in recorder of function calls. Both can add overhead, so bound them and read first.',
    diagram: {
      title: 'From samples to ranked stacks',
      alt: 'Four boxes left to right: perf record takes stack samples, perf.data saves them, perf report reads them as a text summary, and the top stacks list the hottest call paths.',
      spec: {
        w: 940,
        h: 180,
        nodes: [
          { id: 'rec', x: 12, y: 60, w: 180, h: 56, label: 'perf record', sub: 'sampled stacks', kind: 'tool' },
          { id: 'data', x: 252, y: 60, w: 180, h: 56, label: 'perf.data', sub: 'stack samples', kind: 'store' },
          { id: 'rep', x: 492, y: 60, w: 180, h: 56, label: 'perf report', sub: 'text summary', kind: 'tool' },
          { id: 'top', x: 732, y: 60, w: 180, h: 56, label: 'Top stacks', sub: 'hot call paths', kind: 'good' }
        ],
        edges: [
          { from: 'rec', to: 'data', label: 'saves' },
          { from: 'data', to: 'rep', label: 'reads' },
          { from: 'rep', to: 'top', label: 'lists' }
        ]
      }
    },
    flow: [
      { t: 'Sample the CPUs', d: 'perf record samples each CPU at the rate set by -F, here 99 Hz, and notes the call stack. -g keeps stacks, whose quality depends on unwinding support and symbols.' },
      { t: 'Save the samples', d: 'Samples go to perf.data in the current directory, or to the path given with -o. An existing perf.data is rotated to perf.data.old, so use an empty private directory.' },
      { t: 'Read the report', d: 'perf report adds up the samples for each stack. A higher percentage means more of the samples landed in that stack.' },
      { t: 'Read the top stacks', d: 'The text report ranks stacks by share of samples. A flame graph is an optional picture drawn by another tool from exported stacks; these commands do not draw one.' }
    ],
    useCase: {
      title: 'Find the code that burns CPU on one node',
      scenario: 'A checkout service on an 8 core node runs at 90 percent CPU, and p95 latency rose from 300 ms to 1.2 s. Restarting would hide the cause. On a low-traffic copy of the node, the engineer takes a 10 second sample and reads which stacks take the most samples.',
      walkthrough: [
        {
          say: 'Check the perf setting. Higher values restrict users who are not root. Containers, lockdown or security policy can block perf even for root; do not lower the setting to get around a denial.',
          cmd: { c: 'cat /proc/sys/kernel/perf_event_paranoid', d: 'Prints the perf_event_paranoid level that limits perf for non-root users.', priv: 'none', effect: 'read-only' },
          expect: 'A small number such as 2. A higher number means stricter limits.'
        },
        {
          say: 'Count the events of a short program to check that perf works here. The command runs sleep for 1 second and then reports.',
          cmd: { c: 'perf stat -- sleep 1', d: 'Counts events while sleep 1 runs, then prints the totals. The -- ends perf options.', priv: 'root', effect: 'read-only', caution: 'Counts only the sleep process for 1 s and changes nothing. It may fail if perf_event_paranoid is strict for users who are not root.' },
          expect: 'A table with task-clock and other counters, and a line showing 1 second elapsed.'
        },
        {
          say: 'List the tracers ftrace offers on this kernel. Reading the list changes nothing; switching a tracer on is a separate step not shown here.',
          cmd: { c: 'cat /sys/kernel/tracing/available_tracers', d: 'Prints the tracer names built into this kernel, read-only.', priv: 'root', effect: 'read-only', caution: 'Read-only list of tracer names. The folder is root-only on most systems, and nothing is switched on.' },
          expect: 'Names such as function, function_graph and nop, depending on the kernel build.'
        },
        {
          say: 'Sample all CPUs at 99 Hz for 10 seconds, with stacks, from the empty private directory you prepared. The timeout is a backstop; sleep 10 sets the length.',
          cmd: { c: 'timeout 15 perf record -F 99 -a -g -- sleep 10', d: 'Writes perf.data in the current directory. -F 99 sets 99 Hz, -a covers all CPUs, -g keeps call stacks.', priv: 'root', effect: 'trace', caution: 'Adds overhead on every CPU; stacks may hold sensitive paths. Use a disposable lab or low-traffic host and an empty private directory. An existing perf.data is rotated to perf.data.old. Stops when sleep 10 ends.', bound: 'Ends after sleep 10; timeout 15 is a backstop.' },
          expect: 'A line saying perf.data was written, with a sample count.'
        },
        {
          say: 'Read the top of the text report from the same directory, as root, since root wrote the file. Output can show sensitive paths. When review is done, delete perf.data and perf.data.old with team approval.',
          cmd: { c: 'perf report --stdio -n | head -n 30', d: 'Reads perf.data and prints the first 30 lines, with sample counts. Read-only.', priv: 'root', effect: 'read-only', caution: 'Read-only report of saved samples, run as root because root wrote the file. Output can show sensitive paths; keep it on trusted hosts.' },
          expect: 'Rows of percentages and sample counts, with the hottest stacks first.'
        }
      ]
    },
    commands: [
      { c: 'cat /proc/sys/kernel/perf_event_paranoid', d: 'Level that limits perf for users who are not root.', priv: 'none', effect: 'read-only' },
      { c: 'perf stat -- sleep 1', d: 'Counts events of a 1 second sleep. Read-only.', priv: 'root', effect: 'read-only', caution: 'Counts only the sleep process for 1 s and changes nothing. Strict perf_event_paranoid may block it for non-root users.' },
      { c: 'cat /sys/kernel/tracing/available_tracers', d: 'Names of the ftrace tracers. Read-only.', priv: 'root', effect: 'read-only', caution: 'Read-only list of tracer names. The folder is root-only on most systems, and nothing is switched on.' },
      { c: 'timeout 15 perf record -F 99 -a -g -- sleep 10', d: 'Samples all CPUs at 99 Hz for 10 s into perf.data.', priv: 'root', effect: 'trace', caution: 'Adds overhead on every CPU; stacks may hold sensitive paths. Use a disposable lab or low-traffic host and an empty private directory. An existing perf.data is rotated to perf.data.old. Stops when sleep 10 ends.', bound: 'Ends after sleep 10; timeout 15 is a backstop.' },
      { c: 'perf report --stdio -n | head -n 30', d: 'Top 30 lines of the saved report. Reads perf.data only.', priv: 'root', effect: 'read-only', caution: 'Read-only report of saved samples, run as root because root wrote the file. Output can show sensitive paths; keep it on trusted hosts.' }
    ],
    pitfalls: [
      'Reading a percentage as elapsed time. A share of samples is not the order in which things ran.',
      'Forgetting that perf.data lands in the current directory and can grow large. Check its size with ls -lh before you copy it.',
      'Treating ftrace as free to switch on. Its buffer and function tracing add overhead, so plan a short bounded run.'
    ],
    recap: [
      'perf record samples CPU stacks at a chosen rate, 99 Hz in this lesson, to show where time goes.',
      'In perf report, a percentage is a share of samples, not elapsed time.',
      'ftrace is the kernel built-in flight recorder; reading its tracer list changes nothing.'
    ],
    practice: [],
    sources: [
      { title: 'Brendan Gregg: Flame Graphs (optional visualization)', url: 'https://www.brendangregg.com/flamegraphs.html' },
      { title: 'Brendan Gregg: perf examples', url: 'https://www.brendangregg.com/perf.html' },
      { title: 'Linux kernel docs: ftrace', url: 'https://www.kernel.org/doc/html/latest/trace/ftrace.html' }
    ],
    tags: ['perf', 'flamegraph', 'ftrace', 'cpu']
  },
  {
    id: 'EB06',
    module: 'ebpf',
    track: 'ebpf',
    order: 6,
    title: 'Real tools and their costs',
    level: 'advanced',
    minutes: 9,
    analogy: {
      uses: ['ebpf', 'firewall', 'alert', 'trace'],
      story: 'Ready-made camera kits built on eBPF each answer one question. A Checkpoint with a guest list shows which trucks pass the network rules. An Alarm bell rings for odd behavior. A Parcel tracking sticker follows one request across buildings. Every kit has a price in CPU, rights and staff time.',
      limits: 'A kit sees only what its hooks cover, and an alarm bell can ring falsely. Its cost depends on the kernel, the rights it holds and the traffic, so measure it in your own environment.'
    },
    bigIdea: 'Ready-made eBPF tools each answer a narrow question: bcc for kernel views, Cilium and Hubble for network flows and policy, Falco for runtime security, Pixie for automatic observability.',
    diagram: {
      title: 'Pick a tool, then check its cost',
      alt: 'Four boxes left to right: your question, a matching tool such as bcc, Cilium, Falco or Pixie, a check of kernel and rights, and a final measurement of overhead in your own environment.',
      spec: {
        w: 960,
        h: 180,
        nodes: [
          { id: 'q', x: 12, y: 60, w: 180, h: 56, label: 'Your question', sub: 'what to answer', kind: 'actor' },
          { id: 'tool', x: 262, y: 60, w: 180, h: 56, label: 'Match a tool', sub: 'bcc, Cilium, Falco, Pixie', kind: 'core' },
          { id: 'chk', x: 512, y: 60, w: 180, h: 56, label: 'Check rights', sub: 'kernel and privilege', kind: 'warn' },
          { id: 'meas', x: 762, y: 60, w: 180, h: 56, label: 'Measure cost', sub: 'in your environment', kind: 'good' }
        ],
        edges: [
          { from: 'q', to: 'tool', label: 'maps' },
          { from: 'tool', to: 'chk', label: 'needs' },
          { from: 'chk', to: 'meas', label: 'then' }
        ]
      }
    },
    flow: [
      { t: 'Name the question', d: 'Write the question first: which process opens which files, which pod drops traffic, or which binary runs unexpectedly. The question picks the tool.' },
      { t: 'Match a ready-made tool', d: 'bcc tools answer kernel questions such as opensnoop for file opens and biolatency for disk latency. Cilium and Hubble show network flows and policy. Falco reports runtime security events.' },
      { t: 'Check kernel and rights', d: 'Each tool needs a recent kernel, privilege or capabilities, and sometimes an agent on every node. Read its documentation for these needs before rollout.' },
      { t: 'Measure before you trust it', d: 'Run it on a low-traffic host, compare latency and CPU with and without it, and keep the numbers. Do not copy overhead figures from someone else.' }
    ],
    useCase: {
      title: 'Check Cilium health and recent Hubble flows',
      scenario: 'A 40 node cluster lost connections for 30 minutes last Tuesday. Hubble keeps only recent flows in memory, so it cannot replay that window now. The on-call engineer checks that the Cilium agents are healthy and reads the newest flows, without changing any policy, to see what is visible today.',
      walkthrough: [
        {
          say: 'Find the Cilium agent pods. They run one per node, and they are where the eBPF programs live.',
          cmd: { c: 'kubectl get pods -n kube-system -l k8s-app=cilium', d: 'Lists Cilium agent pods in kube-system. Read-only.', priv: 'none', effect: 'read-only' },
          expect: 'About one pod per node; a 40 node cluster shows about 40 rows.'
        },
        {
          say: 'Check one agent pod. Replace my-cilium-pod with a name from step one. Exec needs Kubernetes permission on that pod, which the lab team grants. The in-agent CLI is cilium-dbg on recent Cilium releases.',
          cmd: { c: 'kubectl -n kube-system exec my-cilium-pod -- cilium-dbg status --brief', d: 'Runs the agent health check inside one Cilium pod. Read-only.', priv: 'none', effect: 'read-only', caution: 'Opens a shell command inside a system pod. Needs pods/exec permission; use only with approval in a lab or on a cluster you own.' },
          expect: 'A short health line such as OK, or a list of components that are not healthy.'
        },
        {
          say: 'Lab team first: Hubble Relay must already be enabled and reachable. The hubble CLI must use an existing, authorized local port-forward or an explicit --server endpoint.',
          expect: 'Secured remote endpoints need the approved TLS and authentication settings. Never disable certificate verification to make it work.'
        },
        {
          say: 'Read the 20 newest flows Hubble holds in memory. --last 20 is not a DROPPED filter and says nothing about last Tuesday.',
          cmd: { c: 'hubble observe --last 20', d: 'Prints the 20 most recent flows with source, destination and verdict.', priv: 'none', effect: 'read-only' },
          expect: 'Lines with source, destination and verdict, for recent flows only.'
        },
        {
          say: 'Check the Falco version if runtime security events are part of the review. Falco is a separate tool.',
          cmd: { c: 'falco --version', d: 'Prints the installed Falco version. Read-only.', priv: 'none', effect: 'read-only' }
        },
        {
          say: 'List the eBPF programs loaded on the node to confirm which tools are present. Names can reveal tool details, so share the output with care.',
          cmd: { c: 'bpftool prog show', d: 'Lists loaded eBPF programs by id and type. Read-only.', priv: 'root', effect: 'read-only', caution: 'Read-only listing of loaded programs. It needs root, adds no overhead and can show program names, so share carefully.' }
        }
      ]
    },
    commands: [
      { c: 'kubectl get pods -n kube-system -l k8s-app=cilium', d: 'Cilium agent pods, one per node.', priv: 'none', effect: 'read-only' },
      { c: 'hubble observe --last 20', d: 'Newest 20 flows in Hubble memory, not a history. Needs a reachable Relay.', priv: 'none', effect: 'read-only' },
      { c: 'kubectl -n kube-system exec my-cilium-pod -- cilium-dbg status --brief', d: 'Health check inside one Cilium agent pod; needs exec permission on that pod.', priv: 'none', effect: 'read-only', caution: 'Opens a shell command inside a system pod. Needs pods/exec permission; use only with approval in a lab or on a cluster you own.' },
      { c: 'falco --version', d: 'Installed Falco version.', priv: 'none', effect: 'read-only' },
      { c: 'bpftool prog show', d: 'Loaded eBPF programs on this node.', priv: 'root', effect: 'read-only', caution: 'Read-only listing of loaded programs. It needs root, adds no overhead and can show program names, so share carefully.' }
    ],
    pitfalls: [
      'Assuming every tool is free. Each one adds CPU, memory or kernel risk, so measure it on your own workload.',
      'Treating a visibility tool as a control. Falco reports runtime events, and Hubble shows flows; neither blocks traffic by itself unless configured to.',
      'Forgetting kernel and rights needs. Many tools need a recent kernel, BTF data and root or capabilities.'
    ],
    recap: [
      'Ready-made eBPF tools each answer a narrow question.',
      'Check kernel, privilege and cost before any rollout.',
      'Cilium and Hubble show network flows; Falco reports runtime security events.'
    ],
    practice: [],
    sources: [
      { title: 'Cilium documentation', url: 'https://docs.cilium.io/en/stable/' },
      { title: 'Falco documentation', url: 'https://falco.org/docs/' },
      { title: 'Pixie documentation', url: 'https://docs.px.dev/' }
    ],
    tags: ['cilium', 'hubble', 'falco', 'bcc', 'pixie']
  },
  {
    id: 'EB07',
    module: 'ebpf',
    track: 'ebpf',
    order: 7,
    title: 'Case file: who is making the disk slow?',
    level: 'core',
    minutes: 9,
    analogy: {
      uses: ['disk', 'process', 'latency', 'cgroup'],
      story: 'A database host shares its Warehouse district with a nightly job. The Travel time for each shelf trip has grown from 20 ms to 480 ms at the 99th percentile. A City reliability engineer checks the warehouse, then the business that sends the most trips, then sets a Budget cap on that business only if the evidence says so.',
      limits: 'The picture hides device queues, caching and many parallel requests. A real budget cap is a cgroup io.max setting, which needs care and a measurement after each change.'
    },
    bigIdea: 'Find the slow device with iostat, see the shape of its latency with a histogram, name the process with a block tracer, then fix or throttle with evidence.',
    diagram: {
      title: 'Five steps from slow disk to fix',
      alt: 'Five boxes left to right: iostat shows await high on one device, biolatency shows the per-disk latency histogram, biosnoop names candidate processes, the mapping check ties them to a device, and the last box is throttling or moving the job.',
      spec: {
        w: 960,
        h: 180,
        nodes: [
          { id: 'ios', x: 12, y: 60, w: 140, h: 56, label: 'iostat -x', sub: 'await high on sda', kind: 'warn' },
          { id: 'hist', x: 212, y: 60, w: 140, h: 56, label: 'biolatency', sub: 'histogram shape', kind: 'tool' },
          { id: 'snoop', x: 412, y: 60, w: 140, h: 56, label: 'biosnoop', sub: 'process name', kind: 'tool' },
          { id: 'own', x: 612, y: 60, w: 140, h: 56, label: 'Verify mapping', sub: 'process to device', kind: 'core' },
          { id: 'fix', x: 812, y: 60, w: 140, h: 56, label: 'Throttle or move', sub: 'io.max or reschedule', kind: 'good' }
        ],
        edges: [
          { from: 'ios', to: 'hist', label: 'then' },
          { from: 'hist', to: 'snoop', label: 'then' },
          { from: 'snoop', to: 'own', label: 'check' },
          { from: 'own', to: 'fix', label: 'act' }
        ]
      }
    },
    flow: [
      { t: 'Find the slow device', d: 'iostat -x -y shows await, the average wait per I/O in milliseconds, for each interval; -y skips the since-boot report. A high await on one device, while others are calm, points at that disk.' },
      { t: 'Look at the shape', d: 'biolatency -D -m -Q prints one histogram per disk, in milliseconds, with queue time included. Two humps can hint at two kinds of work, but that is a hypothesis to test.' },
      { t: 'Name the process', d: 'biosnoop prints each I/O with a process name and latency. Names are clues only: writeback and async I/O can be charged to a different process.' },
      { t: 'Verify the mapping', d: 'pidstat -d only shows that a process does I/O, not which disk it uses. Verify the PID or cgroup, its files or mounts, and their block device with findmnt and lsblk.' },
      { t: 'Throttle or move the work', d: 'Only after independent verification: reschedule the batch job, or cap its cgroup with io.max, then measure again. Matching names or rates do not prove causality; on a two-disk host the busiest writer may use the other disk.' }
    ],
    useCase: {
      title: 'Database p99 disk latency jumped to 480 ms',
      scenario: 'A database host with 16 cores has p99 disk latency of 480 ms since 02:00, up from 20 ms. Queries that normally finish in 20 ms now wait on the disk. One nightly batch job also starts at 02:00 on the same host. The engineer repeats the trace on a low-traffic replica that runs the same batch job, and changes nothing on the primary. The outputs described below are illustrative, not captured from a real host.',
      walkthrough: [
        {
          say: 'Look at each device. Await is the average wait per I/O in milliseconds, queue time included. A high value on one device points at that disk.',
          cmd: { c: 'iostat -x -y 1 3', d: 'Prints extended disk stats for three one-second intervals; -y skips the since-boot report. Read-only.', priv: 'none', effect: 'read-only' },
          expect: 'One row per device with r_await and w_await. The database disk shows values in the hundreds of ms.'
        },
        {
          say: 'Look at the per-disk latency for two 5 second reports. -D splits by device, -m uses milliseconds and -Q includes queue time. The path can vary; some Debian systems use biolatency-bpfcc.',
          cmd: { c: 'timeout 15 /usr/share/bcc/tools/biolatency -D -m -Q 5 2', d: 'Per-disk latency histograms in ms with queue time, two 5 s intervals, then exits.', priv: 'root', effect: 'trace', caution: 'Adds small overhead to every disk I/O. The output holds timing only, but later steps name processes, which is sensitive. Use a disposable lab or low-traffic host.', bound: 'Exits after two 5 s reports; timeout 15 backstop.' },
          expect: 'One histogram per device. Illustrative: a second hump at the slow end is a hypothesis to test, not proof.'
        },
        {
          say: 'List the processes behind the slow I/O. Treat names as clues: writeback and async I/O can be charged to other processes.',
          cmd: { c: 'timeout 15 /usr/share/bcc/tools/biosnoop', d: 'Prints each block I/O with process name, disk, sector and latency, until timeout ends it.', priv: 'root', effect: 'trace', caution: 'Adds overhead to each disk I/O. Rows show process names and sector offsets, which can be sensitive. Use a disposable lab or low-traffic host.', bound: 'timeout 15 stops it after 15 s.' },
          expect: 'Rows with COMM and LAT(ms) columns. Illustrative: the batch job name may appear with the slowest rows.'
        },
        {
          say: 'Check that the candidate process is doing I/O. pidstat -d is corroboration only: it cannot tell you which disk or mount a process uses.',
          cmd: { c: 'pidstat -d 1 3', d: 'Prints disk I/O per task three times, one second apart. Read-only.', priv: 'none', effect: 'read-only' },
          expect: 'kB_rd/s and kB_wr/s per process. This supports, but does not prove, that the process drives the slow device.'
        },
        {
          say: 'Map the candidate to a device. Replace /var/lib/batch with the batch job data path. findmnt shows which device backs that path.',
          cmd: { c: 'findmnt --target /var/lib/batch -o TARGET,SOURCE,FSTYPE', d: 'Shows the mount and source device behind the path. Read-only.', priv: 'none', effect: 'read-only' },
          expect: 'One row with the mount target, the source device and the filesystem type.'
        },
        {
          say: 'Check the disk tree so the source device can be matched to the device that iostat showed as slow.',
          cmd: { c: 'lsblk -o NAME,TYPE,MOUNTPOINT', d: 'Lists block devices, partitions and mount points as a tree. Read-only.', priv: 'none', effect: 'read-only' }
        },
        {
          say: 'Read the I/O scheduler of the device. The name sda is an example; use the device you found in step one.',
          cmd: { c: 'cat /sys/block/sda/queue/scheduler', d: 'Prints the available I/O schedulers, with the active one in brackets.', priv: 'none', effect: 'read-only' },
          expect: 'A list such as none mq-deadline kyber bfq, with the active one in brackets.'
        }
      ]
    },
    commands: [
      { c: 'iostat -x -y 1 3', d: 'Per-device await and utilization for three intervals; -y skips the since-boot report.', priv: 'none', effect: 'read-only' },
      { c: 'timeout 15 /usr/share/bcc/tools/biolatency -D -m -Q 5 2', d: 'Per-disk latency histograms, queue time included.', priv: 'root', effect: 'trace', caution: 'Adds small overhead to every disk I/O. Timing only, but later steps name processes, which is sensitive. Use a disposable lab or low-traffic host.', bound: 'Exits after two 5 s reports; timeout 15 backstop.' },
      { c: 'timeout 15 /usr/share/bcc/tools/biosnoop', d: 'Per-I/O view with process names, ends after 15 s.', priv: 'root', effect: 'trace', caution: 'Adds overhead to each disk I/O. Rows show process names and offsets, which can be sensitive. Use a disposable lab or low-traffic host.', bound: 'timeout 15 stops it after 15 s.' },
      { c: 'pidstat -d 1 3', d: 'Disk I/O per task; corroborates that I/O happens, not which device.', priv: 'none', effect: 'read-only' },
      { c: 'findmnt --target /var/lib/batch -o TARGET,SOURCE,FSTYPE', d: 'Mount and source device behind the batch data path; replace the example path.', priv: 'none', effect: 'read-only' },
      { c: 'cat /sys/block/sda/queue/scheduler', d: 'Active I/O scheduler; sda is an example device name.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Trusting the average. Averages hide the slow tail, so look at the histogram or p99 before you decide.',
      'Blaming the disk first. A busy batch job can make a healthy disk look slow for the database next to it.',
      'Throttling without measuring. Set io.max, then measure again, because a cap that is too low can stall the job.'
    ],
    recap: [
      'Find the slow device with iostat await, then the latency shape with a histogram.',
      'Name candidates with biosnoop, then verify the mapping to the device before acting; names alone do not prove ownership.',
      'Fix by moving work or capping it with cgroup io.max, then measure again.'
    ],
    practice: [],
    sources: [
      { title: 'Linux kernel docs: cgroup v2 (io controller, io.max)', url: 'https://docs.kernel.org/admin-guide/cgroup-v2.html' },
      { title: 'BCC biolatency tool documentation', url: 'https://github.com/iovisor/bcc/blob/master/tools/biolatency_example.txt' },
      { title: 'BCC biosnoop tool documentation', url: 'https://github.com/iovisor/bcc/blob/master/tools/biosnoop_example.txt' }
    ],
    tags: ['disk', 'latency', 'bcc', 'iostat', 'cgroup']
  }
]);
