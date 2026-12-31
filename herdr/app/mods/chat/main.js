// 관제의 Coordinator 칸. 뒤 탭에서 도는 에이전트(Claude Code · Codex)를 채팅으로 보여 준다.
// 대화는 에이전트가 쓰는 기록 파일에서 읽고, 보낼 말과 답은 hc 로 그 터미널에 넣는다.
// 어느 터미널인지는 라벨 chat.tab(이 칸이 있는 탭)으로 안다. herdr-boss 의 open · wake 가 붙인다.
// github.com/naruse/herdr-chat (MIT, LICENSE)을 줄인 것. 새 대화 · 보조 질문 · 카드 · 모델 전환 · 그림은 뺐다(터미널에서 한다).
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, TextView, TextareaState, Textarea } from "gpui-base";
import { exec, hc, home, terminals, panes, spaces, theme, settings, window, nextCommand, checking } from "herdr";
import { Transcript } from "./parse.js";
import { Tail, locate, agentKind, machineOf } from "./source.js";
import { parsePrompt, choose, menuAtBottom } from "./prompt.js";
import { live } from "./stream.js";

const PAGE = 60, TICK = 700, WIDE = 770;
const ico = (name, size, color) => svg(`mods/chat/${name}.svg`).size(size).flex_none().text_color(color);
const dots = (c) => h_flex().gap(5).flex_none().items_center().children([0, 1, 2].map((i) => div().size(4).rounded(2).bg(c).loop("opacity", { from: 0.45, to: 1, period: 1200 + i * 160 })));
const clock = (at) => { const d = new Date(at ?? NaN); return isNaN(d) ? "" : `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const Z = () => settings().zoom || 1; // 잰 크기와 굴린 거리는 확대된 값으로 온다. 그릴 때 값으로 되돌린다
const NOTE = { Interrupted: "멈췄어요", "Conversation compacted": "여기까지의 대화를 줄였어요" };
const fence = (lines) => "~~~~text\n" + lines.join("\n") + "\n~~~~";
const squeeze = (s) => (s ?? "").replace(/[\s*_`#>]+/g, " ").trim();
const sameAsk = (a, b) => JSON.stringify([a?.question, a?.options, a?.selected]) === JSON.stringify([b?.question, b?.options, b?.selected]);

export default class Chat extends View {
  init(_props, cx) {
    this.limit = PAGE;
    this.open = new Set(); // 펼친 도구 묶음
    this.pending = []; // 보냈지만 아직 기록에 없는 말
    this.off = this.viewH = this.contentH = 0;
    this.width = 600;
    this.n = 0;
    this.input = TextareaState.new({ placeholder: "Coordinator에게" });
    this.input.set_auto_grow(1, 10);
    this.input.on("submit", (e, cx) => {
      if (e?.shift) return;
      const v = this.input.value(), at = this.input.selected_range().start; // 엔터가 커서 자리에 넣은 줄바꿈을 뺀다
      this.send(cx, v[at - 1] === "\n" ? v.slice(0, at - 1) + v.slice(at) : v);
    });
    // 뜨자마자 커서를 가져가지 않는다. 다른 칸에 치던 글자가 여기로 들어온다.
    cx.spawn(async (cx) => { for (;;) { if ((await nextCommand()) === "focus") this.input.focus(); cx.notify(); } });
    cx.timer.every(TICK, (cx) => this.tick(cx));
  }

  // TODO: 채팅 칸은 하나라고 본다. 둘이 되면 칸마다 제 탭을 알아야 한다.
  pane() { return panes().find((p) => p.mod === "chat") ?? null; }

  // 에이전트가 끝나고 셸만 남은 터미널은 없는 것으로 친다. 거기 보낸 말은 셸 명령이 된다.
  terminal() {
    const tab = this.pane()?.tab;
    return terminals().find((x) => tab && x.labels?.["chat.tab"] === tab && x.state === "live" && agentKind(x)) ?? null;
  }

  get term() { return this.terminal()?.address ?? null; }

  // 화면에 보일 때만 읽는다.
  seen() {
    const tab = this.pane()?.tab;
    return Boolean(window()?.visible && spaces().some((s) => s.active && s.tabs.some((x) => x.active && x.id === tab)));
  }

  tick(cx) {
    if (checking() || this.busy || !this.term || !this.seen()) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try { if (await this.read()) cx.notify(); this.fault = null; }
      catch (e) { const s = String(e?.message ?? e); if (s !== this.fault) { this.fault = s; cx.notify(); } }
      this.busy = false;
    });
  }

  // 기록에 새로 적힌 것과 터미널 화면을 읽는다. 달라졌으면 true.
  async read() {
    const term = this.terminal(), kind = agentKind(term);
    if (!kind) return false;
    let changed = false;
    if (!this.tail || this.n++ % 8 === 0) { // /clear 나 다시 띄우기로 기록 파일이 바뀔 수 있다
      const file = await locate(term, kind);
      if (file && file !== this.tail?.file) {
        this.tail = new Tail(file, machineOf(this.term));
        this.t = new Transcript(kind);
        this.off = 0;
        changed = true;
      }
    }
    const lines = this.tail ? await this.tail.read() : [];
    for (const l of lines) this.t.feed(l);
    const status = this.terminal()?.status, r = await hc(["read", this.term, "--lines", "80"]);
    const screen = r.code === 0 ? r.stdout.replace(/\s+$/, "") : "";
    const now = status === "working" ? live(screen, kind) : null;
    // 켜지는 중(기록도 상태도 아직 없음)에 묻는 업데이트 · 폴더 신뢰 창은 상태로 알 수 없다. 고를 것이 보이면 질문이다.
    const ask = status === "blocked" || (!status && !this.tail && parsePrompt(screen)) ? "menu" : status === "working" ? null : menuAtBottom(screen);
    const next = { now, ask, screen: ask ? screen.split("\n").slice(-40).join("\n") : null, status };
    changed ||= lines.length > 0 || JSON.stringify(next) !== JSON.stringify(this.live);
    this.live = next;
    return this.settle() || changed;
  }

  users() { return (this.t?.entries ?? []).filter((e) => e.kind === "user"); }

  settle() {
    const users = this.users(), busy = ["working", "blocked"].includes(this.live?.status), was = this.pending.length;
    this.pending = this.pending.filter((p) => !users.slice(p.users).some((u) => squeeze(u.text).includes(squeeze(p.text).slice(0, 60))) && (busy || Date.now() - p.at < 15000));
    return this.pending.length !== was;
  }

  send(cx, value = this.input.value()) {
    const text = value.trim();
    if (!text || text === "/" || !this.term) return; // "/" 만 보내면 터미널 메뉴의 첫 명령이 돈다
    if (this.live?.ask) { this.error = "위 질문에 먼저 답해 주세요."; return cx.notify(); }
    this.input.set_value("");
    this.off = 0;
    this.error = null;
    const p = { text, users: this.users().length, at: Date.now() };
    if (!/^[/!]/.test(text)) this.pending.push(p);
    cx.spawn(async (cx) => {
      const r = await hc(["send", this.term, text]);
      if (r.code !== 0) { // 못 보낸 말은 입력창에 돌려준다
        this.pending = this.pending.filter((x) => x !== p);
        this.error = `못 보냈어요. ${r.stderr.trim().slice(0, 200)}`;
        if (!this.input.value().trim()) this.input.set_value(text);
      }
      cx.notify();
    });
    cx.notify();
  }

  // 고르기 직전에 화면을 다시 읽는다. 그새 질문이 바뀌었으면 누르지 않는다.
  pick(q, n, cx) {
    if (this.picking) return;
    this.picking = true;
    cx.spawn(async (cx) => {
      const r = await hc(["read", this.term, "--lines", "40"]);
      if (r.code === 0 && sameAsk(parsePrompt(r.stdout.replace(/\s+$/, "")), q)) {
        await hc(["keys", this.term, ...choose(q.selected, n)]);
        this.live = { ...this.live, ask: null };
        this.error = null;
      } else this.error = "질문이 그새 바뀌었어요. 다시 골라 주세요.";
      this.picking = false;
      cx.notify();
    });
  }

  // 꺼진 Coordinator 를 뒤 탭에 다시 켠다.
  wake(cx) {
    if (this.waking) return;
    this.waking = true;
    this.error = null;
    cx.spawn(async (cx) => {
      const r = await exec(`${home()}/.local/bin/herdr-boss`, ["wake", this.pane().tab], { timeout: 60000 }).catch((e) => ({ code: 1, stderr: String(e) }));
      if (r.code !== 0) this.error = `못 켰어요. ${r.stderr.trim().slice(0, 200)}`;
      for (let i = 0; i < 40 && r.code === 0 && !this.term; i++) await exec("sleep", ["0.5"]);
      this.waking = false;
      cx.notify();
    });
    cx.notify();
  }

  md(id, text) { return TextView.markdown(id, text).selectable(true); }
  clamp() { this.off = Math.max(0, Math.min(this.off, Math.max(0, this.contentH - this.viewH))); }
  side() { return Math.max(18, Math.round((this.width - WIDE) / 2)); }
  mono(el) { const f = settings().font_family; return f ? el.font_family(f) : el; }

  // 내 말만 오른쪽에 옅은 판으로 둔다. 답은 판 없이 그대로 읽는다.
  mine(text, at, t) {
    return h_flex().w_full().gap(8).items_end().justify_end().pt(6)
      .child(div().flex_none().text_size(11).text_color(t.dim).child(at))
      .child(div().max_w(Math.floor(0.8 * (this.width - 2 * this.side()))).px(12).py(7).rounded(12).bg(t.raised).children(text.split("\n").map((l) => div().child(l || " "))));
  }

  entry(e, t) {
    if (e.kind === "user") return this.mine(e.text || `그림 ${e.images.length}장`, clock(e.at), t);
    if (e.kind === "assistant") return div().w_full().child(this.md(e.key, e.text));
    if (e.kind === "tools") return this.tools(e, t);
    if (e.kind === "output") return this.mono(div().w_full().text_size(11).text_color(t.dim)).children(e.text.trim().split("\n").slice(0, 40).map((l) => div().child(l || " ")));
    const text = e.kind === "card" ? `대화 분량 ${e.pct ?? "?"}% (${e.used ?? "?"} / ${e.max ?? "?"})` : NOTE[e.text] ?? e.text.slice(0, 400);
    return h_flex().w_full().justify_center().text_size(11).text_color(t.dim).child(text);
  }

  tools(e, t) {
    const open = this.open.has(e.key), one = e.items.length === 1 ? e.items[0] : null;
    const label = one ? [one.name, one.summary].filter(Boolean).join("  ") : `도구 ${e.items.length}번  ${[...new Set(e.items.map((i) => i.name))].join(", ")}`;
    return v_flex().w_full().gap(6)
      .child(h_flex().id(`tg-${e.key}`).gap(6).items_center().cursor_pointer().text_size(12).text_color(t.dim).hover((s) => s.text_color(t.muted))
        .on_click((_e, cx) => { open ? this.open.delete(e.key) : this.open.add(e.key); cx.notify(); })
        .child(ico(open ? "fold" : "chevron", 11, t.dim)).child(div().flex_1().min_w(0).truncate().child(label))
        .when(e.items.some((i) => i.error), (el) => el.child(div().flex_none().text_color(t.unknown).child("실패"))))
      .when(open, (el) => el.children(e.items.map((i, n) => {
        const out = (i.result ?? "").trimEnd().split("\n");
        return v_flex().pl(16).gap(4).child(div().text_size(12).text_color(t.muted).truncate().child(`${i.name}  ${i.summary}`))
          .when(Boolean(i.result?.trim()), (d) => d.child(div().text_size(11).child(this.md(`${e.key}-${n}`, fence(out.length > 30 ? [...out.slice(0, 30), `… ${out.length - 30}줄 더`] : out)))));
      })));
  }

  // 일하는 동안: 쓰고 있는 답이나 돌리는 명령. 기록에 이미 있으면 숨 쉬는 점만.
  working(t) {
    const w = this.live?.now;
    if (w?.kind === "run") return h_flex().w_full().gap(8).items_center().text_size(12).text_color(t.dim).child(dots(t.dim)).child(div().flex_1().min_w(0).truncate().child(w.title));
    const ents = this.t?.entries ?? [], from = ents.findLastIndex((e) => e.kind === "user"), text = squeeze(w?.text);
    const logged = !text || ents.slice(from + 1).some((e) => e.kind === "assistant" && (squeeze(e.text).includes(text.slice(0, 80)) || squeeze(e.text).includes(text.slice(-80))));
    return logged ? h_flex().h(20).items_center().child(dots(t.dim)) : div().w_full().child(this.md("live", w.text));
  }

  body(t) {
    const ents = this.t?.entries ?? [], start = Math.max(0, ents.length - this.limit);
    const content = v_flex().id("content").absolute().left(0).right(0).bottom(-this.off).px(this.side()).py(18).gap(14)
      .on_size_change((size, cx) => { // 위로 올려 읽는 중이면 아래에 새 말이 붙어도 제자리
        const h = size.height / Z();
        if (this.off > 0 && this.contentH > 0 && !this.earlier) this.off += h - this.contentH;
        this.earlier = false;
        this.contentH = h;
        this.clamp();
        cx.notify();
      })
      .when(start > 0, (el) => el.child(h_flex().w_full().justify_center().child(div().id("earlier").cursor_pointer().text_size(12).text_color(t.dim).hover((s) => s.text_color(t.muted))
        .on_click((_e, cx) => { this.earlier = true; this.limit += PAGE; cx.notify(); }).child("이전 대화 더 보기"))))
      .children(ents.slice(start).map((e) => this.entry(e, t)))
      .children(this.pending.map((p) => this.mine(p.text, "", t).opacity(0.6)))
      .when(this.live?.status === "working", (el) => el.child(this.working(t)));
    const max = this.contentH - this.viewH;
    return div().id("scroll").relative().flex_1().min_h(0).overflow_hidden()
      .on_size_change((size, cx) => { this.viewH = size.height / Z(); this.width = size.width / Z(); this.clamp(); cx.notify(); })
      .on_scroll_wheel((e, cx) => { this.off += e.delta.y / Z(); this.clamp(); cx.notify(); })
      .child(content)
      .when(!ents.length && Boolean(this.term), (el) => el.child(v_flex().absolute().inset_0().items_center().justify_center().text_color(t.dim).child(this.live ? "아직 나눈 대화가 없어요." : "불러오는 중")))
      .when(max > 4 && this.viewH > 0, (el) => {
        const h = Math.max(24, this.viewH * this.viewH / this.contentH);
        return el.child(div().absolute().right(3).top((1 - this.off / max) * (this.viewH - h)).w(4).h(h).rounded(2).bg(t.selected));
      })
      .when(this.off > 40, (el) => el.child(div().id("latest").absolute().bottom(12).right(16).size(32).rounded(16).flex().items_center().justify_center().cursor_pointer().bg(t.raised).border_1().border_color(t.input).tooltip("맨 아래로")
        .hover((s) => s.bg(t.input)).on_click((_e, cx) => { this.off = 0; cx.notify(); }).child(ico("down", 15, t.muted))));
  }

  // 터미널이 묻는 것 = 입력칸과 같은 판. 라임 점은 내 차례. 고를 것이 있으면 줄로, 못 읽으면 화면 그대로와 키 단추.
  ask(t) {
    const form = this.live.ask === "form", q = form ? null : parsePrompt(this.live.screen);
    const key = (k, label) => div().id(`key-${k}`).h(28).px(12).flex().items_center().rounded(8).cursor_pointer().border_1().border_color(t.input).text_size(12).text_color(t.muted).hover((s) => s.bg(t.input).text_color(t.foreground)).on_click(() => hc(["keys", this.term, k])).child(label);
    return v_flex().w_full().p(12).gap(10).rounded(16).border_1().border_color(t.input).bg(t.raised)
      .child(h_flex().gap(8).items_start().child(div().mt(6).size(6).flex_none().rounded(3).bg(t.blocked).loop("opacity", { from: 0.35, to: 1, period: 1600 }))
        .child(div().flex_1().min_w(0).text_size(13).child(q?.question ? this.md("question", q.question) : "터미널이 답을 기다려요")))
      .when(Boolean(q), (el) => el.child(v_flex().children(q.options.map((o, n) => h_flex().id(`choice-${n}`).min_h(34).px(8).py(7).gap(10).rounded(8).items_center().cursor_pointer()
        .hover((s) => s.bg(t.input)).on_click((_e, cx) => this.pick(q, n, cx))
        .child(div().w(12).flex_none().text_size(12).text_color(t.dim).child(String(n + 1))).child(div().flex_1().min_w(0).text_size(13).child(o)).child(ico("chevron", 11, t.dim))))))
      .when(!q, (el) => el.child(this.mono(div().text_size(11).text_color(t.muted)).child(this.md("screen", fence(this.live.screen.split("\n").slice(-24))))))
      .child(h_flex().gap(6).when(!q, (el) => el.child(key("up", "↑")).child(key("down", "↓")).when(form, (x) => x.child(key("left", "←")).child(key("right", "→"))).child(key("enter", "Enter"))).child(key("esc", "Esc")));
  }

  foot(t) {
    const err = this.error ?? this.fault, box = v_flex().flex_none().px(this.side()).pb(18).gap(8)
      .when(Boolean(this.live?.ask && this.term), (el) => el.child(this.ask(t)))
      .when(Boolean(err), (el) => el.child(div().text_size(12).text_color(t.unknown).child(err ?? "")));
    if (!this.term) return box.child(h_flex().h(48).px(16).gap(12).items_center().rounded(24).border_1().border_color(t.input).text_color(t.dim)
      .child(div().flex_1().child(this.waking ? "Coordinator를 켜는 중" : "Coordinator가 꺼져 있어요"))
      .child(this.waking ? dots(t.dim) : div().id("wake").cursor_pointer().text_color(t.foreground).on_click((_e, cx) => this.wake(cx)).child("켜기")));
    const typed = Boolean(this.input.value().trim()), stop = !typed && this.live?.status === "working";
    const end = div().id("send").size(32).flex_none().rounded(16).flex().items_center().justify_center().cursor_pointer().bg(typed ? t.accent : t.input).tooltip(stop ? "멈추기" : "보내기")
      .on_click((_e, cx) => (stop ? hc(["interrupt", this.term]) : this.send(cx)))
      .child(stop ? div().size(10).rounded(2).bg(t.foreground) : ico("up", 15, typed ? t.background : t.dim));
    return box.child(h_flex().w_full().p(7).pl(12).gap(8).items_end().rounded(24).border_1().border_color(t.input).bg(t.raised)
      .child(Textarea.new(this.input).flex_1().min_w(0).py(6).border_0().bg(t.raised).text_size(13).text_color(t.foreground)).child(end));
  }

  render() {
    const t = theme();
    return v_flex().size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13).child(this.body(t)).child(this.foot(t));
  }
}
