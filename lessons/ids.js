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
    ['EB07', 'ebpf', 'ebpf', 'ebpf']
  ];
  var TRACK_ORDER = ['start', 'linux', 'storage', 'net', 'k8s', 'mesh', 'sre', 'agentic', 'wild', 'ebpf'];
  var ids = ROWS.map(function (r) {
    return { id: r[0], module: r[1], track: r[2], order: parseInt(r[0].slice(2), 10), file: r[3] };
  });
  var api = { ids: ids, TRACK_ORDER: TRACK_ORDER, COMMAND_REQUIRED_TRACKS: ['linux', 'storage', 'net', 'k8s', 'mesh', 'ebpf'] };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  (typeof window !== 'undefined' ? window : globalThis).LESSON_IDS = api;
})();
