# Lesson diagram templates

For lesson authors. Diagrams come from assets/diagram.js (validateSpec and render).
Copy a spec below, change the labels and coordinates, then keep it inside the rules.
Lead validates diagrams with: node tests/lessons-validate.js
Preview any change with: node tests/lessons-preview.js --out /tmp/lessons-preview.html

## Sizing rules (validator limits)

- Canvas: w 320..960, h 160..640, integers only.
- Node label: 1..24 chars. Width needs w >= len*7.6 + 12.
- Node sub: at most 34 chars. Width needs w >= len*6.4 + 12.
- Node height: h >= 46 with sub, h >= 30 without. Recommended: 56 with sub, 40 without.
- Node gap: any two nodes are at least 8px apart (edge to edge).
- Edge label: at most 18 chars. Drawn rect is w = len*6.4 + 10, h = 16, centred on the edge.
- Horizontal edge: gap between node borders >= label rect width + 8.
- Vertical edge: gap between node borders >= 28.
- Diagonal edge: satisfy both rules for the gap it crosses.
- Margin: every node, edge and label stays inside a 4px margin (x 4..W-4, y 4..H-4).
- Nodes: 2..14 in the validator. Authoring target: 4..8.
- No self edges, no duplicate edge in the same direction, no edge through a third node.
- Groups: label at most 30 chars; must fully contain at least one node; no partial overlap.
- Edge style: solid (default) or dashed. Reciprocal pairs (A to B and B to A) are allowed; both labels are offset outward.

## Kinds: when to use each

- actor: who asks (client, user, caller).
- core: a decision or the thing making choices (scheduler, kernel, router).
- store: data at rest (disk, cache, database).
- net: a network hop (balancer, proxy, switch).
- warn: a failure or a limit (OOM, dropped packet, full queue).
- tool: a mechanism or a command (syscall, kubectl, a probe).
- good: a healthy outcome (success, ready state).

## Layout

- Read left to right, or top to bottom, to match the lesson flow.
- Keep 4..8 nodes. One idea per diagram; split a second idea into another diagram.
- Use the same labels as the lesson text. Do not add company-specific claims to a diagram.

## Reusable specs

Each block is one spec object, copied exactly from the preview samples. Use it as the diagram spec.

### linear 4-node

Title: Linear flow

```json
{"w":760,"h":200,"nodes":[{"id":"a","x":20,"y":70,"w":120,"h":60,"label":"Client","kind":"actor"},{"id":"b","x":220,"y":70,"w":120,"h":60,"label":"Kernel","kind":"core"},{"id":"c","x":420,"y":70,"w":120,"h":60,"label":"Server","kind":"store"},{"id":"d","x":620,"y":70,"w":120,"h":60,"label":"Disk","kind":"net"}],"edges":[{"from":"a","to":"b","label":"read"},{"from":"b","to":"c","label":"send"},{"from":"c","to":"d","label":"write"}]}
```

### branch 1->2

Title: Branch

```json
{"w":640,"h":240,"nodes":[{"id":"r","x":260,"y":30,"w":120,"h":60,"label":"Root","kind":"core"},{"id":"l","x":60,"y":160,"w":120,"h":60,"label":"Left","kind":"core"},{"id":"m","x":460,"y":160,"w":120,"h":60,"label":"Right","kind":"core"}],"edges":[{"from":"r","to":"l"},{"from":"r","to":"m"}]}
```

### cycle of 3

Title: Cycle

```json
{"w":640,"h":240,"nodes":[{"id":"a","x":260,"y":20,"w":120,"h":60,"label":"Start","kind":"core"},{"id":"b","x":480,"y":150,"w":120,"h":60,"label":"Next","kind":"core"},{"id":"c","x":40,"y":150,"w":120,"h":60,"label":"Last","kind":"core"}],"edges":[{"from":"a","to":"b"},{"from":"b","to":"c"},{"from":"c","to":"a"}]}
```

### grouped

Title: Grouped nodes

```json
{"w":560,"h":240,"nodes":[{"id":"a","x":40,"y":70,"w":120,"h":60,"label":"Api","kind":"core"},{"id":"b","x":190,"y":70,"w":120,"h":60,"label":"Cache","kind":"core"},{"id":"c","x":420,"y":70,"w":120,"h":60,"label":"Db","kind":"core"}],"edges":[{"from":"a","to":"b"},{"from":"b","to":"c"}],"groups":[{"label":"Zone","x":20,"y":40,"w":320,"h":140}]}
```

### horizontal reciprocal pair

Title: Reciprocal pair with both labels

```json
{"w":480,"h":200,"nodes":[{"id":"a","x":20,"y":70,"w":120,"h":60,"label":"Client","kind":"core"},{"id":"b","x":260,"y":70,"w":120,"h":60,"label":"Server","kind":"core"}],"edges":[{"from":"a","to":"b","label":"syn"},{"from":"b","to":"a","label":"ack"}]}
```

### max-length labels 24/34/18

Title: Long labels

```json
{"w":680,"h":160,"nodes":[{"id":"a","x":20,"y":50,"w":240,"h":60,"label":"Node Exporter Scrape Job","kind":"core","sub":"Kubelet Pod Lifecycle Event Ledger"},{"id":"b","x":420,"y":50,"w":240,"h":60,"label":"Container Runtimes","kind":"core","sub":"Kubelet Pod Lifecycle Event Ledger"}],"edges":[{"from":"a","to":"b","label":"pod sandbox create"}]}
```

### boundary-hugging nodes

Title: Nodes at the 4px margin

```json
{"w":320,"h":160,"nodes":[{"id":"e","x":4,"y":4,"w":120,"h":60,"label":"Edge","kind":"core"},{"id":"p","x":196,"y":4,"w":120,"h":60,"label":"Peer","kind":"core"},{"id":"o","x":196,"y":96,"w":120,"h":60,"label":"Origin","kind":"core"}],"edges":[{"from":"e","to":"p"},{"from":"p","to":"o"}]}
```

### vertical flow 4-node

Title: Vertical flow

```json
{"w":320,"h":400,"nodes":[{"id":"a","x":80,"y":20,"w":160,"h":60,"label":"Client","kind":"actor"},{"id":"b","x":80,"y":120,"w":160,"h":60,"label":"Balancer","kind":"net"},{"id":"c","x":80,"y":220,"w":160,"h":60,"label":"App Server","kind":"core"},{"id":"d","x":80,"y":320,"w":160,"h":60,"label":"Database","kind":"store"}],"edges":[{"from":"a","to":"b","label":"HTTP"},{"from":"b","to":"c","label":"proxy"},{"from":"c","to":"d","label":"query"}]}
```

### 2x3 grid

Title: Two rows of three

```json
{"w":640,"h":260,"nodes":[{"id":"a","x":20,"y":40,"w":160,"h":60,"label":"Ingress","kind":"core"},{"id":"b","x":240,"y":40,"w":160,"h":60,"label":"Gateway","kind":"core"},{"id":"c","x":460,"y":40,"w":160,"h":60,"label":"Service","kind":"core"},{"id":"d","x":20,"y":160,"w":160,"h":60,"label":"Cache","kind":"store"},{"id":"e","x":240,"y":160,"w":160,"h":60,"label":"Worker","kind":"core"},{"id":"f","x":460,"y":160,"w":160,"h":60,"label":"Queue","kind":"warn"}],"edges":[{"from":"a","to":"b","label":"read"},{"from":"b","to":"c","label":"send"},{"from":"d","to":"e","label":"read"},{"from":"e","to":"f","label":"send"}]}
```
