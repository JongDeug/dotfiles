// 구조도 화면(main.js)에 줄 자료를 JSON 으로 찍는다. 회사 자료라 이 저장소에 담지 않고, 부를 때마다 읽는다.
// 정본은 비공개 저장소 herdr-map 이다. 고칠 때는 거기 lib/groups.ts 를 고치고 npm run draw 로 다시 그린다. 여기는 그려 둔 자리(map/*.json 의 model · drawn)만 쓴다.
//   node atlas.mjs [test]
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import assert from "node:assert";

const MAP = `${homedir()}/Documents/m1ucs/herdr-map`;

// "M1,2 L3,4 Q5,6 7,8" 을 [["M",1,2],["L",3,4],["Q",5,6,7,8]] 로.
const steps = (d) => [...d.matchAll(/([MLQC])([^MLQC]*)/g)].map(([, c, n]) => [c, ...n.trim().split(/[\s,]+/).map(Number)]);
// 찾기가 훑는 글. 화면에 보이는 말과, 카드에 접힌 컬럼 이름까지.
const words = (...list) => list.filter(Boolean).join("\n").toLowerCase();

// 온프렘 · AWS: 상자를 물건으로 바꿔 구역마다 판에 늘어놓은 모형. 자리는 model 에, 글과 선의 종류는 drawn 에 같은 차례로 들어 있다.
function infra(id, name, { graph, drawn, model }) {
  const key = (x) => `${id}:${x}`;
  return { id, name, board: true, w: model.width, h: model.height, sections: model.sections.map((s) => ({ name: s.name || graph.gates.join(", "), ...s.box })), // 이름 없는 구역은 입구다
    nodes: drawn.nodes.map(({ id, layer, section, lines, sub }, i) => ({ key: key(id), layer, lines, sub, find: words(...lines, sub, section), ...model.nodes[i] })),
    edges: drawn.edges.map((e, i) => ({ from: key(e.from), to: key(e.to), kind: e.kind, flow: e.flow, dash: e.label.includes("추정"), label: e.label, path: steps(model.edges[i].d), arc: steps(model.edges[i].arc) })) };
}
function erd(id, name, m) {
  const key = (x) => `${id}:${x}`, cols = new Map(m.tables.map((t) => [t.id, t.columns.map((c) => c.name)]));
  return { id, name, w: m.drawn.width, h: m.drawn.height, sections: m.drawn.frames.map((f) => ({ name: f.name, ...f.box })),
    nodes: m.drawn.cards.map(({ id, name, sub, rows, more, x, y, w, h }) => ({ key: key(id), lines: [name], sub, rows, more, find: words(name, sub, ...cols.get(id)), hidden: cols.get(id).filter((c) => !rows.some((r) => r.name === c)), x, y, w, h })),
    edges: m.drawn.lines.map((l) => ({ from: key(l.parent), to: key(l.child), kind: "rel", dash: l.named, one: l.one, path: steps(l.d) })) };
}

if (process.argv[2] === "test") {
  assert.deepEqual(steps("M1,2 L3,4.5 Q5,6 7,8"), [["M", 1, 2], ["L", 3, 4.5], ["Q", 5, 6, 7, 8]]);
  assert.deepEqual(steps("M1,2 C3,4 5,6 7,8"), [["M", 1, 2], ["C", 3, 4, 5, 6, 7, 8]]);
  assert.equal(words("API.example", "", null, "라우트 5"), "api.example\n라우트 5");
  console.log("ok");
} else {
  const [onprem, prod, db] = ["onprem", "prod", "db"].map((f) => JSON.parse(readFileSync(`${MAP}/map/${f}.json`, "utf8")));
  const glass = [`${homedir()}/.local/bin/herdr-glass`, `${MAP}/things/scene.html`]; // 3D 창과 거기 띄울 쪽. 둘 다 있을 때만
  console.log(JSON.stringify({ glass: glass.every(existsSync) ? glass : null, maps: [infra("onprem", "온프렘", onprem), infra("prod", "AWS", prod), erd("db", "DB", db)] }));
}
