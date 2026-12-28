# ThreadLine

딸린 줄(하위 할 일, 답글)을 부모와 잇는 실이다. 부모 줄은 `ThreadLineTrunk`, 딸린 줄은 `ThreadLineBranch`를 하나씩 그린다.
줄마다 자기 조각만 그리므로 높이를 재지 않는다. 줄이 높아지면 곧은 실이 함께 길어진다.

```tsx
import { ThreadLineBranch, ThreadLineTrunk } from '@src/shared/ui';

<Box>
  <ThreadLineTrunk x={26} top={36} color={category.color} isDone={hasDoneSubTodo} />
  {/* 부모 줄 */}
</Box>
<Box>
  <ThreadLineBranch
    x={26}
    toX={52}
    y={22}
    color={category.color}
    isDone={subTodo.completed}
    hasMore={hasMore}
    hasDoneBelow={hasDoneBelow}
  />
  {/* 딸린 줄 */}
</Box>;
```

## ThreadLineTrunk

| Prop   | 타입      | 기본값  | 설명                                                         |
| ------ | --------- | ------- | ------------------------------------------------------------ |
| x      | `number`  | -       | 실의 가운데. 부모 도장의 가운데다                            |
| top    | `number`  | -       | 실이 시작하는 높이. 부모 도장의 아래 테두리에 겹쳐 틈이 없다 |
| color  | `string`  | -       | 물든 실의 색. 넘기지 않으면 회색(`thread`)만 그린다          |
| isDone | `boolean` | `false` | 아래에 끝낸 줄이 하나라도 있는지                             |

## ThreadLineBranch

| Prop         | 타입      | 기본값  | 설명                                                              |
| ------------ | --------- | ------- | ----------------------------------------------------------------- |
| x            | `number`  | -       | 부모에서 내려오는 실의 가운데. `Trunk`와 같은 값이다              |
| toX          | `number`  | -       | 이 줄 도장의 왼쪽 테두리                                          |
| y            | `number`  | -       | 실이 닿는 높이. 글자 크기가 아니라 줄의 고정 높이 가운데(44의 22) |
| color        | `string`  | -       | 물든 실의 색                                                      |
| isDone       | `boolean` | `false` | 이 줄을 끝냈는지. 부모에서 이 줄까지 물든다                       |
| hasMore      | `boolean` | -       | 아래에 줄이 더 있는지. "추가" 줄도 센다                           |
| hasDoneBelow | `boolean` | `false` | 더 아래에 끝낸 줄이 있는지. 이 줄을 지나가는 실도 물든다          |

- 마지막으로 끝낸 줄까지만 물든다. `hasDoneBelow`를 빠뜨리면 중간에서 색이 끊긴다.
- 색은 200ms 동안 배어들고 동작 줄이기에서는 바로 바뀐다.
- 줄은 부모 안에서 줄을 꽉 채워 놓인다(`absoluteFill`). 줄 사이에 `gap`을 두면 실이 끊긴다.
- 끌어 옮기는 동안 집은 줄은 그리지 않는다. 매달린 자리를 떠났기 때문이다.
- 장식이라 스크린리더가 읽지 않는다. 부모와의 관계는 줄의 이름으로 말한다.
