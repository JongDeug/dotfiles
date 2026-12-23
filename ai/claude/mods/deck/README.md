# Flight Deck (`deck`)

`/deck:help` — 하는 일과 명령을 한 장으로 대화에 찍는다.
`/deck:config` — 설정(style · pet · scale · max_rows · cell_aspect)을 보여 주고, `/deck:config <이름> <값>` 으로 바꾼다. `/plugin → deck → configure` 와 같은 곳에 저장된다.
`/deck:sync` — push 한 deck 을 `~/.claude`·`~/.claude-work` 에 깔고, herdr 안(TUI 는 `herdr`, 데스크톱 앱은 `hc`)의 쉬는 Claude 세션에 `/reload-plugins` 를 보낸다(작업 중·입력 중·부른 세션은 건너뜀). 끝나면 알림으로 요약.

Claude Code 화면 한 벌. 입력창 바로 위 계기판, 답 속 그림, 크게 보기 pane 이 한 mod 다. 색은 herdr 테마(gruvbox dark) — `hooks/theme.ts` 하나에서 바꾼다.

```
/plugin marketplace add JongDeug/dotfiles
/plugin install deck@jongdeug
```

## 계기판 — 입력창 바로 위 한 줄 (statusline 대체)

```
 ◆ Opus 5.5  high   CTX ▰▰▰▰▰▱▱▱ 63%   5H ▱▱▱▱▱▱▱▱ 6% ⟲ 4h 46m   7D ▰▰▰▱▱▱▱▱ 40% ⟲ 2d 16h   CI ✓ build · 3분 전      ⠹ 12s  Bash  도구 3
```

- 모델·effort(주황), 컨텍스트(늘 초록)·5시간·7일을 같은 ▰▱ 8칸 게이지로(한도는 50%·80% 에서 초록 → 노랑 → 빨강, 초기화까지 남은 시간), CI(GitHub `gh` · GitLab `glab`, 현재 브랜치 마지막 실행). 오른쪽 끝은 도는 동안 스피너·경과·지금 도구·도구/편집/에이전트 수, 끝나면 `지난 턴 …`.
- 입력창 위 띠(`AbovePrompt`)의 맨 아래 줄이다. 펫은 그 오른쪽 끝에서 위로 솟는다.
- 경로·브랜치·바뀐 파일은 herdr 앱(사이드바·아래 줄)이 보여 줘서 뺐다.
- **좁은 pane** — 한 줄에 안 들어가면 덜 중요한 것부터 뺀다(지난 턴 → 초기화 시각 → effort → CI → 7D → 모델 …). CTX 는 끝까지 남는다.
- 갱신: 도는 동안 0.25초(스피너), 컨텍스트·한도 5초, git 10초(명령·편집이 끝날 때도), CI 1분. 값은 `$.session.usage()`(statusline 과 같은 숫자), `$.session.model()`, git·gh·glab. effort 는 요청마다 엔진이 실어 보낸 값(`turn.step`)이라 `/effort max` 처럼 세션에서만 바꾼 것도 맞게 보인다. 첫 요청 전엔 설정 파일의 `effortLevel`.

## 고정 — `/deck:pin`

직전 답의 **마지막 표**(표가 없으면 답 전체)를 pane 에 띄워 둔다. 크게 보기와 달리 Esc 로 닫히지 않고, 대화가 흘러가도 남는다.

- `/deck:pin` — 고정(다시 치면 새 답으로 바꿔 단다). 제목은 표 바로 위 글 줄.
- `/deck:pin off` · pane 의 `✕ 내리기` — 내린다.
- 고정한 내용은 모듈 변수라 `/reload-plugins` 하면 비고, pane 엔 「다시 /deck:pin」 이 뜬다.

## 작업 현황 — `/deck:work`

서브에이전트 · 팀원이 **무엇을 하고 있는지** 옆 pane 에 띄운다. 일하는 에이전트가 처음 생기면 세션마다 한 번 저절로 열리고(엔진이 144칸 이상일 때만 자리를 준다), 닫았거나 좁으면 `/deck:work` 로 연다.

- 에이전트마다 머리 줄: 일하는 중이면 초록 **스피너**(⠋⠙⠹…), 쉬는 중(idle) ◌ · 답 기다림 ◐ · 끝 ✓ · 실패 ✗ · 멈춤 ■ — 이름 · 상태 · 걸린 시간 · 쓴 토큰.
- `▸ 지금 Bash · 할일 시험 돌리기 (12초 전)` — 그 에이전트가 지금 부르는 도구와 설명(없으면 파일 이름 · 명령). 끝났으면 `▸ 마지막 …` 흐리게.
- 그 아래 진행 요약 한 줄 · 일하는 워크트리 폴더 이름. 끝난 에이전트는 맨 아래 흐리게.
- 목록 · 상태는 `$.agent.list()` 3초마다, 지금 하는 도구는 그 에이전트의 `tool.call` 로 잡는다 — deck 이 켜지기 전에 부른 도구는 안 잡힌다.

