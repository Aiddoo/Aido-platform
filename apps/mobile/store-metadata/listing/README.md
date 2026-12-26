# 스토어 등록 정보

App Store·Google Play 등록 정보의 단일 원본이에요. 한국어와 영어를 같이 고쳐요.
파일을 바꿔도 스토어에 자동으로 올라가지 않아요. 콘솔에 붙여 넣는 건 사람이 해요.

```sh
pnpm --filter @aido/mobile store:check                  # 글자 수·키워드·용어·ko/en 짝 검사
pnpm --filter @aido/mobile store:export --out <폴더>    # <폴더>/text/…txt + 검토용 *.ko-en.md
pnpm --filter @aido/mobile test:node                    # store-listing 테스트 포함
```

## 구조

`listing/<store>/<locale>/<field>.txt` — 필드 이름은 fastlane deliver·supply를 따라요.

| 스토어      | 로캘             | 필드                                                                                                                |
| ----------- | ---------------- | ------------------------------------------------------------------------------------------------------------------- |
| App Store   | `ko`, `en-US`    | `name`(30) `subtitle`(30) `promotional_text`(170) `description`(4000) `keywords`(100) `release_notes`(4000) `*_url` |
| App Store   | `en-GB`          | `keywords`·`release_notes`만. 나머지는 `en-US`를 물려받아요                                                         |
| Google Play | `ko-KR`, `en-US` | `title`(30) `short_description`(80) `full_description`(4000) `release_notes`(500)                                   |

- `release_notes`는 절 제목(새로운 기능·개선·버그 수정)과 `../<버전>/release.json`의 항목 그대로예요. 두 스토어 문안은 같고, 한 플랫폼에만
  맞는 위젯 줄(iOS 잠금 화면, Android 다시 추가)만 달라요.
- App Store 설명과 Play 설명은 구독 안내(결제 계정·관리 경로), 큰 화면 한 줄, 위젯 크기 표기(App Store 작은·중간·큰 /
  Play 2×2·4×2·4×4, 영어 Home Screen / home screen)만 달라요.
- 위젯은 실제 동작만 써요: 이른 시각부터 보이는 오늘 할 일, 달력 위젯의 다 끝낸 날과 연속 기록, 할 일·날짜·‘＋ 할 일 만들기’ 탭,
  자정 뒤 새 날짜. Android는 OS 갱신 주기를 따라서 ‘자정 정각’·‘바로’라고 쓰지 않아요.

## 문구 규칙

- 브랜드: 한국어 문구는 **아이두**, 영어는 **Aido**. 유료 기능은 앱 화면과 같은 **프리미엄 / Premium**(“Pro” 금지).
- 용어: 친구 초대·초대 링크·초대 코드·발자국(‘발자국 모으기’)·친구 1명 더 추가·콕 찌르기 / invite link·invite code·paw prints
  (“Collect paw prints”)·add 1 more friend·nudge·to-do. ‘친구 자리’·‘friend slot’은 쓰지 않아요(앱 i18n 가이드의 초대·보상 용어).
- 보상은 받는 사람과 시점을 함께 써요: 친구는 가입하면 바로 프리미엄 7일, 나는 친구가 2일 동안 할 일을 끝내면 프리미엄 7일 + 친구 1명 더.
  조건 없이 ‘함께·둘 다·both·together’로 보상을 말하지 않아요.
- 한국어 설명은 해요체, 항목은 명사형으로 끝내요. 영어 제목은 sentence case.
- 초대 보상 조건은 앱과 같게 써요: 가입한 지 7일 안의 친구가 수락하면 프리미엄 7일, 친구가 가입하고 14일 안에
  2일 동안 할 일을 끝내면(하루에 여러 개를 끝내도 1일) 초대한 사람도 프리미엄 7일 + 친구 1명 더, 구독 중 받은 보상은 구독이 끝난 뒤 시작.
- Play 앱 이름·간단한 설명에는 순위·가격·기간 한정 표현(최고, 1위, 무료, 신규, best, free, new…)을 쓰지 않아요.

## 키워드

App Store는 이름·부제·키워드를 함께 검색해요. 이름·부제에 있는 단어는 키워드에 다시 넣지 않고, 각 키워드는
세 글자 이상으로 써요(Apple 규칙이자 맞춤형 제품 페이지에 배정할 수 있는 조건).

- `ko`: 기존 조합(할일관리·투두리스트·체크리스트·캘린더·리마인더·작심삼일·콕찌르기)을 유지하고, 두 글자 단어는
  검색어 형태를 살려 늘렸어요(습관→습관만들기, 루틴→루틴관리, 일정→일정관리, 위젯→홈위젯, 갓생→갓생살기).
  1.13.0 초대(친구초대·초대코드·초대링크)와 맞춤형 제품 페이지용 단어(AI할일·음성입력·자동일정·폴더블·친구피드)를 더했어요.
  Apple 문서는 100바이트라고 하지만 App Store Connect는 한글 100자를 받아 왔어요(1.12.1). `store:check`는 글자 수(100자)로 막아요.
- `en-US`: 미국 스토어 검색어. 이름(Aido, AI, To-do, Planner)·부제(friends, done)에 없는 단어 — `todo` 표기, `list`, `task`,
  `checklist`, `habit`, `routine`, `reminder`, `widget`, `schedule`, `streak`, `goal`과 맞춤형 제품 페이지용 `invite`, `social`, `voice`, `ipad`.
- `en-GB`: 영국 스토어는 `en-GB`만 색인하고, 한국 스토어는 `ko`와 함께 `en-GB`도 색인해요. 그래서 `en-US`를 피하는 보조 조합이 아니라
  영국 사용자가 쓰는 핵심 단어를 영국식 철자(`organiser`)로 담은 완결된 세트로 둬요.
- 공통 규칙: 100자 이하, 쉼표 뒤 공백 없음, 이름·부제에 있는 단어와 복수형 중복 금지, 경쟁 앱·상표 이름 금지, 한 단어 3글자 이상.
- [`app-store/custom-product-pages.json`](app-store/custom-product-pages.json): 맞춤형 제품 페이지별 키워드. Apple은 최근 승인
  버전의 키워드 필드에 있는 단어만 배정하게 해서, `store:check`가 키워드 필드에 있는지·페이지끼리 겹치지 않는지 확인해요.
