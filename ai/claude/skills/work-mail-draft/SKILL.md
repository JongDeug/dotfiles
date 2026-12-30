---
name: work-mail-draft
description: 회사 Gmail 에 jongdeug 의 양식대로 메일 본문 초안을 만들어 임시보관함에 둔다. 보내지 않는다. "초안 작성하자", "메일 초안 써줘", "○○ 대리님한테 메일 초안", "회사 메일 써줘", "연차 휴가 초안 써줘" 가 나오면 이 스킬을 쓴다.
---

# 회사 메일 초안

사용자가 준 요점으로 **본문만** 채운 초안을 임시보관함에 둔다. 받는 사람·참조·제목은 사용자가 직접 넣는다 — 묻지도 채우지도 않는다(연차 메일만 제목을 채운다, 아래). 발송 버튼은 절대 누르지 않는다.

## 본문 틀

```
안녕하세요, <이름> <직함>님.
모빌리티원 개발팀 김종환입니다.

<요점>

사용 중 문의 사항이 있으시면 편하게 연락 주세요.

감사합니다.
모빌리티원
김종환 드림
```

- 상대 이름·직함을 모르면 `안녕하세요.` 만 쓴다.
- `<요점>` 은 사용자가 준 내용을 빠짐없이, 짧게. 첫 문장에 용건(`요청하신 ~ 안내드립니다.` / `~ 공유 드립니다.`). 없는 사실은 지어내지 않는다.
- 문의 안내 줄은 안내·전달 메일일 때만.
- 서명은 넣지 않는다.

## 연차 메일

연차 메일은 위 틀을 쓰지 않는다. 사용자가 실제로 보낸 메일(2026-11-27, 12-07)의 양식을 따른다.

제목: `<M>월 <D>일(<요일>) 연차 사용 공유의 건`

```
안녕하세요.
개발팀 김종환 선임입니다.

<M>월 <D>일 <요일>요일 연차 사용에 따라 자리를 비우게 되어 공유 드립니다.

감사합니다.
모빌리티원
김종환 드림
```

- "이번 주 금요일" 같은 말은 오늘 날짜를 기준으로 날짜와 요일을 계산해 넣는다.
- 받는 사람은 비운다.
- ego 작성 창은 띄우지 않는다. Gmail 커넥터 `create_draft` 로 제목과 본문을 넣어 바로 임시보관함에 저장하고, `list_drafts` 로 들어갔는지 확인한다 (2026-12-15 사용자 요청).

## 초안 만들기 (ego 브라우저)

ego-browser 스킬 가이드를 먼저 따른다. `/u/0` 이 회사 계정이다. 주소로 본문을 채운 전체 화면 작성 창은 "임시보관함에 저장됨" 표시가 뜨지 않고, 열기만 해서는 저장됐는지 확인되지 않는다 — 사용자가 받는 사람·제목을 넣으면 Gmail 이 그때 저장한다 (2026-11-25 실제로 돌려 봄). 저장 표시를 기다리지 않는다. 새 space 를 만들지 않고, `ego-view` 와 같은 보기용 space(`viewer`)를 사용자가 쓰고 있어도 가져와 그 안에 탭을 하나 더 연다 — 다른 탭은 덮지 않는다 (CLAUDE.md, 2026-11-25).

```js
const s = (await listTaskSpaces()).find((x) => x.name === "viewer");
const task = !s ? await taskSpace("viewer")
  : s.ownership === "user" ? await claimTaskSpace(s.id)
  : s.ownership === "agentDelegatedToUser" ? await takeOverTaskSpace(s.id)
  : await taskSpace(s.id);
for (const t of await task.tabs()) if (!t.label) await task.adopt(t.page); // 남아 있던 탭을 데려와야 finish 때 안 닫힌다
const page = await task.newPage();
const q = new URLSearchParams({ view: "cm", fs: "1", body: `<본문>` });
await page.goto("https://mail.google.com/mail/u/0/?" + q.toString(), { timeout: 30000 });
await page.waitForSelector('div[aria-label="메일 본문"]', { state: "visible", timeout: 20000 });
await page.cdp("Page.bringToFront");
await task.finish({ keep: (await task.pages()).map((p) => p.label) }); // 사용자가 이어서 받는 사람·제목을 넣게 화면을 남긴다
```

로그인 화면이 뜨면 `task.handOff()` 후 사용자에게 로그인을 부탁하고 멈춘다.

viewer 탭이 8개면(ego 의 space 당 한도) `newPage` 가 PageBudgetError 로 멈춘다 — 남의 탭을 닫거나 덮지 말고 사용자에게 탭을 닫아 달라고 한다.

보고는 "ego viewer 에 작성 창 띄움, 본문만 채움, 발송 안 함 — 받는 사람·제목을 넣으면 임시보관함에 저장돼요" 한 줄.
