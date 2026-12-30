// 관제 레이아웃(layouts/boss.json)의 모든 면. props.role 로 갈린다.
//   bar   위 띠: 탭. 관제에선 비운다. 늘 떠 있어서 단축키(boss.home, boss.space1..9), 번호와 요약 부르기, 사용률 재기도 맡는다.
//   top   왼쪽 목록 위의 빈 띠(창 단추 자리)
//   side  왼쪽 목록: 컴퓨터 > 워크스페이스 > 탭(왼쪽 기둥) > 칸, 맨 아래에 관제로 가는 줄
//   col   관제 워크스페이스의 칸 하나 = 컴퓨터 하나 (props.machine, null = 이 맥). 맨 위에 CPU · GPU · 메모리
//   head  칸마다 붙는 머리줄. 컴퓨터 칸이면 새로고침 버튼
// 세션 번호는 ⌃번호 뒤에 그 안의 차례를 붙인 두 자리(23 = ⌃2 의 3)다. 말로 "23번"이라 하면 화면에 하나뿐이게, 한 자리 숫자를 따로 쓰지 않는다. Coordinator 는 0.
// 요약은 herdr/boss/herdr-boss 가 터미널 라벨 boss.* 에 적는다. 라임은 "내 차례"에만 쓴다.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { agents, terminals, panes, spaces, machines, focused, run, exec, props, theme, layout, window, settings, shared, setShared, setAgentOrder,
  nextCommand, openOverlay, readTextFile, appHome, home, checking, notify } from "herdr";

const BOSS = "관제"; // 워크스페이스 이름. herdr-boss 의 SPACE 와 같아야 한다.
const CHIEF = "Coordinator"; // 그 칸 이름. herdr-boss 의 CHIEF 와 같아야 한다.
const BIN = () => `${home()}/.local/bin/herdr-boss`;
const ICON = { work: "laptop", personal: "home" };

const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();
const isBoss = (s) => s?.name === BOSS;
const LOAD_MS = 10000; // 관제를 보는 동안 사용률을 다시 재는 간격

function ago(ms) {
  const m = Math.floor((Date.now() - ms) / 60000);
  return !ms ? "" : m < 1 ? "방금" : m < 60 ? `${m}분` : m < 1440 ? `${Math.floor(m / 60)}시간` : `${Math.floor(m / 1440)}일`;
}

// 관제를 뺀 워크스페이스를 컴퓨터별로, 번호 순서대로(이 맥 먼저, 나머지는 이름순. spaces-num 과 같은 차례).
function groups() {
  const all = spaces().filter((s) => !isBoss(s));
  const names = [null, ...[...new Set([...all.map((s) => s.machine), ...machines().map((m) => m.name)].filter(Boolean))].sort()];
  let n = 0;
  return names.map((machine) => ({ machine, spaces: all.filter((s) => (s.machine ?? null) === machine).map((s) => ({ ...s, n: ++n })) }));
}

// 모든 세션을 번호 순서로. need 는 내 차례(답을 기다리거나 막혔다), fresh 는 요약이 지금 상태보다 새것인지.
function sessions() {
  const mine = new Set(spaces().filter(isBoss).map((s) => s.id));
  const core = new Map(terminals().map((t) => [t.address, t])), at = new Map(groups().flatMap((g) => g.spaces.map((s) => [s.id, s.n])));
  return agents().filter((a) => !mine.has(a.space)).map((a) => {
    const t = core.get(a.address), l = t?.labels ?? {}, since = a.since ?? t?.status_ms ?? 0;
    const fresh = Number(l["boss.at"] ?? 0) >= since && Boolean(l["boss.at"]);
    const need = Boolean(fresh && l["boss.q"]) || a.status === "blocked", k = Number(l["boss.n"] ?? 0);
    return { ...a, since, fresh, need, k, no: k ? `${at.get(a.space) ?? ""}${k}` : "", working: a.status === "working",
      name: a.pane_name || l["boss.title"] || clean(a.title) || a.program?.name || a.address,
      sum: fresh ? l["boss.sum"] : t?.report?.msg ?? "", ask: need ? l["boss.ask"] ?? "" : "" };
  }).sort((a, b) => (a.k || 99) - (b.k || 99));
}

