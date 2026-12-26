# 홈 화면 위젯

iOS는 `expo-widgets`(`createWidget` + props + `updateTimeline`), Android는 `react-native-android-widget`의 공식 Expo config plugin과 HeadlessJS API를 쓴다. 앱에서 Kotlin·Swift source나 dependency patch를 만들지 않는다. 두 플랫폼은 `WidgetSnapshot` v2(오늘·내일 day), mapper, Policy, `WidgetSyncService`, `WidgetBridge`를 공유한다. 코드는 `src/features/device/widget/`에 있다.

## 플랫폼 선택

- **iOS**는 Expo 권장 방식이다. 위젯 렌더러는 공식 SwiftUI primitive로 그리고, 앱이 만든 props를 `updateTimeline`(지금: 오늘 → 다음 자정: 내일 → 그다음 자정: stale)에 넣는다. 위젯은 네트워크·인증 저장소에 접근하지 않는다.
- **Android**는 `react-native-android-widget`의 기존 AppWidget provider를 유지한다. 클래스 이름이 바뀌면 사용자가 홈 화면에 둔 위젯이 사라지므로 `app.config.ts`의 `expo-widgets`에 `enableAndroid: false`를 명시한다.
- iOS Info.plist에 `AppGroupIdentifier`를 더하지 않는다. MMKV 기본 저장소가 옮겨져 기존 데이터를 잃는다.

## 구조

| 위치                           | 책임                                                                                                                                                                                                              |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| domains                        | 어느 날을 보일지 고르는 `WidgetSnapshotPolicy.getDay`, 그날에서 무엇을 보일지 정하는 `WidgetSnapshotDayPolicy`(할 일 차례, 남은 수와 99 한도, 다 한 날), 탐색 목적지·명령 유효성(5분)                             |
| schemas                        | 모델을 `extend`한 저장 모양(`widgetSnapshotStorageSchema`, 키 `aido_widget_snapshot_v1`), props, 탐색 명령 저장 모양, 저장 값 정의                                                                                |
| utils                          | 표시 값(view-model): 쓰기 시점에 구울 문구, 이번 달 완료 기록과 달력 칸(`calendar-widget.view-model.ts`), 첫 동기화 전 로그인 안내 문구(카탈로그). Android 카드 크기와 물결(geometry)                             |
| apis                           | mapper: summary·구운 문구 → 저장 모양, 저장 day → props·HEX 색·시각, 첫 props(`widget-initial-props.mapper`), snapshot → iOS timeline의 칸, 위젯 URI → 목적지(`parseWidgetNavigation`) → 앱 진입(`toWidgetEntry`) |
| services                       | `WidgetSyncService`(view-model과 mapper를 잇는 조립, 쓰기 직렬화·generation·중복 제거), iOS `WidgetTimelineService`, Android `AndroidWidgetService`·`AndroidWidgetTaskService`                                    |
| repositories                   | Android 위젯 저장소의 snapshot·소유자, 탐색 명령                                                                                                                                                                  |
| components/widgets.ios.tsx     | 격리된 SwiftUI renderer(`expo-widgets`)                                                                                                                                                                           |
| components/widgets.android.tsx | 격리된 FlexWidget·OverlapWidget·TextWidget·SvgWidget·ImageWidget renderer                                                                                                                                         |
| hooks                          | `AuthBootProvider`가 소유하는 계정·날짜(오늘·내일)·언어 동기화와 보고                                                                                                                                             |

플랫폼 조립은 `bootstrap/providers/create-widget-bridge.ios.ts` / `.android.ts`와 noop fallback, `shared/infra/storage/widget-storage.android.ts`와 noop fallback, 위젯만 깨어난 Android 프로세스의 진입점 `bootstrap/providers/register-widget-task-handler.android.ts`(`index.ts`가 등록)와 noop fallback이다. iOS Metro graph에 Android renderer·HeadlessJS·MMKV widget adapter가 들어가지 않도록 platform module로 나눈다. iOS 위젯 번들(`widgets.ios.tsx`)이 부르는 `widget-initial-props.mapper`·`widget-initial-copy.view-model`은 별칭 없이 상대 경로·타입 import만 쓴다.

## 데이터 흐름과 소유권

