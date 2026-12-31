// Architecture(구조도): ⌃- 로 화면 가득 열고 닫는다. 온프렘 · AWS · DB 그림을 탭 하나에 하나씩 그린다. 상자를 누르면 이어진 것만 밝게 남는다.
// 온프렘 · AWS 는 물건을 세운 3D 로 본다. 층 · 모형 · 궤도 세 가지로 늘어놓고, Space 가 차례로 바꾼다. DB 는 표 그림이다.
// 앱은 3D 를 못 그려서, 3D 로 세운 쪽(herdr-map 의 things/scene.html)을 herdr-glass 가 여기 위에 겹친다. 끌면 돈다. 밑에는 같은 모형을 미리 구운 그림이 있어(link.sh 가 things 로 잇는다) 뜨기 전이나 못 띄우는 컴퓨터에서는 그것이 보인다.
// 1 · 2 · 3 으로 탭을 바꾸고(지금 탭을 다시 누르면 처음 크기로), 끌거나 두 손가락으로 움직이고, 벌리거나 ⌘ 휠이나 + · - 로 키운다.
// / 로 찾는다. 세 탭을 함께 훑고, Enter 가 다음 상자로 데려가고(⇧ 는 거꾸로), Esc 가 찾기 전 자리로 돌린다.
// 화면을 다 덮으니, 알림을 누르거나 단축키로 다른 창을 부르면 스스로 닫혀 그 창을 보인다.
// 자료는 atlas.mjs 가 열 때마다 읽어 준다(화살표는 거는 쪽 → 받는 쪽. 메시지나 영상이 흐르는 선은 그것이 가는 쪽).
import { View, div, svg, image, PathBuilder } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { exec, run, focused, window, layout, props, theme, settings, shared, setShared, closeOverlay, nextCommand, appHome, checking } from "herdr";

const MONO = "Menlo"; // 터미널 글꼴은 www 를 한 글자로 붙인다
const HEAD = 44; // 위 띠 높이
const MIN = 0.08, MAX = 3, KEEP = 80, NEAR = 0.85, AIR = 1.25; // 배율의 끝, 그림을 잃어버리지 않게 늘 남기는 폭, 찾은 상자를 보여 주는 배율, 모형을 처음 볼 때 둘레에 두는 여유(herdr-map 의 things/scene.js AIR 와 같아야 한다)
// 바탕과 글자는 카오스 색(themes/chaos.json). 표 카드의 치수는 herdr-map 의 lib/erd.ts CARD 와 같아야 한다.
const C = { canvas: "#0b0b0c", paper: "#1c1c1f", raised: "#1c1c1f", wash: "#161618", ink: "#ffffff", muted: "#b6b6b2", faint: "#5e5e5b", rule: "#2b2b2c", blue: "#41a3ff", magenta: "#e07aae", plate: "#1b1c20", side: "#101113", pad: "#2a2c32" };
const LAYER = { FE: "#a493ff", BE: "#4cc29c", 데이터: "#e2a648", 인프라: "#8e98a6", 장비: "#c9c9c4" };
const THING = { unit: 20, base: 66, pad: 54.6, name: 18, baked: [28, 56, 112] }; // 모형의 치수와 이름 글자. herdr-map 의 lib/model.ts(UNIT · UP · PAD) · things/bake.js(VIEW · SIZES) 와 같아야 한다
const LOOKS = [["floors", "층"], ["city", "모형"], ["rings", "궤도"]]; // 3D 로 늘어놓는 모양
const CARD = { head: 30, row: 21, foot: 20, pad: 10, badge: 36 };

