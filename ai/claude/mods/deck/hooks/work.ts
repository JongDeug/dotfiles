// /deck:work — 서브에이전트 · 팀원 작업 현황 pane. 줄 만들기는 여기(시험), 읽기 · 그리기는 register.tsx.
import { cellWidth } from './board'

/** 에이전트가 지금(마지막으로) 부른 도구 — 무엇을 · 언제 · 끝났나 */
export type Act = { tool: string; detail: string; at: number; done: boolean }
/** $.agent.list() 한 줄에서 pane 이 쓰는 것만 */
export type Agent = { id: string; name: string; status: string; label: string; startTime: number; tokens: number; cwd: string }
export type Line = { text: string; tone: 'busy' | 'text' | 'dim' | 'red'; bold?: boolean }

export const SPIN = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'
const BUSY = ['running', 'pending']
const OVER = ['completed', 'failed', 'killed']
// 일하는 중 → 시작하는 중 → 답 기다림 → 쉬는 중 → 끝난 것
const ORDER: Record<string, number> = { running: 0, pending: 1, waiting: 2, idle: 3, completed: 4, failed: 5, killed: 6 }
const WORD: Record<string, string> = { running: '일하는 중', pending: '시작하는 중', waiting: '답 기다림', idle: '쉬는 중', completed: '끝', failed: '실패', killed: '멈춤' }
const MARK: Record<string, string> = { waiting: '◐', idle: '◌', completed: '✓', failed: '✗', killed: '■' }

export const isBusy = (a: Agent): boolean => BUSY.includes(a.status)

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const base = (v: unknown) => (typeof v === 'string' ? (v.split('/').filter(Boolean).pop() ?? v) : '')

/** 도구 호출 인자에서 사람이 읽을 한 줄 — 설명이 있으면 설명, 없으면 파일 · 요약 · 명령 · 패턴 */
export function detailOf(args: Record<string, unknown>): string {
  return (
    str(args.description) || base(args.file_path) || base(args.notebook_path) || str(args.summary) ||
    str(args.command) || str(args.pattern) || str(args.query) || str(args.url) || base(args.path) || ''
  ).replace(/\s+/g, ' ').trim()
}

export function sortAgents(list: Agent[]): Agent[] {
  return [...list].sort((x, y) => (ORDER[x.status] ?? 9) - (ORDER[y.status] ?? 9) || y.startTime - x.startTime)
}

/** 걸린 시간 "12초 · 3분 · 1시간 5분" */
export function span(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  return s < 60 ? `${s}초` : s < 3600 ? `${Math.floor(s / 60)}분` : `${Math.floor(s / 3600)}시간 ${Math.floor((s % 3600) / 60)}분`
}

/** 화면 칸 폭(한글 두 칸)으로 자른다 */
export function clip(text: string, cols: number): string {
  if (cellWidth(text) <= cols) return text
  let out = ''
  for (const ch of text) {
    if (cellWidth(out + ch) > cols - 1) break
    out += ch
  }
  return `${out}…`
}

/** pane 의 줄들 — 맨 위 합계, 에이전트마다 머리 · 지금 하는 도구 · 진행 요약 · 워크트리 */
export function workLines(list: Agent[], acts: ReadonlyMap<string, Act>, now: number, frame: number, cols: number): Line[] {
  const busy = list.filter(isBusy).length
  const resting = list.filter(a => a.status === 'idle' || a.status === 'waiting').length
  const lines: Line[] = [{ text: `일하는 중 ${busy} · 쉬는 중 ${resting} · 전체 ${list.length}`, tone: 'dim' }]
  if (list.length === 0) lines.push({ text: '돌고 있는 서브에이전트 · 팀원이 없다', tone: 'dim' })
  for (const a of sortAgents(list)) {
    const on = isBusy(a)
    const over = OVER.includes(a.status)
    const mark = on ? SPIN[frame % SPIN.length] : (MARK[a.status] ?? '·')
    lines.push({ text: '', tone: 'dim' })
    lines.push({
      text: clip(`${mark} ${a.name}  ${WORD[a.status] ?? a.status} · ${span(now - a.startTime)} · ${Math.round(a.tokens / 1000)}k`, cols),
      tone: on ? 'busy' : a.status === 'failed' ? 'red' : over ? 'dim' : 'text',
      bold: !over,
    })
    const act = acts.get(a.id)
    if (act && !over) {
      const what = `${act.done ? '마지막' : '지금'} ${act.tool}${act.detail ? ` · ${act.detail}` : ''} (${span(now - act.at)} 전)`
      lines.push({ text: clip(`  ▸ ${what}`, cols), tone: on && !act.done ? 'busy' : 'dim' })
    }
    if (a.label) lines.push({ text: clip(`  ${a.label}`, cols), tone: 'dim' })
    const wt = a.cwd.split('/').filter(Boolean).pop()
    if (wt) lines.push({ text: clip(`  ${wt}`, cols), tone: 'dim' })
  }
  return lines
}
