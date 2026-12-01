/* Packet City lessons: Systems Deep Dive, file sys-a (SY01-SY05). ASCII only. */
(window.SRE_LESSONS = window.SRE_LESSONS || []).push(...[
  {
    id: 'SY01',
    module: 'sys',
    track: 'sys',
    order: 1,
    title: 'Two conveyor belts at the counter',
    level: 'starter',
    minutes: 7,
    hook: '03:12 pager: the log shipper is at 60k small reads a second and kernel CPU doubled after the last release. Someone wants io_uring. Is it safe?',
    analogy: {
      uses: ['iouring', 'syscall', 'kernel', 'cpu', 'disk'],
      story: 'Every small request a business files walks to the Service counter and back, one trip per request. With Two conveyor belts at the counter, the business puts many requests on one belt and City Hall sends the results back on the other. One trip to the counter can now carry a whole batch of work, and City Hall still does the work at its own pace.',
      limits: 'The belts are shared memory rings that the kernel reads, not a conveyor in a building. The picture also hides that the Warehouse still has its own speed limit, and that the kernel must still do the real work for each request.'
    },
    bigIdea: 'io_uring lets a program queue many I/O requests in memory shared with the kernel, so the kernel can take them in batches and each request costs less trip time.',
    diagram: {
      title: 'Submit many, collect many',
      alt: 'Left to right: a Service box sends queued requests to a Submission ring, which makes one enter call to City Hall. City Hall reads from the Warehouse and posts results to a Completion ring below it.',
      spec: {
        w: 760,
        h: 230,
        nodes: [
          { id: 'app', x: 20, y: 40, w: 120, h: 56, label: 'Service', sub: 'a business', kind: 'actor' },
          { id: 'sub', x: 200, y: 40, w: 150, h: 56, label: 'Submission ring', sub: 'requests queued', kind: 'tool' },
          { id: 'k', x: 430, y: 40, w: 130, h: 56, label: 'City Hall', sub: 'kernel', kind: 'core' },
          { id: 'wh', x: 620, y: 40, w: 120, h: 56, label: 'Warehouse', sub: 'disk', kind: 'store' },
          { id: 'cq', x: 430, y: 150, w: 130, h: 56, label: 'Completion ring', sub: 'results waiting', kind: 'tool' }
        ],
        edges: [
          { from: 'app', to: 'sub', label: 'queue' },
          { from: 'sub', to: 'k', label: 'enter' },
          { from: 'k', to: 'wh', label: 'reads' },
          { from: 'k', to: 'cq', label: 'results' }
        ]
      }
    },
    diagram2: {
      title: 'The ring fills up or policy says no',
      alt: 'Left to right: a Service box whose dashed request path stops at a Submission ring marked as full. The dashed path to City Hall is blocked by policy, so the Completion ring stays empty.',
      spec: {
        w: 760,
        h: 230,
        nodes: [
          { id: 'app', x: 20, y: 40, w: 120, h: 56, label: 'Service', sub: 'a business', kind: 'actor' },
          { id: 'sub', x: 200, y: 40, w: 150, h: 56, label: 'Ring full', sub: 'no free slots', kind: 'warn' },
          { id: 'k', x: 430, y: 40, w: 130, h: 56, label: 'City Hall', sub: 'policy says no', kind: 'warn' },
          { id: 'cq', x: 430, y: 150, w: 130, h: 56, label: 'Completion ring', sub: 'no results', kind: 'tool' }
        ],
        edges: [
          { from: 'app', to: 'sub', label: 'waits', style: 'dashed' },
          { from: 'sub', to: 'k', label: 'blocked', style: 'dashed' },
          { from: 'k', to: 'cq', label: 'empty', style: 'dashed' }
        ]
      }
    },
    flow: [
      { t: 'Many small requests arrive', d: 'The log shipper needs 60,000 small reads a second. With one system call each, that is 60,000 trips to the Service counter every second.' },
      { t: 'Requests are written to a ring', d: 'With io_uring the business writes up to 32 requests into the Submission ring, a block of memory that City Hall also reads.' },
      { t: 'One enter call hands over the batch', d: 'One io_uring_enter call tells City Hall to take the batch. At 32 requests per call, 60,000 requests need 1,875 calls.' },
      { t: 'City Hall does the work', d: 'The kernel runs the reads against the Warehouse. The disk can still be the real limit, however neatly the requests are batched.' },
      { t: 'Results go on the Completion ring', d: 'Each finished request posts a result to the Completion ring, and the business reads results from there without a trip per result.' }
    ],
    useCase: {
      title: 'Is io_uring worth it for this service?',
      scenario: 'A log shipper runs on a 4 vCPU Linux host and makes about 60,000 small reads a second. Since a release, its kernel CPU time roughly doubled, and a teammate proposes io_uring. Before any code changes, you want the kernel version, whether this host allows io_uring at all, and whether the process already uses it. You will only run read-only commands.',
      walkthrough: [
        {
          say: 'Check the kernel version. io_uring needs a reasonably recent kernel, and the feature set depends on the release.',
          cmd: { c: 'uname -r', d: 'Prints the running kernel release, for example 6.8.0 followed by a build suffix.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: a release string such as 6.8.0-45-generic.'
        },
        {
          say: 'Check the io_uring policy switch. Newer kernels can restrict or disable io_uring with this sysctl. If the file is missing, this kernel has no such switch, which is not an error by itself.',
          cmd: { c: 'cat /proc/sys/kernel/io_uring_disabled', d: 'Reads the io_uring policy value. Read-only: 0 means allowed for all, while 1 and 2 restrict or switch it off.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: 0, or a message that the file does not exist.'
        },
        {
          say: 'List the claim tickets this shell holds. On a service that uses a ring, its own listing would show an anon_inode:[io_uring] entry.',
          cmd: { c: 'ls -l /proc/self/fd', d: 'Lists the file descriptors of this ls process. For a real service, put its process id in place of self.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: links for 0, 1, 2 and the directory itself.'
        },
        {
          say: 'Decide with numbers, not the syscall count. 60,000 reads a second at 32 per batch is 1,875 enter calls a second. If the disk can do 120,000 small reads a second, batching may help. If it tops out at 50,000, batching will not help.'
        }
      ]
    },
    commands: [
      { c: 'uname -r', d: 'Prints the running kernel release. io_uring support depends on it.', priv: 'none', effect: 'read-only' },
      { c: 'cat /proc/sys/kernel/io_uring_disabled', d: 'Reads the io_uring policy value on kernels that have it. A missing file means no such switch.', priv: 'none', effect: 'read-only' },
      { c: 'ls -l /proc/self/fd', d: 'Claim tickets of this ls process. For a real service, use its process id and look for anon_inode:[io_uring].', priv: 'none', effect: 'read-only' },
      { c: 'ps -eo pid,comm,pcpu --sort=-pcpu | head -n 5', d: 'Five busiest processes by CPU percent, to pick the service to inspect.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Thinking fewer system calls means less work. A batch can carry many requests in one call, so the count can fall while the work stays the same.',
      'Assuming io_uring is allowed everywhere. Container seccomp profiles and the io_uring policy can block it, and the application must handle that case.',
      'Expecting a faster disk. Batching removes trips to City Hall, but the Warehouse still has its own speed limit.'
    ],
    recap: [
      'io_uring uses two shared rings: submissions go in, completions come out.',
      'Batching many requests per enter call cuts trips to the kernel.',
      'Disk limits and policy limits still apply, so measure before and after.'
    ],
    practice: [],
    sources: [
      { title: 'io_uring(7): overview of the io_uring interface', url: 'https://man7.org/linux/man-pages/man7/io_uring.7.html' },
      { title: 'io_uring_setup(2): create a ring', url: 'https://man7.org/linux/man-pages/man2/io_uring_setup.2.html' }
    ],
    tags: ['io_uring', 'syscall', 'async-io'],
    check: [
      {
        q: 'A log shipper makes 60,000 small reads a second and its kernel CPU doubled after a release. Which first step is most sensible?',
        options: [
          'Switch the production service to io_uring this afternoon, then compare the dashboards once users complain about it.',
          'Delete the old log files to free up disk space, then restart the shipper and see what happens next.',
          'Measure the syscall rate and CPU split, and check whether the host allows io_uring, before changing any code.',
          'Blame the network card, because the reads look slow in the application graphs.'
        ],
        answer: 2,
        why: 'Measuring and checking the policy are read-only steps that give evidence. Switching in production or deleting logs changes state without evidence, and a network card is unrelated to local disk reads.'
      },
      {
        q: 'uname -r shows an older kernel, and cat of the io_uring_disabled file says the file does not exist. What does that tell you?',
        options: [
          'The sysctl cannot tell you whether io_uring is allowed here, so check the kernel version and the seccomp policy too.',
          'io_uring is definitely disabled on this host, so the shipper cannot use it at all.',
          'The disk is broken and must be replaced before any other step.',
          'The service has already been converted to io_uring, which is why the file is missing.'
        ],
        answer: 0,
        why: 'A missing file only means this kernel has no such switch; it does not prove io_uring is off. Calling it disabled, blaming the disk or assuming a conversion are guesses that the output does not support.'
      },
      {
        q: 'A container with a default seccomp profile gets permission errors on its io_uring calls. What is the best next step?',
        options: [
          'Remove seccomp restrictions from every container in the cluster so that io_uring calls never meet any policy check.',
          'Confirm with the platform team whether that profile allows io_uring calls, and decide on a change only after that.',
          'Restart the host so the kernel reloads its io_uring feature for the container.',
          'Keep the code as it is and retry in a loop until the calls succeed.'
        ],
        answer: 1,
        why: 'Default container profiles can block io_uring, so the failure is a policy fact to confirm with the profile owners. Removing every restriction is far too broad, a host restart does not edit a seccomp profile, and a retry loop repeats the same denial.'
      }
    ]
  },
  {
    id: 'SY02',
    module: 'sys',
    track: 'sys',
    order: 2,
    title: 'The buzzer board in the waiting room',
    level: 'core',
    minutes: 7,
    hook: '02:40 pager: the API logs too many open files, p99 jumped from 90 ms to 3 s, and CPU sits at 15 percent. Who is waiting for whom?',
    analogy: {
      uses: ['epoll', 'fd', 'thread', 'socket', 'syscall'],
      story: 'A business with many visitors could hire one worker per visitor, each standing at a Mailbox at a door. That is expensive. Instead it installs a Buzzer board in the waiting room. One worker watches the board and is told which Claim ticket has something ready, so nobody checks idle visitors one by one.',
      limits: 'A real event loop is code, not a person, so it cannot pause a visitor in a chair. The picture hides that one slow callback blocks every other visitor, and that the board tells you only which sockets are ready, not what they want.'
    },
    bigIdea: 'epoll lets one thread watch many sockets and wake only for the ready ones, so the program does not scan every connection on every pass.',
    diagram: {
      title: 'One worker, many sockets',
      alt: 'Left to right: Visitors send requests to a Buzzer board, which tells the Event loop which sockets are ready. The loop serves each ready request in a Handler.',
      spec: {
        w: 760,
        h: 200,
        nodes: [
          { id: 'vis', x: 20, y: 70, w: 110, h: 56, label: 'Visitors', sub: 'many sockets', kind: 'actor' },
          { id: 'board', x: 200, y: 70, w: 150, h: 56, label: 'Buzzer board', sub: 'epoll', kind: 'tool' },
          { id: 'loop', x: 440, y: 70, w: 130, h: 56, label: 'Event loop', sub: 'one worker', kind: 'core' },
          { id: 'hand', x: 630, y: 70, w: 110, h: 56, label: 'Handler', sub: 'read and reply', kind: 'tool' }
        ],
        edges: [
          { from: 'vis', to: 'board', label: 'send' },
          { from: 'board', to: 'loop', label: 'ready fds' },
          { from: 'loop', to: 'hand', label: 'serve' }
        ]
      }
    },
    diagram2: {
      title: 'One slow handler stalls the loop',
      alt: 'Left to right: Visitors send requests to the Buzzer board. The dashed path from the board to the Event loop is queued because the loop is stuck, and the dashed path to a Slow handler that takes three seconds is marked stuck.',
      spec: {
        w: 760,
        h: 200,
        nodes: [
          { id: 'vis', x: 20, y: 70, w: 110, h: 56, label: 'Visitors', sub: 'many sockets', kind: 'actor' },
          { id: 'board', x: 200, y: 70, w: 150, h: 56, label: 'Buzzer board', sub: 'epoll', kind: 'tool' },
          { id: 'loop', x: 440, y: 70, w: 130, h: 56, label: 'Event loop', sub: 'stuck on one call', kind: 'warn' },
          { id: 'hand', x: 630, y: 70, w: 110, h: 56, label: 'Slow handler', sub: 'takes 3 s', kind: 'warn' }
        ],
        edges: [
          { from: 'vis', to: 'board', label: 'send' },
          { from: 'board', to: 'loop', label: 'queued', style: 'dashed' },
          { from: 'loop', to: 'hand', label: 'stuck', style: 'dashed' }
        ]
      }
    },
    flow: [
      { t: 'Many visitors connect', d: 'Clients open many sockets. Each one has a claim ticket (fd) that the process holds open.' },
      { t: 'The worker asks the board', d: 'The event loop calls epoll_wait, which returns only the tickets that are ready to read or write.' },
      { t: 'Ready ones get served', d: 'The loop reads each ready socket, does a small amount of work and replies. Idle sockets are not checked one by one.' },
      { t: 'Level or edge triggered', d: 'Level triggered reports a socket again while data remains. Edge triggered reports a change once, so the code must read until it sees EAGAIN.' },
      { t: 'A slow callback stalls everyone', d: 'One handler that waits on a slow call stops the loop, so every other ready socket waits behind it.' },
      { t: 'Claim tickets cap the waiting room', d: 'Each socket uses a claim ticket. When the process reaches its open-file limit, new accepts fail with too many open files.' }
    ],
    useCase: {
      title: 'Too many open files and a loop that stalls',
      scenario: 'An API runs as one event loop process on a 4 vCPU host. At 02:40 it logs too many open files, and p99 latency jumped from 90 ms to 3 s, yet CPU is only 15 percent. You suspect either the claim-ticket limit or a handler that blocks the loop. You will check limits and open sockets without changing any setting.',
      walkthrough: [
        {
          say: 'Read the open-file limit of this shell. Each socket uses one claim ticket from the limit, so the soft value matters most. The service may have its own limit, so check it next.',
          cmd: { c: 'ulimit -n', d: 'Prints the soft limit on open files for this shell. It is a shell built-in, so it shows the shell, not the service.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: 1024, a common soft default on many systems.'
        },
        {
          say: 'Read the limits the running process actually has. Max open files shows the soft and hard values for that process.',
          cmd: { c: 'cat /proc/self/limits', d: 'Per-process limits. For the API, replace self with its process id to see its own Max open files line.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: a Max open files row with soft and hard values.'
        },
        {
          say: 'Count the claim tickets this process holds. A count near the soft limit explains the error. A low count means the limit is not the cause.',
          cmd: { c: 'ls -1 /proc/self/fd | wc -l', d: 'Counts open file descriptors of this process. For the API, use its process id in place of self.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: a small number such as 9 for this shell.'
        },
        {
          say: 'Look at socket totals on the host. ss -s summarises sockets by state. The totals show load, but they do not tell you why one socket is slow.',
          cmd: { c: 'ss -s', d: 'Summary of socket counts by state for the whole host. Read-only and needs no special rights.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: a Total line followed by TCP estab and other state counts.'
        },
        {
          say: 'Decide with a second signal. Low CPU with high latency suggests waiting, not computing. Confirm that with a slow downstream call in the traces before you name a cause.'
        }
      ]
    },
    commands: [
      { c: 'ulimit -n', d: 'Soft limit on open files for this shell. The service may have a different value.', priv: 'none', effect: 'read-only' },
      { c: 'cat /proc/self/limits', d: 'Per-process limits, including Max open files. Replace self with the service process id.', priv: 'none', effect: 'read-only' },
      { c: 'ls -1 /proc/self/fd | wc -l', d: 'How many claim tickets this process holds right now. Compare with Max open files.', priv: 'none', effect: 'read-only' },
      { c: 'ss -s', d: 'Host-wide socket summary by state. Read-only.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Raising the limit before finding the leak. More claim tickets only delay the error if sockets are never closed by the code.',
      'Reading low CPU as an idle service. A loop stalled on one slow call can show low CPU and high latency at the same time.',
      'Treating epoll as a free win for every server. A thread per connection is simpler and can be fine when there are few connections.'
    ],
    recap: [
      'epoll is a board the kernel keeps: it tells one loop which sockets are ready.',
      'Level triggered repeats the alert while data remains; edge triggered needs reads until EAGAIN.',
      'One slow handler stalls every ready socket, and the open-file limit caps the waiting room.'
    ],
    practice: [],
    sources: [
      { title: 'epoll(7): I/O event notification facility', url: 'https://man7.org/linux/man-pages/man7/epoll.7.html' },
      { title: 'epoll_wait(2): wait for events', url: 'https://man7.org/linux/man-pages/man2/epoll_wait.2.html' }
    ],
    tags: ['epoll', 'event-loop', 'fd'],
    check: [
      {
        q: 'An API logs too many open files at 02:40 while CPU is 15 percent. Which next step fits the evidence best?',
        options: [
          'Add more CPU cores to the host right away, since slow APIs usually need more computing power first.',
          'Delete the oldest log files to free up disk space, then retry the failing requests.',
          'Restart the host so the next requests get a clean list of open sockets.',
          'Compare the process open-file limit with its open claim tickets, which is read-only and matches the error text.'
        ],
        answer: 3,
        why: 'The error names claim tickets, so comparing the limit with the open count is a read-only check that tests the cause. Adding cores, deleting logs or restarting do not match the evidence, and a restart changes state.'
      },
      {
        q: 'One event loop serves 2,000 sockets. One handler now waits 3 s on a database, and the other sockets get late replies. Which explanation fits?',
        options: [
          'Each socket has its own dedicated thread, so one slow handler cannot delay the other sockets in any way.',
          'The one worker is stuck inside the slow handler, so ready sockets queue behind it.',
          'The epoll board lost its interest list, so no socket can be served at all.',
          'The kernel gave the loop more CPU, which slows every reply.'
        ],
        answer: 1,
        why: 'In an event loop one worker runs every callback, so a blocked callback stalls every other ready socket. A thread per socket would isolate them, but this server runs one loop. A lost interest list or extra CPU would not explain late replies from one slow call.'
      },
      {
        q: 'Level triggered epoll reports a socket again while unread data remains. A developer switches to edge triggered mode and reads once per event. What is the likely result?',
        options: [
          'Data can sit unread, since edge triggered mode alerts once and the code must read until EAGAIN.',
          'Nothing changes, because the two modes differ only in the name they are given.',
          'The kernel closes the socket after the first read to protect the claim-ticket limit from overuse by this process.',
          'Requests are sent twice, once for each trigger mode the program has enabled.'
        ],
        answer: 0,
        why: 'Edge triggered mode alerts on a change, not while data remains, so a read that stops early leaves bytes behind until the next change. Closing the socket, duplicate sends or no change at all are not what the mode does.'
      }
    ]
  },
  {
    id: 'SY03',
    module: 'sys',
    track: 'sys',
    order: 3,
    title: 'Street addresses on paper, desks on demand',
    level: 'core',
    minutes: 8,
    hook: '01:30 pager: a worker shows 6 GB VSZ and someone wants to restart it as a leak. Its RSS is 900 MB. Is the big number really the problem?',
    analogy: {
      uses: ['virtualmem', 'pagefault', 'memory', 'swap', 'process'],
      story: 'Each business writes its own Street addresses on paper, far more addresses than it has desks. When a business uses an address with no real desk yet, City Hall gives it a Missing desk assignment and a desk from the Office desks. If the desks run out, papers move to the Storage unit across town, which works but is slow.',
      limits: 'Real memory is handled in fixed-size pages by hardware and the kernel, not by clerks with carts. The picture also hides that many faults are cheap and happen on purpose, because City Hall assigns desks lazily.'
    },
    bigIdea: 'A process virtual size is the addresses it may use, not the memory it holds right now. Its resident size is the part that has real desks at this moment.',
    diagram: {
      title: 'Addresses map to desks',
      alt: 'A Business uses an address on its Street addresses list. The Address map sends it to Office desks in RAM when a desk is assigned, or to the Storage unit across town when the desks are full.',
      spec: {
        w: 680,
        h: 230,
        nodes: [
          { id: 'proc', x: 20, y: 70, w: 150, h: 56, label: 'Business', sub: 'its own addresses', kind: 'actor' },
          { id: 'vm', x: 230, y: 70, w: 150, h: 56, label: 'Address map', sub: 'page table', kind: 'core' },
          { id: 'ram', x: 460, y: 20, w: 130, h: 56, label: 'Office desks', sub: 'RAM, resident', kind: 'store' },
          { id: 'swap', x: 460, y: 150, w: 130, h: 56, label: 'Storage unit', sub: 'swap, slow', kind: 'store' }
        ],
        edges: [
          { from: 'proc', to: 'vm', label: 'uses' },
          { from: 'vm', to: 'ram', label: 'mapped' },
          { from: 'vm', to: 'swap', label: 'paged out' }
        ]
      }
    },
    diagram2: {
      title: 'Desks full, fault storm',
      alt: 'A Business sends many requests through the Address map. The dashed path to Office desks is marked full, and the path to the Storage unit is slow, so every fault waits for storage.',
      spec: {
        w: 680,
        h: 230,
        nodes: [
          { id: 'proc', x: 20, y: 70, w: 150, h: 56, label: 'Business', sub: 'many new addresses', kind: 'actor' },
          { id: 'vm', x: 230, y: 70, w: 150, h: 56, label: 'Fault storm', sub: 'many major faults', kind: 'warn' },
          { id: 'ram', x: 460, y: 20, w: 130, h: 56, label: 'Desks full', sub: 'RAM exhausted', kind: 'warn' },
          { id: 'swap', x: 460, y: 150, w: 130, h: 56, label: 'Storage unit', sub: 'slow trips', kind: 'warn' }
        ],
        edges: [
          { from: 'proc', to: 'vm', label: 'uses' },
          { from: 'vm', to: 'ram', label: 'full', style: 'dashed' },
          { from: 'vm', to: 'swap', label: 'slow', style: 'dashed' }
        ]
      }
    },
    flow: [
      { t: 'Each business sees its own addresses', d: 'Every process gets a private range of virtual addresses. A large range costs little until it is actually used.' },
      { t: 'City Hall maps addresses to desks', d: 'The page table records which addresses have a real desk, a physical page, right now.' },
      { t: 'A first touch causes a fault', d: 'A business uses an address with no desk yet. City Hall assigns one. If the data is already in memory, no disk is read: that is a minor fault.' },
      { t: 'Overflow goes to the storage unit', d: 'If the desks are full, pages move to swap. Reading one back is a major fault, and the business waits for slow storage.' },
      { t: 'Shared papers are copied on write', d: 'After a fork, parent and child share pages until one of them writes. Then City Hall makes a private copy for the writer.' },
      { t: 'Read the counters twice', d: 'Fault totals only grow since boot. The rate is the later reading minus the earlier one, divided by the seconds between them.' }
    ],
    useCase: {
      title: 'Is the 6 GB number a leak?',
      scenario: 'At 01:30 a worker on a 4 vCPU host with 8 GB of RAM shows 6 GB of VSZ in ps. The team wants to restart it as a leak. Before deciding, you check resident memory, the fault counters and swap traffic with read-only commands, and you read each counter more than once.',
      walkthrough: [
        {
          say: 'Read the virtual and resident size of the worker. VSZ is addresses it may use; RSS is the desks it holds now. PID 1 is only an example, use the worker process id.',
          cmd: { c: 'ps -o pid,vsz,rss,min_flt,maj_flt -p 1', d: 'Prints virtual size, resident size and cumulative minor and major fault counts for one process.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: one row where VSZ is far larger than RSS.'
        },
        {
          say: 'Read the memory split of a process from its summary. Look at Rss, Pss and private memory, not at VSZ.',
          cmd: { c: 'cat /proc/self/smaps_rollup', d: 'Summary of this cat process memory map. Replace self with the worker process id to read its own map.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: lines such as Rss, Pss and Private_Dirty in kB.'
        },
        {
          say: 'Read the system fault counters now, then again ten seconds later. If pgmajfault goes from 2,210 to 2,240, that is 30 faults over 10 seconds, or 3 per second.',
          cmd: { c: "grep -E 'pgfault|pgmajfault' /proc/vmstat", d: 'System-wide cumulative fault counters since boot. Read twice and subtract to get a rate.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: two lines, pgfault and pgmajfault, each with a large number.'
        },
        {
          say: 'Check swap movement for five seconds. Non-zero si and so columns mean pages are moving to and from swap right now. Skip the first line, which averages since boot.',
          cmd: { c: 'vmstat 1 5', d: 'Five one-second samples of memory, swap, IO and CPU. si is swapped in, so is swapped out.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: si and so near 0 in the later samples.'
        },
        {
          say: 'Decide with correlation. High VSZ with flat major faults and no swap traffic usually means a large mapping, not a leak. A leak shows RSS or private memory growing over hours, which you confirm by sampling again later.'
        }
      ]
    },
    commands: [
      { c: 'ps -o pid,vsz,rss,min_flt,maj_flt -p 1', d: 'Virtual size, resident size and cumulative fault counts for one process. PID 1 is an example; use the real process id.', priv: 'none', effect: 'read-only' },
      { c: 'cat /proc/self/smaps_rollup', d: 'Summary of a process memory map. self means this cat process; use the worker id for the real check.', priv: 'none', effect: 'read-only' },
      { c: "grep -E 'pgfault|pgmajfault' /proc/vmstat", d: 'System-wide cumulative fault counters. Read twice and subtract to get a rate.', priv: 'none', effect: 'read-only' },
      { c: 'vmstat 1 5', d: 'Five samples of memory, swap, IO and CPU. si and so are swap in and swap out.', priv: 'none', effect: 'read-only' },
      { c: '/usr/bin/time -v true', d: 'Runs the harmless command true and reports its own minor and major faults and maximum resident size.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Calling a big VSZ a leak. Virtual size includes reserved and mapped space that uses no desks yet.',
      'Treating minor faults as a problem. Minor faults are normal at startup and cost little when no disk is read.',
      'Reading a fault counter once. The counters grow since boot, so only the difference over a window shows the current rate.'
    ],
    recap: [
      'Virtual size is the addresses a process may use; RSS is the desks it holds now.',
      'A minor fault assigns memory without a disk read; a major fault waits for storage.',
      'Read cumulative counters twice and subtract before naming a cause.'
    ],
    practice: [],
    sources: [
      { title: 'proc(5): per-process memory information', url: 'https://man7.org/linux/man-pages/man5/proc.5.html' },
      { title: 'Linux kernel memory management documentation', url: 'https://docs.kernel.org/mm/index.html' }
    ],
    tags: ['virtual-memory', 'page-fault', 'rss'],
    check: [
      {
        q: 'A worker shows 6 GB VSZ but 900 MB RSS, and vmstat shows si and so at 0 for five seconds. What is the most defensible reading?',
        options: [
          'The worker is leaking and must be restarted right now.',
          'Mostly reserved address space with no swap traffic, so a leak is not proven yet.',
          'The disk is about to fail because swap has 6 GB in use.',
          'The kernel has run out of addresses, so the worker must be moved to another host immediately without further checks.'
        ],
        answer: 1,
        why: 'VSZ counts addresses that may be used, and zero swap traffic gives no sign of thrashing. A leak needs RSS or private memory growing over time, which one reading cannot show. Restarting now or blaming the disk or the addresses runs ahead of the evidence.'
      },
      {
        q: 'Between two readings 10 seconds apart, pgmajfault rose from 2,210 to 2,240. What is the rate?',
        options: [
          '2,240 major faults per second, since that is the number shown now.',
          '30 major faults per second, the difference between the two readings.',
          '224 major faults per second, the second reading divided by 10.',
          '3 major faults per second, which is 30 divided by 10 seconds.'
        ],
        answer: 3,
        why: 'Counters only grow, so the rate is the difference over the interval: (2240 minus 2210) divided by 10 seconds is 3 per second. Reading the total as a rate, or dividing the later reading, ignores the earlier value.'
      },
      {
        q: 'A service shows 40,000 minor faults in its first minute, then the count grows slowly. Which action fits best?',
        options: [
          'Treat it as a memory leak and cap the process at 256 MB right away, before anyone measures the rate.',
          'Replace the disk, because a burst of minor faults points to disk errors.',
          'Accept it as normal first-touch behavior and watch whether major faults rise with latency.',
          'Turn off virtual memory on the host to prevent any further faults.'
        ],
        answer: 2,
        why: 'Minor faults happen when a process first touches its memory and need no disk read, so a burst at startup is common. Major faults rising with latency are the sign to investigate. Capping memory, replacing a disk or disabling virtual memory do not match the evidence.'
      }
    ]
  },
  {
    id: 'SY04',
    module: 'sys',
    track: 'sys',
    order: 4,
    title: 'Waiting for a free workstation',
    level: 'core',
    minutes: 7,
    hook: '14:05 pager: a 4 vCPU VM shows load average 11 and app p99 doubled from 180 ms to 370 ms. Disk looks calm. Is the host busy or is the app slow?',
    analogy: {
      uses: ['cpu', 'scheduler', 'runqueue', 'steal', 'contextswitch', 'loadavg'],
      story: 'Every ready worker needs a turn at one of the Workstations. The Shift manager decides who sits down next, and the workers who are ready but still standing form a Line at the workstations. Sometimes the Landlord borrowing workstations takes some of your desks for another city, so your workers wait even though nobody on your street is slow.',
      limits: 'Real CPUs switch between threads in microseconds, and the landlord is the hypervisor, not a person. The picture also hides that the load average counts workers waiting on the warehouse, not only those waiting for a workstation.'
    },
    bigIdea: 'Work can wait in three places: the run queue for a CPU, the time spent swapping workers, and CPU time stolen by the hypervisor. Different commands show each one.',
    diagram: {
      title: 'Ready workers wait for a workstation',
      alt: 'Ready workers wait in a run queue, the Shift manager picks one, and it runs on the Workstations. The Landlord below borrows some of the Workstations, which is the steal.',
      spec: {
        w: 640,
        h: 260,
        nodes: [
          { id: 'wait', x: 20, y: 70, w: 150, h: 56, label: 'Ready workers', sub: 'run queue', kind: 'actor' },
          { id: 'sched', x: 230, y: 70, w: 150, h: 56, label: 'Shift manager', sub: 'scheduler', kind: 'core' },
          { id: 'cpus', x: 440, y: 70, w: 150, h: 56, label: 'Workstations', sub: '4 vCPU', kind: 'tool' },
          { id: 'steal', x: 440, y: 170, w: 150, h: 56, label: 'Landlord', sub: 'steals CPU time', kind: 'net' }
        ],
        edges: [
          { from: 'wait', to: 'sched', label: 'queue' },
          { from: 'sched', to: 'cpus', label: 'picks' },
          { from: 'steal', to: 'cpus', label: 'lends' }
        ]
      }
    },
    diagram2: {
      title: 'Workers wait, desks are taken',
      alt: 'Ready workers queue up and the dashed path to the Shift manager is blocked. The dashed path from the Shift manager to the Workstations is blocked because all of them are busy, and the Landlord keeps borrowing them.',
      spec: {
        w: 640,
        h: 260,
        nodes: [
          { id: 'wait', x: 20, y: 70, w: 150, h: 56, label: 'Ready workers', sub: 'run queue 11', kind: 'warn' },
          { id: 'sched', x: 230, y: 70, w: 150, h: 56, label: 'Shift manager', sub: 'scheduler', kind: 'core' },
          { id: 'cpus', x: 440, y: 70, w: 150, h: 56, label: 'Workstations', sub: 'all busy', kind: 'warn' },
          { id: 'steal', x: 440, y: 170, w: 150, h: 56, label: 'Landlord', sub: 'steals CPU time', kind: 'net' }
        ],
        edges: [
          { from: 'wait', to: 'sched', label: 'queue', style: 'dashed' },
          { from: 'sched', to: 'cpus', label: 'picks', style: 'dashed' },
          { from: 'steal', to: 'cpus', label: 'lends' }
        ]
      }
    },
    flow: [
      { t: 'Workers want a workstation', d: 'Each runnable thread wants a CPU. The kernel keeps the ready ones in a run queue, the line at the workstations.' },
      { t: 'The shift manager picks', d: 'The scheduler gives a free CPU to one worker for a short slice of time, then may hand it to another worker.' },
      { t: 'Swaps cost time', d: 'Each swap, a context switch, costs a little CPU. A voluntary switch happens when a worker waits, for example on IO. An involuntary one happens when its slice ends.' },
      { t: 'The landlord can borrow desks', d: 'On a virtual machine the hypervisor may run another guest on the same physical CPU. That lost time shows up as steal in your guest.' },
      { t: 'Read the queue and steal together', d: 'A long run queue with high steal points at a busy host. A long run queue with no steal points more at your own CPU demand.' },
      { t: 'Load average is not the run queue', d: 'On Linux the load average also counts workers stuck in uninterruptible disk waits, so a high number can come from storage.' }
    ],
    useCase: {
      title: 'A VM with 4 vCPUs and a run queue of 11',
      scenario: 'At 14:05 a web VM with 4 vCPUs shows load average 11, and app p99 doubled from 180 ms to 370 ms. Disk utilisation looks calm. You want to know whether workers are queued for CPU, swapping too often, or losing CPU time to the hypervisor. You check with read-only commands, then compare the readings.',
      walkthrough: [
        {
          say: 'Run vmstat for five seconds. The r column is the run queue: workers ready for a CPU. Compare it with the 4 vCPUs, and skip the first line.',
          cmd: { c: 'vmstat 1 5', d: 'Five samples. r is the run queue, cs is context switches per second, st is steal.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: r near 11 and a cs column in the tens of thousands.'
        },
        {
          say: 'Read per-CPU steal. %steal is CPU time the hypervisor took from this VM while it wanted to run.',
          cmd: { c: 'mpstat -P ALL 1 3', d: 'Per-CPU usage each second for three seconds. Look at %steal, %usr, %sys and %idle.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: %steal near 18 on most CPUs.'
        },
        {
          say: 'Check switches per process. Voluntary switches mean the worker waited for something, such as IO. Involuntary switches mean it was pushed off a CPU when its slice ended.',
          cmd: { c: 'pidstat -w 1 3', d: 'Context switches per process: cswch/s is voluntary, nvcswch/s is involuntary.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: a few processes with high nvcswch/s.'
        },
        {
          say: 'Read the load average next to the run queue. A load of 11 on 4 vCPUs can be queued CPU work or workers stuck in disk waits.',
          cmd: { c: 'uptime', d: 'Load averages over 1, 5 and 15 minutes. Linux counts runnable and uninterruptible-wait workers.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: load average: 11.02, 9.80, 6.10.'
        },
        {
          say: 'Decide with two signals. A run queue well above 4 together with steal near 18 percent suggests the host is busy with other guests. Raise it with the platform team, and check your own CPU demand before adding vCPUs.'
        }
      ]
    },
    commands: [
      { c: 'vmstat 1 5', d: 'Five samples. r is the run queue, cs is context switches, st is steal. Skip the first line.', priv: 'none', effect: 'read-only' },
      { c: 'mpstat -P ALL 1 3', d: 'Per-CPU usage for three seconds. Watch %steal next to %idle.', priv: 'none', effect: 'read-only' },
      { c: 'pidstat -w 1 3', d: 'Context switches per process over three seconds. cswch/s voluntary, nvcswch/s involuntary.', priv: 'none', effect: 'read-only' },
      { c: 'uptime', d: 'Load averages over 1, 5 and 15 minutes.', priv: 'none', effect: 'read-only' },
      { c: 'cat /proc/pressure/cpu', d: 'CPU pressure stall information if the kernel provides it: share of time work waited for CPU.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Reading the load average as the run queue. On Linux it also counts workers stuck in disk waits, so a high number can come from storage.',
      'Treating steal as your own CPU use. It is time the hypervisor took away, so your code cannot give that time back.',
      'Adding vCPUs before reading steal. On a busy host, extra vCPUs may not add the CPU time you expect.'
    ],
    recap: [
      'The run queue counts ready workers waiting for a workstation.',
      'Context switches cost a little each; voluntary ones mean waiting, involuntary ones mean being pushed off.',
      'Steal is CPU taken by the hypervisor; read it next to the run queue, not alone.'
    ],
    practice: [],
    sources: [
      { title: 'vmstat(8): report virtual memory and CPU statistics', url: 'https://man7.org/linux/man-pages/man8/vmstat.8.html' },
      { title: 'Pressure Stall Information (PSI) kernel documentation', url: 'https://docs.kernel.org/accounting/psi.html' }
    ],
    tags: ['scheduler', 'run-queue', 'steal'],
    check: [
      {
        q: 'A 4 vCPU VM shows r = 11 in vmstat, %steal near 18 in mpstat, and a calm disk. What is the best next step?',
        options: [
          'Compare the run queue with the steal figure, and ask the platform team whether the host is busy with other guests.',
          'Double the vCPU count right now, without reading any more numbers.',
          'Restart the application, since a restart clears the run queue.',
          'Ignore vmstat for now, since the load average is a Linux display quirk that only confuses newcomers on shared hosts.'
        ],
        answer: 0,
        why: 'The run queue and steal read together point to a busy, oversold host, and the platform team can confirm it. Doubling vCPUs without evidence, restarting, and dismissing vmstat all skip the evidence and do not explain why workers wait.'
      },
      {
        q: 'pidstat shows one web process with very high nvcswch/s while most others are low. What does that suggest?',
        options: [
          'The whole host is out of memory, so the kernel keeps moving tasks in and out of swap for every single request.',
          'The process is idle and should be stopped, since switches only happen while a process sleeps.',
          'The process is often pushed off a CPU when its time slice ends, so it competes hard for workstations.',
          'The disk controller has failed, and each request triggers a switch.'
        ],
        answer: 2,
        why: 'Involuntary switches count a worker removed from a CPU while it could still run, which fits CPU competition. Memory exhaustion, an idle process or a failed controller do not produce that signal by themselves and need their own evidence.'
      },
      {
        q: 'You want to tell whether the run queue comes from your own CPU demand or from a noisy host. Which readings together help most?',
        options: [
          'Disk utilization and the number of open files.',
          'The kernel version and the hostname of the VM.',
          'The load average from uptime, read once.',
          'The run queue from vmstat together with %steal from mpstat, read over the same interval.'
        ],
        answer: 3,
        why: 'The run queue measures waiting workers and steal measures CPU taken by the hypervisor. Read over the same window, they separate your own demand from a noisy host. One number read once, or unrelated counters, cannot separate the two causes.'
      }
    ]
  },
  {
    id: 'SY05',
    module: 'sys',
    track: 'sys',
    order: 5,
    title: 'Papers waiting to be filed',
    level: 'core',
    minutes: 8,
    hook: '03:20 pager: a write-heavy service has p99 write spikes of 1.8 s about every 30 seconds, but average latency looks fine. Who is writing, and when?',
    analogy: {
      uses: ['writeback', 'journal', 'fsync', 'pagecache', 'disk'],
      story: 'The business drops its papers in the Front-desk drawer first, which is fast. City Hall moves them to the Warehouse later, in batches, when the drawer is full enough or a timer runs out. Some papers must reach the Warehouse before the business moves on, which is a Registered delivery to the warehouse. The Intent diary keeps City Hall consistent if the power fails.',
      limits: 'Real writeback is done by kernel threads, and storage devices cache writes themselves. A power cut is not a fire in a building. The picture also hides that a journal records metadata, not every data block by default.'
    },
    bigIdea: 'Most writes finish in memory and reach disk later in batches. fsync is the call that waits for the disk, so a batch flush shows up as latency for whoever calls fsync at that moment.',
    diagram: {
      title: 'Writes land in memory first',
      alt: 'Left to right: a Service writes into the Front-desk drawer, which is the page cache. Writeback flushes batches on a timer to the Warehouse disk.',
      spec: {
        w: 760,
        h: 160,
        nodes: [
          { id: 'app', x: 20, y: 52, w: 120, h: 56, label: 'Service', sub: 'write() call', kind: 'actor' },
          { id: 'cache', x: 200, y: 52, w: 150, h: 56, label: 'Front-desk drawer', sub: 'dirty pages', kind: 'store' },
          { id: 'flush', x: 410, y: 52, w: 130, h: 56, label: 'Writeback', sub: 'batches', kind: 'core' },
          { id: 'disk', x: 600, y: 52, w: 130, h: 56, label: 'Warehouse', sub: 'disk', kind: 'store' }
        ],
        edges: [
          { from: 'app', to: 'cache', label: 'write' },
          { from: 'cache', to: 'flush', label: 'timer' },
          { from: 'flush', to: 'disk', label: 'flush' }
        ]
      }
    },
    diagram2: {
      title: 'Writeback bursts into a slow disk',
      alt: 'Left to right: a Database calls fsync and waits on a Front-desk drawer marked as full. The Writeback burst goes to a slow Warehouse, and the dashed path to the disk marks the stall.',
      spec: {
        w: 760,
        h: 160,
        nodes: [
          { id: 'app', x: 20, y: 52, w: 120, h: 56, label: 'Database', sub: 'calls fsync', kind: 'actor' },
          { id: 'cache', x: 200, y: 52, w: 150, h: 56, label: 'Drawer full', sub: 'dirty pages high', kind: 'warn' },
          { id: 'flush', x: 410, y: 52, w: 130, h: 56, label: 'Writeback burst', sub: 'all at once', kind: 'warn' },
          { id: 'disk', x: 600, y: 52, w: 130, h: 56, label: 'Warehouse', sub: 'slow flush', kind: 'warn' }
        ],
        edges: [
          { from: 'app', to: 'cache', label: 'waits', style: 'dashed' },
          { from: 'cache', to: 'flush', label: 'timer' },
          { from: 'flush', to: 'disk', label: 'slow', style: 'dashed' }
        ]
      }
    },
    flow: [
      { t: 'A write lands in the drawer', d: 'A write call copies data into the page cache, the front-desk drawer. It returns quickly, before the Warehouse has the papers.' },
      { t: 'Writeback files papers later', d: 'Kernel threads flush dirty pages in batches when enough is waiting or a timer expires. The thresholds are vm.dirty_background_ratio and vm.dirty_ratio.' },
      { t: 'The journal keeps metadata in order', d: 'The Intent diary records metadata changes before shelves move, so a crash can be repaired. On ext4 the default data mode is ordered, and file data is not copied into the journal itself.' },
      { t: 'fsync waits for the Warehouse', d: 'A database calls fsync so its writes are confirmed. The call returns only after the storage layer reports the data as safely written.' },
      { t: 'Batch flushes can stall callers', d: 'If a large writeback runs while fsync is waiting, the caller also waits behind that flush. Latency spikes then repeat with the flush period.' },
      { t: 'Measure, do not guess', d: 'Read Dirty and Writeback in meminfo more than once, and time fsync calls on the real service before changing any setting.' }
    ],
    useCase: {
      title: 'Spikes every 30 seconds',
      scenario: 'A write-heavy service on a 4 vCPU host with an ext4 volume shows p99 write latency of 1.8 s about every 30 seconds, while average latency looks fine. The team suspects a flush stall in the database. You check dirty memory, writeback thresholds, mount options and disk latency with read-only commands before touching any setting.',
      walkthrough: [
        {
          say: 'Read the dirty and writeback amounts in memory. Dirty is data waiting to be filed; Writeback is data being filed now. These are levels, not counters, so read them more than once.',
          cmd: { c: "grep -E 'Dirty|Writeback' /proc/meminfo", d: 'Current dirty and writeback memory in kB. Read twice, a few seconds apart, to see the pattern.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: Dirty near 412000 kB in one reading and near 60 kB in the next after a flush.'
        },
        {
          say: 'Read the writeback thresholds. The background percentage starts flushing quietly; the other percentage makes writing processes wait.',
          cmd: { c: 'sysctl vm.dirty_ratio vm.dirty_background_ratio', d: 'Current writeback thresholds as percentages of memory. Without a -w flag this only reads.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: vm.dirty_ratio = 20 and vm.dirty_background_ratio = 10.'
        },
        {
          say: 'Check the mount options of the data filesystem. On ext4 data=ordered is the default, and other options change the cost of commits. Do not change options on a live database host without a plan.',
          cmd: { c: 'findmnt -o TARGET,FSTYPE,OPTIONS /', d: 'Filesystem type and mount options of the root filesystem. Replace / with the data mount point.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: a row with FSTYPE ext4 and its options.'
        },
        {
          say: 'Watch the disk during a spike. await rises with the flush; utilization alone can mislead on devices that handle many requests at once. The -y flag skips the first since-boot report.',
          cmd: { c: 'iostat -x -y 1 3', d: 'Extended per-device statistics for three one-second samples. Look at await and %util for the data device.', priv: 'none', effect: 'read-only' },
          expect: 'Illustrative: await in the hundreds or thousands of ms in the spike sample.'
        },
        {
          say: 'Correlate before naming a cause. A spike that lines up with Writeback rising and await rising is evidence for a flush stall. It is not proof yet; confirm it on a test copy of the service before you change settings.'
        }
      ]
    },
    commands: [
      { c: "grep -E 'Dirty|Writeback' /proc/meminfo", d: 'Current dirty and writeback memory in kB. These are levels, so read twice.', priv: 'none', effect: 'read-only' },
      { c: 'sysctl vm.dirty_ratio vm.dirty_background_ratio', d: 'Writeback thresholds as percentages of memory. Read-only without -w.', priv: 'none', effect: 'read-only' },
      { c: 'findmnt -o TARGET,FSTYPE,OPTIONS /', d: 'Filesystem type and mount options. Replace / with the data mount point.', priv: 'none', effect: 'read-only' },
      { c: 'iostat -x -y 1 3', d: 'Per-device await and utilization for three samples. -y skips the since-boot report.', priv: 'none', effect: 'read-only' }
    ],
    pitfalls: [
      'Blaming the disk for every spike. Writeback can stall writers while the disk is fine for other work, so check Dirty and Writeback first.',
      'Turning off fsync to make the numbers look better. That trades durability for speed, and a crash can lose data the database promised to keep.',
      'Tuning the dirty ratios on a live host without a test. Lower thresholds flush smaller batches more often; higher ones can make rarer, bigger stalls.'
    ],
    recap: [
      'Writes land in the page cache first; writeback files them later in batches.',
      'The journal keeps metadata consistent; fsync waits until data is safely written.',
      'Spikes that repeat on a timer point at writeback; read Dirty and Writeback twice to see it.'
    ],
    practice: [],
    sources: [
      { title: 'fsync(2): synchronize a file with storage', url: 'https://man7.org/linux/man-pages/man2/fsync.2.html' },
      { title: 'Linux sysctl documentation for vm (dirty ratios)', url: 'https://docs.kernel.org/admin-guide/sysctl/vm.html' }
    ],
    tags: ['writeback', 'fsync', 'journal'],
    check: [
      {
        q: 'Every 30 seconds p99 write latency jumps to 1.8 s while Dirty drops sharply and Writeback rises. What is the best reading?',
        options: [
          'The network card is failing, so writes are dropped and the application retries them after a timeout every time.',
          'The database has a memory leak that grows once a minute, and that growth triggers the stall.',
          'Periodic writeback flushes are a likely cause, which needs a second signal such as disk await during the spike to confirm.',
          'The kernel has disabled fsync for this host, so each commit waits until the next scheduled reboot.'
        ],
        answer: 2,
        why: 'Dirty falling while Writeback rises at a regular interval fits a flush cycle, but that is a hypothesis until disk await in the same window confirms it. A network fault, a leak that grows each minute or disabled fsync do not match this pattern.'
      },
      {
        q: 'vm.dirty_ratio is 20 and vm.dirty_background_ratio is 10. Which reading is correct?',
        options: [
          'Writing processes are blocked as soon as 10 percent of memory is dirty.',
          'Background writeback starts near 10 percent dirty, and writing processes may be blocked near 20 percent.',
          'Both thresholds apply to free disk space, not to memory.',
          'The values are counters that the kernel increases by one every second, so they grow continuously over the day.'
        ],
        answer: 1,
        why: 'Background writeback starts quietly near the lower percentage, while the higher one is where writing processes start to wait. Both are percentages of memory rather than disk space, and they are settings, not counters.'
      },
      {
        q: 'The team wants to make the spikes disappear by turning fsync off in the database. What is the best response?',
        options: [
          'Refuse that change: fsync protects committed data after a crash, so find the stall with measurements first.',
          'Lower vm.dirty_ratio to zero, which removes all writeback from the system.',
          'Accept it for a week and watch the latency dashboards, then decide whether committed data loss matters for this service.',
          'Move the database to a RAM disk and skip the Warehouse altogether, since RAM is faster than any disk.'
        ],
        answer: 0,
        why: 'fsync is the call that makes committed writes survive a crash, so turning it off trades away durability and hides the stall instead of fixing it. Setting dirty_ratio to zero or moving data to RAM are also wrong fixes, and measurement comes first.'
      }
    ]
  }
]);
