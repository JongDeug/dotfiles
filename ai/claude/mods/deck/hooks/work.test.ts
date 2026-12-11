import { expect, test } from 'claude-code/testing'
import { clip, detailOf, workLines, type Act, type Agent } from './work'

const agent = (over: Partial<Agent>): Agent => ({ id: 'a', name: 'atdd-desk', status: 'running', label: '데스크톱 할일 ATDD', startTime: 0, tokens: 45_000, cwd: '/w/todo-atdd-desk', ...over })

test('도구 한 줄 — 설명 · 파일 이름 · 명령 차례', () => {
  expect(detailOf({ description: '할일 시험 돌리기', command: 'cargo test' })).toBe('할일 시험 돌리기')
  expect(detailOf({ file_path: '/r/app/src/todo/tests/moving.rs' })).toBe('moving.rs')
  expect(detailOf({ command: 'git  status\n--short' })).toBe('git status --short')
  expect(detailOf({})).toBe('')
})

test('일하는 중 = 스피너 · 지금 도구 초록, 쉬는 중 = ◌', () => {
  const acts = new Map<string, Act>([['a', { tool: 'Bash', detail: '할일 시험 돌리기', at: 50_000, done: false }]])
  const lines = workLines([agent({}), agent({ id: 'b', name: 'atdd-ios', status: 'idle', startTime: 1 })], acts, 62_000, 3, 80)
  expect(lines[0]!.text).toBe('일하는 중 1 · 쉬는 중 1 · 전체 2')
  const head = lines.find(l => l.text.includes('atdd-desk'))!
  expect(head.text.startsWith('⠸ atdd-desk  일하는 중 · 1분 · 45k')).toBe(true)
  expect(head.tone).toBe('busy')
  const now = lines.find(l => l.text.includes('▸'))!
  expect(now.text).toBe('  ▸ 지금 Bash · 할일 시험 돌리기 (12초 전)')
  expect(now.tone).toBe('busy')
  const rest = lines.find(l => l.text.includes('atdd-ios'))!
  expect(rest.text.startsWith('◌ atdd-ios  쉬는 중')).toBe(true)
  expect(rest.tone).toBe('text')
})

test('끝난 도구는 "마지막" 흐리게, 끝난 에이전트는 맨 아래 흐리게 · 도구 줄 없음', () => {
  const acts = new Map<string, Act>([
    ['a', { tool: 'Edit', detail: 'moving.rs', at: 0, done: true }],
    ['c', { tool: 'Read', detail: 'x.rs', at: 0, done: true }],
  ])
  const lines = workLines([agent({ id: 'c', name: 'sync', status: 'completed', startTime: 9 }), agent({})], acts, 180_000, 0, 80)
  const heads = lines.filter(l => l.bold !== undefined && l.text !== '' && !l.text.startsWith('일하는'))
  expect(heads.map(l => l.text.split('  ')[0])).toEqual(['⠋ atdd-desk', '✓ sync'])
  expect(heads[1]!.tone).toBe('dim')
  expect(lines.filter(l => l.text.includes('▸')).map(l => [l.text, l.tone])).toEqual([['  ▸ 마지막 Edit · moving.rs (3분 전)', 'dim']])
})

test('칸 폭으로 자른다 — 한글은 두 칸', () => {
  expect(clip('가나다라', 5)).toBe('가나…')
  expect(clip('abc', 5)).toBe('abc')
})
