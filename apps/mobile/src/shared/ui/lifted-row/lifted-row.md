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

- 집은 동안만 `overlay` 면과 그림자, `rounded-field` 모서리를 입힙니다. 놓으면 아무것도 그리지 않습니다.
- 집었는지는 `react-native-reorderable-list`의 `useIsActive`로 스스로 읽으므로 그 목록 안에서만 씁니다.
- 길게 누르는 시간, 햅틱, 비치지 않게 하는 설정은 `useReorderableList`가 목록에 함께 줍니다.
