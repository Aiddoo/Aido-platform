# ScrollFade

세로 스크롤의 잘리는 쪽을 배경색으로 흐리게 덮는 heroui-native `ScrollShadow`. 흐림 색을 스크롤이 놓인 면에 맞춘다.

## 사용법

```tsx
<ScrollFade surface="screen" className="flex-1">
  <ScrollView>{/* 내용 */}</ScrollView>
</ScrollFade>
```

## Props

| prop      | 타입                  | 설명                                                 |
| --------- | --------------------- | ---------------------------------------------------- |
| `surface` | `'screen' \| 'sheet'` | 화면은 `bg-background`, 시트는 `bg-overlay`로 흐린다 |

`ScrollShadow`에서 `LinearGradientComponent`·`color`·`size`를 뺀 나머지는 `...props`다. 스크롤 가장자리는 HeroUI 기본 그라디언트(`backgroundImage`)로 덮어 자식 글자가 선명하게 남는다. [Expo UI의 단계적 블러](https://docs.expo.dev/versions/v59.0.0/sdk/ui/jetpack-compose/modifiers/#progressive-blur)는 Android 13 이상에서 Compose 뷰 안의 내용 자체를 흐릴 때 쓴다.

## 동작

- 내용이 넘치지 않으면 흐림이 보이지 않는다.
- 흐림 높이는 32다.
- 자식 스크롤의 `onScroll`은 원본 문서대로 `useAnimatedScrollHandler`로 넘긴다.