## 답 속 그림

Claude 에게 "이 터미널은 그림을 그린다"는 안내를 붙여, 그림이 나은 곳에 아래 문법을 쓰게 한다. 그림 밑에 포인터를 올리면 `⤢ 크게 보기` · `▴ 접기`(차트는 `↓ PNG 저장` 도). 크게 보기는 입력창 위 넓은 pane 하나에 꽉 차게, Esc 로 닫는다. 접기는 그 그림을 한 줄로 접고, 그 줄의 `▾ 펼치기` 로 되돌린다 — 다른 답에 나온 같은 그림은 그대로고, 리로드하면 다 펼쳐진다.

| 쓰는 것 | 그림 | 그리는 것 |
|---|---|---|
| ```` ```mermaid ```` | 다이어그램. 그림이 안 되는 터미널(iTerm2, tmux 안)이면 선 문자 도형 | `bin/mermaid.mjs` — [beautiful-mermaid](https://github.com/lukilabs/beautiful-mermaid) 레이아웃 + resvg. 한글 칸 맞춤, `style: sketch` 면 손그림(rough.js · Gaegu, `fonts/OFL.txt`) — 상자·마름모·원·실린더·선 모두, 작은 아이콘(시작·끝 점, ER 기호)과 화살촉은 반듯하게 |
| ```` ```chart ```` (Vega-Lite JSON) | 막대·선·도넛·나란히(`hconcat`) | `bin/chart.mjs` — vega-lite → vega → SVG → resvg PNG 2배. `style: sketch` 면 rough.js 로 흔들리는 모양(단색 채움)·손그림 선. 크게 보기는 pane 크기로 다시 그린다 |
| `![설명](/절대/경로.png)` 줄 | 그림(한 줄에 여러 개면 나란히), 영상은 프레임 6장 | `bin/convert.sh` — macOS `sips`, 영상은 `ffmpeg`. `~/.cache/claude-img` 에 둔다 |
| Read 로 읽은 이미지 | 그 도구 줄 아래 | 〃 |

그림 요소(kitty 그래픽)가 되는 터미널이 필요하다 — herdr 안이면 settings 의 env 에 `CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1`. 못 그리면 코드 그대로 두고 아래에 이유를 흐리게 단다.

