# UI 부품 카탈로그

같은 역할의 부품은 앱에 하나다. 컴포넌트를 짜는 법은 [ui](./ui.md), 색·글꼴은 [design](../design.md)을 본다. heroui 부품 이름·props는 `node .claude/skills/heroui-native/scripts/get_component_docs.mjs <Name>`로 확인한다.

## 고르는 순서

위에서부터 찾고, 있으면 거기서 멈춘다.

| 순서 | 어디서                    | 무엇                                                                                                                                      |
| ---- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | 우리 글자와 레이아웃      | `Text`, `H3`, `H4`, `Box`, `HStack`, `VStack`, `Flex`, `Grid`, `Spacing`                                                                  |
| 2    | 우리 공용 부품(shared/ui) | `Button`, `Result`, `BottomSheet`, `SettingsListGroup`, `ListRow` 같은 것. 아래 역할 표에 모두 있다                                       |
| 3    | heroui-native 원본        | `shared/ui`에 같은 이름이 없는 것만. `Surface`, `Chip`, `Tabs`, `RadioGroup`, `TagGroup`, `Separator`, `Skeleton`, `PressableFeedback` 등 |
| 4    | 기능 폴더의 부품          | 할 일·카테고리·친구처럼 업무 말이 들어가는 것. 위 셋을 조합해 만든다                                                                      |

- React Native 원본은 `ScrollView`·`TextInput`·`Animated.*`처럼 위에 없는 것만 쓴다. `View`·`Text`·`Pressable`은 `shared/ui` 안과 `app/_layout.tsx`의 최상위 오류 화면에서만 쓴다.
- 우리 부품과 이름이 같은 heroui 부품(`herouiWrapped`)과 다른 것으로 쓰기로 한 `Card`·`Label`·`Switch`(`herouiReplaced`)는 `shared/ui` 밖에서 import하지 못한다(`tooling/oxlint-plugin-aido/config/restrictions.mjs`). 감싼 부품을 더하면 그 목록에도 넣는다.

### heroui-native를 넓혀 쓰는 세 가지 방법

heroui 부품을 새로 만들지 않는다. 아래에서 처음 맞는 방법을 쓴다.

| 방법                                | 언제                                                                             | 예                                                                     |
| ----------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 토큰 값을 바꾼다                    | 색·모서리·글자 크기만 다를 때                                                    | `--accent`를 바꾸면 Checkbox·Radio·Tabs·Spinner가 함께 바뀐다          |
| `global.css`의 부품 구역에서 고친다 | 감싼 부품이 없고 쓰는 자리가 모두 같게 바뀔 때                                   | `.chip__label`의 굵기, `.radio__indicator`의 테두리 색                 |
| `shared/ui`에서 감싼다              | 속성이나 동작이 더 필요할 때. 원본 props 타입을 그대로 이어받고 더한 것만 적는다 | `Button`의 `isLoading`, `ViewTabs`의 값 검사, `SettingsListGroup`의 줄 |

감싼 부품은 heroui가 쓰는 이름을 그대로 쓴다(`variant`, `size`, `isDisabled`, `isSelected`·`onSelectedChange`, `isOpen`·`onOpenChange`).

### import

- `shared/ui` 밖은 `@src/shared/ui`(입구 `shared/ui/index.ts`) 하나로 import한다. 부품 폴더에는 `index.ts`를 두지 않고(ls-lint), `shared/ui` 안의 부품끼리는 실제 파일을 import한다. 타입만 가져오는 `shared/hooks`·`shared/providers`도 입구를 쓴다. 예외는 입구에 내지 않는 테스트 전용 값(`OverlayStateContext`, `PaneAreaSize`)을 읽는 테스트와 `src/testing`, 입구를 거치면 순환이 되는 `text-metrics`(`FontScaleProvider`와 글꼴 훅)다.

## 역할별 부품