```text
useWidgetSnapshotSync(authState)
  → 현재 계정·로컬 날짜의 오늘·내일 TodoSummary(`?date=`, `limit`으로 시각이 이른 10개) / 이번 달 daily completions / 시각 표기 Query
  → WidgetSyncService (직렬 쓰기·generation·내용/소유자 중복 제거, 결과를 훅이 breadcrumb·Sentry로 보고)
  → 순수 snapshot / props mapper
  → 플랫폼별 WidgetBridge
      iOS: Expo Widgets timeline (지금: 오늘 · 다음 자정: 내일 · 그다음 자정: stale)
      Android: MMKV widget-storage snapshot + 공식 requestWidgetUpdate
```

- Query는 인증과 현재 계정 식별자가 준비될 때 활성화하고 `throwOnError: false`를 유지한다.
- 인증 판정 중에는 이전 snapshot을 유지한다. 로그아웃이 확정되면 loggedOut과 소유자 제거를 기록한다. 로그아웃·탈퇴 뒤에 도착한 앞 계정 요약은 쓰지 않고, 쓰는 중이던 요약이 있으면 그 뒤에 loggedOut이 마지막으로 남는다(`use-widget-snapshot-sync.test.tsx`).
- 계정 식별자는 Android 저장소의 별도 metadata다. 공유 snapshot과 iOS timeline payload에 넣지 않는다.
- 내일 요약은 서버가 그 날짜 기준으로 계산한 잠정 값이다. 서버 날짜가 요청과 다르거나 거부되면 내일 day 없이 쓰고, Query가 5s→10s→20s→40s로 4번만 다시 묻는다(`useGetTodoSummaryQueryOptions`). 복귀·자정 직후처럼 날짜 state가 바뀌기 전의 재조회는 묻는 순간 X-Timezone과 같은 기기 시계·시간대로 오늘·내일인지 다시 재고, 아니면 묻지 않는다(`isTodoSummaryDateRequestable`).
- 렌더러는 전달받은 props만 쓴다. 토큰·네트워크·앱 Provider·현재 시각을 읽지 않는다.
- native 쓰기와 오류 관측 실패는 앱 인증·startup을 reject하지 않는다.
- 앱 없이 깨어난 Android 위젯 프로세스의 실패는 Sentry를 올리지 않고 저장 값(`aido_widget_headless_failure_v1`)에 남겼다가 다음 앱 시작 때 동기화 훅이 읽어 `ErrorReporter`로 보낸다. 서비스는 Sentry를 부르지 않는다([관측](./observability.md#event-captureexception-capturemessage)).
- 공식 `requestWidgetUpdate`의 완료는 launcher가 bitmap을 표시한 시점까지 보장하지 않는다. 실제 갱신은 native QA에서 확인한다.
- 저장 모양은 칸을 더하기만 한다. 지우거나 이름을 바꾸거나 뜻을 바꾸지 않는다. 더한 칸은 옛 값에 없으므로 `widgetSnapshotStorageSchema`가 `optional`·`default`로 읽고, 없을 때의 모양을 mapper가 정한다(남은 수 문구가 없으면 수와 제목, 완료 기록이 없으면 빈 달력). 이제 그리지 않는 주간 칸(`weekDays`·`weekTitle`·`weekRangeLabel`)과 옛 문구도 계속 쓴다.
- 달력이 쓰는 값은 날마다 다 했는지(`completions`)뿐이다. 앱 달력과 같은 `DailyCompletionPolicy.getStatus`로 정하고, 그날은 달력 조회보다 새것인 요약의 수로 정한다.
- 저장 키 `aido_widget_snapshot_v1`을 그대로 쓴다. 값은 v2 JSON이고 `widgetSnapshotStorageSchema`가 읽는다. v1 JSON은 읽지 않아 앱이 다시 쓸 때까지 첫 화면이다. snapshot이 없거나 소유자를 알 수 없으면 개인 목록을 추측하지 않고 앱 열기 안내를 보이고, 앱이 현재 계정 요약을 동기화한 뒤 정상 표시한다.

## 위젯 목록과 identity

| 이름             | iOS                    | Android | 내용                                                                                  |
| ---------------- | ---------------------- | ------- | ------------------------------------------------------------------------------------- |
| AidoTodaySummary | 별도 등록 없음         | 2×2     | 남은 수, 다음 할 일 하나, 고양이                                                      |
| AidoTodayList    | small / medium / large | 4×2     | small은 위와 같음, 4×2·medium은 남은 할 일 3줄·만들기, large는 5줄                    |
| AidoTodayLarge   | 별도 등록 없음         | 4×4     | 남은 수, 끝낸 것까지 할 일 5줄 안팎(칸 높이만큼), 만들기                              |
| AidoCalendar     | small / medium / large | 2×2     | 이번 달 달력과 다 한 날 수. medium은 남은 수·연속 기록, large는 다음 할 일·만들기까지 |
| AidoCalendarWide | 별도 등록 없음         | 4×2     | iOS medium과 같음                                                                     |

Android 공식 plugin은 기존 `${android.package}.widget` 아래 같은 provider 이름을 만든다. 기존 AppWidgetHost ID·배치·크기를 지우거나 위젯을 재등록하지 않는다. iOS `AidoTodayList`·`AidoCalendar` 이름, extension bundle identifier, App Group도 유지한다.

### 위젯 갤러리 이름·설명 다국어

OS 갤러리의 이름·설명은 앱 i18n이 아니라 Expo `locales`(`native-locales/{ko,en}.json`)가 만든다. ko 기기는 한국어, 그 밖은 영어이며 영어는 앱 카탈로그의 위젯 용어(`Today's to-dos`)를 따른다.

- iOS: `expo-widgets`가 한국어 원문을 `LocalizedStringKey`로 만들고 앱의 `Localizable.strings`를 위젯 확장 리소스에 넣는다. 키(원문)와 번역은 각 파일의 `ios["Localizable.strings"]`에 두고 `app.config.ts`의 `displayName`·`description`과 글자까지 같게 유지한다. ko 파일에도 같은 키를 둬야 위젯 번들에 `ko.lproj`가 생겨 한국어 기기가 영어로 떨어지지 않는다.
- Android: provider `android:label`은 `@string/widget_{name}_label`, `android:description`은 공식 plugin이 만드는 `@string/widget_{name}_description`이다. 번역은 각 파일의 `android` 항목(`values-b+{lang}`)이다. `plugins/withAndroidFallbackLocaleStrings`가 finalized 단계에서 en 항목을 기본 `values/`에 써 ko·en이 아닌 기기의 리소스 누락과 plugin의 `translatable="false"` 한국어 기본값을 함께 대체한다.
- 첫 동기화 전 로그인 안내의 iOS 번역도 같은 `Localizable.strings`에 둔다.
- 언어를 추가하면 `native-locales/{lang}.json`을 함께 더한다([언어 추가](./dates-and-i18n.md#언어를-추가하려면)).

## 날짜와 OS 갱신

`LocalDateProvider`가 자정 timer, foreground, `useCalendars()`의 날짜 재평가를 소유한다. 자정은 앱 시간대(`getAppTimezone`)로 계산한다(`getNextLocalMidnight`). Provider 밖의 위젯 경계도 `readLocalDateState()`로 오늘 key를 계산한다([날짜](./dates-and-i18n.md#날짜와-시간)).

- iOS: `toWidgetTimelineSlots`가 [지금: 오늘] → [다음 자정: 내일] → [그다음 자정: stale]을 `updateTimeline`에 넣는다. 내일 day가 없으면 다음 자정부터 stale이다.
- Android: renderer가 저장된 days에서 오늘 key와 같은 day를 고른다. 모든 provider는 공식 plugin의 `updatePeriodMillis: 1800000`을 쓴다. Doze·launcher 정책 때문에 정확한 자정이나 30분 이내 갱신을 보장하지 않는다.

## 디자인과 렌더링

주황 판에는 말 한마디, 흰 종이에는 목록이나 달력을 둔다. 판의 한 변은 물결이고 고양이는 `mascot-seated.webp`를 통째로 앉힌다. 할 일의 체크는 앱과 같은 물결 도장이고 카테고리 색이다. 위젯에서 바로 체크하지 않는다.

- 색은 `widget.constants.ts`의 `WIDGET_PALETTES` 하나다. 위젯은 CSS 변수를 읽지 못해 `global.css` 토큰과 같은 값을 적고, 격리된 iOS 함수는 그 안에 한 번 더 적는다. 셋이 어긋나면 `widget-palette-contract.test.ts`가 실패한다. 실타래만 브랜드 #FF6B43이다.
- 상태는 다섯이다. 남은 할 일이 있으면 수와 목록, 다 했으면 "다 했어요"와 실타래, 비었으면 "비어 있어요"와 만들기, 날짜가 지났으면 "새 하루예요", 로그인 전이면 "반가워요"다.
- 달력은 다 한 날을 옅은 띠로 잇고(같은 줄에서만), 오늘부터 할 일이 남은 날은 굵게, 나머지는 흐리게 적는다. 여섯 줄인 달은 띠를 얇게 해 줄이 붙지 않는다.
- iOS는 두 위젯이 `AidoWidgetLayout` 한 함수를 쓴다. 함수가 문자열로 옮겨져 바깥 상수·함수를 읽지 못하므로 조각을 나눠 두면 색과 모양이 두 벌이 된다. 판이 가장자리까지 가도록 `contentMarginsDisabled`를 켜고 여백은 함수가 둔다. SwiftUI Path가 없어 물결은 타원 줄, 도장은 SF `seal`이다.
- iOS 고양이는 앱이 App Group 폴더에 옮겨 둔 파일을 `catImageUri`로 넘긴다(`shared/infra/widget/widget-cat-image.ios.ts`). 옮기지 못하면 고양이만 빠진다.
- iOS에서 색을 입힌 홈 화면(`widgetRenderingMode: 'accented'`)은 색을 지우고 투명도만 남긴다. 면을 반투명 흰색으로 바꾸고, 끝낸 일은 채운 도장과 체크로 구분한다.
- iOS 위젯의 글자는 기기 글자 크기를 따르지 않는다(`expo-widgets`가 그 값을 주지 않는다). Android는 `fontScale`을 1.25배까지 따르고 1.1배를 넘으면 줄 수를 줄인다.
- iOS는 업데이트하고 앱을 한 번 열기 전까지 저장해 둔 옛 모양을 그대로 그린다. 앱을 열면 새 함수가 첫 동기화 전까지 옛 props를 읽으므로, 새로 더한 props는 optional이다. Android는 앱을 열지 않아도 다음 갱신에서 저장 값으로 새 모양을 그린다.
- 완성된 카드 한 개를 공식 ListWidget의 단일 항목으로 감싸 모든 할 일·생성 버튼을 collection의 PendingIntent template / fill-in 경로로 전달한다(라이브러리의 clock 기반 direct 클릭 충돌을 피한다). ListWidget을 걷어내는 일은 기기 비교 뒤로 미룬다.
- Android renderer는 hooks 없이 props로만 tree를 만들고 library의 tree collector와 맞추기 위해 `use no memo`를 선언한다. collector가 Fragment를 그리지 못하므로 여러 층은 `OverlapWidget`의 자식으로 바로 둔다. 달력은 칸이 많아 SVG 하나로 그린다.
- 실제 `WidgetInfo.width/height`로 카드 비율(small 1, medium 2.05, large .97)을 맞추고 launcher의 여유 slot 안에서 가운데 배치한다. 크기는 `ANDROID_WIDGET_DEFINITIONS`에서 위젯 이름으로 고른다. 긴 제목은 한 줄 말줄임이고, 남은 수는 99를 넘으면 `99+`다.
- 첫 snapshot 부재(갤러리 미리보기·첫 배치)는 카탈로그의 로그인 안내를 기기 언어(ko, 그 밖은 en)로 렌더링한다. 동기화 뒤에는 앱 언어로 만든 snapshot 문구를 쓴다.
  - iOS `initialProps`는 빌드 시점에 고정되므로 영어 문구와 `localizeStateCopy`를 넘기고, 렌더러가 `Text markdownEnabled`(`LocalizedStringKey`)로 `Localizable.strings`를 조회한다. SwiftUI Text는 환경 locale의 lproj가 없으면 키를 그대로 보이므로 이 키는 영어여야 한다. 갤러리 이름은 OS가 번들 언어로 해석하므로 한국어 원문 키를 쓴다.
  - Android는 headless 렌더 시 `getDeviceLanguage()`로 `getInitialWidgetCopy` 언어를 고른다.

## Android 위젯에서 앱으로 이동

```text
실제 widget custom click
  → 공식 WIDGET_CLICK HeadlessJS handler
  → 허용 URI·widget 소유자 검증
  → MMKV pending command 저장
  → background/cold: Expo Linking으로 앱만 깨움(`widget-wake`) / active: command 소비만
  → auth + me Query + (app) route 준비
  → useWidgetAppEntry
  → openEntryHref(OS 링크처럼 연다) → command 조건부 삭제
```

종료된 process와 recents task가 함께 남은 Android에서 Expo의 startup `onNewIntent` 처리 전에 URI가 유실되는 경우가 재현됐다. launchMode 변경이나 OTA 비활성화로 회피하지 않고, 공식 custom action과 기존 저장소 포트로 정확한 목적지를 먼저 저장한 뒤 앱 준비 후 소비한다.

- 허용 scheme/feed date/action/todo id는 `widgetNavigationUriSchema`(`schemas/widget-navigation-payload.schema.ts`)만 해석한다. 피드 query는 엄격하게 읽어 목적지 종류를 바꾸지 못한다. 저장 명령 검증과 mapper `parseWidgetNavigation`이 이 스키마를 쓴다. Href·분석 값·이미 보이는지는 `toWidgetEntry`의 `match` 한 줄이 목적지마다 정한다. 새 목적지는 스키마 항목 하나와 그 한 줄이다([앱 밖에서 들어오는 길](./architecture/state-and-routing.md#앱-밖에서-들어오는-길)).
- command는 5분 TTL, 미래 timestamp 거부, 현재 `me.id`와 소유자 일치 검사를 통과해야 한다. 로그아웃·계정 불일치·만료·손상 명령은 개인 화면 이동 없이 제거한다.
- 저장한 command의 만든 시각은 출시한 앱과 같은 에포크 ms 숫자다. 저장 스키마(`widgetNavigationCommandStorageSchema`)의 codec이 읽을 때 `Instant`로, 쓸 때 숫자로 바꾼다(repository는 apis를 import하지 않는다). 정책과 HeadlessJS 시계(`getNowInstant`)는 `Instant`로 잰다.
- 깨우기 링크(`{scheme}://widget-wake`)는 앱을 앞으로 부르기만 한다. `+native-intent`가 켜진 앱에서는 이동하지 않고(`null`) 꺼진 앱에서는 피드로 시작한다. 이 링크가 피드를 열면 저장한 목적지로 먼저 연 상세를 덮는다. 로그인 전 위젯만 `feed?date=today`로 연다.
- 정확한 목적지와 생성 action은 native wake URI에 넣지 않는다. 이전 계정의 위젯이어도 현재 계정 가드를 통과하기 전에 개인 화면으로 자동 이동하지 않는다.
- 최신 명령만 소비한다. 이전 frame의 cleanup·조건부 삭제로 연속 탭의 최신 요청을 지우지 않는다. 현재 pathname/search가 목적지와 같으면 다시 이동하지 않는다.
- 할 일은 `/todo/[todoId]`, 날짜는 feed, 만들기는 피드의 `action=add-todo` params(`useFeedAction`)로 앱의 할 일 추가 입력(`/todo/new`의 `TodoCreateBottomSheet`)을 그대로 연다.
- iOS는 공식 SwiftUI Link/widgetURL과 최초 URL 복원 경로를 유지한다. 위젯 URI(`aido://feed?…`·`aido://todo/{id}`)는 외부 계약이다([호환](../../../docs/conventions/compatibility.md)).

## 검증과 관측

테스트는 모델·mapper·저장 값·sync·entry hook·handler·renderer·timeline에서 손상 JSON, 자정 직전/정각 day 선택, 계정 전환, 로그아웃 경합, 최신 탭, TTL, unmount cleanup을 본다([테스트](./testing.md)).

```sh
pnpm --filter @aido/mobile exec jest --runInBand src/features/device/widget src/bootstrap/__tests__/brand-color-contract.test.ts src/bootstrap/hooks/use-widget-app-entry.test.tsx src/bootstrap/navigation/auth-gate-layout.widget-entry.flow.test.tsx
pnpm lint && pnpm format:check && pnpm typecheck
```

실제 native QA는 [릴리스 문서](../../../docs/releases/)의 최신 증거를 기준으로 한다. 종료 process + retained recents task는 force-stop/fresh task와 따로 확인하고 실제 launcher tap 뒤 Activity·목적 화면·뒤로가기를 본다. 크기마다 라이트/다크·긴 문구·빈 상태·다 한 날·어제 값·계정 전환·오프라인·생성 반복을 확인한다. OEM launcher, 실물 기기 push, 실제 결제 영수증을 에뮬레이터 검증으로 대체해 통과했다고 주장하지 않는다. 관측은 `ErrorReporter`의 `feature: 'widget'` 이벤트와 `category: 'widget'` breadcrumb다.

## 공식 근거

[Expo 플랫폼 파일](https://docs.expo.dev/router/advanced/platform-specific-modules/) · [Expo Widgets](https://docs.expo.dev/versions/v59.0.0/sdk/widgets/) · [Expo Linking](https://docs.expo.dev/versions/v59.0.0/sdk/linking/) · [Android widget Expo 등록](https://saleksovski.github.io/react-native-android-widget/docs/tutorial/register-widget-expo) · [custom click 처리](https://saleksovski.github.io/react-native-android-widget/docs/handling-clicks) · [렌더 제한](https://saleksovski.github.io/react-native-android-widget/docs/limitations) · [Android background Activity launch](https://developer.android.com/guide/components/activities/secure-bal)