herdr 데스크톱 앱 터미널(`HC_TERMINAL_ID` 가 있으면)은 아직 kitty 그래픽을 못 그린다(herdr-app #533·#302) — 그 안에선 그림 대신 `🖼 제목` 한 줄과 `그림 보기` 버튼을 두고, 그림은 `bin/panel.mjs` 가 `~/.config/herdr-app/pictures/` 에 복사한다. 버튼을 누르면 앱의 탭 줄 mod(`tabs-num`)가 Pictures 보기 창(dotfiles `herdr/app/mods/pictures`)을 터미널 위에 띄운다(새 그림은 목록에만 쌓인다) — ←/→ 넘기기, ⌘스크롤·핀치·+/− 확대, 끌어서 이동, Esc 닫기. 앱이 그림을 그리게 되면 이 길을 지운다.

## 커밋 검문

git-commit 스킬이 앞에서 쓰는 법을 이끌고, deck 은 실행 직전에 기계로 가를 수 있는 규칙만 한 번 더 본다. 걸리면 `git commit`·`git add` 를 실행하지 않고 고칠 곳(몇째 줄이 왜)을 짚어 돌려보낸다 — 모델이 고쳐 다시 한다.

- 원천 — `attribution.text`: 엔진이 커밋·PR 에 서명을 붙이라고 시키는 문구를 비운다. 모델이 처음부터 안 쓴다.
- 서명 줄: `Co-Authored-By: Claude…` · `Claude-Session:` · `🤖 Generated with [Claude Code]`. 사람 공동작성자 줄은 건드리지 않는다.
- 한꺼번에 담기: `git add -A` · `git add .` · `git commit -a`.
- 제목: `type(scope): 제목`, type 은 feat · fix · refactor · perf · test · docs · chore · style · build · ci · revert. Merge·Revert 기본 제목과 fixup! 은 넘긴다.
- 브랜치: `fix/…` 에선 `fix:` 처럼 브랜치 prefix 와 type 을 맞춘다.
- 본문: 60칸 넘는 줄이 문장부호 없이 끝나고 다음 줄이 이어지면(폭 맞춰 끊은 줄), 표(`|`), 공백 여러 칸으로 맞춘 열.
- 팀 레포만: develop · main · master 에 바로 커밋. 팀 레포 = origin 이 GitLab `com.themobilityone.dev` 그룹인 곳. main · master 에 바로 커밋하는 `llm-wiki` · `m1firewall` 은 뺀다.

명령 속 글만 읽으므로 `-F 파일` 로 넘긴 메시지와 편집기로 쓴 메시지는 못 본다. 따옴표 속 글·heredoc 은 명령으로 치지 않는다(글 속 "git commit" 에 속지 않는다).

## 펫 (슬라임 말랑이)

입력창 위 띠 오른쪽 끝에 펫이 산다(설정 `pet`: `slime` 기본 · `off`, 100칸보다 좁으면 숨는다). 펫은 그림만 — 글자는 없다.

- 슬라임(21칸 × 4줄): 바닥에 앉은 반타원 젤리를 너비·높이·기울기·위치로 그때그때 계산해 찍는다(`slime.ts`). 일하는 동안엔 깜빡이다 왼쪽을 힐끔 보고, 왼쪽으로 사르륵 녹아 흘러가 사라졌다가(바닥 자국이 말라 간다) 오른쪽 위에서 뚝 떨어져 뿅 하고 다시 선다.
- 사건이 있으면 슬라임 왼쪽에 말풍선 상자가 3초 뜬다: 커밋 성공(냠! 커밋 깔끔 ✓) · 검문에 걸림 · 도구 오류 · 1분 넘은 턴 끝 · 5H 80% 넘는 순간 · CI 실패 · 세션 시작. 같은 말은 10분에 한 번, 띠 높이는 그대로다.
- 기다리는 동안엔 천천히 숨만 쉬고(가끔 깜빡), 커밋 검문·도구 오류 뒤 20초는 시무룩, 5H 한도 80% 넘으면 지쳐서 납작.
- `/deck:pet off` 는 이 세션에서만 숨기고 `/deck:pet` 은 다시 띄운다.

## 테마

herdr 테마를 따른다. `~/.config/herdr/config.toml` 의 `[theme] name`(herdr 내장 18개 — gruvbox·catppuccin·tokyo-night·dracula·nord·one-dark·solarized·kanagawa·rose-pine·vesper 와 그 라이트판)을 10초마다 읽고, `auto_switch = true` 면 맥 라이트·다크 모드로 짝을 고른다. 계기판 알약·게이지·안내·답 속 mermaid·chart·슬라임이 다 같이 바뀌고, 리로드는 필요 없다. 그림은 테마마다 따로 그려 둔다(돌아오면 다시 안 그린다). `terminal` 처럼 고정 색이 없는 테마는 gruvbox.

## 설정 (`/plugin` → deck → configure)

| 키 | 기본 | |
|---|---|---|
| `cell_aspect` | `2.2` | 칸 높이÷너비. 그림이 길쭉하면 줄이고 납작하면 키운다 |
| `max_rows` | `30` | 답 속 이미지·mermaid 하나의 최대 높이(줄) |
| `scale` | `1` | 다이어그램 크기(0.5~2). 1 이면 라벨이 터미널 글자 크기 |
| `pet` | `slime` | `off` 면 안 띄움 |
| `style` | `clean` | `sketch` 면 손그림 — 다이어그램은 rough 선·손글씨체, 차트는 흔들리는 모양을 단색으로 채우고 축·글자도 손그림 |

## 구조

훅 모듈은 플러그인마다 하나이고 `$` 는 import 한 함수로 넘길 수 없어서, 타이머·그리기·훅은 모두 `hooks/register.tsx` 에 있다. `$` 를 안 쓰는 것만 나눴다 — `theme.ts`(herdr 테마 18개 팔레트·설정 읽기), `blocks.ts`(답을 블록으로), `board.ts`(git·시간·칸 맞추기·서명 줄 찾기), `commit.ts`(커밋 검문), `pet.ts`(펫 상태·반 칸 블록), `slime.ts`(슬라임 모션), `help.ts`(/deck:help 안내), `work.ts`(작업 현황 pane 의 줄), `images.ts`·`fences.ts`·`parse.ts`(이미지 줄·차트·mermaid 찾기). 렌더러는 `bin/` 의 node·sh 다(훅 모듈엔 Node 가 없다). 그린 그림은 `~/.cache/claude-deck/pictures/` 에 남겨(`diskcache.mjs`, 렌더러 소스까지 해시) 리로드·재시작해도 다시 그리지 않는다. `sync.mjs` 는 `/deck:sync`.

```
claude plugin validate ai/claude/mods/deck
claude plugin test ai/claude/mods/deck     # 61개
node ai/claude/mods/deck/bin/check.mjs     # mermaid 글꼴 점검 (npm ci 뒤)
```
