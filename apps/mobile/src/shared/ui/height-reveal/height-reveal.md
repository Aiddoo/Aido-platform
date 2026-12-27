# HeightReveal

내용의 높이만큼 자리를 내고 거둔다. 높이가 바뀌는 움직임은 앱에서 이 부품으로만 한다(달력의 주·월 높이는 달력이 맡는다).
할 일 목록 위의 안내 카드와 하위 할 일 펼치기가 쓴다.

```tsx
import { HeightReveal } from '@src/shared/ui';

<HeightReveal isOpen={isExpanded}>
  <SubTodoList … />
</HeightReveal>;
```

| Prop     | 타입        | 기본값 | 설명                                                    |
| -------- | ----------- | ------ | ------------------------------------------------------- |
| isOpen   | `boolean`   | -      | 처음부터 `true`면 움직임 없이 그린다. 그 뒤로는 200ms다 |
| children | `ReactNode` | -      | 펼칠 내용. 다 접히면 그리지 않아 안의 조회도 멈춘다     |

- 메모리가 적은 기기와 동작 줄이기에서는 한 번에 바꾼다(`useEffectLevel`). 높이가 바뀌는 동안 아래 줄을 프레임마다 다시 놓기 때문이다.
- 접히는 200ms 동안은 `children`을 계속 그린다. 닫히면서 값이 사라지는 내용은 쓰는 쪽이 `useRetainedValue`로 붙잡아 둔다.
- 다 열린 뒤에는 넘치는 것을 자르지 않는다. 안에서 줄을 집어 들어도 잘리지 않는다.
- 바깥 여백은 `children` 안에 둔다. 부모의 `gap`에 기대면 다 접힌 순간 간격만큼 아래가 뛴다.
