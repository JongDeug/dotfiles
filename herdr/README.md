# herdr 데스크톱 앱 (herdr-app)

`app/` 이 `~/.config/herdr-app` 의 내 몫이다 — 키(`keys.json`), 설정(`settings.json`), 레이아웃, 테마, mod. `core/` 는 `~/.config/herdr-core`(`config.toml`, `templates/`) 다. 앱 문서는 `~/.config/herdr-app/AGENTS.md`.

```bash
sh "$REPO/herdr/app/link.sh"   # 링크 걸기. 고친 뒤에도 다시 돌린다 — 앱은 자기 폴더만 감시해서 링크를 바꿔야 다시 읽는다
echo work > ~/.config/herdr-app/machine-name   # 사이드바에 보일 이 맥의 이름(work | personal). 맥마다 달라 git 에 없다
sh "$REPO/herdr/machines.sh"   # 다른 컴퓨터(vision · personal · work)를 더한다. ~/.ssh/config 의 Host 로 접속돼야 한다
```

- `layouts/` 는 폴더째 링크한다. git 엔 내 것과 `herdr-zed` 만.
- `settings.json` 은 파일 링크다. 앱 설정에서 바꾸면(글자 크기 · 소리 …) 여기가 바로 바뀌고, 두 맥이 같이 쓴다. 진짜 파일이 있으면 `link.sh` 가 `.bak-*` 로 남기고 바꾼다.
- `herdr-zed` 레이아웃 · mod 와 `themes/vesper.json` 은 [vl0ct/herdrZed](https://github.com/vl0ct/herdrZed)(Apache-2.0, `app/herdrZed-LICENSE` · `app/herdrZed-NOTICE.md`) 에서 왔고, mod 이름 앞에 `herdr-` 를 붙였다. `zed-*` mod(`zed-link` 빼고) · `tokyo-night` 은 라이선스가 없어 git 에 없다 — 새 맥엔 [dantech99/herdr-zed-layout](https://github.com/dantech99/herdr-zed-layout) 에서 받는다.
- prefix `ctrl-space` 는 `mods/prefix` 팝업이 다음 키 하나를 받는다(`, . /` 이름 변경). `⇧1-9` 는 워크스페이스 → 탭 → 칸 차례로 숫자를 받는다: `⇧3 1 2` = 화면의 312. 칸이 하나뿐인 탭은 탭에서 바로 가고(`⇧1 2` = 12), `Enter` 는 거기까지만 간다.
- 관제 레이아웃(`boss`): 여러 컴퓨터의 세션을 한눈에 보고 Coordinator(Claude) 하나가 거든다. 화면은 `mods/boss`, 뒷일은 `boss/herdr-boss`(목록 `ls` · 번호로 이동 `go 23` · 컴퓨터 사용률 `load` · 관제 열기 `open`), Coordinator 의 규칙은 `boss/CLAUDE.md`. Coordinator 칸은 채팅(`mods/chat`)이고 에이전트 터미널은 뒤 탭에서 돈다(머리줄의 `터미널` 로 간다). 꺼지면 채팅 칸의 `켜기` 가 `herdr-boss wake` 를 부른다. 세션이 멈추면 Haiku 가 화면을 읽어 라벨 `boss.*` 에 한 줄 요약을 단다. 번호는 자리다: 워크스페이스 · 탭 · 칸을 붙여 쓴다(312). 터미널이 하나뿐인 탭은 칸을 뺀다(12). 탭이나 칸을 옮기면 바뀐다. Coordinator 는 0. 이 레이아웃에서만 `ctrl-0` 관제.
- Architecture(구조도, `mods/map`, `⌃-`): 온프렘 · AWS · DB 그림을 탭 하나에 하나씩 그린다(`1`·`2`·`3`). 온프렘과 AWS 는 물건을 세운 3D 로 보고, `Space` 가 모형 · 궤도(고른 것이 가운데) · 층(현장 → 데이터)을 차례로 바꾼다. DB 는 표 그림이다. 화살표는 연결을 거는 쪽 → 받는 쪽이고, 메시지나 영상이 흐르는 선(mqtt · 시리얼 · rtsp)은 그것이 가는 쪽이다(둘 다 보내면 양쪽). 3D 는 끌면 돌고, 오른쪽 단추나 `⇧` 로 끌면 옮겨지고, 휠이나 벌리기로 키운다. DB 는 끌거나 두 손가락으로 움직이고, 벌리거나 `⌘`+휠로 키운다. 같은 번호를 다시 누르면 처음 자리로 돌아온다. 상자를 누르면 이어진 것만 밝게 남는다. 알림을 누르거나 단축키로 다른 창을 부르면 구조도는 닫히고 그 창이 보인다. `/` 로 세 탭을 한 번에 찾는다(이름 · 도메인 · 포트 · 구역 · DB 컬럼, `Enter` 다음 · `⇧Enter` 앞 · `Esc` 찾기 전 자리로). 회사 자료는 여기 담지 않고 `mods/map/atlas.mjs` 가 열 때마다 비공개 저장소 `~/Documents/m1ucs/herdr-map` 에서 읽는다. 그림을 고칠 때는 거기 `lib/groups.ts` 를 고치고 `npm run draw` 를 돌린다. 앱은 3D 를 못 그려서, 거기서 구워 둔 물건 그림(`link.sh` 가 앱 폴더의 `things` 로 잇는다)을 먼저 보이고 그 위에 테두리 없는 웹 창 `bin/herdr-glass.swift`(`link.sh` 가 짓는다)를 겹친다. 창을 못 띄우면 그림이 그대로 남는다(점검: `node app/mods/map/atlas.mjs test`).
- 워크스페이스·탭 번호는 `spaces-num` · `tabs-num`, 페인 이름은 앱 내장 `pane.rename`(우클릭 Rename, `prefix+/`)이고 `pane-named` 머리줄이 그린다.
- Hermes 를 Agents 목록에: Hermes 는 턴을 터미널 없는 gateway 에서 돌려 스스로 OSC 7501 을 못 보낸다. gateway 플러그인 `hermes/hc-agent-state`(→ `~/.hermes/plugins/`, `config.yaml` `plugins.enabled`)가 상태를 `state/hc-agent-state.json` 에 적고, `hermes/hermes-hc`(→ `~/.local/bin/`)가 그걸 터미널로 보낸다. 앱의 Start an agent → Hermes 는 `programs.json` 으로 `hermes-hc` 를 띄운다. 플러그인을 새로 켜면 gateway 를 다시 띄워야 읽는다.
- 꼬이면 `ctrl-alt-shift-escape` — `keys.json`·레이아웃을 옆으로 치우고 기본으로. 그 뒤 `link.sh` 로 되돌린다.
