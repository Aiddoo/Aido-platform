# Overlay

화면 밖(루트)에 다이얼로그·시트를 띄우는 명령형 API입니다. 인터페이스는 [overlay-kit](https://github.com/toss/overlay-kit)과 같습니다. 대상이 있는 시트는 overlay가 아니라 route(`RouteBottomSheet`)입니다.

## 고르는 법

| 띄울 것                                         | 쓰는 것                                      |
| ----------------------------------------------- | -------------------------------------------- |
| 값을 고르는 시트(날짜·시간·반복·카테고리 피커)  | `useOpenSheet()`                             |
| 답을 받아 흐름을 잇는 시트(AI 동의, 구독 안내)  | `useOpenSheet()` + `footer`·`dismissedValue` |
| 폼이 `footer`를 가진 입력 시트(콕, 계획 고치기) | `useOpenKeyboardSheet()`                     |
| 확인 시트                                       | `useConfirmBottomSheet().openAsync`          |
| 위 모양에 맞지 않는 것                          | `useOverlay().openAsync`                     |

## 사용법

값을 고르는 시트는 `useOpenSheet`로 띄우고 `await`로 값을 받습니다. 내용은 `close(value)`로 값을 돌려주고, `dismissedValue`를 주지 않으면 취소·끌어 내림·부른 화면이 사라짐은 모두 `undefined`입니다.

```tsx
const openSheet = useOpenSheet();

const startDate = await openSheet<DateKey>(
  (close) => <TodoDatePicker value={value.startDate} onChange={close} onCancel={() => close()} />,
  { hasFixedHeader: true },
);
if (startDate != null) {
  onChange(startDate);
}
```

입력 시트는 내용이 `KeyboardBottomSheet`를 스스로 그립니다. 저장이나 보내기를 마치면 `close()`로 내립니다. `onOpenChange(false)`는 시트가 다 내려간 뒤 스스로 보내는 신호라 직접 부르지 않습니다. 떠 있을 때 부르면 네이티브 시트가 빈 채로 남습니다.

```tsx
const openKeyboardSheet = useOpenKeyboardSheet();

openKeyboardSheet(({ isOpen, onOpenChange, close }) => (
  <NudgeBottomSheet
    receiver={receiver}
    todo={todo}
    isOpen={isOpen}
    onOpenChange={onOpenChange}
    onSent={close}
  />
));
```

답을 받아 흐름을 이어 가는 안내 시트도 `useOpenSheet`입니다. 버튼은 `footer`로 시트 아래에 고정하고 `close(value)`로 답합니다. 사용자가 끌어 내리거나 바깥을 눌러 닫은 답은 `dismissedValue`이고, 부른 화면이 사라져 답 없이 끝나면 `undefined`라 둘을 나눠 기록할 수 있습니다. 값을 담아 둘 `let`이나 ref를 따로 두지 않습니다.

```tsx
const choice = await openSheet<UpsellChoice>(
  () => <PremiumUpsell feature={feature} title={title} />,
  {
    footer: (close) => (
      <PremiumUpsell.Actions
        onSubscribe={() => close('subscribe')}
        onClose={() => close('dismiss')}
      />
    ),
    dismissedValue: 'dismiss',
  },
);
// 'dismiss'면 닫은 날을 남기고, undefined(화면이 사라짐)면 남기지 않는다
```

## API

| 항목                                       | 설명                                                                                                           |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `OverlayProvider`                          | 앱 루트와 시트 route에 둔다. 열린 overlay를 Query·DI provider 안에 그린다                                      |
| `useOpenSheet()`                           | `openSheet(render, { hasFixedHeader?, onFocusReturn?, footer?, dismissedValue? })` → `Promise<T \| undefined>` |
| `useOpenKeyboardSheet()`                   | `openKeyboardSheet(({ isOpen, onOpenChange, close }) => …)`                                                    |
| `useOverlay()`                             | `{ open, openAsync }`. Provider 밖에서는 오류를 던진다                                                         |
| `open(({ isOpen, close, unmount }) => …)`  | 띄운다. 돌려주는 값이 없다(`useOpenKeyboardSheet`가 이것 위에 있다)                                            |
| `openAsync<T>(render, { dismissedValue })` | 띄우고 `Promise<T>`를 돌려준다. 답 없이 사라지면 `dismissedValue`로 끝난다                                     |
| `close()` / `close(value)`                 | `isOpen`을 false로 바꾼다. `openAsync`는 이때 resolve                                                          |
| `unmount()`                                | 트리에서 뺀다. 닫힘 애니메이션이 끝난 뒤(시트의 `onOpenChange`) 부른다                                         |
| `useOverlayState()`                        | 이 Provider에 열린 overlay가 있는지 읽는다. Provider 밖에서는 없는 것으로 읽는다                               |

## overlay-kit과 다른 점

- 전역 `overlay` 대신 훅으로 받습니다. 부른 컴포넌트가 unmount되면 띄운 것도 함께 닫혀 화면을 떠난 뒤 시트가 남지 않습니다.
- 훅 하나는 overlay 하나를 띄웁니다. 같은 훅으로 다시 열면 이전 것을 바꿉니다.
- `reject`와 `closeAll` 같은 전역 제어는 없습니다. 화면 경로가 바뀌면(로그아웃 이동 포함) `OverlayProvider`의 `resetKey`(`usePathname()`)가 전부 닫습니다. 떠 있는 네이티브 시트는 트리에서 바로 빼면 화면에 남아(TrueSheet의 의도), `isOpen`을 끄고 내용이 `unmount`를 부를 때까지 기다립니다.

## 주의

- 열 때의 화면이 스냅샷으로 굳는다. 부모의 반응형 값(`mutation.isPending` 등)을 props로 넘기지 말고, 띄운 내용이 자기 상태를 스스로 갖게 한다.
- `close` 없이 사라지면 `openAsync`는 `dismissedValue`로 끝나고 `await` 뒤의 코드는 화면이 없어진 뒤에도 실행된다. 사용자가 답하지 않은 일을 답으로 저장하면 안 되는 곳은 "취소"와 구별되는 값(`null`)을 정하거나 화면이 남아 있는지 먼저 본다.
- `await` 뒤의 코드는 닫힘 애니메이션이 시작될 때 실행된다.
