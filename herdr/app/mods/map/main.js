// 구조도: ⌃- 로 화면 가득 열고 닫는다. 온프렘 · AWS · DB 그림을 탭 하나에 하나씩 그린다. 상자를 누르면 이어진 것만 밝게 남는다.
// 1 · 2 · 3 으로 탭을 바꾸고(지금 탭을 다시 누르면 처음 크기로), 끌거나 두 손가락으로 움직이고, 벌리거나 ⌘ 휠이나 + · - 로 키운다.
// 자료는 atlas.mjs 가 열 때마다 읽어 준다(화살표는 거는 쪽 → 받는 쪽).
import { View, div, PathBuilder } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, props, theme, settings, shared, setShared, closeOverlay, appHome, checking } from "herdr";

const MONO = "Menlo"; // 터미널 글꼴은 www 를 한 글자로 붙인다
const HEAD = 44; // 위 띠 높이
const MIN = 0.08, MAX = 3, KEEP = 80; // 배율의 끝, 그림을 잃어버리지 않게 늘 남기는 폭
// 색과, 표 카드의 치수(herdr-map 의 lib/erd.ts CARD 와 같아야 한다).
const C = { canvas: "#121212", paper: "#1a1a1a", raised: "#222222", wash: "#262626", ink: "#ececec", muted: "#9c9c9c", faint: "#5e5e5e", rule: "#333333", blue: "#41a3ff", magenta: "#e07aae" };
const LAYER = { FE: "#a493ff", BE: "#4cc29c", 데이터: "#e2a648", 인프라: "#8e98a6", 장비: "#9c9c9c" };
const CARD = { head: 30, row: 21, foot: 20, pad: 10, badge: 36 };

