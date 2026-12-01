// Canonical lesson fixtures for tests/lessons-validate.test.js (lead-owned). ASCII only.
const valid = () => ({
  id: 'LX01', module: 'core', track: 'linux', order: 1,
  title: 'Businesses and the service counter', level: 'starter', minutes: 6,
  hook: 'A service feels slow at 3 a.m. and the pager asks why. Where do you look first?',
  analogy: {
    uses: ['machine', 'kernel', 'process', 'syscall'],
    story: 'Every computer is a city. City Hall is the kernel. Each business is a process, and a business may only ask City Hall for things at the service counter.',
    limits: 'Real processes can share memory on purpose and the kernel is code, not people, so there are no queues at the counter.'
  },
  bigIdea: 'A program never touches hardware directly: it asks the kernel for everything through system calls.',
  diagram: {
    title: 'A process asks the kernel',
    alt: 'Three boxes left to right: a process, the system call counter, and the kernel which then reaches the disk and network.',
    spec: {
      w: 640, h: 200,
      nodes: [
        { id: 'p', x: 20, y: 70, w: 150, h: 56, label: 'Process', sub: 'a business', kind: 'actor' },
        { id: 's', x: 245, y: 70, w: 150, h: 56, label: 'System call', sub: 'service counter', kind: 'tool' },
        { id: 'k', x: 470, y: 70, w: 150, h: 56, label: 'Kernel', sub: 'City Hall', kind: 'core' }
      ],
      edges: [{ from: 'p', to: 's', label: 'asks' }, { from: 's', to: 'k', label: 'hands over' }]
    }
  },
  flow: [
    { t: 'A process wants something', d: 'A business needs to read a file or open a connection, which only City Hall can do.' },
    { t: 'It uses a system call', d: 'The business walks to the service counter and files a request with exact details.' },
    { t: 'The kernel checks and acts', d: 'City Hall checks the permit, does the work on the roads or warehouse, and notes it.' },
    { t: 'The answer comes back', d: 'The business gets a result or an error number and carries on with its day.' }
  ],
  useCase: {
    title: 'See the counter in action',
    scenario: 'A service on a 4 core server feels slow. You suspect it spends most of its time waiting for City Hall rather than computing, and you want a first look at which requests it files most often without changing anything.',
    walkthrough: [
      { say: 'List the system calls a program knows about by counting them in the kernel header names.', cmd: { c: 'ps -o pid,stat,comm -p 1', d: 'Shows one process: its id, state and name.', priv: 'none', effect: 'read-only' }, expect: 'One row for PID 1.' },
      { say: 'Look at the open claim tickets of the current shell to see what a business holds.', cmd: { c: 'ls -l /proc/self/fd', d: 'Lists file descriptors that this ls process currently holds.', priv: 'none', effect: 'read-only' }, expect: 'Links for 0, 1, 2 and the directory itself.' },
      { say: 'Check how many workstations the city has.', cmd: { c: 'nproc', d: 'Prints the number of CPU cores available to this process.', priv: 'none', effect: 'read-only' } }
    ]
  },
  commands: [
    { c: 'ps -eo pid,ppid,stat,comm | head -n 10', d: 'First ten processes with parent id and state.', priv: 'none', effect: 'read-only' },
    { c: 'ls -l /proc/self/fd', d: 'Claim tickets held by this ls process.', priv: 'none', effect: 'read-only' },
    { c: 'nproc', d: 'Number of CPU cores visible to the process.', priv: 'none', effect: 'read-only' }
  ],
  pitfalls: ['Thinking a program can read the disk by itself: it cannot, it always asks the kernel.', 'Assuming high CPU means computing: much of it can be time spent inside system calls.'],
  recap: ['Kernel is the only door to hardware.', 'System calls are the service counter.', 'A process is a business with its own permit.'],
  practice: [],
  sources: [{ title: 'Linux man-pages: syscalls(2)', url: 'https://man7.org/linux/man-pages/man2/syscalls.2.html' }],
  check: [
    {
      q: 'A service feels slow and most of its time goes into system calls. What is a sensible first look?',
      options: [
        'Reboot the server right away to clear the queue.',
        'List the system calls and file descriptors of the process with read-only commands.',
        'Delete the log directory to free space and retry.',
        'Replace the disk controller before checking anything else.'
      ],
      answer: 1,
      why: 'A read-only listing shows what the process asks City Hall for without changing anything. The other options change state or skip the evidence.'
    },
    {
      q: 'A log shows a permission error on a file that exists and has free space. Which reading is most defensible?',
      options: [
        'The disk is full and must be expanded.',
        'The network dropped the packet on the way.',
        'The process crashed and was restarted by the kernel.',
        'City Hall refused the request because the permit for that file does not allow it.'
      ],
      answer: 3,
      why: 'A permission error is returned by the kernel, so the request reached City Hall and was refused. It is not a disk-space or network fault.'
    },
    {
      q: 'You want to size a worker pool on a 4 core server. Which command gives the core count without changing anything?',
      options: [
        'nproc',
        'rm -rf the pool directory',
        'Reboot the server to refresh the count',
        'Guess eight workers for every machine'
      ],
      answer: 0,
      why: 'nproc prints the cores visible to the process and changes nothing. The other options are destructive or unrelated to counting cores.'
    }
  ],
  diagram2: {
    title: 'The counter queue is full',
    alt: 'Three boxes left to right: a process, a system call counter marked as a warning because its queue is full, and the kernel. The request waits at the counter and never reaches City Hall.',
    spec: {
      w: 640, h: 200,
      nodes: [
        { id: 'p', x: 20, y: 70, w: 150, h: 56, label: 'Process', sub: 'a business', kind: 'actor' },
        { id: 's', x: 245, y: 70, w: 150, h: 56, label: 'Queue full', sub: 'service counter', kind: 'warn' },
        { id: 'k', x: 470, y: 70, w: 150, h: 56, label: 'Kernel', sub: 'City Hall', kind: 'core' }
      ],
      edges: [{ from: 'p', to: 's', label: 'asks' }, { from: 's', to: 'k', label: 'stuck' }]
    }
  },
  tags: ['process', 'syscall']
});

