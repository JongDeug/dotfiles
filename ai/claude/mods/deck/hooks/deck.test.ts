import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { HELP } from './help'

// 답 속 블록이 그림으로 바뀌는 길: 렌더러(node)는 가짜로 답한다.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const props = (text: string) => ({ text, isFirstOfReply: true }) as never

function world(on: On, env: Record<string, string> = {}) {
  mock.clock(on, { now: 1_000_000 })
  on('env.get', ($, e) => ({ value: env[e.name] ?? (e.name === 'CLAUDE_CODE_FORCE_TERMINAL_IMAGES' ? '1' : e.name === 'HOME' ? '/home/me' : undefined) }))
  const calls: string[] = []
  on('process.run', ($, e) => {
    const argv = e.argv as string[]
    calls.push(argv.join(' '))
    const script = argv[1] ?? ''
    const items = (JSON.parse(String(e.init?.stdin ?? '{"items":[]}')).items ?? []) as { key: string }[]
    const results = items.map(it => ({ key: it.key, png: PNG, columns: 40, rows: 10 }))
    const stdout = script.endsWith('convert.sh') ? `{"path":"${argv[3]}","file":"/cache/a.png","width":800,"height":600}\n` : JSON.stringify({ results })
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('fs.read', () => ({ value: { base64: PNG } }))
  // 엔진이 그리는 글.
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: [String((e.props as { text?: unknown }).text ?? '')] }))
  return calls
}

test('chart · mermaid · 이미지 블록은 처음엔 글, 렌더러가 답하면 그림 — 렌더러마다 한 번씩만 부른다', async ($, on) => {
  const calls = world(on)
  const text = ['앞', '```mermaid', 'flowchart LR', '  A --> B', '```', '```chart', '{"title":"t","mark":"bar"}', '```', '![사진](/tmp/a.png)', '끝'].join('\n')
  const ui = await $.ui.mount({ plugin: 'deck', surface: 'terminal', component: 'AssistantMessage', props: props(text) })
  // 그려진 뒤: 그림 세 장, 앞뒤 글은 그대로.
  const images = await ui.findAll({ type: 'Image' })
  expect(images.length).toBe(3)
  // herdr 는 파일 그림을 빈 칸으로 둔다 — 셋 다 base64 로 넘긴다.
  expect(images.map(i => (i.props.source as { png?: string }).png)).toEqual([PNG, PNG, PNG])
  expect((await ui.find({ text: /^앞$/ }))?.text).toBe('앞')
  expect((await ui.find({ text: /^끝$/ }))?.text).toBe('끝')
  expect(calls.filter(c => c.includes('mermaid.mjs')).length).toBe(1)
  expect(calls.filter(c => c.includes('chart.mjs')).length).toBe(1)
  expect(calls.filter(c => c.includes('convert.sh')).length).toBe(1)
})

test('한 답의 그림이 2 MiB 를 넘으면 넘친 그림만 글로 둔다 — 나머지는 그린다', async ($, on) => {
  const big = PNG.slice(0, 92) + 'A'.repeat(1_199_908) // PNG 머리로 시작해야 엔진이 받는다
  mock.clock(on, { now: 1_000_000 })
  on('env.get', ($, e) => ({ value: e.name === 'CLAUDE_CODE_FORCE_TERMINAL_IMAGES' ? '1' : undefined }))
  on('fs.read', () => ({ value: { base64: big } }))
  on('process.run', ($, e) => {
    const paths = (e.argv as string[]).slice(3)
    const stdout = (e.argv as string[])[1]?.endsWith('convert.sh')
      ? paths.map(p => `{"path":"${p}","file":"/c${p}","width":800,"height":600}`).join('\n')
      : JSON.stringify({ results: (JSON.parse(String(e.init?.stdin)).items as { key: string }[]).map(it => ({ key: it.key, png: PNG, columns: 40, rows: 10 })) })
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: [String((e.props as { text?: unknown }).text ?? '')] }))
  const text = ['![하나](/tmp/1.png)', '![둘](/tmp/2.png)', '```mermaid', 'flowchart LR', '  A --> B', '```'].join('\n')
  const ui = await $.ui.mount({ plugin: 'deck', surface: 'terminal', component: 'AssistantMessage', props: props(text) })
  const sizes = (await ui.findAll({ type: 'Image' })).map(i => (i.props.source as { png: string }).png.length)
  expect(sizes).toEqual([big.length, PNG.length])
  expect(await ui.find({ text: /2 MiB/ })).toBeTruthy()
})