// 워크스페이스의 탭마다 세션과 맨 터미널. 이름을 안 지은 탭은 "탭 n".
const tabsOf = (s, list) => s.tabs.map((c, i) => ({ id: c.id, key: `⌘${i + 1}`, name: c.named ? c.name : `탭 ${i + 1}`,
  mine: list.filter((a) => a.tab === c.id), shells: panes().filter((p) => p.terminal && !p.program?.agent && p.tab === c.id) }));
const shellText = (list) => list.length > 1 ? `터미널 ${list.length}` : "터미널";
// 한글은 아무 데서나 줄이 끊기니, 낱말마다 따로 놓아 띄어쓴 자리에서만 넘긴다.
const words = (text) => h_flex().w_full().flex_wrap().gap_x(3).children(text.split(" ").map((w) => div().child(w)));
const go = (a) => run("pane.focus", { pane: a.pane });
const dots = (t) => h_flex().gap(3).flex_none().items_center()
  .children([0, 1, 2].map((i) => div().size(3.5).rounded(2).bg(t.muted).loop("opacity", { from: 0.25, to: 1, period: 1100 + i * 180 })));
// 번호는 늘 보인다. 라임 = 내 차례, 흰색 = 일하는 중, 어두운 회색 = 쉬는 중(고른 줄은 배경이 밝아 한 단계 밝게).
const num = (t, s, picked = false) => div().flex_none().w(20).text_size(12).font_semibold().text_color(s.need ? t.blocked : s.working ? t.foreground : picked ? t.dim : t.idle).child(s.no);
const keycap = (t, text) => div().flex_none().px(4).h(16).flex().items_center().rounded(4).border(1).border_color(t.input).text_size(10).text_color(t.muted).font_family(layout()?.font ?? "Menlo").child(text); // 터미널 글꼴: 0 이 O 로 보이지 않게
const machineIcon = (t, name, size) => svg(`mods/boss/${ICON[name] ?? "server"}.svg`).size(size).flex_none().text_color(t.foreground);

function find(node, id) {
  if (node?.id === id) return node;
  for (const c of node?.children ?? []) { const hit = find(c, id); if (hit) return hit; }
  return null;
}

export default class Boss extends View {
  init(_props, cx) {
    this.role = props()?.role;
    this.local = "이 맥";
    cx.spawn(async (cx) => {
      try { this.local = (await readTextFile(`${appHome()}/machine-name`))?.trim() || this.local; } catch {}
      cx.notify();
    });
    if (this.role !== "head") cx.timer.every(30000, (cx) => cx.notify()); // "5분" 이 흐르게
    if (this.role !== "bar") return;
    cx.timer.every(LOAD_MS, (cx) => this.load(cx));
    this.scroll = ScrollHandle.new();
    this.asked = {}; // 번호를 달라고 한 세션 묶음 -> 시각
    this.tried = {}; // 터미널 -> 요약을 부른 상태 시각. 같은 상태를 두 번 부르지 않는다.
    this.running = 0;
    cx.spawn(async () => {
      for (;;) {
        const c = await nextCommand();
        if (c === "home") this.home();
        const n = /^space(\d)$/.exec(c)?.[1];
        const s = n && groups().flatMap((g) => g.spaces).find((x) => x.n === Number(n));
        if (s) run("space.select", { id: s.id });
      }
    });
  }

  // Coordinator 입력창으로. 거기서 또 누르면 보던 워크스페이스로 돌아간다.
  home() {
    const s = spaces().find((x) => isBoss(x) && !x.machine);
    const chief = s && panes().find((p) => p.terminal && p.name === CHIEF && s.tabs.some((x) => x.id === p.tab));
    if (chief && !(s.active && focused()?.pane === chief.pane)) return run("pane.focus", { pane: chief.pane });
    if (s && !s.active) return run("space.select", { id: s.id });
    if (s) { const back = spaces().find((x) => x.id === shared("boss.back")); return back && run("space.select", { id: back.id }); }
    if (this.opening) return;
    this.opening = true;
    exec(BIN(), ["open"], { timeout: 60000 }).then((r) => { if (r.code) notify({ title: "관제를 못 열었어요", body: r.stderr.slice(0, 200), level: "error" }); })
      .catch((e) => notify({ title: "관제를 못 열었어요", body: String(e).slice(0, 200), level: "error" }))
      .finally(() => { this.opening = false; });
  }

