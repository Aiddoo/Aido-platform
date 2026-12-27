# ScallopedShape

둘레가 물결치는 도장 그림 한 조각이다. 완료 도장과 카테고리 그림의 바탕이 쓴다.
내용을 담는 상자가 아니다. 영수증처럼 위아래가 물결인 상자는 `ScallopedContainer`를 쓴다.

```tsx
import { ScallopedShape } from '@src/shared/ui';

<ScallopedShape size={27} lineColor={outlineColor} />
<ScallopedShape size={27} color={categoryColor}>
  <Path d="M31 51.5 44.5 65 70 37.5" fill="none" stroke="#ffffff" strokeWidth={10.5} />
</ScallopedShape>;
```

| Prop      | 타입        | 기본값 | 설명                                                                                |
| --------- | ----------- | ------ | ----------------------------------------------------------------------------------- |
| size      | `number`    | -      | 한 변의 길이. 물결 끝이 칸의 끝에 닿는다                                            |
| color     | `string`    | -      | 채우는 색. 없으면 속을 비운다                                                       |
| lineColor | `string`    | -      | 테두리 색. 선은 칸 안쪽에 들어온다                                                  |
| children  | `ReactNode` | -      | 물결 위에 그릴 `react-native-svg` 조각. 좌표는 100×100이고 `Svg` 하나에 함께 그린다 |

색은 사용자가 고른 카테고리 색처럼 실행 중에 정해지는 값이라 클래스가 아니라 문자열로 받는다.
토큰 색은 `useResolvedColor('text-outline')`로 읽어 넘긴다. 스크린리더는 읽지 않으므로 뜻은 감싸는 버튼의 이름이 말한다.

점선 테두리처럼 `lineColor`로 못 그리는 선은 `getScallopedPath()`가 준 같은 둘레를 `children`의 `Path`에 넘긴다.
