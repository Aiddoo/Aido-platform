# 홈 화면 위젯

위젯을 고치거나 더할 때 읽는다. 두 플랫폼 모두 [Expo Widgets](https://docs.expo.dev/versions/v59.0.0/sdk/widgets/)로 그린다. iOS는 SwiftUI, Android는 Glance이고 앱에 Kotlin·Swift source를 두지 않는다. 코드는 `src/features/device/widget/`에 있다.

## 위젯 목록

| 이름            | 내용                                                    | iOS                                             | Android              |
| --------------- | ------------------------------------------------------- | ----------------------------------------------- | -------------------- |
| `AidoTodayList` | 오늘 남은 수, 남은 할 일, 만들기                        | small·medium·large, 잠금 화면 원형·사각형·한 줄 | 하나를 늘이고 줄인다 |
| `AidoCalendar`  | 이번 달 달력, 다 한 날 수. 클수록 남은 수와 다음 할 일  | small·medium·large, 잠금 화면 사각형            | 하나를 늘이고 줄인다 |
| `AidoYear`      | 올해 다 한 날 수와 달마다 하루를 점 하나로 찍은 열두 달 | small·medium·large                              | 하나를 늘이고 줄인다 |

- 등록은 `app.config.ts`의 `expo-widgets` 설정 한 곳이다. 이름을 바꾸면 놓인 위젯이 사라진다.
- 위젯에서 할 일을 바로 체크하지 않는다. 누르면 앱이 열린다.

## 구조

| 위치                           | 책임                                                                                                                   |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| domains                        | 어느 날을 보일지(`WidgetSnapshotPolicy.getDay`), 그날의 할 일 차례·남은 수·다 한 날(`WidgetSnapshotDayPolicy`), 목적지 |
| schemas                        | 하루치 값(`widget-day-payload.schema.ts`), 위젯이 받는 props(`widget-props-payload.schema.ts`), 위젯 주소              |
| utils                          | 미리 만들어 넘기는 문구와 달력·올해 칸(view-model). 위젯은 번역하거나 날짜를 계산하지 못한다                           |
| apis                           | 요약 → 하루치 값, 하루치 값 → 오늘 props, 하루치 값 → 때마다의 칸(`toWidgetTimelineSlots`), 주소 → 앱 진입             |
| services                       | `WidgetSyncService`(차례로 쓰기·중복 제거·세대), `WidgetTimelineService`(세 위젯에 props 쓰기)                         |
| components/widgets.ios.tsx     | SwiftUI로 그리는 격리된 함수                                                                                           |
| components/widgets.android.tsx | Glance로 그리는 격리된 함수                                                                                            |
| components/widgets.tsx         | 위젯이 없는 플랫폼의 빈 구현. 세 파일이 같은 `AIDO_WIDGETS`를 내보낸다                                                 |
| hooks                          | `AuthBootProvider`가 쓰는 계정·날짜·언어 동기화와 보고                                                                 |

조립은 `bootstrap/providers/create-widget-bridge.ts`, 위젯 폴더에 두는 그림은 `shared/infra/widget/widget-images.ts`다.

## 데이터 흐름

```text
useWidgetSnapshotSync(authState)
  → 오늘·내일 요약 / 이번 달 완료 기록 / 올해 완료 기록 / 시각 표기 Query
  → WidgetSyncService → 하루치 값(문구까지 만든 WidgetDay)
  → WidgetTimelineService → [지금: 오늘] [다음 자정: 내일] [그다음 자정: 지난 값]
  → AIDO_WIDGETS.today · calendar · year의 updateTimeline
```

- 위젯은 받은 props만 그린다. 토큰·네트워크·앱 저장소를 읽지 않는다.
- 인증 판정 중에는 앞서 쓴 값을 둔다. 로그아웃이 확정되면 안내만 남기고, 쓰는 중이던 요약이 있어도 로그아웃이 마지막으로 남는다(`use-widget-snapshot-sync.test.tsx`). 계정 식별자는 props에 넣지 않는다.
- 내일 요약은 서버가 그 날짜로 계산한 잠정 값이다. 받지 못하면 다음 자정부터 지난 값이다. 서버 날짜가 요청과 다르면 Query가 5s→10s→20s→40s로 4번만 다시 묻는다(`useGetTodoSummaryQueryOptions`).
- 오늘은 가장 최근 요약의 `isComplete`를 달력과 한 해 기록에 반영한다. `WidgetSnapshotDayPolicy.isAllDone`은 해당 날짜의 완료 기록을 읽고, 그날 기록이 없는 이전 저장본에서만 개수를 비교한다.
- 한 해 기록을 아직 받지 못했으면 올해 위젯은 쓰지 않는다. 덜 센 수를 보이는 것보다 앞서 쓴 그림이 낫다.
- 쓰기 실패는 던지지 않고 결과로 돌려주며 훅이 `feature: 'widget'`으로 보고한다. 앱 시작과 인증을 막지 않는다.

## 날이 바뀔 때

`LocalDateProvider`가 자정과 복귀에 날짜를 다시 정하면 새로 쓴다([날짜](./dates-and-i18n.md#날짜와-시간)). 앱을 열지 않은 채 날이 바뀌면 플랫폼마다 다르다.

- iOS는 미리 넣은 칸으로 자정에 스스로 바뀐다.
- Android의 `expo-widgets`는 칸 하나만 받는다(`updateSnapshot`). 세 칸을 props에 함께 넣고 그리는 때의 `date`로 고른다. 다시 그리는 주기(`updatePeriodMillis`)는 plugin이 0으로 만들어 설정 plugin `withAndroidWidgetResources`가 30분으로 바꾼다. Doze 때문에 자정이나 30분을 정확히 지키지는 않는다. 앱이 닫힌 채 어두운 화면으로 바뀌어도 이때 따라간다.
- 지난 값이면 오늘·올해 위젯은 "새 하루예요" 안내로 바뀌고, 달력은 오늘 표시만 뺀다.

## 디자인

주황 판에는 말 한마디, 종이에는 목록이나 달력을 둔다. 판의 한 변은 물결이고 고양이는 `mascot-seated.webp`를 통째로 앉힌다.

- 색은 `widget.constants.ts`의 `WIDGET_PALETTES` 하나다. 위젯은 CSS 변수를 읽지 못해 `global.css` 토큰과 같은 값을 적는다. 어긋나면 `widget-palette-contract.test.ts`가 실패한다.
- 상태는 다섯이다. 남은 할 일, 다 한 날, 할 일이 없는 날, 지난 값, 로그인 전. 안내는 제목 한 줄과 설명 한 줄이다.
- 남은 수는 99를 넘으면 `99+`다. 제목은 한 줄로 줄인다. 고양이와 만들기 버튼이 수와 겹치지 않게 수의 자리를 먼저 준다.
- 달력은 다 한 날을 옅은 띠로 잇고(같은 줄에서만) 오늘을 진하게 채운다. 올해는 이어 온 날을 세지 않는다. 다 한 날의 수만 적는다.
- iOS 위젯은 큰 글자 설정을 받지 못한다. Android는 할 일 제목과 시간만 1.3배까지 커지고, 앱이 위젯을 다시 쓸 때 바뀐다. 가장 작은 글자는 11이다.
- 갤러리의 미리보기와 첫 동기화 전에는 로그인 안내가 보인다. 이 문구는 props가 아니라 기기 언어로 읽는다(아래 [이름과 첫 안내의 번역](#이름과-첫-안내의-번역)).

### 플랫폼마다 다른 것

| 무엇           | iOS                                                                                                                          | Android                                                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 함수           | `'widget'` 함수는 문자열로 옮겨진다. 훅·바깥 상수·바깥 함수를 읽지 못해 색도 함수 안에 한 번 더 적는다                       | 같다                                                                                                                                     |
| 크기           | `environment.widgetFamily`                                                                                                   | `environment.widgetSize`(dp). 폭과 높이로 작은·가로로 긴·큰 모양을 고른다                                                                |
| 그림           | 위젯 폴더(`widgetsDirectory`)의 파일만 읽는다. 앱이 고양이와 올해의 점을 옮겨 둔다. 옮기지 못하면 그림만 빠진다              | 설정 plugin `withAndroidWidgetResources`가 물결·도장(벡터, 색은 `tint`)과 고양이(`mascot-seated.webp`)를 넣는다. 올해의 점만 앱이 옮긴다 |
| 색을 입힌 화면 | `accented`(색을 입힌 홈)·`vibrant`(잠금)에서는 투명도만 남는다. 면을 반투명 흰색으로 바꾸고 끝낸 일은 채운 도장으로 구분한다 | 없다                                                                                                                                     |
| 가장자리       | `contentMarginsDisabled`로 판을 끝까지 채우고 여백은 함수가 둔다                                                             | Android 12부터 모서리가 둥글다                                                                                                           |
| 자식 수        | 제한 없다                                                                                                                    | Row·Column 하나에 많아야 10개다                                                                                                          |

올해의 점은 한 달에 서른 개 안팎이라 위젯이 하나씩 그리지 않는다. 앱이 색마다 한 장으로 그려 위젯 폴더에 두고 이름을 그린 칸으로 짓는다. 같은 달은 다시 그리지 않고, 하루가 지난 안 쓰는 그림은 지운다.

## 이름과 첫 안내의 번역

갤러리의 이름·설명과 첫 안내는 앱 i18n이 아니라 Expo `locales`(`native-locales/{ko,en}.json`)가 만든다. 기본은 영어이고 한국어 기기만 한국어다.

- iOS는 `app.config.ts`의 영어 문구를 키로 `ios["Localizable.strings"]`에서 찾는다. 글자까지 같아야 한다. 첫 안내도 `Text markdownEnabled`로 같은 표에서 찾는다.
- Android는 `{위젯 이름}_display_name`·`_description`을 `android` 항목에서 찾고 없으면 영어 기본값이다.
- 두 파일이 설정과 맞는지는 `plugins/__tests__/widget-gallery-locales.test.mjs`가 본다. 언어를 더하면 파일도 더한다([언어 추가](./dates-and-i18n.md#언어를-추가하려면)).

## 위젯에서 앱으로

| 누른 곳 | 주소                                     |
| ------- | ---------------------------------------- |
| 바탕    | `aido://feed?date=today`                 |
| 할 일   | `aido://todo/{id}`                       |
| 만들기  | `aido://feed?date=today&action=add-todo` |

- 켜진 앱에서는 Expo Router가 연다. 인증이 끝나기 전에 받은 첫 주소만 `useWidgetAppEntry`가 들고 있다가 인증 뒤 `openEntryHref`로 연다. 로그아웃이면 버린다. Android에서 앱이 꺼졌을 때 주소를 잃지 않게 하는 일은 모든 링크에 같다([앱 밖에서 들어오는 길](./architecture/state-and-routing.md#앱-밖에서-들어오는-길)).
- 주소는 `widgetNavigationUriSchema`만 해석하고 `toWidgetEntry`의 `match` 한 줄이 목적지마다 경로·분석 값·이미 보이는지를 정한다.
- 주소는 외부 계약이다([호환](../../../docs/conventions/compatibility.md)). 놓인 위젯이 앱 업데이트 뒤에도 앞서 받은 주소를 연다.

## 지킬 것

- iOS Info.plist에 `AppGroupIdentifier`를 더하지 않는다. MMKV 기본 저장소가 옮겨져 기존 데이터를 잃는다.
- iOS는 업데이트한 뒤 앱을 한 번 열기 전까지 앞서 받은 props로 그린다. props에 칸을 더할 때는 optional로 더한다.
- 위젯 함수나 `app.config.ts`의 설정을 바꾸면 네이티브 빌드가 필요한지 fingerprint로 확인한다.

## 검증

```sh
pnpm --filter @aido/mobile exec jest src/features/device/widget src/bootstrap/hooks/use-widget-app-entry.test.tsx src/bootstrap/navigation/auth-gate-layout.widget-entry.flow.test.tsx
pnpm --filter @aido/mobile test:node
```

테스트는 값과 주소까지만 본다. 모양은 기기에서 크기마다 라이트·다크·영어·긴 제목·`99+`·빈 날·다 한 날·지난 값·로그인 전을 본다. 앱을 끈 채 위젯을 눌러 목적지와 뒤로 가기도 본다.