  // 번호가 없거나, 워크스페이스를 옮겨 와 겹친 세션이 있으면 번호를 받아 온다. 안 되면 30초 뒤에 다시.
  number(list) {
    const seen = new Set(), bad = list.filter((s) => { const key = `${s.space} ${s.k}`; return !s.k || seen.has(key) || !seen.add(key); }).map((s) => s.address).join(" ");
    if (checking() || !bad || Date.now() - (this.asked[bad] ?? 0) < 30000) return;
    this.asked = { [bad]: Date.now() };
    exec(BIN(), ["number"], { timeout: 30000 }).catch((e) => console.log("herdr-boss number", String(e)));
  }

  // 멈춘 세션 가운데 요약이 낡은 것을 읽힌다. 한 번에 셋까지.
  summarize(cx, list) {
    if (checking()) return;
    for (const s of list) {
      if (s.working || s.fresh || this.tried[s.address] === s.since || this.running >= 3) continue;
      this.tried[s.address] = s.since;
      this.running++;
      cx.spawn(async (cx) => {
        try { await cx.sleep(2500); await exec(BIN(), ["sum", s.address], { timeout: 100000 }); }
        catch (e) { console.log("herdr-boss sum", s.address, String(e)); }
        this.running--;
        cx.notify();
      });
    }
  }