const clone = (o) => JSON.parse(JSON.stringify(o));
const mut = (fn) => () => { const l = clone(valid()); fn(l); return l; };

// Each: [name, lessonFactory, substring expected in at least one error, or null if it must PASS]
const cases = [
  ['canonical valid', () => clone(valid()), null],
  ['angle-bracket-legit', mut((l) => { l.commands[0] = { c: 'ps -eo pid,comm 2>&1 | wc -l < /dev/null', d: 'Counts process rows; the redirections are plain shell syntax.', priv: 'none', effect: 'read-only' }; }), null],
  ['nan-geometry', mut((l) => { l.diagram.spec.nodes[0].x = NaN; }), 'diagram'],
  ['wrong-module', mut((l) => { l.module = 'ebpf'; }), 'module must be'],
  ['duplicate-order-id', mut((l) => { l.order = 2; }), 'order must be'],
  ['unknown-glossary', mut((l) => { l.analogy.uses.push('nonsense'); }), 'unknown glossary key'],
  ['missing-limits', mut((l) => { delete l.analogy.limits; }), 'analogy.limits'],
  ['uncautioned-root', mut((l) => { l.commands[0] = { c: 'ls /root', d: 'Lists the root home directory contents.', priv: 'root', effect: 'read-only' }; }), 'caution'],
  ['trace-no-bound', mut((l) => { l.commands[0] = { c: 'bpftrace -e "tracepoint:syscalls:sys_enter_openat { @[comm] = count(); }"', d: 'Counts openat calls per command name.', priv: 'root', effect: 'trace', caution: 'Adds overhead and may capture sensitive data such as file names.' }; }), 'bound'],
  ['tool-needs-trace-effect', mut((l) => { l.commands[0] = { c: 'timeout 5 strace -c ls', d: 'Counts system calls made by ls for a short time.', priv: 'none', effect: 'read-only' }; }), 'effect trace'],
  ['html-in-text', mut((l) => { l.bigIdea = 'A program never touches hardware directly <script>x</script> it asks the kernel for everything.'; }), 'HTML'],
  ['angle-placeholder', mut((l) => { l.commands[0] = { c: 'kubectl get pod POD < NAME >', d: 'A placeholder written with angle brackets.', priv: 'none', effect: 'read-only' }; }), null],
  ['shell-substitution', mut((l) => { l.commands[0] = { c: 'echo $(id)', d: 'Runs a command inside the echo argument.', priv: 'none', effect: 'read-only' }; }), 'shell substitution'],
  ['destructive', mut((l) => { l.commands[0] = { c: 'rm -rf /tmp/x', d: 'Deletes a directory tree recursively.', priv: 'none', effect: 'read-only' }; }), 'rm -rf'],
  ['non-ascii', mut((l) => { l.title = 'Caf\u00e9 counter'; }), 'non-ASCII'],
  ['company-outside-wild', mut((l) => { l.recap[0] = 'Yahoo does this in production every day for all services.'; }), 'wild track'],
  ['http-source', mut((l) => { l.sources[0].url = 'http://example.com/x'; }), 'https'],
  ['too-few-commands-linux', mut((l) => { l.commands = l.commands.slice(0, 2); }), 'at least 3'],
  ['unknown-practice-id', mut((l) => { l.practice = ['L99']; }), 'unknown question id'],
  ['disclaimer-on-non-wild', mut((l) => { l.disclaimer = 'From public sources; not insider information; not interview content.'; }), 'only for wild']
];

const wildValid = () => {
  const l = clone(valid());
  l.id = 'WD01'; l.track = 'wild'; l.order = 1; l.title = 'Yahoo in public';
  l.analogy.uses = ['sre', 'machine', 'kernel']; l.analogy.story = 'The city reliability engineers keep The City running. Their public notes describe tools and history, not secrets, and City Hall rules stay the same.';
  l.commands = [];
  l.useCase.walkthrough = l.useCase.walkthrough.map((s) => Object.assign({}, s, { illustrative: true }));
  l.sources = [{ title: 'Example public project page', url: 'https://example.com/project' }];
  l.facts = [1, 2, 3].map((n) => ({ text: 'The project page publicly describes a tool and its goals, claim number ' + n + '.', src: 0, kind: 'project-description', ledger: 'Y-0' + n }));
  l.disclaimer = 'From public sources; not insider information; not interview content. Scope is limited to the cited pages.';
  return l;
};
const wildCases = [
  ['wild valid', () => wildValid(), null],
  ['wild missing facts', () => { const l = wildValid(); delete l.facts; return l; }, 'facts'],
  ['wild job requirement claims production', () => { const l = wildValid(); l.facts[0].kind = 'job-requirement'; l.facts[0].text = 'The company runs this tool in production according to a public job posting wording.'; return l; }, 'publicly lists'],
  ['wild command not illustrative', () => { const l = wildValid(); l.useCase.walkthrough[0].illustrative = false; return l; }, 'illustrative'],
  ['wild bad disclaimer', () => { const l = wildValid(); l.disclaimer = 'Trust me.'; return l; }, 'disclaimer']
];

module.exports = { valid, cases, wildValid, wildCases };
