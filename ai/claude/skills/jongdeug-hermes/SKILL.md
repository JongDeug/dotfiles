---
name: jongdeug-hermes
description: vision 서버에서 24시간 도는 jongdeug 의 Hermes 에이전트에게 맥에서 일을 시키고 답을 받는다(hermes peer, 맥→vision 일방향). "hermes 한테 시켜줘", "jongdeug hermes 에게 물어봐", "hermes 로 ~ 해줘", "peer dm" 이 나오면 이 스킬을 쓴다. vision Hermes 의 계정·컨테이너 운영(재시작·인증 풀) 자체를 고치는 일은 이 스킬이 아니다.
---

# jongdeug Hermes 에게 일 시키기

맥에 깔린 `hermes` CLI 로 vision 의 jongdeug Hermes(컨테이너 `hermes-jongdeug`)에 메시지를 보낸다. 맥 쪽 Hermes 는 켜 둘 필요 없다 — 명령 한 번이 요청 한 번이다. 맥이 Tailscale 에 붙어 있어야 한다.

## 보내기

```sh
hermes peer dm jongdeug "할 일"                 # 답이 올 때까지 기다렸다 출력
hermes peer dm jongdeug/planner "할 일"         # 특정 프로필(default·designer·developer·optimist·pessimist·planner)
```

오래 걸리는 일(브라우징·조사 등 몇 분 이상)은 맡겨 두고 나중에 받는다:

```sh
hermes peer run jongdeug "할 일"     # run ID 를 돌려주고 바로 끝난다
hermes peer status jongdeug <run-id> # 진행 상태·최종 답
hermes peer stop jongdeug <run-id>
```

- macOS 에는 `timeout` 이 없다. 기다림 상한은 Bash 도구의 timeout 으로 준다.
- 답은 사용자에게 그대로 붙이지 말고 요점만 정리해 전한다.

## 알아둘 것

- 기본 대상(`jongdeug`)의 메시지는 Hermes 기본 대화창(Bot Chat)으로 들어간다 — 사용자가 데스크톱 앱에서 쓰는 **같은 대화**라서 거기 그대로 보이고 맥락도 섞인다. 섞이면 안 되는 일은 `jongdeug/<프로필>` 로 보낸다.
- Claude 사용량은 Claude Code·vision Hermes 가 같은 계정에서 나눠 쓴다. 무거운 일을 반복해 보내면 5시간 한도가 빨리 찬다.

## 안 될 때

| 증상 | 확인 |
|---|---|
| 연결 실패 | `hermes peer list` 에 나오는 주소로 `curl -s -m 5 <주소>/health` 가 `{"status": "ok"...}` 인지. 아니면 `tailscale status`, 그다음 `ssh vision podman ps --filter name=hermes-jongdeug` |
| 401·403 | 키 문제. 키는 맥 `~/.hermes/.env` 의 `HERMES_PEER_JONGDEUG_KEY`(원본은 vision 쪽 Hermes `.env` 의 `API_SERVER_KEY`). 값을 화면에 찍지 말고 `hermes peer add jongdeug --url <주소> --key "$K"` 로 다시 넣는다 |
| 답 없이 오래 멈춤 | vision 쪽 Claude 한도(429 뒤 600초 대기)일 수 있다. `ssh vision podman exec hermes-jongdeug hermes auth list anthropic` 에서 `rate-limited` 표시 확인 |

등록 상태: `hermes peer list`.