test('그림 밑 ▴ 접기는 그 그림만 한 줄로 접고 ▾ 펼치기로 되돌린다 — 다른 답의 같은 그림은 그대로', async ($, on) => {
  world(on)
  const text = ['앞', '![사진](/tmp/a.png)', '끝'].join('\n')
  const one = await $.ui.mount({ plugin: 'deck', surface: 'terminal', component: 'AssistantMessage', requestId: 'm1', props: props(text) })
  const two = await $.ui.mount({ plugin: 'deck', surface: 'terminal', component: 'AssistantMessage', requestId: 'm2', props: props(text) })
  expect((await one.findAll({ type: 'Image' })).length).toBe(1)
  await one.press({ key: (await one.find({ type: 'Button', text: /접기/ }))!.key! })
  expect((await one.findAll({ type: 'Image' })).length).toBe(0)
  expect((await one.find({ type: 'Text', text: /^▸ / }))?.text).toBe('▸ 사진')
  expect((await one.find({ text: /^끝$/ }))?.text).toBe('끝')
  expect((await two.findAll({ type: 'Image' })).length).toBe(1)
  await one.press({ key: (await one.find({ type: 'Button', text: /펼치기/ }))!.key! })
  expect((await one.findAll({ type: 'Image' })).length).toBe(1)
})