  // 사용률을 잰다. 이름을 주면(버튼) 그 컴퓨터만 바로, 아니면 관제를 보고 있을 때 모두.
  load(cx, name) {
    const active = spaces().find((s) => s.active);
    if (checking() || this.loading) return;
    if (!name && (!isBoss(active) || active.machine || !window()?.visible || Date.now() - (shared("boss.load")?.at ?? 0) < LOAD_MS - 500)) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      let rows = {};
      try { rows = JSON.parse((await exec(BIN(), name ? ["load", name] : ["load"], { timeout: 20000 })).stdout); } catch (e) { console.log("herdr-boss load", String(e)); }
      this.loading = false;
      const was = shared("boss.load");
      setShared("boss.load", name ? { ...was, rows: { ...was?.rows, ...rows } } : { at: Date.now(), rows });
      cx.notify();
    });
  }

  // 관제에선 왼쪽 목록이 상황판과 겹치니 접고, 나오면 있던 대로 돌린다.
  syncSidebar(active) {
    const on = isBoss(active) && !active.machine, side = find(layout(), "sidebar");
    if (!active || !side || on === this.on) return;
    this.on = on;
    if (on) { if (!side.hidden) { setShared("boss.side", true); run("layout.hide", { id: "sidebar" }); } }
    else if (shared("boss.side")) { setShared("boss.side", false); if (side.hidden) run("layout.show", { id: "sidebar" }); }
  }

  bar(cx, t) {
    const list = sessions(), active = spaces().find((s) => s.active);
    if (active && !isBoss(active) && shared("boss.back") !== active.id) setShared("boss.back", active.id);
    const order = groups().flatMap((g) => g.spaces.map((s) => s.id));
    if (JSON.stringify(shared("spaces.order")) !== JSON.stringify(order)) setShared("spaces.order", order); // prefix ⇧1-9 가 읽는다
    const RANK = { blocked: 0, done: 1, working: 2, idle: 3 };
    // cmd-] / cmd-[ 차례: 내 차례 먼저, 그다음은 전처럼 급한 순.
    setAgentOrder([...list].sort((a, b) => b.need - a.need || RANK[a.status] - RANK[b.status] || b.since - a.since).map((s) => s.address));
    this.number(list);
    this.summarize(cx, list);
    this.syncSidebar(active);

    const root = layout(), side = find(root, "sidebar"), w = window();
    const lights = w?.platform === "macos" && !w.fullscreen && side?.hidden ? (root.traffic_lights[0] + 64) / settings().zoom : 12;
    const base = h_flex().size_full().min_w(0).pl(lights).pr(14).gap(2).items_center().bg(t.chrome).border_b(1).border_color(t.border);
    const stop = (_e, cx) => cx.stop_propagation();
    if (isBoss(active)) { this.load(cx); return base; } // 막 들어왔으면 바로 잰다
    const tabs = active?.tabs ?? [], ps = panes(), at = tabs.findIndex((x) => x.active);
    if (tabs[at]?.id !== this.shown) { this.shown = tabs[at]?.id; if (at >= 0) this.scroll.scroll_to_item(at); }
    return base.child(h_flex().id("tabs").flex_1().min_w(0).h_full().gap(2).items_center().overflow_x_scrollbar().track_scroll(this.scroll).children(tabs.map((c, i) => {
      const mine = list.filter((s) => s.tab === c.id), first = ps.find((p) => p.tab === c.id);
      const name = c.named ? c.name : mine[0]?.name ?? first?.program?.name ?? c.name;
      return h_flex().id(`tab-${c.id}`).h(26).px(9).gap(6).flex_none().items_center().rounded(7).text_size(12).font_semibold()
        .bg(c.active ? t.selected : t.chrome).text_color(c.active ? t.foreground : t.dim).when(!c.active, (el) => el.hover((s) => s.bg(t.hover)))
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = i; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
        .on_mouse_up("left", () => {
          const from = this.pressed; this.pressed = null;
          if (from != null && from !== i) run("tab.move", { id: tabs[from].id, index: i + 1 }); else run("tab.select", { id: c.id });
        })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: active.id } } }); })
        .child(div().text_size(10.5).font_medium().text_color(c.active ? t.muted : t.dim).child(`⌘${i + 1}`))
        .child(div().max_w(170).truncate().child(c.zoomed ? `${name} (크게)` : name))
        .children(mine.map((s) => num(t, s, c.active).w("auto"))).when(mine.some((s) => s.working && !s.need), (el) => el.child(dots(t)));
    })))
      .child(div().id("tab-new").size(24).flex_none().flex().items_center().justify_center().rounded(7).text_color(t.dim).hover((s) => s.bg(t.hover))
        .on_mouse_down("left", stop).on_click(() => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 })).child(svg("mods/workspace-chrome/plus.svg").size(13)));
  }

  side(t) {
    const list = sessions(), here = focused()?.pane;
    // 폭이 좁아 시간은 뺀다. 시간은 관제에 있다.
    const space = (s, i) => v_flex().flex_none().pt(3).pb(3).when(i > 0, (el) => el.border_t(1).border_color(t.input))
      .child(h_flex().id(`sp-${s.id}`).h(26).mx(-7).px(7).gap(7).flex_none().items_center().rounded(7).hover((x) => x.bg(t.hover)).on_click(() => run("space.select", { id: s.id }))
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "space", target: { id: s.id } } }); })
        .child(keycap(t, `⌃${s.n}`)).child(div().flex_1().min_w(0).truncate().text_size(12.5).font_semibold().text_color(t.foreground).child(s.name)))
      .children(tabsOf(s, list).map((c) => h_flex().flex_none().items_start().gap(4).py(2).border_t(1).border_color(t.border)
        .child(div().id(`tb-${c.id}`).w(58).flex_none().pt(3).text_size(11.5).font_medium().text_color(t.muted).hover((x) => x.text_color(t.foreground)).on_click(() => run("tab.select", { id: c.id })).child(words(c.name)))
        .child(v_flex().flex_1().min_w(0).mr(-7)
          .children(c.mine.map((a) => h_flex().id(`ag-${a.address}`).h(22).px(6).gap(5).flex_none().items_center().rounded(6)
            .when(a.pane === here, (el) => el.bg(t.selected)).when(a.pane !== here, (el) => el.hover((x) => x.bg(t.hover))).on_click(() => go(a))
            .child(num(t, a, a.pane === here).text_size(11)).child(div().flex_1().min_w(0).truncate().text_size(11).text_color(a.pane === here || a.need || a.working ? t.foreground : t.dim).child(a.name))
            .when(a.working && !a.need, (el) => el.child(dots(t)))))
          .when(c.shells.length > 0, (el) => el.child(h_flex().id(`sh-${c.id}`).h(22).pl(31).items_center().rounded(6).text_size(11).text_color(t.dim)
            .when(c.shells.some((p) => p.pane === here), (x) => x.bg(t.selected)).hover((x) => x.bg(t.hover)).on_click(() => go(c.shells[0])).child(shellText(c.shells)))))));
    return v_flex().size_full().min_h(0).bg(t.chrome)
      .child(v_flex().id("side-list").flex_1().min_h(0).overflow_y_scrollbar().children(groups().map((g, i) => {
        const name = g.machine ?? this.local, off = machines().find((m) => m.name === g.machine)?.layout === "unavailable";
        return v_flex().flex_none()
          .child(h_flex().h(32).px(14).gap(7).flex_none().items_center().bg(t.raised).border_b(1).when(i > 0, (el) => el.border_t(1)).border_color(t.input)
            .child(machineIcon(t, name, 13)).child(div().flex_1().text_size(14).font_bold().text_color(t.foreground).child(name))
            .when(off, (el) => el.child(div().text_size(10.5).text_color(t.dim).child("연결 끊김"))))
          .child(v_flex().px(14).pb(2).children(g.spaces.map(space)));
      })))
      .child(h_flex().id("boss-home").h(38).flex_none().px(14).gap(7).items_center().border_t(1).border_color(t.input).hover((s) => s.bg(t.hover)).on_click(() => this.home())
        .child(svg("mods/boss/board.svg").size(13).flex_none().text_color(t.foreground)).child(div().flex_1().text_size(12.5).font_bold().text_color(t.foreground).child("Control Center"))
        .child(keycap(t, "⌃0")));
  }

  col(t) {
    const g = groups().find((x) => x.machine === (props()?.machine ?? null)), list = sessions();
    const load = shared("boss.load")?.rows?.[g?.machine ?? this.local];
    // 80% 를 넘으면 희게. 라임은 "내 차례"에만 쓴다.
    const meter = (label, v) => v_flex().flex_1().min_w(0).gap(5)
      .child(h_flex().gap(4).items_center().text_size(10.5).text_color(t.dim).child(div().flex_1().min_w(0).truncate().child(label))
        .child(div().flex_none().text_size(12.5).font_semibold().text_color(v >= 80 ? t.foreground : t.muted).child(v == null ? "–" : `${v}%`)))
      .child(div().h(3).w_full().rounded(2).bg(t.selected).child(div().h(3).w(`${v ?? 0}%`).rounded(2).bg(v >= 80 ? t.foreground : t.dim)));
    const box = v_flex().id("col").flex_1().min_h(0).px(16).pb(12).overflow_y_scrollbar();
    return v_flex().size_full().min_h(0).bg(t.background)
      .child(h_flex().flex_none().px(16).pt(3).pb(11).gap(12).bg(t.raised).border_b(1).border_color(t.input).children(["CPU", "GPU", "메모리"].map((x, i) => meter(x, load?.[i]))))
      .child(this.rows(t, g, list, box));
  }

  rows(t, g, list, box) {
    if (!g || machines().find((m) => m.name === g.machine)?.layout === "unavailable") return box.child(div().pt(6).text_size(12).text_color(t.dim).child("연결이 끊겼어요."));
    const item = (a) => {
      const on = a.need || a.working;
      return h_flex().id(`it-${a.address}`).items_start().mx(-7).px(7).py(4).gap(6).rounded(6).hover((x) => x.bg(t.hover)).on_click(() => go(a))
        .child(h_flex().h(18).flex_none().items_center().child(num(t, a).text_size(11.5)))
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(h_flex().h(18).gap(8).items_center().child(div().flex_1().min_w(0).truncate().text_size(11.5).font_medium().text_color(on ? t.foreground : t.dim).child(a.name))
            .child(div().flex_none().text_size(10.5).text_color(t.dim).child(ago(a.since))).when(a.working && !a.need, (el) => el.child(dots(t))))
          .when(Boolean(a.sum), (el) => el.child(div().text_size(10.5).text_color(on ? t.dim : t.idle).truncate().child(a.sum)))
          .when(Boolean(a.ask), (el) => el.child(div().text_size(10.5).text_color(t.foreground).child(a.ask))));
    };
    return box.children(g.spaces.map((s, i) => v_flex().flex_none().pt(6).pb(5).when(i > 0, (el) => el.border_t(1).border_color(t.input))
      .child(h_flex().id(`sp-${s.id}`).h(32).gap(8).items_center().on_click(() => run("space.select", { id: s.id })).child(keycap(t, `⌃${s.n}`))
        .child(div().flex_1().min_w(0).truncate().text_size(14).font_semibold().text_color(t.foreground).child(s.name)))
      .children(tabsOf(s, list).map((c) => h_flex().flex_none().items_start().gap(8).py(3).border_t(1).border_color(t.border)
        .child(v_flex().id(`tb-${c.id}`).w(84).flex_none().py(4).on_click(() => run("tab.select", { id: c.id }))
          .child(div().text_size(10).text_color(t.dim).font_family(layout()?.font ?? "Menlo").child(c.key))
          .child(div().text_size(12.5).font_medium().text_color(t.muted).child(words(c.name))))
        .child(v_flex().flex_1().min_w(0).children(c.mine.map(item))
          .when(c.shells.length > 0, (el) => el.child(div().id(`sh-${c.id}`).mx(-7).pl(33).py(4).rounded(6).text_size(10.5).text_color(t.dim).hover((x) => x.bg(t.hover)).on_click(() => go(c.shells[0])).child(shellText(c.shells)))))))));
  }

  head(t) {
    const p = panes().find((x) => x.pane === props()?.pane);
    if (!p) return div();
    const row = h_flex().id("head").size_full().px(16).gap(8).items_center().bg(t.background).border_b(1).border_color(t.border).text_size(11).on_click(() => run("pane.focus", { pane: p.pane }));
    const title = (text, size = 12) => div().flex_none().max_w(260).child(div().truncate().text_size(size).font_semibold().text_color(p.focused || size > 12 ? t.foreground : t.muted).child(text));
    if (p.mod === "boss") {
      return row.bg(t.raised).border_b(0).child(machineIcon(t, p.name, 14)).child(title(p.name ?? "", 16)).child(div().flex_1())
        .child(div().id("load").size(24).mr(-6).flex_none().flex().items_center().justify_center().rounded(7).hover((s) => s.bg(t.hover)).tooltip("사용률 새로고침")
          .on_click((_e, cx) => { cx.stop_propagation(); this.load(cx, p.name); cx.notify(); })
          .child(svg("mods/boss/refresh.svg").size(12).text_color(this.loading ? t.foreground : t.dim).when(Boolean(this.loading), (el) => el.spin(900))));
    }
    const a = sessions().find((x) => x.address === p.terminal), h = home();
    const here = panes().filter((x) => x.tab === p.tab), n = here.findIndex((x) => x.pane === p.pane) + 1;
    const dir = !p.cwd ? "" : p.cwd === h ? "~" : p.cwd.startsWith(`${h}/`) ? `~${p.cwd.slice(h.length)}` : p.cwd;
    const bossPane = p.name === CHIEF;
    return row
      .when(Boolean(a?.no || bossPane), (el) => el.child(num(t, bossPane ? { no: "0", working: agents().find((x) => x.address === p.terminal)?.status === "working" } : a).w("auto").when(bossPane, (x) => x.text_size(16))))
      .child(bossPane ? title(CHIEF, 16) : title(a?.name ?? p.name ?? (p.program?.shell ? p.program.name : clean(p.title) || p.program?.name || "터미널")))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(bossPane ? "" : p.branch ? `${dir}, ${p.branch}` : dir))
      .when(Boolean(a?.working && !a.need), (el) => el.child(dots(t)))
      // prefix s 다음에 누르는 자리. 세션 번호와 헷갈리지 않게 s 를 붙여 오른쪽에 둔다.
      .when(here.length > 1 && !bossPane, (el) => el.child(keycap(t, `s${n}`)));
  }

  render(cx) {
    const t = theme();
    if (this.role === "bar") return this.bar(cx, t);
    if (this.role === "top") return div().size_full().bg(t.chrome).border_b(1).border_color(t.border);
    if (this.role === "side") return this.side(t);
    if (this.role === "col") return this.col(t);
    return this.head(t);
  }
}
