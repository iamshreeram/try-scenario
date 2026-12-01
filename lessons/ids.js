/* Frozen lesson id map. Lead-owned. Do not edit from author tasks. ASCII only. */
(function () {
  var ROWS = [
    ['ST01', 'core', 'start', 'start-linux-storage'],
    ['LX01', 'core', 'linux', 'start-linux-storage'], ['LX02', 'core', 'linux', 'start-linux-storage'],
    ['LX03', 'core', 'linux', 'start-linux-storage'], ['LX04', 'core', 'linux', 'start-linux-storage'],
    ['LX05', 'core', 'linux', 'start-linux-storage'],
    ['SG01', 'core', 'storage', 'start-linux-storage'], ['SG02', 'core', 'storage', 'start-linux-storage'],
    ['SG03', 'core', 'storage', 'start-linux-storage'],
    ['NW01', 'core', 'net', 'net-k8s'], ['NW02', 'core', 'net', 'net-k8s'],
    ['NW03', 'core', 'net', 'net-k8s'], ['NW04', 'core', 'net', 'net-k8s'],
    ['KB01', 'core', 'k8s', 'net-k8s'], ['KB02', 'core', 'k8s', 'net-k8s'], ['KB03', 'core', 'k8s', 'net-k8s'],
    ['KB04', 'core', 'k8s', 'net-k8s'], ['KB05', 'core', 'k8s', 'net-k8s'],
    ['IS01', 'core', 'mesh', 'mesh-sre-agentic'], ['IS02', 'core', 'mesh', 'mesh-sre-agentic'],
    ['IS03', 'core', 'mesh', 'mesh-sre-agentic'],
    ['SR01', 'core', 'sre', 'mesh-sre-agentic'], ['SR02', 'core', 'sre', 'mesh-sre-agentic'],
    ['SR03', 'core', 'sre', 'mesh-sre-agentic'],
    ['AG01', 'core', 'agentic', 'mesh-sre-agentic'], ['AG02', 'core', 'agentic', 'mesh-sre-agentic'],
    ['AG03', 'core', 'agentic', 'mesh-sre-agentic'],
    ['WD01', 'core', 'wild', 'wild'], ['WD02', 'core', 'wild', 'wild'], ['WD03', 'core', 'wild', 'wild'],
    ['WD04', 'core', 'wild', 'wild'],
    ['EB01', 'ebpf', 'ebpf', 'ebpf'], ['EB02', 'ebpf', 'ebpf', 'ebpf'], ['EB03', 'ebpf', 'ebpf', 'ebpf'],
    ['EB04', 'ebpf', 'ebpf', 'ebpf'], ['EB05', 'ebpf', 'ebpf', 'ebpf'], ['EB06', 'ebpf', 'ebpf', 'ebpf'],
    ['EB07', 'ebpf', 'ebpf', 'ebpf'],
    ['SY01', 'sys', 'sys', 'sys-a'], ['SY02', 'sys', 'sys', 'sys-a'], ['SY03', 'sys', 'sys', 'sys-a'],
    ['SY04', 'sys', 'sys', 'sys-a'], ['SY05', 'sys', 'sys', 'sys-a'],
    ['SY06', 'sys', 'sys', 'sys-b'], ['SY07', 'sys', 'sys', 'sys-b'], ['SY08', 'sys', 'sys', 'sys-b'],
    ['SY09', 'sys', 'sys', 'sys-b'],
    ['NX01', 'netx', 'netx', 'net-a'], ['NX02', 'netx', 'netx', 'net-a'], ['NX03', 'netx', 'netx', 'net-a'],
    ['NX04', 'netx', 'netx', 'net-a'],
    ['NX05', 'netx', 'netx', 'net-b'], ['NX06', 'netx', 'netx', 'net-b'], ['NX07', 'netx', 'netx', 'net-b'],
    ['NX08', 'netx', 'netx', 'net-b'],
    ['NX09', 'netx', 'netx', 'net-c'], ['NX10', 'netx', 'netx', 'net-c'], ['NX11', 'netx', 'netx', 'net-c'],
    ['NX12', 'netx', 'netx', 'net-c'],
    ['DS01', 'dist', 'dist', 'dist-a'], ['DS02', 'dist', 'dist', 'dist-a'], ['DS03', 'dist', 'dist', 'dist-a'],
    ['DS04', 'dist', 'dist', 'dist-a'],
    ['DS05', 'dist', 'dist', 'dist-b'], ['DS06', 'dist', 'dist', 'dist-b'], ['DS07', 'dist', 'dist', 'dist-b'],
    ['DS08', 'dist', 'dist', 'dist-b'],
    ['DS09', 'dist', 'dist', 'dist-c'], ['DS10', 'dist', 'dist', 'dist-c'], ['DS11', 'dist', 'dist', 'dist-c'],
    ['DS12', 'dist', 'dist', 'dist-c'],
    ['EB08', 'ebpf', 'ebpf', 'ebpf2'], ['EB09', 'ebpf', 'ebpf', 'ebpf2'], ['EB10', 'ebpf', 'ebpf', 'ebpf2']
  ];
  var TRACK_ORDER = ['start', 'linux', 'storage', 'net', 'k8s', 'mesh', 'sre', 'agentic', 'wild', 'sys', 'netx', 'dist', 'ebpf'];
  var MODULES = [
    { id: 'core', name: 'Foundations', desc: 'Linux, storage, networking basics, Kubernetes, Istio, SRE, agentic AI' },
    { id: 'ebpf', name: 'eBPF Lab', desc: 'Look inside the kernel safely with tracing tools' },
    { id: 'sys', name: 'Systems Deep Dive', desc: 'io_uring, epoll, memory, scheduler, filesystems, containers' },
    { id: 'netx', name: 'Network and TLS Deep Dive', desc: 'TCP internals, TLS, certificates, DNS, BGP, load balancing' },
    { id: 'dist', name: 'Distributed Systems', desc: 'Replication, consensus, caching, queues, retries, failover' }
  ];
  var NEW_TRACKS_DIST_MIN_COMMANDS = 2;
  var ids = ROWS.map(function (r) {
    return { id: r[0], module: r[1], track: r[2], order: parseInt(r[0].slice(2), 10), file: r[3] };
  });
  var api = {
    ids: ids,
    TRACK_ORDER: TRACK_ORDER,
    COMMAND_REQUIRED_TRACKS: ['linux', 'storage', 'net', 'k8s', 'mesh', 'ebpf', 'sys', 'netx'],
    MODULES: MODULES,
    NEW_TRACKS_DIST_MIN_COMMANDS: NEW_TRACKS_DIST_MIN_COMMANDS
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  (typeof window !== 'undefined' ? window : globalThis).LESSON_IDS = api;
})();
