# Aido 디자인: DESIGN.md 위에 덮어쓰는 것

시각·상호작용 결정은 [DESIGN.md](../DESIGN.md)(HeroUI Native 기본 테마)를 따른다. 이 파일은 Aido가 그것과 다르게 두는 것만 적고, 둘이 다르면 이 파일이 먼저다. 토큰 값의 정본은 `global.css`다. 부품 고르기는 [ui-catalog](./architecture/ui-catalog.md), 화면 규칙은 [ui](./architecture/ui.md)를 본다.

- 리팩터는 화면 모양을 바꾸지 않는다. 부품을 바꾸면 전후 스크린샷을 겹쳐 비교한다.

## 테마 토큰

색·대비·모서리는 [design-tokens](./design-tokens.md)가 원본이다. 색은 토큰 클래스로만 쓰고, 토큰이 라이트·다크 값을 함께 가져 `dark:` 짝을 쓰지 않는다.

## 면과 모양

- 화면은 `background`, 카드는 `surface`, 시트·팝오버는 `overlay`, 시트 안 카드는 `surface-secondary`다. 날씨 화면만 보여 줄 날씨가 있을 때 하늘 장면을 배경으로 둔다. 하늘에 바로 놓는 글(지명·기온)만 `on-sky`이고, 카드(`WeatherCard`)도 다른 화면과 같은 토큰을 쓴다. 하늘 위에서는 `WeatherScrollView.SkyTheme`이 그 토큰의 값만 하늘 색조의 면과 흰 글자로 바꾼다. 특보는 카드가 아니라 기온 아래 한 줄이다. 받기 전과 못 받은 화면은 하늘 없이 `background`다.
- 카드는 그림자 없이 면 색으로 나눈다(heroui `Surface`). 그림자는 다른 것 위에 떠 있는 것(끌고 있는 줄, 시트, 팝오버, 토스트)만 갖는다. 시트 모서리는 `SHEET_RADIUS`(34), 안쪽 여백은 16, 최대 폭은 440이다.
- **누를 수 없는 부품은 heroui 기본인 0.5로 흐리게 한다.** `Button`만 다르다. 면까지 흐리면 흰 화면에서 버튼이 사라지므로 면은 `track`으로 두고 글자만 흐리게 한다([대비](./design-tokens.md#대비)).

## 글꼴

- 글꼴은 Wanted Sans 네 굵기(`--font-normal`·`medium`·`semibold`·`bold`)다.
- 크기 토큰(글자/줄 높이)은 10단계다: `display` 96/104(날씨 큰 온도 전용), `h1` 32/42, `t2` 24/33, `t3` 20/28, `b1` 17/24, `b2` 16/23, `b3` 15/21, `b4` 14/20, `e1` 13/18, `e2` 12/17. 최소는 `e2`(12pt)다.
- heroui 부품 안 글자는 `text-xs`·`sm`·`base`·`lg`가 차례로 `e1`·`b4`·`b2`·`b1`을 가리킨다. 굵기 기본은 500이다.
- **앱 글꼴 5단계만 쓴다**(`xsmall`·`small`·`medium`·`large`·`xlarge`, 기본 `medium`). DESIGN.md와 달리 OS 배율은 끈다(`allowFontScaling: false`). 글자·아이콘·스켈레톤·입력이 앱 설정 하나로 같이 커진다. 사용자 결정이다. 아이콘만 있는 버튼의 누름 칸 규칙은 [ui](./architecture/ui.md#글꼴과-기기)에 있다.
- **아이콘은 1.8px 둥근 선 한 벌이다.** 뜻을 가진 그림은 버튼·칩·메뉴·안내 어디서나 진한 선(`foreground`)에 옅은 주황 면을 깐다. 보조 글 옆과 꺼진 상태는 선과 면을 함께 옅게, 지우는 동작은 함께 빨갛게 한다. 화살표·닫기·체크·더보기 같은 조작 기호와 상태가 바뀌어 채운 그림에는 면이 없다. 회색 동그라미 위에 주황 선을 올리지 않는다. 한 화면의 줄은 모두 아이콘이 있거나 모두 없다. 켜고 끄는 설정은 글만 쓴다. 그리는 법과 색은 [icon](../src/shared/ui/icon/icon.md)이 원본이다.
- **체크는 둥근 선 하나(`CheckIcon`)다.** 고른 줄은 오른쪽 체크로 보이고, 누르는 칸과 끝낸 표시는 어디서나 물결 도장이다(할 일은 카테고리 색 `TodoRow.Checkbox`, 그 밖은 `Checkbox`). 설정에서 하나를 고르는 줄은 라디오다. 색을 채운 네모 체크는 쓰지 않는다. 12~20의 작은 자리에 놓여 이 그림만 선이 2.4px다.
- **줄 끝의 화살표는 `ListRow.Arrow`, 끌어 옮기는 줄은 `LiftedRow` 하나다.** 크기·색·집은 모습을 화면마다 정하지 않는다. 줄의 ⋯와 끌기 손잡이는 20, 작은 줄(하위 할 일·댓글)의 ⋯만 18이다. 되돌릴 수 있는 삭제는 묻지 않고 되돌리기를 주며, 되돌릴 수 없으면 `ConfirmBottomSheet`로 먼저 묻는다.
- **아이콘 크기 단계는 12·14·16·18·20·24다**(`fontScaledSize(N)` 호출 수 16 67·20 66·18 36·14 31·12 8·24 7). 글자와 한 줄에 나란히 놓는 글리프는 그 글자 크기를 따른다(날씨 카드 제목·댓글 정렬 화살표 13 = `e1`). 28 이상은 일러스트·표식이다.
  - 줄 앞의 표식은 글보다 앞서지 않게 작게 둔다. 할 일 도장 20·하위 할 일 18, 카테고리 그림 28(칩·고르는 줄 24)이고 도장의 왼쪽 끝이 화면 여백 16에 맞는다.
  - 색을 칠한 날씨 상태 그림(`WeatherIcon`)은 칸에 맞춘 그림이라 단계 밖이다(옮기기 시트 20, 브리핑 24, 일별 26, 시간별 28, 1시간 뒤 30).
  - 배지·원 안 글리프는 그 칸에 맞춘다(앱 아이콘 잠금 배지 18 안 10, 새 기능 소개 원 40 안 22). 발자국 도장의 발바닥은 도장 지름의 비율이다. 크기 상수는 한 번만 쓰면 쓰는 파일에 두고 공용 토큰으로 묶지 않는다.
- Android는 자간을 0으로 둔다. 음수 자간이면 줄바꿈 폭이 커져 마지막 글자가 다음 줄로 밀려 사라진다(QA #27).
- 바뀌는 숫자(카운터·가격·시간)는 `tabular-nums`다.

## 간격

값은 px다. 사이 간격 `gap={8}`과 `<Spacing size>`는 그 숫자이고, 안쪽 여백 클래스는 한 단계가 4px다(`px-2` = 8).

규격은 Tailwind의 이름 붙은 간격 단계다(`aido/spacing-scale`). `gap`과 `<Spacing size>`의 숫자가 이 안이어야 한다.

| 단계        | 값(px)                                            | 쓰는 곳                                                                                                            |
| ----------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 컴포넌트 안 | 0·1·2·4·6                                         | 한 덩어리 안. 글줄 사이 2(`gap={2}` 57곳, 대부분 `VStack`의 제목·보조 글), 아이콘·글자·칩 안쪽 4~6(`gap={6}` 44곳) |
| 구역        | 8·10·12·14·16·20·24·28·32·36·40·44·48·56·64·80·96 | 스크린 구역 사이 `<Spacing>`, 카드·행 안쪽 여백, 목록 행 사이                                                      |

- **컴포넌트는 바깥 여백을 모른다.** 자기 바깥에 `m*`를 두지 않고, 사이 간격은 부모의 `gap`·`<Spacing>`이 정한다.
- **안쪽 여백은 className, 사이 간격은 `gap` prop이다**(`<VStack gap={8} className="px-4 pt-2">`). 레이아웃 부품에는 여백 prop이 없고, `gap-2` 클래스는 쓰지 않는다(`aido/one-spacing-notation`). prop으로 적을 수 없는 `gap-x`·`gap-y`와 `md:gap-4`는 클래스로 쓴다.
- **임의 픽셀 클래스를 쓰지 않는다**(`aido/no-arbitrary-spacing-class`). `px-[18px]` 대신 같은 값 토큰을 쓴다. Tailwind v4(Uniwind)는 0.25단계(1px)까지 만든다: 18px → `px-4.5`, 9px → `mt-2.25`, 22px → `pt-5.5`. 클래스 쪽 값은 규격 검사 밖이라 같은 값이면 규격 밖 단계(`px-4.5`)도 된다.
- 규격 밖 값이 꼭 필요하면 아래 표에 이유를 남기고 그 줄 위(prop이 여러 줄이면 그 prop 위)에 `// oxlint-disable-next-line aido/spacing-scale -- <이유>`를 둔다.

### 규격 밖 예외

크기에 맞춘 값은 맞춘 상수에서 유도하고, 나머지는 값을 그대로 두고 지시문에 이유를 적는다. 수는 테스트를 뺀 `src`·`app`이다.

| 값(px)                     | 자리 | 이유                                                                                             |
| -------------------------- | ---- | ------------------------------------------------------------------------------------------------ |
| `gap` 3                    | 3곳  | 댓글 항목·알림 행(불러오는 모양 포함)의 제목·본문 글줄 간격. 2와 4 사이에서 시안에 맞춘 값       |
| `gap` 5                    | 3곳  | 날씨 예보 요일 줄(2곳)·날씨 머리의 위치 줄에서 아이콘과 글자 사이. 4와 6 사이에서 시안에 맞춘 값 |
| `Spacing` 60               | 1곳  | 이메일 로그인에서 제목과 입력 사이. 이 화면 전용 구역                                            |
| `Spacing` 50               | 1곳  | 시간별 예보 불러오는 칸이 아이콘 칸 높이(`CELL_ICON_HEIGHT`)와 같은 자리를 잡는다                |
| `-ml-[7.5px]`(임의 클래스) | 1곳  | 날씨 현재 시각 점(`size-[15px]`)의 가운데를 맞추는 절반 값. 1px 단위 토큰으로 나타낼 수 없다     |

## 그림과 고양이

- **빈·못 찾은·오류 화면은 `Result` 한 틀이다.** 내용에 맞는 그림(`Illustration`) 하나, 제목, 설명 한 줄, 다음에 할 일 하나다. 무엇을 못 불러왔는지는 제목이 말한다. 전에 받은 내용이 있으면 비우지 않고 목록 아래 한 줄(`RefetchErrorNotice`)로만 알린다. 고양이나 선 아이콘을 대표 그림으로 두지 않는다. 프리미엄 안내만 그 기능의 아이콘(`PremiumFeatureIcon`)이다. 넓은 화면에서 아직 고르지 않은 상세 칸도 `Result`다.
- **빈·오류 그림은 영수증 톤이다**(`src/shared/ui/illustration`). 몸통은 연회색 `#EFEFEF` 하나이고 다크에서도 밝다. 코랄(`accent`)은 덮개·배지·안쪽 줄에만 쓰고 테두리 선이 없다. 원 안 선 아이콘으로 바꾸지 않는다.
- **시트가 물을 때만 고양이가 앉는다**(`BottomSheet.Decoration`). 글을 쓰거나 고르는 시트, `Result`가 뜰 수 있는 시트에는 두지 않는다. 한 화면에 고양이는 하나다. 콕 보내기 시트(`NudgeBottomSheet`)만 예외로 입력칸 위에 고양이 배너가 앉는다(1.19.0부터 있던 그림).
- **고양이 캐릭터·앱 아이콘은 부드러운 3D 렌더 톤이다**(`assets/images/mascot/`, `assets/premium-app-icons/`). 손으로 그린 평면 SVG로 다시 그리지 않는다. 그림은 통째로 쓴다. 자르거나 돌려 일부만 보이게 하지 않는다. 화면에서는 `Mascot`으로 쓴다.
- **앱 아이콘과 프로필 사진은 그림이 다르다.** 앱 아이콘은 할 일 종이 뒤에서 고개를 내민 고양이(`assets/images/app-icons/`가 앱 안 미리 보기), 프로필 사진은 얼굴(`assets/images/profile-icons/`)이다. 고양이 이름(`PROFILE_ICON_KEYS`)만 함께 쓴다.
- 장식은 한 장면에 눈에 띄는 움직임 하나다. 모션 규칙은 [ui](./architecture/ui.md#모션과-skia)에 있다.

## 테마 값의 원천

- 화면 색은 Uniwind 테마 하나를 따른다. `className`, `useResolvedColor`, Skia 장면(날씨·음성의 `useUniwind().theme`)이 같은 값을 읽는다.
- 예외는 내비게이션 테마와 상태 바다. `ThemeProvider`의 `resolvedTheme`이 저장된 모드와 `useColorScheme()`으로 같은 렌더에 정한다. `Uniwind.setTheme`은 effect에서 불려, 모드를 바꾼 렌더와 앱을 처음 그린 렌더에는 `useUniwind().theme`이 앞 값(처음에는 기기 모드)이다. 이 값으로 바꾸면 그 프레임에 상태 바·내비게이션 배경이 앞 테마로 그려질 수 있어 둘을 둔다.
- Android에서 다른 앱 아이콘을 고르면 앱을 떠난 뒤 `MainActivity` 컴포넌트가 꺼지고, 꺼진 동안 네이티브 야간 모드를 기기와 다르게 바꾸면 Activity가 끝없이 다시 만들어진다. 그래서 앱을 켤 때 다른 아이콘이면 `Uniwind.setTheme`을 부르지 않고 `ScopedTheme`으로 앱 색만 정한다. 시스템이 그리는 창(시각 선택, 웹 창, 키보드)은 기기 모드를 따른다.

## 문구

- 해요체로 쓴다. 앱 이름은 한국어 "아이두", 영어 "Aido"다. ko·en 카탈로그에 함께 넣는다([dates-and-i18n](./dates-and-i18n.md)).
- 짧게 쓴다. 설정 줄 설명은 한 줄(한국어 18자 안팎)이고, 이름이 이미 말한 것은 설명에서 뺀다. 조건·예외는 그 일이 생기는 자리(시간 고르기, 실패 안내)에서 알린다.
- 같은 사실은 한 화면에서 한 번만 말한다. 하루 진행은 위의 실타래와 "남은 할 일"이 보여 카테고리 머리에는 개수를 적지 않는다.
- 기본 카테고리 이름 "할 일"은 언어와 무관하게 그대로 두는 의도된 값이다.

## 색을 직접 쓰는 예외

그 밖에서는 hex·`rgba()`·Tailwind 색표(`bg-yellow-300`)를 쓰지 않고 토큰 클래스를 쓴다(`aido/no-raw-color`). 새 예외는 이 표와 `oxlint.config.mts`의 `excludeFiles`에 함께 올린다.

| 곳            | 파일                                                                                                                                                                                       | 이유                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| 날씨 장면     | `src/features/weather/constants/weather-scene-palette.constants.ts`, `weather-colors.constants.ts`, `components/weather-scene-canvas/`, 스크롤 가림막 `components/weather-scroll-view.tsx` | 하늘은 테마와 별개인 장면 색이고 라이트·다크 팔레트를 따로 둔다                            |
| 날씨 그림     | `src/features/weather/components/weather-icon.tsx`(비·달·노을), `weather-sun-moon/weather-moon-icon.tsx`(달 면·번짐)                                                                       | 하늘 위에 그리는 색 있는 그림이다. 해 노랑은 `SUN_COLORS.yellow` 하나를 함께 쓴다          |
| 기온 막대     | `src/features/weather/utils/temperature-color.view-model.ts`                                                                                                                               | 기온 구간마다 정한 장면 색이라 테마를 따르지 않는다                                        |
| 위젯          | `src/features/device/widget/constants/widget.constants.ts`(두 플랫폼의 팔레트), `widgets.ios.tsx`(iOS 팔레트)                                                                              | 네이티브 위젯은 CSS 변수를 읽지 못한다. iOS 위젯은 격리된 함수라 함수 안에 한 번 더 적는다 |
| 알림 채널     | `src/shared/infra/notification/expo-push-notification-gateway.ts`(`CHANNEL_LIGHT_COLOR`), `app.config.ts`(`BRAND_COLOR`)                                                                   | Android 알림 채널·아이콘 색은 OS가 읽는 값이다                                             |
| 카테고리 색   | `src/shared/constants/category-colors.ts`(`CATEGORY_COLORS`), 직접 고르는 색 `utils/category-color.view-model.ts`(`getCategoryHexColor`)                                                   | 사용자가 고른 값이 서버에 저장되는 데이터다                                                |
| 카테고리 그림 | `src/shared/utils/ink-color.ts`(`getInkColor`)                                                                                                                                             | 사용자가 고른 색 위의 그림이라 테마가 아니라 그 색에 맞춰 흰색이나 어두운 톤을 고른다      |
| 로그인 실     | `src/features/identity/auth/constants/login-hero.constants.ts`                                                                                                                             | 스플래시 그림의 흰 실타래에서 이어지는 실이라 그림의 색을 따른다                           |
| 소셜 로그인   | `global.css`의 `--color-kakao`·`--color-naver`(글자색 `-foreground` 포함)·`--color-apple-button`                                                                                           | 공급자 브랜드 지침                                                                         |

## 모션 값

Reanimated의 `duration`·`delay`는 `ANIMATION` 상수(`shared/constants/animation.ts`)만 쓴다. 숫자를 파일마다 적지 않는다.

| 상수                                          | 값               | 쓰는 곳                                                                          |
| --------------------------------------------- | ---------------- | -------------------------------------------------------------------------------- |
| `ANIMATION.durationMs.fast`                   | 150ms            | 빠른 전환                                                                        |
| `ANIMATION.durationMs.normal`                 | 200ms            | 일반 전환                                                                        |
| `ANIMATION.durationMs.slow`                   | 300ms            | 느린 전환                                                                        |
| `ANIMATION.durationMs.emphasis`               | 600ms            | 한 번 눈길을 끄는 강조(새 알림 종 흔들기, 댓글 강조가 걷힘, 날씨 일별 예보 펼침) |
| `ANIMATION.delayMs.short` / `medium` / `long` | 50 / 100 / 200ms | 지연                                                                             |

- 250ms는 네 곳이 뜻이 달라 토큰으로 묶지 않는다: 루트 Stack 화면 전환(`auth-gate-layout`), `Steps` 뒤로·체크 슬롯 spring(`steps-motion`), 카테고리 행 끝 나타남(`category-list`), 날씨 일별 예보 행 자리 옮김(`daily-forecast`).
- 토큰 밖 값: `KeyboardAdaptiveButton`은 키보드에 붙는 움직임에 맞춘 자기 상수이다.

## 한도·프리미엄·AI 안내

- **한도·잠금 안내는 `useEntitlementGate(feature, { surface })` 하나다.** 기능에서는 `promptIfBlocked`·`promptIfBlockedError`만 부르고, 진입할 때 그릴지 정하는 화면만 `isBlocked()`를 읽는다.
  - 시작하기 전에 `promptIfBlocked`로 막는다. 링크로 바로 열리는 생성 시트 route(카테고리 추가)는 진입할 때 `isBlocked()`로 한 번 정해 막혔으면 시트를 그리지 않고, `promptIfBlocked`의 `onFinish`(시트는 답한 뒤, 토스트는 띄운 뒤)에 떠난다. 서버 한도 오류는 `promptIfBlockedError`가 같은 안내로 받고 쓴 글자를 남긴다.
  - 게이트가 `useOpenSheet`로 `PremiumUpsell`(`billing/subscription/components/premium-upsell.tsx`, + `PremiumUpsell.Actions` footer)을 띄운다. 시트는 서버 스냅샷에서 사용량 막대(`Meter`), 다시 생기는 날, "무료 → 프리미엄" 숫자를 읽는다.
  - 화면 안에 늘 보이는 안내(잠긴 목록·예시 리포트)는 `useInlinePremiumGate`로 노출을 세고 결제 안내를 연다.
  - 버튼은 [프리미엄 보기]와 글자 버튼 [나중에]다. 무료 대안(친구 초대, 지금까지 정리하기)이 있으면 대안이 주 버튼이고 [프리미엄 보기]가 글자 버튼이다.
- 같은 기능을 그날 [나중에]로 닫았으면 그다음부터는 시트 대신 "프리미엄 보기" 행동이 붙은 토스트로 알린다. 부른 쪽이 `description`을 넘겼으면 토스트도 다시 생기는 날 대신 그 글을 쓴다. 판단은 `getUpsellPresentation`(`billing/subscription/utils/upsell.view-model.ts`), 기록은 업셀 저장 값(`upsellDismissalStoredValue`)이다.
- 링크·알림으로 바로 열리는 프리미엄 화면(리포트 상세, 제안 카테고리 시트)은 무료 요금제이거나 서버가 막으면 오류 대신 `PremiumRequired`(`billing/subscription/components/premium-required.tsx`)를 내용 자리에 그린다. 제목·설명은 게이트와 같은 표를 쓴다.
- 기능 화면은 시트를 직접 그리지 않는다. 기능별 한도 다이얼로그나 인라인 한도 배너를 새로 만들지 않는다. 앱 실행·홈·할 일 완료 축하에서는 권하지 않는다.
- **유료 기능 추가.** 기능 키와 한도는 서버가 `@aido/api/vocabulary`의 `PLAN_CATALOG`·`PLAN_FEATURE_KEYS`에 더한다([서버 유료 기능 추가](../../api/docs/entitlements.md#유료-기능-추가)). `PREMIUM_FEATURE_KEYS`는 출시 앱 `/me`가 아는 목록이라 더하지 않는다. 앱은 `EntitlementFeature` 표를 채운다: 게이트 제목 `GATE_TITLE_KEYS`(`upsell.view-model.ts`), 결제 화면 혜택 제목(`paywall.tsx`)과 예시 장면(`premium-scene.tsx`), 산 뒤 버튼 문구(`purchase-resume.view-model.ts`), 아이콘(`premium-feature-icon.tsx`), 분석 이름(`subscription-analytics.ts`), 비교에 보이면 이름표 `plan-feature-label.view-model.ts`와 `plan-comparison-table.tsx`. 표가 `satisfies Record<EntitlementFeature, …>`라 빠뜨리면 typecheck가 실패한다. 게이트를 띄우는 자리는 `EntitlementGateSurface`(`subscription-analytics-payload.schema.ts`)에 더하고 문구는 ko·en에 함께 넣는다. 구독이 바뀌면 다시 읽을 쿼리는 `meta: { refreshOnPremiumChange: true }`다([data](./architecture/data.md#무효화)).
- **AI 기능 표시.**
  - AI를 쓰는 실행 지점에는 `AiIcon`을 두고, 횟수를 쓰면 남은 횟수를 함께 보인다. 상태는 `useQuotaStatus`에서 읽고 문구는 `useFormatQuotaStatus`로 만든다(고양이에게 말하기의 `QuickVoice.CreditLine`은 듣는 말풍선에 맞춘 짧은 문구다).
  - AI 동의는 업데이트나 앱 실행 때 묻지 않고, 글을 밖의 AI 업체로 보내는 기능을 처음 쓸 때 한 번 묻는다. 동의하지 않아도 통계 리포트는 그대로 오고, AI 글이 빠진 자리에만 `AiConsentAction`을 둔다.
  - 쓸 때마다 묻는 다이얼로그는 두지 않는다. 처음 한 번 AI 동의를 받고, 횟수를 다 쓰면 위 게이트만 띄운다. 실패해서 차감되지 않으면 그 자리에서 알린다.
  - 프리미엄·관리자에게는 남은 횟수를 보이지 않는다. 무료의 전체 횟수는 내 정보의 요약 카드에서, 프리미엄이 쓴 횟수는 구독 관리의 사용량 막대에서 본다. 프리미엄의 요금제는 내 정보의 구독 관리 줄 하나가 말하고 결제가 확인되지 않았을 때만 한 줄을 붙인다.

## 안내 노출 규칙

닫으면 다시 띄우지 않고, 다시 물을 이유가 있을 때만 기간을 둔다.

| 안내                                                                                                              | 끝나는 순간                                                                  | 다시 보이는가       | 기억 범위     |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------- | ------------- |
| 코치마크(재정렬, 친구 줄, 더블탭, 음성 시작·표시·핵심, 제목 날짜 읽기, 반복 범위, 년 보기, AI 동의 갱신, AI 개편) | 보이면 끝나는 것은 보인 순간(`claim`), 써야 끝나는 것은 쓰거나 X(`complete`) | 다시 안 뜬다        | 계정          |
| 새 기능(whats-new)                                                                                                | 끝까지 보거나 닫음                                                           | 캠페인마다 한 번    | 계정 × 캠페인 |
| 피드 푸시 꺼짐 안내                                                                                               | X                                                                            | 14일 뒤             | 계정          |
| 마케팅 푸시 시트                                                                                                  | 닫음                                                                         | 90일 뒤             | 계정          |
| 업셀                                                                                                              | 닫음                                                                         | 그날은 토스트로만   | 계정 × 기능   |
| 할 일 다 함 배너, 발자국 축하                                                                                     | 닫음 / 축하함                                                                | 다음 날 / 다음 단계 | 계정          |
| 기기 음성 모델 제안                                                                                               | 거절                                                                         | 다시 안 뜬다        | 계정 × 언어   |
| 캘린더 가져오기 카드(할 일이 없는 계정)                                                                           | X, 할 일이 생김                                                              | 다시 안 뜬다        | 계정          |
| 메모 내보내기 카드(1.19.x까지 쓴 메모가 있는 계정)                                                                | X                                                                            | 다시 안 뜬다        | 계정          |
| 스토어 리뷰                                                                                                       | 요청함                                                                       | OS 정책 + 앱 간격   | 계정          |

- 스쳐 지나간 코치마크는 본 것으로 세지 않는다.
- 말풍선은 지금 쓸 것(입력 칩)을 가리지 않는다. 대상 옆에 자리가 좁으면 제목 없이 설명 한 문장만 쓰고, 자세한 안내는 연 화면이 맡는다.
- 한 화면에 코치마크는 하나다. 피드는 친구 줄, AI 제안 입구, 년 보기 순서로 앞의 것을 끝낸 뒤에 띄운다. 작성 창은 음성 시작이 먼저고, 그 안내가 보인 창에서는 제목 날짜 읽기를 띄우지 않고 다음에 연 창에서 띄운다. 네이티브 헤더 버튼에는 말풍선을 붙일 수 없어 검색은 새 기능 소개와 검색 첫 화면 안내가 맡는다.
- 스크롤 안 대상(피드 맨 아래 AI 제안 입구)은 탭 막대 위에 다 보일 때만 연다(`shouldWaitUntilOnScreen`). 피드가 움직이는 동안 내렸다가 멈춘 자리에서 다시 잰다.
- 기간 규칙은 각 모델에 두고 사실로 이름 지으며(`isPromptSnoozed`, `isInActivationWindow`) 상수 이름에 단위를 넣는다(`PUSH_PROMPT_SNOOZE_DAYS`).
- 기록은 계정 범위 저장 값(`useStoredValue(def, accountId)`)이다. 키 이름과 정의는 [data](./architecture/data.md)를 본다.
- 이벤트는 `{entity}_shown`·`{entity}_dismissed`로 맞춘다.