test('렌더러가 어떤 블록의 결과를 빠뜨려도 다시 부르기를 되풀이하지 않는다 — 못 그림으로 남긴다', async ($, on) => {
  mock.clock(on, { now: 1_000_000 })
  on('env.get', ($, e) => ({ value: e.name === 'CLAUDE_CODE_FORCE_TERMINAL_IMAGES' ? '1' : undefined }))
  let runs = 0
  on('process.run', () => {
    runs += 1
    return { value: { exitCode: 0, stdout: JSON.stringify({ results: [] }), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: [String((e.props as { text?: unknown }).text ?? '')] }))
  const ui = await $.ui.mount({ plugin: 'deck', surface: 'terminal', component: 'AssistantMessage', props: props(['```chart', '{"mark":"bar"}', '```'].join('\n')) })
  expect((await ui.find({ text: /차트를 그리지 못했다/ }))?.text).toMatch(/그리지 못했다/)
  expect(runs).toBe(1)
})

test('커밋·PR 서명 지시는 비우고 다른 문구는 엔진대로', async ($, on) => {
  on('attribution.text', ($, e) => ({ text: `engine:${e.kind}` }))
  expect((await $.attribution.text({ kind: 'commit', text: 'Co-Authored-By: Claude' })).text).toBe('')
  expect((await $.attribution.text({ kind: 'pr', text: 'Generated with Claude Code' })).text).toBe('')
  expect((await $.attribution.text({ kind: 'remedy', text: 'x' })).text).toBe('engine:remedy')
})

test('Claude 서명 줄이 든 git commit 은 실행 전에 막고, 깨끗한 커밋은 그대로 실행', async ($, on) => {
  const ran: string[] = []
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('tool.call', ($, e) => {
    ran.push(String((e as { command?: unknown }).command))
    return { result: { stdout: 'ok' } } as never
  })
  const bad = await $.tool.call({ tool: 'Bash', command: 'git commit -m "feat" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"' })
  expect(String(bad.deny ?? bad.text)).toMatch(/서명 줄/)
  expect(ran).toEqual([])
  await $.tool.call({ tool: 'Bash', command: 'git commit -m "feat: 깨끗"' })
  expect(ran).toEqual(['git commit -m "feat: 깨끗"'])
})

test('/deck:help 는 안내를 글로 찍고, 등록한 명령은 모두 안내에 있다', async ($, on) => {
  mock.clock(on, { now: 1_000_000 })
  const opened: string[] = []
  on('ui.open', ($, e) => (opened.push(e.id), { value: undefined }) as never)
  const r = await $.command.run({ command: 'deck:help', args: '' } as never)
  const text = String((r as { text?: string }).text)
  expect(text).toMatch(/  scale +0\.5~2 — 다이어그램 크기/)
  expect(opened).toEqual([])
  const keys = HELP.flatMap(sec => sec.rows.map(([k]) => k))
  for (const name of ['/deck:help', '/deck:pin', '/deck:config', '/deck:sync']) expect(keys.some(k => k.split(' ')[0] === name)).toBe(true)
})

test('/deck:pin 은 직전 답의 마지막 표를 Esc 로 안 닫히는 pane 에 띄우고, /deck:pin off 로 내린다', async ($, on) => {
  mock.clock(on, { now: 1_000_000 })
  const opened: Record<string, unknown>[] = []
  const closed: string[] = []
  on('session.messages', () => ({ value: [
    { role: 'user', text: '표 줘', toolUses: [] },
    { role: 'assistant', text: '**비교:**\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n끝', toolUses: [] },
  ] }) as never)
  on('ui.open', ($, e) => (opened.push({ ...e }), { value: { isPlaced: true } }) as never)
  on('ui.close', ($, e) => (closed.push(e.id), { value: undefined }) as never)
  const r = await $.command.run({ command: 'deck:pin', args: '' } as never)
  expect(String((r as { text?: string }).text)).toMatch(/고정했다: 비교/)
  expect(opened).toEqual([{ id: 'deck-pin', title: '📌 비교', rows: 7 }])
  await $.command.run({ command: 'deck:pin', args: 'off' } as never)
  expect(closed).toEqual(['deck-pin'])
})

test('/deck:config 는 deck 설정만 보여 주고, <이름> <값> 으로 바꾼다 — 숫자 칸은 숫자로', async ($, on) => {
  mock.clock(on, { now: 1_000_000 })
  const mine = { plugin: 'deck', tier: 'user' }
  on('config.list', () => ({ value: [
    { key: 'theme', label: '테마', kind: 'choice', value: 'dark', provider: { plugin: 'engine', tier: 'core' }, isLocked: false },
    { key: 'deck.style', label: '그림 스타일', kind: 'choice', value: 'clean', options: ['clean', 'sketch'], provider: mine, isLocked: false },
    { key: 'deck.scale', label: '다이어그램 크기', kind: 'number', value: 1, provider: mine, isLocked: false },
  ] }) as never)
  const sets: unknown[] = []
  on('config.set', ($, e) => (sets.push({ key: e.key, value: e.value }), { value: e.value }) as never)
  const run = async (args: string) => String(((await $.command.run({ command: 'deck:config', args } as never)) as { text?: string }).text)
  const all = await run('')
  expect(all).toMatch(/style = clean  \(clean \| sketch\)/)
  expect(all).not.toMatch(/theme/)
  expect(await run('scale 1.5')).toBe('scale = 1.5')
  expect(await run('style sketch')).toBe('style = sketch')
  expect(sets).toEqual([{ key: 'deck.scale', value: 1.5 }, { key: 'deck.style', value: 'sketch' }])
  expect(await run('scale 크게')).toMatch(/숫자/)
  expect(await run('size 2')).toMatch(/그런 설정은 없다/)
})

test('/deck:sync 는 sync.mjs 를 돌리고 마지막 줄을 알림으로 띄운다', async ($, on) => {
  mock.clock(on, { now: 1_000_000 })
  const ran: string[] = []
  const toasts: string[] = []
  on('process.run', ($, e) => {
    ran.push(e.argv.join(' '))
    return { value: { exitCode: 0, stdout: '.claude: ok\ndeck 설치: .claude 0.4.5 — 세션 리로드 2', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('ui.toast', ($, e) => (toasts.push(String(e.text)), { value: undefined }) as never)
  const r = await $.command.run({ command: 'deck:sync', args: '' } as never)
  expect(String((r as { text?: string }).text)).toMatch(/리로드하는 중/)
  for (let i = 0; i < 50 && !toasts.length; i++) await Promise.resolve() // 기다리지 않고 돌린 sync 가 끝나게
  expect(ran.some(c => c.endsWith('/bin/sync.mjs'))).toBe(true)
  expect(toasts).toContain('deck sync: deck 설치: .claude 0.4.5 — 세션 리로드 2')
})

test('렌더러가 한 번 빈 출력을 줘도 다시 한 번 불러 그린다 — 두 번째도 실패하면 이유를 보여 준다', async ($, on) => {
  mock.clock(on, { now: 1_000_000 })
  on('env.get', ($, e) => ({ value: e.name === 'CLAUDE_CODE_FORCE_TERMINAL_IMAGES' ? '1' : undefined }))
  let runs = 0
  on('process.run', ($, e) => {
    runs += 1
    const items = (JSON.parse(String(e.init?.stdin ?? '{"items":[]}')).items ?? []) as { key: string }[]
    // 첫 부름은 빈 출력(2026-10-08 "JSON Parse error: Unexpected EOF"), 두 번째는 정상.
    const stdout = runs === 1 ? '' : JSON.stringify({ results: items.map(it => ({ key: it.key, png: PNG, columns: 40, rows: 10 })) })
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: [String((e.props as { text?: unknown }).text ?? '')] }))
  const ui = await $.ui.mount({ plugin: 'deck', surface: 'terminal', component: 'AssistantMessage', props: props(['```mermaid', 'flowchart LR', '  A --> B', '```'].join('\n')) })
  expect((await ui.findAll({ type: 'Image' })).length).toBe(1)
  expect(runs).toBe(2)
})

test('두 번 다 빈 출력이면 못 그림 — Unexpected EOF 대신 무엇이 비었는지 말한다', async ($, on) => {
  mock.clock(on, { now: 1_000_000 })
  on('env.get', ($, e) => ({ value: e.name === 'CLAUDE_CODE_FORCE_TERMINAL_IMAGES' ? '1' : undefined }))
  let runs = 0
  on('process.run', () => { runs += 1; return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } })
  on('ui.render', ($, e) => $.ui.resolve(e).Text({ children: [String((e.props as { text?: unknown }).text ?? '')] }))
  const ui = await $.ui.mount({ plugin: 'deck', surface: 'terminal', component: 'AssistantMessage', props: props(['```mermaid', 'flowchart LR', '  C --> D', '```'].join('\n')) })
  expect((await ui.find({ text: /아무것도 내지 않았다/ }))?.text).toMatch(/그리지 못했다/)
  expect(runs).toBe(2)
})

