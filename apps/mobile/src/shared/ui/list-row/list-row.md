# ListRow

왼쪽·가운데·오른쪽 세 칸의 목록 행이다. 행 높이·여백·누름을 한 곳에서 정해 설정·영수증·제안 목록이 같은 모양이 된다. 가운데 글자는 `ListRow.Texts`로 1~2줄을 고른다.

## 사용법

```tsx
// features/billing/subscription/components/subscription-welcome.tsx
<ListRow
  onPress={open}
  contents={<ListRow.Texts type="2RowTypeA" top={title} bottom={description} />}
  right={<ArrowRightIcon colorClassName="text-muted" />}
/>
```

## Props

`ViewProps`를 가장 바깥 요소로 넘긴다(`onPress`가 있으면 눌리는 요소라 `accessibilityLabel`·`testID`가 버튼에 붙는다). `children` 대신 세 칸을 받는다.

| Prop                              | 값                                                       | 기본     |
| --------------------------------- | -------------------------------------------------------- | -------- |
| `contents`(필수), `left`, `right` | `ReactNode`                                              | -        |
| `onPress`                         | 넘기면 행 전체가 `button` 역할의 `PressableFeedback`이다 | -        |
| `verticalPadding`                 | `small`(4) · `medium`(8) · `large`(16)                   | `medium` |
| `horizontalPadding`               | `none` · `medium`(16)                                    | `none`   |
| `leftAlignment`                   | 글이 여러 줄이면 `top`으로 왼쪽을 첫 줄에 둔다           | `center` |
| `isDisabled`                      | 흐리게(`opacity-disabled`) 그리고 누름을 막는다          | `false`  |

### ListRow.Texts

`type`이 줄 수를 정하고 그 줄의 글자가 필수다(판별 유니온). 각 줄의 `*Props`는 `Text` Props(`children` 제외)다.

| `type`      | 줄과 기본 글꼴                 |
| ----------- | ------------------------------ |
| `1RowTypeA` | `top`(b2)                      |
| `2RowTypeA` | `top`(b2), `bottom`(e1, muted) |

`ListRow.Texts.Loading`은 같은 `type`으로 같은 줄을 `TextSkeleton`으로 채운다. 실제 행에서 바꾼 크기만 `topProps`·`bottomProps`(`TextSkeletonProps`)로 다시 준다.

```tsx
<ListRow
  left={<Skeleton className="size-10 rounded-full" />}
  contents={
    <ListRow.Texts.Loading type="2RowTypeA" bottomProps={{ size: 'b3', className: 'w-full' }} />
  }
/>
```

### ListRow.Arrow

누르면 다음 화면이나 시트가 열리는 줄·카드 끝의 화살표입니다. 크기 18, 색 `muted` 하나라 화면마다 따로 그리지 않습니다. 불러오는 줄은 `isLoading`으로 자리만 잡습니다.

## 동작

- 세 칸 사이 간격은 12다. `left`·`right`가 없으면 칸을 그리지 않는다.
- 목록의 `.Loading`은 `ListRow`의 같은 슬롯에 `ListRow.Texts.Loading`을 넣어 행 높이를 실제 행과 맞춘다([레이아웃 시프트](../../../../docs/architecture/ui.md#레이아웃-시프트워터폴목록)).
- 카드 안에서 카드 전체를 누르게 할 때는 바깥 `PressableFeedback`에 동작을 두고 `ListRow`에는 `onPress`를 주지 않는다(`suggestion-entry.tsx`). 오른쪽 칩처럼 스스로 눌리는 부품은 `pointerEvents="none"`으로 탭을 넘긴다.
- `isDisabled`인 줄 안에 스스로 흐려지는 부품(`Checkbox`, `Switch`)을 두면 두 번 흐려진다. 그 부품에 `disabled:opacity-100`을 준다(`calendar-source-list.tsx`).