const mix = (a, b, p) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * p + parseInt(b.slice(i, i + 2), 16) * (1 - p)).toString(16).padStart(2, "0")).join("")}`;
const paint = (path, color) => globalThis.window.paint_path(path, color).absolute().top(0).left(0).size_full();
const zoom = () => settings().zoom; // 이벤트의 자리와 크기는 창 px 로 오니 나눠 쓴다

// 선 여러 개를 길 하나로 합친다. 수백 개를 따로 칠하면 움직일 때 버벅인다.
function stroke(edges, k, width, dash, way = "path") {
  let p = PathBuilder.stroke(width);
  if (dash) p = p.dash_array([5 * k, 4 * k]);
  for (const e of edges) for (const [c, ...n] of e[way]) {
    const v = n.map((x) => x * k);
    if (c === "M") p.move_to(...v); else if (c === "L") p.line_to(...v); else if (c === "Q") p.curve_to(v[2], v[3], v[0], v[1]); else p.cubic_bezier_to(v[4], v[5], v[0], v[1], v[2], v[3]);
  }
  return p.build();
}
// 길의 양 끝과 거기서 바깥을 보는 방향.
function ends(path) {
  const pts = path.flatMap((s) => { const n = s.slice(1), o = []; for (let i = 0; i < n.length; i += 2) o.push([n[i], n[i + 1]]); return o; });
  const end = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { x: b[0], y: b[1], ux: (b[0] - a[0]) / l, uy: (b[1] - a[1]) / l }; };
  return [end(pts[1], pts[0]), end(pts.at(-2), pts.at(-1))];
}
// 화살촉이 붙는 끝. flow 가 "in" 이면 거는 쪽이 받기만 하고, "both" 면 둘 다 보낸다.
const tips = (e, way) => { const [a, b] = ends(e[way]); return e.flow === "in" ? [a] : e.flow === "both" ? [a, b] : [b]; };
function arrows(edges, k, big = k, way = "path") {
  const p = PathBuilder.fill(), L = 7.7 * big, H = 3.4 * big;
  for (const { x, y, ux, uy } of edges.flatMap((e) => tips(e, way))) { p.move_to(x * k, y * k).line_to(x * k - ux * L - uy * H, y * k - uy * L + ux * H).line_to(x * k - ux * L + uy * H, y * k - uy * L - ux * H).close(); }
  return p.build();
}
// 휜 선(M · C)의 t 자리, 글자의 대강 폭.
const bend = ([[, ax, ay], [, bx, by, cx, cy, dx, dy]], t) => { const u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [ax * w[0] + bx * w[1] + cx * w[2] + dx * w[3], ay * w[0] + by * w[1] + cy * w[2] + dy * w[3]]; };
const wide = (s, px) => [...s].reduce((w, c) => w + (c >= "\u1100" ? 1 : 0.58), 0) * px;
// 표 관계의 끝: 하나인 쪽은 막대, 여럿인 쪽은 까마귀 발.
function feet(edges, k, width) {
  const p = PathBuilder.stroke(width), H = 5.5;
  const bar = ({ x, y, ux, uy }) => { const cx = x - ux * 7, cy = y - uy * 7; p.move_to((cx - uy * H) * k, (cy + ux * H) * k).line_to((cx + uy * H) * k, (cy - ux * H) * k); };
  const foot = ({ x, y, ux, uy }) => { for (const s of [1, -1]) p.move_to((x - ux * 14) * k, (y - uy * 14) * k).line_to((x - uy * H * s) * k, (y + ux * H * s) * k); };
  for (const e of edges) { const [a, b] = ends(e.path); bar(a); if (e.one) bar(b); else foot(b); }
  return p.build();
}

export default class Atlas extends View {
  init(_props, cx) {
    this.d = shared("map.drawn"); // 부를 때마다 통째로 복사돼 오니 한 번만 받아 든다. 다시 열 때 바로 뜨게 하려고 둔다.
    if (!this.d?.maps[0].nodes[0].title) this.d = null; // 예전 꼴로 남은 자료는 버리고 새로 읽는다
    this.tab = shared("map.tab") ?? "onprem";
    this.look = LOOKS.find(([id]) => id === shared("map.look"))?.[0] ?? "city";
    this.act = "open"; // 3D 창에 시킬 일
    this.words = []; // 찾는 낱말. 비면 안 찾는 중
    this.q = InputState.new({ placeholder: "찾기" });
    this.q.on("change", (_e, cx) => { this.search(); cx.notify(); });
    this.q.on("submit", (e, cx) => { this.next(e.shift ? -1 : 1); cx.notify(); });
    this.q.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.q.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
    this.handle = cx.focus_handle();
    this.handle.focus();
    Object.assign(this, { pane: focused()?.pane, covered: true }); // 밑의 창, 위에 무엇이 떠 있었나(명령창에서 열었을 수 있다)
    if (!checking()) setShared("map.open", true); // ⌃- 는 boss 가 받아, 열려 있으면 여기 leave 로 넘긴다
    if (!checking()) cx.spawn(async (cx) => { while (this.q) { const c = await nextCommand(); if (c === "leave") this.leave(); else if (c.startsWith("sel:")) { this.heard(c.slice(4)); cx.notify(); } } });
    if (!checking()) { cx.timer.every(150, () => { this.tell(); if (this.lost() && !this.covered) this.peek(); }); cx.timer.every(600, () => this.peek()); cx.timer.after(700, (cx) => { this.slow = true; cx.notify(); }); } // 위에 무엇이 떠도 알림이 안 와서 들여다본다
    if (!checking()) cx.spawn(async (cx) => {
      try {
        const r = await exec("node", [`${appHome()}/mods/map/atlas.mjs`], { timeout: 20000 });
        if (r.code) throw new Error(r.stderr.trim().split("\n").find((l) => /Error/.test(l)) ?? r.stderr);
        const was = this.map()?.w;
        this.d = JSON.parse(r.stdout);
        this.geo = null;
        if (!this.d.glass) this.look = "city"; // 층과 궤도는 3D 창에만 있다
        if (this.map()?.w !== was) this.at = null; // 그림이 달라졌으면 크기를 다시 맞춘다
        setShared("map.drawn", this.d);
        this.hits = null; // 새 자료로 다시 찾는다
        this.search();
      } catch (e) { this.error = String(e.message ?? e).slice(0, 300); }
      if (!this.at) this.fit();
      cx.notify();
    });
  }

  close() { this.gone = true; this.tell(); this.q?.release(); this.q = null; if (!checking()) setShared("map.open", false); }
  // window 는 닫혀도 앱이 커서를 터미널로 안 돌려준다. 닫자마자 돌려준다(늦추면 안 먹는다).
  async leave() {
    const pane = focused()?.pane, id = props().overlay;
    this.gone = true;
    await this.tell(); // 3D 를 먼저 치운다. 안 그러면 닫힌 화면 위에 잠깐 남는다
    closeOverlay(id);
    if (pane) run("pane.focus", { pane });
  }
  // 3D 창에 지금 볼 것을 알린다. 달라졌거나 시킬 일(act)이 있을 때만. 모형이 아니거나 위에 다른 창이 떠서 키보드를 가져갔으면 치운다.
  state() {
    if (this.gone || !this.map()?.board || this.lost()) return { hide: true };
    const z = zoom(), n = this.toasts;
    return { top: HEAD * z, scale: z, hole: n ? [16, 16, 340, n * 80 - 8].map((v) => v * z) : null, tab: this.tab, look: this.look, sel: this.sel ?? null, hits: this.hits && this.hits.filter((h) => h.tab === this.tab).map((h) => h.n.key) };
  }
  tell() {
    if (!this.d?.glass || checking()) return;
    const state = this.state(), said = JSON.stringify(state), act = this.act;
    if (said === this.said && (!act || state.hide)) return;
    if (!state.hide) this.act = null; // 시킬 일은 창이 보일 때까지 들고 있는다
    this.said = said;
    return (this.line = (this.line ?? Promise.resolve()).then(() => exec(this.d.glass[0], [this.d.glass[1], JSON.stringify({ ...state, act })])).catch(() => {})); // 앞의 말이 닿은 뒤에 다음 말을 한다
  }
  // 키보드가 여기를 떠났나. 다른 앱으로 넘어갈 때도 찾기 칸은 blur 를 받는데, 그건 떠난 게 아니다
  lost() { return !this.typing && !this.handle.is_focused() && (this.covered || !!window()?.active); }
  async peek() { // 알림은 몇 개나 떴나. 밑의 창이 바뀌었거나 키보드가 떠났으면 비킬지도 정한다
    if (this.gone || this.looking) return;
    this.looking = true;
    const lost = this.lost(); // 묻기 전에 재야, 묻는 사이에 뜬 창을 놓치지 않는다
    try {
      const up = JSON.parse((await exec("herdr-app", ["status"])).stdout).overlays, top = up.filter((o) => o !== "toast").at(-1);
      const covered = this.covered, away = lost && this.lost(), moved = focused()?.pane !== this.pane;
      this.toasts = up.filter((o) => o === "toast").length;
      this.covered = top !== "map";
      if (!this.covered && (moved || away)) {
        if (covered && !moved) this.type(false); // 위에 떴던 명령창이 닫혔다. 앱이 키보드를 안 돌려주니 되찾는다
        else await this.leave(); // 알림을 누르거나 단축키로 다른 창을 불렀다. 그 창이 보이게 비킨다
      }
    } catch {}
    this.looking = false;
  }
  heard(key) { // 3D 에서 고른 것. 빈 데를 누르면 고른 것부터, 그다음 찾기를 거둔다
    this.type(false);
    if (!key && !this.sel && this.hits) return this.stopSearch();
    this.sel = key || null;
    this.said = JSON.stringify(this.state()); // 저쪽은 이미 안다
  }
  map() { return this.d?.maps.find((m) => m.id === this.tab); }
  looks() { return this.d?.glass && this.map()?.board ? LOOKS : []; }
  turn(look = LOOKS[(LOOKS.findIndex(([id]) => id === this.look) + 1) % LOOKS.length][0]) { // 모양을 바꾼다. 말이 없으면 다음 것으로, 지금 것이면 처음 크기로
    if (!this.looks().length) return;
    if (this.look === "rings" && look !== "rings") this.sel = null; // 궤도에서는 늘 하나가 가운데라, 나올 때 놓는다
    Object.assign(this, { look, back: null, act: "fit" });
    setShared("map.look", look);
    this.fit();
  }

  // 화면 자리 = at.x + 그림 자리 * at.k
  place(x, y, k) {
    const m = this.map(), { width: W, height: H } = this.size;
    this.at = { k, x: Math.min(W - KEEP, Math.max(KEEP - m.w * k, x)), y: Math.min(H - KEEP, Math.max(KEEP - m.h * k, y)) };
  }
  zoomBy(f, px, py) {
    this.act = f > 1 ? "in" : "out";
    const { x, y, k } = this.at, to = Math.min(MAX, Math.max(MIN, k * f)), cx = px ?? this.size.width / 2, cy = py ?? this.size.height / 2;
    this.place(cx - (cx - x) * (to / k), cy - (cy - y) * (to / k), to);
  }
  fit() {
    const m = this.map(), top = m?.board ? 14 : 36; // 위는 줄여 봤을 때 그림 밖으로 나오는 구역 이름 자리
    if (!m || !this.size) return;
    const { width: W, height: H } = this.size, k = Math.min((W - 40) / m.w, (H - top - 16) / m.h, 1.4) / (m.board ? AIR : 1); // DB 는 글이 작아 꽉 채운다
    this.place((W - m.w * k) / 2, top + (H - top - 16 - m.h * k) / 2, k);
    this.home = this.at;
  }
  open(id) {
    Object.assign(this, { tab: id, sel: null, geo: null, act: "fit" });
    setShared("map.tab", id);
    this.fit();
  }
  // 창이 뒤에 있으면 focus · blur 알림이 안 온다. 옮길 때 직접도 적는다.
  type(on) { this.typing = on; if (on) this.q.focus(); else this.handle.focus(); }
  has(name) { return this.words.some((w) => name.toLowerCase().includes(w)); }
  search() {
    const words = (this.q?.value() ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    if (words.join(" ") === this.words.join(" ") && this.hits) return;
    if (words.length && !this.words.length) this.back = { tab: this.tab, at: this.at, sel: this.sel };
    if (words.length || this.words.length) this.sel = null;
    this.words = words;
    const same = (n) => n.lines.some((l) => l.toLowerCase() === words.join(" ")); // 이름이 똑같은 것부터
    this.hits = !words.length ? null : (this.d?.maps ?? []).flatMap((m) => m.nodes.filter((n) => words.every((w) => n.find?.includes(w))).sort((a, b) => same(b) - same(a) || a.x - b.x || a.y - b.y).map((n) => ({ tab: m.id, n })));
  }
  // 지금 탭에서 찾은 것부터, 다 보면 다음 탭으로.
  next(step) {
    if (!this.hits?.length || !this.at) return;
    const order = this.d.maps.map((m) => m.id), from = order.indexOf(this.tab), at = this.hits.findIndex((h) => h.n.key === this.sel), len = this.hits.length;
    const { tab, n } = this.hits[at >= 0 ? (at + step + len) % len : Math.max(0, this.hits.findIndex((h) => order.indexOf(h.tab) >= from))];
    if (tab !== this.tab) this.open(tab);
    Object.assign(this, { sel: n.key, act: "go" });
    const m = this.map(), { width: W, height: H } = this.size, { x: X, y: Y, k: K } = this.at, { x, y, w, h } = m.nodes.find((x) => x.key === n.key);
    if (m.board && X + x * K > 0 && X + (x + w) * K < W && Y + y * K > 0 && Y + (y + h) * K < H) return; // 모형은 멀리서도 읽힌다. 보이면 그대로 둔다
    const k = m.board ? K : Math.max(K, NEAR);
    this.place(W / 2 - (x + w / 2) * k, H / 2 - (y + h / 2) * k, k);
  }
  stopSearch(back) {
    this.q.set_value("");
    if (back && this.back) { if (this.back.tab !== this.tab) this.open(this.back.tab); Object.assign(this, { at: this.back.at, sel: this.back.sel, act: "back" }); } else this.sel = null;
    Object.assign(this, { words: [], hits: null, back: null });
    this.type(false);
  }
  key(e, cx) {
    const esc = e.key === "escape";
    if (e.keystroke === "cmd-f") this.type(true);
    else if (e.modifiers.platform || e.modifiers.control || e.modifiers.alt || (this.typing && !esc)) return;
    else if (esc && this.words.length) this.stopSearch(true);
    else if (esc && this.typing) this.type(false);
    else if (esc && this.sel) this.sel = null;
    else if (esc) this.leave();
    else if (!this.at) return;
    else if (e.key === "/") this.type(true);
    else if (e.key === "enter" && this.hits) this.next(e.modifiers.shift ? -1 : 1);
    else if (this.d.maps[Number(e.key) - 1]) this.open(this.d.maps[Number(e.key) - 1].id);
    else if (e.key === "space") this.turn(); // 글자 키는 한글 입력일 때 안 들어온다
    else if (e.key === "=" || e.key === "+") this.zoomBy(1.25);
    else if (e.key === "-") this.zoomBy(0.8);
    else return;
    cx.stop_propagation();
    cx.notify();
  }
  spot(e) { const z = zoom(), p = e.local_position; return p ? [p.x / z, p.y / z] : []; }
  wheel(e, cx) {
    if (!this.at) return;
    const z = zoom();
    if (e.modifiers.platform || e.modifiers.control) this.zoomBy(Math.min(1.25, Math.max(0.8, Math.exp(e.delta.y * 0.01))), ...this.spot(e));
    else this.place(this.at.x + e.delta.x / z, this.at.y + e.delta.y / z, this.at.k);
    cx.notify();
  }
  drag(e, cx) {
    const p = this.press, z = zoom();
    if (!p || !this.at) return;
    if (e.pressed_button !== "left") { this.press = null; return; }
    const dx = (e.position.x - p.x) / z, dy = (e.position.y - p.y) / z;
    if (!this.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    this.moved = true;
    this.place(p.ox + dx, p.oy + dy, this.at.k);
    cx.notify();
  }

  render() {
    const t = theme(), d = this.d;
    const cap = (text) => div().flex_none().px(4).h(16).flex().items_center().rounded(4).border(1).border_color(t.input).text_size(10).text_color(t.muted).font_family(MONO).child(text);
    const w = window(), left = w?.platform === "macos" && !w.fullscreen ? ((layout()?.traffic_lights?.[0] ?? 14) + 64) / zoom() : 14; // 창 단추가 있을 때만 비운다(boss 의 위 띠와 같은 셈)
    const veil = (p) => mix("#ffffff", t.raised, p); // 카오스의 옅은 판(5%)과 고른 칸(20%)
    const found = (id) => this.hits?.filter((h) => h.tab === id).length ?? 0, at = this.hits?.findIndex((h) => h.n.key === this.sel) ?? -1;
    // 찾는 동안엔 번호 대신 그 탭에서 찾은 수.
    const tab = (m, i) => h_flex().id(`tab-${m.id}`).h(24).px(11).gap(6).flex_none().items_center().rounded(7).text_size(12).font_semibold().text_color(m.id === this.tab ? t.foreground : t.muted)
      .when(m.id === this.tab, (el) => el.bg(veil(0.2))).when(m.id !== this.tab, (el) => el.hover((s) => s.bg(veil(0.08)))).when(Boolean(this.hits) && !found(m.id), (el) => el.text_color(t.dim))
      .on_click((_e, cx) => { this.type(false); this.open(m.id); cx.notify(); })
      .when(!this.hits, (el) => el.child(div().text_size(10.5).font_medium().text_color(m.id === this.tab ? t.muted : t.dim).child(String(i + 1)))).child(m.name)
      .when(Boolean(this.hits), (el) => el.child(div().text_size(11).text_color(found(m.id) ? t.foreground : t.dim).child(String(found(m.id)))));
    const look = this.looks().map(([id, name]) => h_flex().id(`look-${id}`).h(24).px(10).flex_none().items_center().rounded(7).text_size(12).font_semibold().text_color(id === this.look ? t.foreground : t.muted)
      .when(id === this.look, (el) => el.bg(veil(0.2))).when(id !== this.look, (el) => el.hover((s) => s.bg(veil(0.08)))).on_click((_e, cx) => { this.type(false); this.turn(id); cx.notify(); }).child(name)); // Space 로도 바뀐다. 그 말은 3D 쪽 아래에 적는다
    const legend = Object.entries(LAYER).filter(([name]) => this.map()?.nodes.some((n) => n.layer === name)).map(([name, c]) => h_flex().gap(5).items_center()
      .child(div().w(12).h(8).rounded(2).border(1).border_color(c)).child(name));
    const field = h_flex().id("search").w(230).h(28).pl(9).pr(6).gap(7).flex_none().items_center().rounded(9).bg(veil(0.05)).border(1).border_color(this.typing ? t.dim : veil(0.05)).on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); this.type(true); cx.notify(); })
      .child(svg("mods/map/search.svg").size(13).flex_none().text_color(this.typing ? t.foreground : t.dim))
      .child(Input.new(this.q).flex_1().min_w(0).h(26).text_size(12).text_color(t.foreground))
      .child(this.hits ? div().flex_none().pr(4).text_size(11).text_color(t.muted).child(!this.hits.length ? "없음" : at < 0 ? `${this.hits.length}개` : `${at + 1}/${this.hits.length}`) : cap("/"));
    this.tell();
    // mod.json 의 window 는 Esc 를 여기로 넘겨주는 대신, 막지 않은 누름에 창이 끌려간다.
    return v_flex().id("atlas").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx)).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).size_full().min_h(0).bg(C.canvas).text_color(C.ink)
      .child(h_flex().h(HEAD).flex_none().pl(left).pr(10).gap(14).items_center().bg(t.raised).border_b(1).border_color(t.input)
        .child(h_flex().gap(8).flex_none().items_center().child(svg("mods/map/diagram.svg").size(15).flex_none().text_color(t.foreground)).child(div().text_size(16).font_semibold().text_color(t.foreground).child("Architecture")))
        .child(h_flex().p(2).gap(2).flex_none().items_center().rounded(9).bg(veil(0.05)).children((d?.maps ?? []).map(tab)))
        .child(div().flex_1())
        .children((this.size?.width ?? 0) < 1180 ? [] : [h_flex().gap(12).text_size(11).text_color(t.dim).children(legend)]) // 창이 좁으면 색 설명부터 뺀다
        .when(look.length > 0, (el) => el.child(h_flex().p(2).gap(2).flex_none().items_center().rounded(9).bg(veil(0.05)).children(look)))
        .child(field)
        .child(h_flex().id("close").h(28).px(6).ml(-6).flex_none().items_center().rounded(7).hover((s) => s.bg(t.hover)).on_click(() => this.leave()).child(cap("⌃-"))))
      .child(div().id("canvas").relative().flex_1().min_h(0).w_full().overflow_hidden().cursor_grab()
        .on_size_change((s, cx) => { const z = zoom(); this.size = { width: s.width / z, height: s.height / z }; if (!this.at || this.at === this.home) this.fit(); cx.notify(); }) // 손대지 않았으면 창 크기를 따라간다
        .on_scroll_wheel((e, cx) => this.wheel(e, cx))
        .on_pinch((e, cx) => { if (this.at) { this.zoomBy(1 + e.delta, ...this.spot(e)); cx.notify(); } })
        .on_mouse_down("left", (e) => { this.type(false); this.moved = false; if (this.at) this.press = { x: e.position.x, y: e.position.y, ox: this.at.x, oy: this.at.y }; })
        .on_mouse_move((e, cx) => this.drag(e, cx))
        .on_mouse_up("left", () => { this.press = null; })
        .on_click((_e, cx) => { if (this.moved || !(this.sel || this.hits)) return; if (this.sel) this.sel = null; else this.stopSearch(); cx.notify(); })
        .children(this.draw(t, d)));
  }

  // 배율이 그대로면 다시 만들지 않는다. 움직이는 동안은 판의 자리만 바뀐다.
  lines(all, k) {
    if (this.geo?.k === k) return this.geo;
    const of = (kind, dash) => all.filter((e) => e.kind === kind && Boolean(e.dash) === dash), w = (x) => Math.max(0.6, x * k);
    return (this.geo = { k, base: [
      [stroke(of("dep", false), k, w(1.1)), C.faint], [stroke(of("dep", true), k, w(1.1), true), C.faint], [arrows(all.filter((e) => e.kind === "dep"), k), C.faint],
      [stroke(of("rel", true), k, w(1.2), true), C.faint], [stroke(of("rel", false), k, w(1.2)), C.muted], [feet(of("rel", false), k, w(1.2)), C.muted], [feet(of("rel", true), k, w(1.2)), C.faint],
      [stroke(all.filter((e) => e.kind === "entry"), k, w(1.1)), mix(C.blue, C.canvas, 0.6)], [arrows(all.filter((e) => e.kind === "entry"), k), C.blue]] });
  }

  draw(t, d) {
    const say = (text) => [div().p(24).text_size(12.5).text_color(t.dim).child(text)];
    if (!d) return say(this.error ? `그림을 못 읽었어요. ${this.error}` : "그림을 읽고 있어요.");
    if (!this.at || !this.size) return [];
    if (this.map().board && this.look !== "city") return this.slow ? say("3D 로 세우고 있어요.") : []; // 층과 궤도는 3D 창만 그린다
    const { x: X, y: Y, k } = this.at, { width: W, height: H } = this.size, m = this.map(), read = 13 * k > 2.4; // 이보다 작으면 점으로도 안 보인다
    const seen = (r) => X + (r.x + r.w) * k > -40 && X + r.x * k < W + 40 && Y + (r.y + r.h) * k > -40 && Y + r.y * k < H + 40;
    const at = (r) => div().absolute().left(r.x * k).top(r.y * k).w(r.w * k).h(r.h * k);
    const text = (s, x, y, px) => div().absolute().left(x * k).top(y * k - px * k * 0.7).h(px * 1.4 * k).line_height(`${px * 1.4 * k}px`).text_size(px * k).whitespace_nowrap().child(s);
    const lit = this.sel ? m.edges.filter((e) => e.from === this.sel || e.to === this.sel) : [], near = this.sel ? new Set([this.sel, ...lit.flatMap((e) => [e.from, e.to])]) : this.hits && new Set(this.hits.map((h) => h.n.key));
    const thick = Math.max(1, 1.8 * k), fade = (el, on) => near && !on ? el.opacity(0.13) : el; // 선에는 opacity 가 안 먹어 색으로 흐린다
    const ow = (x) => Math.max(0.75, x * Math.min(1, k * 1.2)); // 테두리는 줄여도 사라지지 않게
    const D = LAYER.데이터;
    const card = (n) => {
      const mine = n.key === this.sel, right = (s, y, px) => text(s, 0, y, px).left(0).w((n.w - CARD.pad) * k).flex().justify_end().font_family(MONO).text_color(C.muted);
      const hid = (n.hidden ?? []).filter((c) => this.has(c)), foot = [...hid, ...(n.more > hid.length ? [`+${n.more - hid.length} 컬럼`] : [])].join("  "); // 접힌 컬럼도 찾았으면 이름을 보인다
      const el = at(n).id(`n-${n.key}`).rounded(7 * k).overflow_hidden().bg(C.raised).border(ow(1.2)).border_color(mine ? C.blue : mix(D, C.rule, 0.5))
        .child(div().absolute().top(0).left(0).w_full().h(CARD.head * k).bg(mix(D, C.raised, 0.15)).border_b(ow(1)).border_color(mix(D, C.rule, 0.35)));
      if (!read) return el;
      return el.child(text(n.lines[0], CARD.pad, CARD.head / 2, 13).font_family(MONO).font_semibold()).when(Boolean(n.sub), (e) => e.child(right(n.sub, CARD.head / 2, 10.5)))
        .children(9.5 * k < 2.4 ? [] : n.rows.flatMap((r, i) => {
          const y = CARD.head + i * CARD.row + CARD.row / 2, marks = [...(r.pk ? [["PK", D]] : []), ...(r.ref ? [["FK", r.ref === "name" ? C.faint : C.blue]] : r.uq ? [["UQ", C.magenta]] : [])];
          return [...(this.has(r.name) ? [div().absolute().left(0).top((y - CARD.row / 2) * k).w_full().h(CARD.row * k).bg(mix(C.blue, C.raised, 0.28))] : []), ...marks.map(([m, c], j) => text(m, CARD.pad + j * 15, y, 9.5).font_family(MONO).font_bold().text_color(c)), text(r.name, CARD.pad + CARD.badge, y, 12).font_family(MONO), right(r.type, y, 10.5)];
        })).when(Boolean(n.more), (e) => e.child(text(foot, CARD.pad, CARD.head + n.rows.length * CARD.row + CARD.foot / 2, 11).text_color(hid.length ? C.blue : C.muted)));
    };

    const nodes = m.nodes.filter(seen), stage = div().absolute().left(X).top(Y).w(m.w * k).h(m.h * k);
    const pick = (el, n) => el.cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); if (!this.moved) { this.sel = n.key === this.sel ? null : n.key; cx.notify(); } });

    if (m.board) {
      const T = THING, u = T.unit * k, baked = T.baked.find((s) => s >= u * zoom() * 2) ?? T.baked.at(-1), dim = (el, on) => near && !on ? el.opacity(0.18) : el; // 레티나 화면(2배)에 또렷할 만큼 큰 그림을 고른다
      const under = (n) => (n.y + T.base + T.pad / 2) * k + 3, big = Math.max(9.5, T.name * k);
      const mid = (x, y) => div().absolute().left(x - 260).top(y).w(520).flex().justify_center().whitespace_nowrap();
      const thing = (n) => pick(dim(at(n).id(`n-${n.key}`).rounded(10 * k).hover((s) => s.bg(mix("#ffffff", C.plate, 0.07))), near?.has(n.key)), n)
        .child(div().absolute().left(0).top((T.base - T.pad / 2) * k).w_full().h(T.pad * k).rounded(7 * k).bg(C.pad).border(ow(1.4)).border_color(n.key === this.sel ? C.blue : mix(LAYER[n.layer] ?? LAYER.인프라, C.pad, 0.85)))
        .child(image(`things/${baked}/${n.thing}.webp`).absolute().left((n.w / 2) * k - 3 * u).top(T.base * k - 4.4 * u).w(7 * u).h(6 * u));
      // 이어진 선의 이름: 다른 이름과 물건을 피한 첫 자리에. 없으면 물건 위라도
      const mine = nodes.find((n) => n.key === this.sel), taken = nodes.filter((n) => near?.has(n.key)).map((n) => {
        const [w, h] = n === mine ? [Math.max(...n.lines.map((l) => wide(l, 12)), wide(n.sub ?? "", 11)) + 20, n.lines.length * 17 + 24] : [Math.max(...n.title.map((s) => wide(s, big))), n.title.length * big * 1.25], x = (n.x + n.w / 2) * k;
        return [x - w / 2, under(n), x + w / 2, under(n) + h];
      });
      const bodies = nodes.filter((n) => near?.has(n.key)).map((n) => [n.x * k, (n.y + 8) * k, (n.x + n.w) * k, under(n)]), hits = (r, all) => all.some((q) => r[0] < q[2] + 3 && r[2] > q[0] - 3 && r[1] < q[3] + 1 && r[3] > q[1] - 1);
      const chips = lit.flatMap((e) => {
        const s = e.label, w = wide(s, 11) + 12;
        const spots = s ? [0.6, 0.5, 0.7, 0.4, 0.8, 0.3, 0.55, 0.65, 0.45, 0.75, 0.35, 0.85, 0.25].map((f) => bend(e.arc, e.from === this.sel ? f : 1 - f).map((v) => v * k)).map(([x, y]) => [x - w / 2, y - 9, x + w / 2, y + 9]).filter((r) => !hits(r, taken)) : [];
        const r = spots.find((r) => !hits(r, bodies)) ?? spots[0];
        if (r) {
          taken.push(r);
          return [mid((r[0] + r[2]) / 2, r[1]).child(div().h(18).px(6).rounded(5).bg(C.canvas).line_height("18px").text_size(11).text_color(C.blue).child(s))];
        }
        return [];
      });
      return [stage
        .children(m.sections.filter(seen).flatMap((s) => [at({ ...s, y: s.y + 7 }).rounded(11 * k).bg(C.side), at(s).rounded(11 * k).bg(C.plate)]))
        .children(this.lines(m.edges, k).base.map(([p, c]) => paint(p, mix(c, C.plate, near ? 0.25 : 0.8))))
        .children(nodes.filter((n) => n !== mine).map(thing))
        .children(T.name * k < 4 ? [] : nodes.filter((n) => n !== mine).map((n) => { const on = near?.has(n.key), px = on ? big : T.name * k; return dim(mid((n.x + n.w / 2) * k, under(n)).flex_col().items_center().text_size(px).line_height(`${px * 1.25}px`).children(n.title.map((s, i) => div().when(i > 0, (el) => el.text_color(C.muted)).child(s))), on); }))
        .children(near || 13 * k < 4 ? [] : nodes.flatMap((n) => n.tags.map((s, i) => text(s, n.x + n.w + 6, n.y + T.base - 20 + i * 16, 13).bg(C.plate).text_color(C.muted))))
        .children(m.sections.filter(seen).map((s) => { const px = Math.max(9, 15 * k); return div().absolute().left(s.x * k + px).top(s.y * k + px * 0.8).text_size(px).line_height(`${px * 1.3}px`).font_semibold().whitespace_nowrap().text_color(near ? C.faint : C.muted).child(s.name); }))
        .children(lit.length ? [paint(stroke(lit.filter((e) => !e.dash), k, thick * 1.1, false, "arc"), C.blue), paint(stroke(lit.filter((e) => e.dash), k, thick * 1.1, true, "arc"), C.blue)] : [])
        .when(Boolean(mine), (el) => el.child(thing(mine)))
        .children(lit.length ? [paint(arrows(lit, k, Math.max(1.2, k * 1.4), "arc"), C.blue)] : [])
        .children(chips)
        .when(Boolean(mine), (el) => el.child(mid((mine.x + mine.w / 2) * k, under(mine)).child(v_flex().px(9).py(4).items_center().rounded(8).bg(C.paper).border(1).border_color(C.faint)
          .children(mine.lines.map((l) => div().text_size(12).line_height("17px").font_semibold().child(l))).when(Boolean(mine.sub) && mine.sub !== mine.lines[0], (x) => x.child(div().text_size(11).line_height("15px").text_color(C.muted).child(mine.sub))))))];
    }

    // 줄여 봤을 때는 구역 이름을 상자 위에 읽히는 크기로 얹는다.
    const title = (s) => (12 * k >= 7.5 ? text(s.name, s.x + 10, s.y + 16, 12) : div().absolute().left(s.x * k).top(s.y * k - 13).h(12).line_height("12px").text_size(9.5).whitespace_nowrap().child(s.name)).text_color(C.muted);
    stage
      .children(m.sections.filter(seen).map((s) => at(s).rounded(8 * k).bg(C.wash)))
      .children(this.lines(m.edges, k).base.map(([p, c]) => paint(p, near ? mix(c, C.canvas, 0.22) : c)))
      .children(lit.length ? [paint(stroke(lit.filter((e) => !e.dash), k, thick), C.blue), paint(stroke(lit.filter((e) => e.dash), k, thick, true), C.blue), paint(feet(lit, k, thick), C.blue)] : [])
      .children(nodes.map((n) => fade(pick(card(n), n).hover((s) => s.border_color(C.blue)), near?.has(n.key))))
      .children(m.sections.filter(seen).map((s) => fade(title(s), false)));
    return [stage];
  }
}
