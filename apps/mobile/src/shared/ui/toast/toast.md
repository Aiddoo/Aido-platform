# AppToast

HeroUI `Toast` 위에 Aido 스타일(글 길이만큼만 넓은 불투명 면, 선택적 버튼)을 입힌 토스트 본문입니다. 글자와 버튼은 `Toast.Title`(b2)·`.Description`(b4)·`.Action`에 그립니다.
화면에서는 직접 쓰지 않고 `useAppToast()`로 띄웁니다.

## 사용법

```tsx
import { useAppToast } from '@src/shared/ui/toast/use-app-toast';

const toast = useAppToast();

toast.success(t('profile.tagCopied'), { description: t('profile.tagCopiedDescription') });
```

띄운 함수는 닫는 함수를 돌려줍니다. 뜻이 끝난 토스트를 시간이 남아도 닫을 때 부릅니다(이어서 지워 개수가 바뀐 삭제 토스트). 다른 면으로 옮겨졌어도 닫고, 이미 닫혔으면 아무 일도 하지 않습니다.

## Props (`AppToast`)

| Prop          | 타입                                              | 기본값      | 설명                                           |
| ------------- | ------------------------------------------------- | ----------- | ---------------------------------------------- |
| `label`       | `string`                                          | -           | 제목                                           |
| `description` | `string`                                          | -           | 보조 문구                                      |
| `variant`     | `'default' \| 'success' \| 'warning' \| 'danger'` | `'default'` | `warning`·`danger`만 아이콘이 있다             |
| `icon`        | `ReactNode`                                       | -           | variant 아이콘 대신 쓸 아이콘                  |
| `action`      | `{ label: string; onPress?: () => void }`         | -           | 오른쪽 액션. 누르면 토스트 닫힘                |
| `isMoved`     | `boolean`                                         | `false`     | 이미 보이다가 옮겨 온 토스트. 등장 움직임 없음 |
| `toastProps`  | HeroUI `Toast` props                              | -           | HeroUI가 넘기는 값                             |

`AppToast.Surface`는 글자 없는 면입니다. HeroUI 글자 자리는 띄운 토스트 밖에서 오류를 던져, 띄우지 않고 보여 주기만 하는 새 기능 소개 장면은 이 면에 우리 `Text`를 얹습니다.

성공은 아이콘 없이 글만 보입니다. 안 됐거나 사용자가 할 일이 남았을 때만 같은 느낌표 아이콘(`danger-soft-foreground`)을 둡니다.

## 표시 시간

`getToastDurationMs`가 글 양으로 정합니다. 호출부는 시간을 정하지 않습니다. 버튼을 누를 수 있는 동안 기다려야 하는 일은 `useActionToastDurationMs()`로 같은 시간을 받습니다.

| 토스트    | 시간 | 스크린리더가 켜져 있을 때 |
| --------- | ---- | ------------------------- |
| 한 줄     | 3초  | 6초                       |
| 설명 있음 | 5초  | 10초                      |
| 버튼 있음 | 6초  | 30초                      |

HeroUI는 스크린리더가 켜져 있어도 같은 시간에 닫아서 더 오래 둡니다. 끝없이 두면 다른 화면에서 지난 일을 되돌릴 수 있어 시간을 정합니다. 밀어서 닫을 수 없는 스크린리더 사용자를 위해 글에 닫기 동작(`accessibilityActions`)을 둡니다.

## 자리

`getToastInsets`가 창과 safe area로 정합니다. HeroUI 토스트는 글이 짧아도 inset 안쪽 폭 전체가 누름을 받으므로, 옆 버튼이 없는 자리만 토스트에 줍니다. 오른쪽 버튼이 둘 이상인 화면(메모 편집)은 떠 있는 동안 안쪽 버튼이 가려집니다.

| 창                 | 자리                                                          |
| ------------------ | ------------------------------------------------------------- |
| 휴대폰             | 날씨 배지와 알림 버튼 사이                                    |
| 폭 356 미만 휴대폰 | 두 버튼 사이가 좁아 헤더 바로 아래, 좌우 12                   |
| iPad·Mac 넓은 창   | 위쪽 탭 막대 아래, 창 가운데 최대 400. 사이드바를 펼쳐도 같다 |
| 그 밖의 넓은 창    | 창 가운데 최대 400                                            |
| 접은 iPhone Duo    | 오른쪽 세로 막대를 피하고 위쪽에 12                           |

여러 개가 뜨면 가장 새 것만 보입니다. 그것이 닫히면 시간이 남은 앞 토스트가 다시 보입니다.

## 토스트 면

iOS 시트 route(`transparentModal`)는 루트 위에 따로 뜨는 모달이라, 루트에 그린 토스트가 시트 배경 아래에 깔리고 VoiceOver가 읽지 못합니다.
그래서 토스트를 그리는 면을 쌓습니다.

- 앱 루트 면은 `HeroUIProvider`가 둡니다(`ToastLayersProvider` + `ToastLayerRegistration isBase`).
- `SheetRouteScreen`은 `SheetToastLayer`로 자기 면을 그 위에 쌓습니다. 모달 안의 보통 View에 시트보다 뒤에 그려 시트 위에 보입니다.
- `useAppToast()`는 어디서 부르든(전역 mutation 오류 피드백 포함) 닫히는 중이 아닌 가장 위 면에 띄웁니다. 열린 시트에서 저장이 실패하면 오류 토스트는 그 시트 위에 남습니다.
- 시트 route의 시트가 닫히기 시작하면(`useSheetRoute`의 `close`·`exit`, 끌어 내림·바깥 누름·뒤로 가기로 닫힘 애니메이션이 시작될 때) 그 면은 새 토스트를 받지 않고, 보이던 토스트를 그때 남은 시간만큼 아래 면으로 옮깁니다. 시트가 내려간 뒤 옮기면 시트와 함께 사라졌다가 다시 떠 두 번 뜬 것처럼 보입니다. 링크로 연 화면에 덮여 내려갔던 시트가 다시 열리면 그 면도 다시 받습니다.
- 이미 보이던 토스트는 같은 자리라 다시 내려오지 않습니다(`isMoved`). 화면에 오르기 전에 옮겨진 토스트(저장 성공 토스트 뒤 바로 시트를 닫는 흐름)는 아래 면에서 한 번 내려옵니다. 시트 면에 남은 사본은 그 자리에서 감춰 보이지도 읽히지도 않습니다.
- route 안에 띄운 overlay 시트(`useOpenSheet` 피커 등)와 Portal 안 시트는 route 시트가 아니라, 닫혀도 route의 면을 닫지 않습니다. `OverlayProvider`가 `ToastLayerClosingContext`를 비웁니다.
