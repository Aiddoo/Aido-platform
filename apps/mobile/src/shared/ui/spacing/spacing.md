# Spacing

형제 사이에 세로 간격 하나를 넣는다. 같은 간격이 이어지면 부모의 `gap`을 쓰고, 한 자리만 다를 때 쓴다. 가로 간격은 `HStack`의 `gap`이다.

## 사용법

```tsx
<VStack>
  <H3>{title}</H3>
  <Spacing size={24} />
  <Text>{description}</Text>
</VStack>
```

## Props

`ComponentProps<typeof View>`를 펼친다.

| Prop   | 타입     | 설명                                                                                   |
| ------ | -------- | -------------------------------------------------------------------------------------- |
| `size` | `number` | 높이(px). [간격 규격](../../../../docs/design.md#간격) 안의 숫자(`aido/spacing-scale`) |
