# Checkbox

heroui-native `Checkbox`를 할 일의 완료 도장과 같은 물결 모양으로 그린 입력입니다. 앱에서는 heroui 원본 대신 이것을 씁니다.

## 사용법

```tsx
<Checkbox isSelected={isDone} onSelectedChange={setIsDone} />

<ControlField isSelected={agreed} onSelectedChange={setAgreed}>
  <ControlField.Indicator>
    <Checkbox />
  </ControlField.Indicator>
</ControlField>
```

## Props

원본에 더한 prop은 없습니다. `className`은 기본 겉모양 뒤에 합쳐지고, 선택 값은 원본의 `isSelected`·`onSelectedChange`입니다.

## 동작

- 크기는 heroui 기본인 24 하나입니다. 고르지 않으면 `outline` 물결 테두리, 고르면 `accent`로 채운 `ScallopedCheck`입니다. 카테고리 색이 필요한 할 일 줄은 `TodoRow.Checkbox`를 씁니다.
- 누르는 자리가 44가 되도록 부르는 곳이 `getTouchTargetInset(24)`를 `hitSlop`으로 줍니다. 줄 전체가 눌리는 `ControlField` 안에서는 주지 않습니다.
- `ControlField.Indicator` 안에서는 `ControlField`가 선택 상태를 넘깁니다.
