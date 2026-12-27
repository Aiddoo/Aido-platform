# LiftedRow

끌어서 순서를 바꾸는 줄의 바깥입니다. 집은 줄이 떠 있는 모습을 할 일·하위 할 일·카테고리·친구 목록에서 똑같이 그립니다.

## 사용법

```tsx
renderItem={({ item }) => (
  <LiftedRow>
    <CategoryRow category={item} />
  </LiftedRow>
)}
```

## 동작

- 집은 동안만 줄 뒤에 `overlay` 면을 그림자와 테두리로 띄웁니다. 줄의 크기와 글 자리는 그대로이고, 놓으면 아무것도 그리지 않습니다.
- 글이 줄 끝에 붙은 목록은 `className`으로 면만 넓히고(`-left-2`) 목록에 `overflow: 'visible'`을 줍니다.
- 집은 줄은 자기 목록의 처음과 끝을 넘지 않습니다. 목록 밖으로는 옮길 수 없고, 넘기면 아래 줄의 글자가 위에 겹칩니다. `patches/react-native-reorderable-list`가 막습니다.
- 집었는지는 `react-native-reorderable-list`의 `useIsActive`로 스스로 읽으므로 그 목록 안에서만 씁니다.
- 햅틱과 비치지 않게 하는 설정은 `useReorderableList`가 목록에 함께 줍니다. 줄에는 `onLongPress`와 함께 `delayLongPress={DRAG_PRESS_DELAY_MS}`를 줍니다. 빼면 목록의 끌기가 먼저 켜져 줄이 집히지 않습니다.