역할마다 쓸 부품은 하나다. 아직 이 부품으로 옮기지 않은 자리는 [다음 버전 후보 이슈(#1785)](https://github.com/Aiddoo/Aido-platform/issues/1785)에 있다.

| 역할                | 쓸 것                                                                                                                                                                                                                      | 판정                                                                                                                                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 레이아웃·글자       | `Box`·`HStack`·`VStack`·`Flex`(방향이 값으로 바뀔 때만)·`Grid`·`Spacing`·`ReadableContent`·`AdaptivePane`·`SafeAreaScrollView`·`StyledSafeAreaView`, `Text`·`H3`·`H4`·`TextSkeleton`·`WordWrapText`                        | 유지. heroui Typography는 앱 10단계 크기 × 글꼴 5단계를 대신하지 못한다                                                                                                                                                     |
| 버튼·아이콘·닫기    | `Button`·`IconButton`·`TextButton`(heroui 확장), `IconCountButton`(아이콘 + 개수), heroui `CloseButton`. 두 개를 나란히 두면 `ButtonGroup`, 화면 아래는 `ActionBar`, 입력 칸이 있는 화면의 아래는 `KeyboardAdaptiveButton` | 화면마다 가장 큰 글자에서 쌓는 코드와 아래 여백을 다시 만들지 않는다                                                                                                                                                        |
| 누르는 영역         | `getTouchTargetInset`·`MIN_TOUCH_TARGET_PT`(`touch-target`)                                                                                                                                                                | 44pt보다 작은 모양의 `hitSlop`을 숫자로 적지 않는다([ui](./ui.md#글꼴과-기기))                                                                                                                                              |
| 목록·설정 행        | `ListRow`, `SettingsListGroup`(`ListGroup` 확장, 빈 카드 `.Empty`), `InfiniteList`, `FlashList`를 직접 그리면 `TintedRefreshControl`                                                                                       | 유지. 빈 상태를 다시 그리지 않는다                                                                                                                                                                                          |
| 카드                | heroui `Surface`, 시트 위에서는 `variant="secondary"`                                                                                                                                                                      | 면 색·모서리·안쪽 여백은 heroui 기본값이다. 카드를 직접 만들거나 heroui `Card`를 쓰지 않는다                                                                                                                                |
| 영수증 카드         | `ScallopedContainer`, 아래 장식 `Barcode`                                                                                                                                                                                  | 위아래 물결 가장자리 카드. 구독. 한 흐름은 영수증 하나에 담고 머리와 줄은 `DashedDivider`로 잇는다                                                                                                                          |
| 입력                | `Input`·`TextArea`(시트 안에서도 같다), `PasswordInput`(auth 기능), 검색 화면은 `ScreenSearchInput`, 화면 안 검색칸은 `SearchField`(heroui 확장)                                                                           | 유지([이유](#직접-만든-부품을-둔-이유))                                                                                                                                                                                     |
| OTP·선택·체크·토글  | heroui `InputOTP`, `RadioGroup` + `Radio`, 까닭을 읽고 고르면 `ChoiceOption`, `Checkbox`(shared 확장), `ControlField`(`SettingsListGroup.Toggle`)                                                                          | 고르는 입력은 `RadioGroup.Item`                                                                                                                                                                                             |
| 칩                  | heroui `Chip size="sm" variant="soft"` + `Chip.Label`, 고르는 칩은 heroui `TagGroup`, 누르는 칩은 `Button size="sm"`                                                                                                       | 표시만 하는 칩은 `pointerEvents="none"`을 준다. `Chip`도 `Pressable`이라 감싼 줄의 탭을 가로챈다                                                                                                                            |
| 시트                | `ConfirmBottomSheet`(`useConfirmBottomSheet().openAsync({ onConfirm })`, route가 그리면 `isOpen`·`onOpenChange`·`onFinish`), `useOpenSheet`, `RouteBottomSheet`                                                            | [시트](#시트)                                                                                                                                                                                                               |
| 팝오버·메뉴         | heroui `Popover` + `HintPopoverContent`, heroui `Menu` + `MenuActionItem` + `MenuContent`                                                                                                                                  | 위험 항목 빨강은 하나                                                                                                                                                                                                       |
| 토스트·안내         | `useAppToast`, `InlineAlert`, `OfflineBanner`, `QueryErrorFallback.Inline`·`.Hidden`                                                                                                                                       | 흐름 안 배너는 `InlineAlert` 하나                                                                                                                                                                                           |
| 오류·빈 상태        | `QueryErrorBoundary`(조회 실패), `Result`(비었거나 못 찾음)                                                                                                                                                                | 화면을 채우면 `placement="screen"`, 카드·시트 안은 `inline`. 톤은 [design](../design.md#고양이)                                                                                                                             |
| 스켈레톤·스피너     | heroui `Skeleton`·`Spinner`, `TextSkeleton`(`Omit<ComponentProps<typeof Skeleton>, …>`)                                                                                                                                    | 스피너 색은 `useResolvedColor`                                                                                                                                                                                              |
| 탭·구분선·스크롤 끝 | `ViewTabs` + 나란한 알약은 `PillTabList`·`PillTabTrigger`, 칸이 나뉜 탭은 heroui `Tabs.Trigger`·`Tabs.Label`, heroui `Accordion`, heroui `Separator` + `DashedDivider`, `ScrollFade`                                       | 실선 구분선은 토큰 하나                                                                                                                                                                                                     |
| 이미지·비율·캐릭터  | `Image`, `FeatureMedia`, `AspectRatio`, `Mascot`                                                                                                                                                                           | 비율을 직접 계산하지 않는다                                                                                                                                                                                                 |
| 폼 화면·단계        | `FormStepLayout`(제목 있는 단계), `FormScrollView`(제목 없는 화면 폼), `Steps.Dots`·`Steps.Buttons`                                                                                                                        | 키보드 위 칸·버튼 배치를 맡는다([forms](./forms.md#키보드)). 단계 상태는 `useStepper`가 갖는다                                                                                                                              |
| Stack 헤더          | 네이티브 헤더 + `useStackScreenOptions`, 뒤로 아이콘 `STACK_BACK_ICON`, 버튼 아이콘은 모듈 상수에 `process.env.EXPO_OS` 삼항                                                                                               | 헤더를 직접 그리지 않는다. 운영 빌드에서 아이콘 삼항이 값 하나로 접힌다([stack-header](../../src/shared/ui/stack-header/stack-header.md))                                                                                   |
| 쓴 양 막대          | `Meter`                                                                                                                                                                                                                    | 막대는 값만 그리고 숫자 글자는 쓰는 쪽이 옆에 둔다                                                                                                                                                                          |
| 도장 연출           | `StampPress`                                                                                                                                                                                                               | 체험 일정 도장, 결제 완료 왕관(`motion="rise"`)                                                                                                                                                                             |
| 물결 가장자리 면    | `ScallopedShape`                                                                                                                                                                                                           | 토큰 색 한 장으로 채운 물결 모양. 카테고리 배지·화면 머리의 아랫단. 내용을 담는 영수증 카드는 `ScallopedContainer`다                                                                                                        |
| 잇는 실             | `ThreadLine.Trunk`·`ThreadLine.Branch`                                                                                                                                                                                     | 딸린 것을 부모에 잇는 실. 하위 할 일이 쓴다. 놓는 자리(시작·끝 좌표)는 쓰는 쪽의 `*.geometry.ts`가 정한다                                                                                                                   |
| 접고 펴는 높이      | `HeightReveal`                                                                                                                                                                                                             | 접히고 펴지는 묶음·닫는 카드. 높이를 직접 움직이지 않는다. 처음부터 열린 것은 움직이지 않는다                                                                                                                               |
| 날짜 고르기         | `DatePickerCalendar`(`planning/todo`)                                                                                                                                                                                      | `value`(없으면 `null`)·`onChange`·`minimum`·`maximum`만 받는다. 보이는 달은 속에서 갖는다                                                                                                                                   |
| 시간 고르기         | `TimeSpinner` + `openAndroidTimePicker()`                                                                                                                                                                                  | 설정·할 일 시간 피커를 하나로                                                                                                                                                                                               |
| 크기 재기           | `useLayoutSize()`, Skia는 감싼 View `onLayout` → shared value(프레임마다 그리는 Canvas만 `onSize`, [ui](./ui.md#모션과-skia))                                                                                              | 재기 전은 `null`이고 첫 프레임은 어림값으로 그린다. `onLayout` → `setSize`를 직접 쓰지 않는다                                                                                                                               |
| 일별 완료 막대      | `DailyCompletionChart` + `.Loading`(`insights/report`, 누르기)                                                                                                                                                             | 리포트 모델을 모르는 controlled 차트. 무료 이번 주·리포트 상세가 함께 쓴다. 탭은 `CHART_TAP_MAX_DISTANCE_PT`보다 움직이면 실패해 세로 스크롤이 칸을 고르지 않는다                                                           |
| 시간대 완료 막대    | `CompletionHourChart` + `.Loading`(`insights/report`, 가로로 밀기·누르기)                                                                                                                                                  | 24칸. 눈금은 잰 폭과 글꼴 단계에서 라벨이 들어가는 가장 촘촘한 간격(3·6·12시간)이다                                                                                                                                         |
| 리포트 그래프       | `CompletionHourChart`·`CompletionTrendLine`·`DailyCompletionChart`(`insights/report`, 저마다 `.Loading`)                                                                                                                   | 셋 다 `ReportChartProps`로 쓴다: `values`·`labels`·`selectedIndex`·`onSelectedIndexChange`·`accessibilityLabel`. 새 그래프도 같은 모양이다. 고른 칸은 그래프를 감싼 작은 부품이 가져 밀 때 화면 전체가 다시 그려지지 않는다 |
| 주별 완료율 추세    | `CompletionTrendLine` + `.Loading`·`.Empty`(`insights/report`, 가로로 밀기·누르기)                                                                                                                                         | 10% 단위 기준선 둘과 고른 주(기본은 최근 주) 값 라벨. 고정 좌표계·비율은 `report-chart.constants.ts` 하나를 `.Loading`과 함께 쓴다                                                                                          |
| 리포트 카드 묶음    | `ActivityReport.Cards`(`insights/report`, `AiReport`)                                                                                                                                                                      | 해 볼 것 하나가 맨 앞이고 숫자·그래프·카테고리·코치가 카드 하나씩이다. 실제 상세와 무료 예시(`/reports/sample`)가 같은 부품이다. 예시 값은 `createSampleReport`가 만든다                                                    |
| 받은 배지 그림      | `EarnedBadgeImage`(`insights/achievement`)                                                                                                                                                                                 | 처음 만난 고양이처럼 받은 순간의 그림 하나. 빛이 한 번 지나고, 동작 줄이기면 빛만 지난다                                                                                                                                    |

## 새 공용 부품의 인터페이스

- **`MenuContent`**: `Menu.Portal` + `Menu.Overlay` + 앱 겉모양을 한 번에 둔 `Menu.Content` 확장이다. 항목은 `MenuActionItem`(위험하면 `variant="danger"`), 고르는 메뉴는 `Menu.Item` + `Menu.ItemIndicator`다.
- **`ChoiceOption`**: heroui `RadioGroup.Item` 확장. `title`, `description`, `tone`(`danger`), 골랐을 때만 보이는 `children`. 이름만 보고 고르는 설정 줄은 `SettingsListGroup.Radio`다([ChoiceOption](../../src/shared/ui/choice-option/choice-option.md)).
- **`PillTabList`·`PillTabTrigger`**: heroui `Tabs.List`·`Tabs.Trigger` 확장. 넘치면 옆으로 밀리고 `count`는 고른 탭에서 주황이다([TabTrigger](../../src/shared/ui/tab-trigger/tab-trigger.md)).
- **`Checkbox`**: heroui `Checkbox` 확장. 고르지 않은 칸의 테두리만 다르고 `isSelected`/`onSelectedChange`를 그대로 쓴다. features에서 heroui `Checkbox`를 직접 import하지 않는다.
- **`ScrollFade`**: `surface: 'screen' | 'sheet'`. 화면·시트 스크롤의 잘리는 쪽을 흐리게 덮는다.
- **`TextHighlighter`**: `text`, `ranges`, `className`. 글 뒤에 둥근 형광펜을 칠한다. 입력칸은 `TextArea`의 `highlights`로 쓴다([TextHighlighter](../../src/shared/ui/text-highlighter/text-highlighter.md)).
- **`Mascot`**: `pose`(`seated`·`disconnected`·`holding`)와 높이 클래스만 준다. `holding`은 `coat`도 받는다. 고양이 이미지를 직접 import하지 않는다.
- **`TimeSpinner`**: `value`·`onChange`(`TimeOfDay`), `timeFormat`, `minimum`, `maximum`. iOS 휠이고 Android 시스템 피커는 `openAndroidTimePicker({ value, timeFormat })`(`Promise<TimeOfDay | null>`)다.
- **`RouteBottomSheet`**: `fallbackHref`, `loading`, `children`·`footer`는 `(sheet) => ReactNode`. 대상이 있는 시트 route의 껍데기 하나(떠나기·경계·문의)이고 대상은 `useSuspenseSheetTodo` 같은 route 훅으로 읽는다. 입력이 있는 시트는 폼이 시트와 `footer`를 함께 가지므로 `useSheetRoute` + `KeyboardBottomSheet`다.
- **`useOpenSheet()`**: `openSheet(render, options)`. route 문맥이 없는 시트(폼에 묶인 피커)를 띄우고 고른 값을 돌려준다(취소는 `undefined`). 폼이 `footer`를 가진 입력 시트는 `useOpenKeyboardSheet()`다([overlay](../../src/shared/ui/overlay/overlay.md)).
- **`QueryErrorFallback.Inline`**: 블록 안 "실패 + 다시 시도" 한 줄이다. `hasInquiry`를 켜면 문의하기가 붙는다.
- **`QueryErrorFallback.Hidden`**: 실패하면 아무것도 그리지 않는 값 조각(설정 줄 끝 값, 개수, 보조 안내)의 `fallback`이다. 비우는 이유는 경계 위 한 줄 주석에 적는다.

## 직접 만든 부품을 둔 이유

원본으로 바꿨을 때 화면·동작이 같다고 보일 수 없으면 유지한다. heroui 업데이트가 이유를 풀면 바꾼다.

| 부품                 | 원본                                        | 유지 이유                                                                                                                                                               |
| -------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Input`, `TextArea`  | `TextField`·`Input`·`TextArea`·`FieldError` | `FieldError`가 자리를 잡지 않아 오류가 뜨면 아래가 밀리고, heroui `TextArea`는 높이 고정이다. heroui `Input`은 Android에서 누르기 전 테두리가 없고 면에 그림자가 붙는다 |
| `PasswordInput`      | `InputGroup`                                | `InputGroup.Input`이 heroui `Input`이라 위 차이를 갖고, `Suffix`가 묶음 높이에 절대 위치라 라벨·오류 줄을 다시 만들어야 한다. `Input`과 함께 옮긴다                     |
| `HintPopoverContent` | `Popover`의 `avoidCollisions`               | heroui는 위아래를 뒤집지 않고 위치만 자른다. `getHintPlacement`는 자리가 많은 쪽으로 뒤집고, 왼쪽 폭 계산(`getHintWidth`)도 heroui에 없다                               |
| `ListRow`            | `ListGroup.Item`                            | `ListGroup.Item`은 RN `Pressable`이라 눌림 효과(`PressableFeedback`)가 없고, `ListRow`는 `ListGroup` 밖(목록·시트·영수증)에서도 쓴다                                    |

- 입력의 초점·선택 색은 테마([design-tokens](../design-tokens.md#색))로 맞출 수 있어 유지 이유가 아니다. `maxLength`가 있으면 글자 수를 자동으로 보인다.

## heroui 쓰는 법

- 겹 구조를 지킨다(`Tabs.List` → `Tabs.Trigger`, `Menu.Portal` → `Menu.Content`). 다른 누름 부품에 맡길 때는 `asChild`를 쓰고 감싸는 `View`를 더하지 않는다.
- variant는 뜻으로 고른다: `primary`는 맥락마다 주 동작 하나, `secondary` 대안, `tertiary`·`ghost` 낮은 강조, `danger` 되돌릴 수 없는 일의 마지막 확인. 거절과 목록의 지우기는 `tertiary`다. `className`은 배치와 위 표에 정한 덮어쓰기만 준다.
- heroui의 글자 자리(`Chip.Label`, `Tabs.Label`, `Menu.ItemTitle`, `Alert.Title`)에는 글자를 바로 넣는다. 글꼴과 글꼴 크기 설정은 `FontScaleProvider`가 heroui 글자에도 건다. 앱 `Text`를 안에 겹치면 줄바꿈 규칙이 바깥 것만 먹고 색과 크기를 두 번 정하게 된다. 한 문장 안에서 일부만 강조할 때만 `Text`를 넣는다. `Tabs.Label`의 크기와 굵기는 `global.css`가 정한다.
- 글자 자리의 `className`에 앱 크기(`text-b3`)와 글자색(`text-muted`)을 함께 주지 않는다. heroui의 tailwind-merge는 앱 크기 이름을 색으로 읽어 하나를 지운다. 색은 `variant`·`color`·`status`로 고른다.

```tsx
<Chip size="sm" variant="soft" color="accent" pointerEvents="none">
  <Chip.Label>{t('badge.new')}</Chip.Label>
</Chip>
```

- JS 색 문자열이 필요하면 heroui 토큰(`accent`, `muted`, `separator`)은 heroui `useThemeColor('accent')`, 우리가 더한 토큰(`track`, `outline`, `on-sky`)은 `useResolvedColor('text-outline')`이다. 같은 일을 하는 기능 훅을 만들지 않는다.
- **Portal.** `HeroUINativeProvider`가 기본 `PortalHost`를 그리지만 Query·DI provider 바깥이다. `Popover`·`Menu` 내용 안에서 조회·DI 훅을 부르지 않고 그 부품을 두는 컴포넌트에서 읽어 넘긴다.
- **Portal 안 상태.** 띄운 내용은 열 때의 클로저를 붙잡는다. 부모의 `isPending` 같은 반응형 값을 넘기면 열린 순간 값에 얼어붙는다. 진행 상태는 내용이 스스로 갖고(`mutateAsync`를 안에서 기다린다), 여는 쪽은 열 때 정해지는 값(대상, 초기값)만 넘긴다.
- Uniwind는 구체성으로 클래스를 고른다. `disabled:`처럼 variant가 붙은 기본값은 같은 variant(`disabled:opacity-100`)로만 덮인다.

## 시트

| 부품                      | 쓰임                                                                 |
| ------------------------- | -------------------------------------------------------------------- |
| `KeyboardBottomSheet`     | 입력이 있는 폼                                                       |
| `BottomSheet`             | 키보드가 필요 없는 피커·액션 시트                                    |
| `ModalBottomSheet`        | 시트 위 시트(`useOpenSheet`). 열릴 때 키보드를 스스로 내린다         |
| `RouteBottomSheet`        | 대상이 있는 시트(`transparentModal` route, id는 route 훅으로 읽는다) |
| `TodoComposerBottomSheet` | 할 일과 하위 할 일을 쓰는 창. 제목·칩·하위 할 일·저장 순서로 받는다  |

- 내용은 `children` 흐름에 두고, 작은 화면·큰 글자·키보드에도 보여야 할 주 버튼만 `footer`에 둔다. 시트 안에 세로 스크롤을 또 두지 않는다.
- 제목은 `BottomSheet.Title`, 그 아래 한 줄은 `BottomSheet.Description`이다. 묻는 시트(확인·동의)만 그 위에 `BottomSheet.Decoration`(고른 고양이)을 둔다. 저장 중에는 `isDismissible={false}`로 닫히지 않게 한다.
- 아래 시트 입력으로 포커스를 돌릴 때는 `onCloseStart`에서 한다. "확인"이 머리글에 있으면 `hasFixedHeader` + `SheetHeaderLayout`이다. 시트는 heroui-native 1.1.2 네이티브 시트(TrueSheet)라 배치·키보드·끌기는 네이티브가 정한다.
- 상세 계약은 `src/shared/ui/bottom-sheet/bottom-sheet.md`에 있다.

## 이름

- 원본을 확장하면 원본 이름으로 끝난다. 파일은 `{역할}-{원본}.tsx`, 컴포넌트는 `{역할}{원본}`이다(`weather-card.tsx` → `WeatherCard`). 원본 이름: `Surface`(파일은 `-card`), `Chip`, `Popover`, `Dialog`, `Alert`, `Tabs`, `Menu`, `Avatar`, `Skeleton`, `Separator`, `Button`, `BottomSheet`.
- `*-card`는 heroui `Surface`를 쓴다(`aido/card-uses-heroui-card`). 목록 행은 `{역할}-row.tsx`, 동작만 주는 `PressableFeedback`은 `{역할}-button.tsx`다.
- 값을 고르는 부품(`RadioGroup`, `InputOTP`)은 `{역할}-input.tsx`이고 `value`/`onValueChange`다. 피커는 `{대상}Picker`(`TodoDatePicker`)다.
- 아이콘 prop은 둘이다. 크기·색을 부품이 정하면 `Icon: StyledIcon`(`<MenuActionItem Icon={TrashIcon} />`), 호출부가 그려 넘기면 `icon: ReactNode`(`<IconButton icon={<CloseIcon />} />`)다.

## 새 부품 추가

- `shared/ui`에는 도메인 뜻이 없는 틀만 둔다. 세 번째 쓰임이 생길 때 올리고, 그 전에는 기능 안에 두고 아이콘·토큰으로 모양을 맞춘다. 기능 장식은 공용 틀의 `icon` 슬롯에 기능이 넣는다(`IconCircle`).
- 원본이 있으면 확장한다(`interface XProps extends Omit<ComponentProps<typeof X>, …>` + `...props`, [ui](./ui.md#컴포넌트-계약)의 `UserAvatar`).
- 같은 PR에 `src/shared/ui/{name}/{name}.tsx`, `{name}.md`, 순수 로직이 있으면 테스트, 위 역할표 한 줄을 넣는다. `{name}.md`는 이 틀을 따른다.

```text
# {Name}

역할 한두 줄. 원본 대신 이것을 쓰는 이유.

## 사용법
짧은 tsx 예 하나.

## Props
원본에 더하거나 바꾼 prop만 표로 적는다. 나머지는 `...props`(원본 Props)다.

## 동작
코드로 알 수 없는 것만: 접근성, 글꼴 단계, 다크, 키보드·safe area, 원본과 다른 점과 그 이유.
```
