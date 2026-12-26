# Box

`View`에 `flex`와 `gap`을 더한 가장 작은 틀이다. `Flex`·`HStack`·`VStack`·`Grid`·`Grid.Item`·`ReadableContent`가 이 prop을 이어받는다.

## 사용법

```tsx
<Box flex={1} className="px-4 pt-2">
  <Text>본문</Text>
</Box>
```

## Props

`ComponentProps<typeof View>`를 펼친다.

| Prop   | 스타일 |
| ------ | ------ |
| `flex` | `flex` |
| `gap`  | `gap`  |

## 동작

- 안쪽 여백은 `className` 하나로 적는다. 여백 prop은 없다. 사이 간격은 `gap`이고 `gap-2` 클래스는 쓰지 않는다(`aido/one-spacing-notation`).
- `gap`은 [간격 규격](../../../../docs/design.md#간격) 안의 숫자다(`aido/spacing-scale`).
- 바깥 간격은 부모의 `gap`·`<Spacing>`이 정한다.