const mix = (a, b, p) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * p + parseInt(b.slice(i, i + 2), 16) * (1 - p)).toString(16).padStart(2, "0")).join("")}`;
const paint = (path, color) => globalThis.window.paint_path(path, color).absolute().top(0).left(0).size_full();
const zoom = () => settings().zoom; // 이벤트의 자리와 크기는 창 px 로 오니 나눠 쓴다

// 선 여러 개를 길 하나로 합친다. 수백 개를 따로 칠하면 움직일 때 버벅인다.
function stroke(edges, k, width, dash) {
  let p = PathBuilder.stroke(width);
  if (dash) p = p.dash_array([5 * k, 4 * k]);
  for (const e of edges) for (const [c, ...n] of e.path) {
    const v = n.map((x) => x * k);
    if (c === "M") p.move_to(...v); else if (c === "L") p.line_to(...v); else p.curve_to(v[2], v[3], v[0], v[1]);
  }
  return p.build();
}
// 길의 양 끝과 거기서 바깥을 보는 방향.
function ends(path) {
  const pts = path.flatMap((s) => { const n = s.slice(1), o = []; for (let i = 0; i < n.length; i += 2) o.push([n[i], n[i + 1]]); return o; });
  const end = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { x: b[0], y: b[1], ux: (b[0] - a[0]) / l, uy: (b[1] - a[1]) / l }; };
  return [end(pts[1], pts[0]), end(pts.at(-2), pts.at(-1))];
}
function arrows(edges, k) {
  const p = PathBuilder.fill(), L = 7.7, H = 3.4;
  for (const e of edges) { const { x, y, ux, uy } = ends(e.path)[1]; p.move_to(x * k, y * k).line_to((x - ux * L - uy * H) * k, (y - uy * L + ux * H) * k).line_to((x - ux * L + uy * H) * k, (y - uy * L - ux * H) * k).close(); }
  return p.build();
}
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
    this.tab = shared("map.tab") ?? "onprem";
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (!checking()) cx.spawn(async (cx) => {
      try {
        const r = await exec("node", [`${appHome()}/mods/map/atlas.mjs`], { timeout: 20000 });
        if (r.code) throw new Error(r.stderr.trim().split("\n").find((l) => /Error/.test(l)) ?? r.stderr);
        this.d = JSON.parse(r.stdout);
        this.geo = null;
        setShared("map.drawn", this.d);
      } catch (e) { this.error = String(e.message ?? e).slice(0, 300); }
      if (!this.at) this.fit();
      cx.notify();
    });
  }

  map() { return this.d?.maps.find((m) => m.id === this.tab); }

  // 화면 자리 = at.x + 그림 자리 * at.k
  place(x, y, k) {
    const m = this.map(), { width: W, height: H } = this.size;
    this.at = { k, x: Math.min(W - KEEP, Math.max(KEEP - m.w * k, x)), y: Math.min(H - KEEP, Math.max(KEEP - m.h * k, y)) };
  }
  zoomBy(f, px, py) {
    const { x, y, k } = this.at, to = Math.min(MAX, Math.max(MIN, k * f)), cx = px ?? this.size.width / 2, cy = py ?? this.size.height / 2;
    this.place(cx - (cx - x) * (to / k), cy - (cy - y) * (to / k), to);
  }
  fit() {
    const m = this.map(), top = 36; // 위는 줄여 봤을 때 그림 밖으로 나오는 구역 이름 자리
    if (!m || !this.size) return;
    const { width: W, height: H } = this.size, k = Math.min((W - 40) / m.w, (H - top - 16) / m.h, 1.4);
    this.place((W - m.w * k) / 2, top + (H - top - 16 - m.h * k) / 2, k);
  }
  open(id) {
    Object.assign(this, { tab: id, sel: null, geo: null });
    setShared("map.tab", id);
    this.fit();
  }
  key(e, cx) {
    if (e.modifiers.platform || e.modifiers.control || e.modifiers.alt || !this.at) return;
    const m = this.d.maps[Number(e.key) - 1];
    if (m) this.open(m.id);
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
    const tab = (m, i) => h_flex().id(`tab-${m.id}`).h(28).px(10).gap(7).flex_none().items_center().rounded(7).text_size(12.5).font_semibold().text_color(m.id === this.tab ? t.foreground : t.dim).when(m.id === this.tab, (el) => el.bg(t.hover)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.open(m.id); cx.notify(); }).child(cap(String(i + 1))).child(m.name);
    return v_flex().id("atlas").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx)).size_full().min_h(0).bg(C.canvas).text_color(C.ink)
      .child(h_flex().h(HEAD).flex_none().pl(86).pr(12).gap(3).items_center().bg(t.background).border_b(1).border_color(t.input)
        .children((d?.maps ?? []).map(tab))
        .child(div().flex_1())
        .child(h_flex().gap(12).pr(10).text_size(11).text_color(t.dim).children(Object.entries(LAYER).filter(([name]) => this.map()?.nodes.some((n) => n.layer === name)).map(([name, c]) => h_flex().gap(5).items_center().child(div().w(12).h(8).rounded(2).border(1).border_color(c).when(name === "장비", (el) => el.border_dashed())).child(name))))
        .child(h_flex().id("close").h(28).px(8).items_center().rounded(7).hover((s) => s.bg(t.hover)).on_click(() => closeOverlay(props().overlay)).tooltip("닫기").child(cap("⌃-"))))
      .child(div().id("canvas").relative().flex_1().min_h(0).w_full().overflow_hidden().cursor_grab()
        .on_size_change((s, cx) => { const z = zoom(), first = !this.size; this.size = { width: s.width / z, height: s.height / z }; if (first || !this.at) this.fit(); cx.notify(); })
        .on_scroll_wheel((e, cx) => this.wheel(e, cx))
        .on_pinch((e, cx) => { if (this.at) { this.zoomBy(1 + e.delta, ...this.spot(e)); cx.notify(); } })
        .on_mouse_down("left", (e) => { this.moved = false; if (this.at) this.press = { x: e.position.x, y: e.position.y, ox: this.at.x, oy: this.at.y }; })
        .on_mouse_move((e, cx) => this.drag(e, cx))
        .on_mouse_up("left", () => { this.press = null; })
        .on_click((_e, cx) => { if (!this.moved && this.sel) { this.sel = null; cx.notify(); } })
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
    if (!d) return say(this.error ? `구조도를 못 읽었어요. ${this.error}` : "구조도를 읽고 있어요.");
    if (!this.at || !this.size) return [];
    const { x: X, y: Y, k } = this.at, { width: W, height: H } = this.size, m = this.map(), read = 13 * k > 2.4; // 이보다 작으면 점으로도 안 보인다
    const seen = (r) => X + (r.x + r.w) * k > -40 && X + r.x * k < W + 40 && Y + (r.y + r.h) * k > -40 && Y + r.y * k < H + 40;
    const at = (r) => div().absolute().left(r.x * k).top(r.y * k).w(r.w * k).h(r.h * k);
    const text = (s, x, y, px) => div().absolute().left(x * k).top(y * k - px * k * 0.7).h(px * 1.4 * k).line_height(`${px * 1.4 * k}px`).text_size(px * k).whitespace_nowrap().child(s);
    const lit = this.sel ? m.edges.filter((e) => e.from === this.sel || e.to === this.sel) : [], near = this.sel && new Set([this.sel, ...lit.flatMap((e) => [e.from, e.to])]);
    const thick = Math.max(1, 1.8 * k), fade = (el, on) => near && !on ? el.opacity(0.13) : el; // 선에는 opacity 가 안 먹어 색으로 흐린다
    const ow = (x) => Math.max(0.75, x * Math.min(1, k * 1.2)); // 테두리는 줄여도 사라지지 않게
    // 줄여 봤을 때는 구역 이름을 상자 위에 읽히는 크기로 얹는다.
    const label = (s, r, px, x, y, color, up = 13) => px * k >= 7.5 ? text(s, r.x + x, r.y + y, px).text_color(color) : div().absolute().left(r.x * k).top(r.y * k - up).h(12).line_height("12px").text_size(9.5).whitespace_nowrap().text_color(color).child(s);

    const box = (n) => {
      const c = LAYER[n.layer], hw = n.layer === "장비", px = n.kind === "entry" ? 12 : 13, mine = n.key === this.sel;
      const el = at(n).id(`n-${n.key}`).rounded(5 * k).bg(c && !hw ? mix(c, C.paper, 0.09) : C.paper).when(n.kind !== "entry" || mine, (e) => e.border(ow(1.3)).border_color(mine ? C.blue : c ?? C.faint)).when(hw && !mine, (e) => e.border_dashed());
      return el.when(read, (e) => e.children(n.lines.map((l, i) => text(l, 9, 14 + i * 16, px).font_family(MONO).when(n.kind === "code", (x) => x.font_medium())))
        .when(Boolean(n.sub), (x) => x.child(text(n.sub, 9, 13 + n.lines.length * 16, 11).font_family(MONO).text_color(C.muted))));
    };
    const D = LAYER.데이터;
    const card = (n) => {
      const mine = n.key === this.sel, right = (s, y, px) => text(s, 0, y, px).left(0).w((n.w - CARD.pad) * k).flex().justify_end().font_family(MONO).text_color(C.muted);
      const el = at(n).id(`n-${n.key}`).rounded(7 * k).overflow_hidden().bg(C.raised).border(ow(1.2)).border_color(mine ? C.blue : mix(D, C.rule, 0.5))
        .child(div().absolute().top(0).left(0).w_full().h(CARD.head * k).bg(mix(D, C.raised, 0.15)).border_b(ow(1)).border_color(mix(D, C.rule, 0.35)));
      if (!read) return el;
      return el.child(text(n.lines[0], CARD.pad, CARD.head / 2, 13).font_family(MONO).font_semibold()).when(Boolean(n.sub), (e) => e.child(right(n.sub, CARD.head / 2, 10.5)))
        .children(9.5 * k < 2.4 ? [] : n.rows.flatMap((r, i) => {
          const y = CARD.head + i * CARD.row + CARD.row / 2, marks = [...(r.pk ? [["PK", D]] : []), ...(r.ref ? [["FK", r.ref === "name" ? C.faint : C.blue]] : r.uq ? [["UQ", C.magenta]] : [])];
          return [...marks.map(([m, c], j) => text(m, CARD.pad + j * 15, y, 9.5).font_family(MONO).font_bold().text_color(c)), text(r.name, CARD.pad + CARD.badge, y, 12).font_family(MONO), right(r.type, y, 10.5)];
        })).when(Boolean(n.more), (e) => e.child(text(`+${n.more} 컬럼`, CARD.pad, CARD.head + n.rows.length * CARD.row + CARD.foot / 2, 11).text_color(C.muted)));
    };

    const nodes = m.nodes.filter(seen), tag = m.edges.filter((e) => e.box && seen(e.box));
    const stage = div().absolute().left(X).top(Y).w(m.w * k).h(m.h * k)
      .children(m.scopes.filter(seen).map((s) => fade(at(s).rounded(12 * k).border(ow(1.2)).border_dashed().border_color(C.faint), false)))
      .children(m.sections.filter(seen).map((s) => at(s).rounded(8 * k).bg(C.wash)))
      .children(this.lines(m.edges, k).base.map(([p, c]) => paint(p, near ? mix(c, C.canvas, 0.22) : c)))
      .children(lit.length ? [paint(stroke(lit.filter((e) => !e.dash), k, thick), C.blue), paint(stroke(lit.filter((e) => e.dash), k, thick, true), C.blue), paint(arrows(lit.filter((e) => e.kind !== "rel"), k), C.blue), paint(feet(lit.filter((e) => e.kind === "rel"), k, thick), C.blue)] : [])
      .children(11 * k < 2.4 ? [] : tag.map((e) => fade(at(e.box).rounded(3 * k).bg(C.paper).children(e.label.map((l, i) => text(l, 0, 7.5 + i * 13, 11).left(0).w_full().flex().justify_center().font_family(MONO).text_color(C.blue))), lit.includes(e))))
      .children(nodes.map((n) => fade((n.kind === "card" ? card(n) : box(n)).cursor_pointer().hover((s) => s.border_color(C.blue)).on_click((_e, cx) => { cx.stop_propagation(); if (!this.moved) { this.sel = n.key === this.sel ? null : n.key; cx.notify(); } }), near?.has(n.key))))
      .children(m.scopes.filter(seen).map((s) => fade(label(s.name, s, 13, 14, 19, C.ink, 23).font_semibold(), false)))
      .children(m.sections.filter(seen).map((s) => fade(label(s.name, s, 12, 10, 16, C.muted), false)));
    return [stage];
  }
}
