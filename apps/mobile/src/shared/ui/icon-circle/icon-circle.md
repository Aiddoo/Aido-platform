# IconCircle

아이콘 하나를 담는 원이다. 도장·상태 표시처럼 둥근 바탕 위에 아이콘을 얹을 때 쓴다.
장식이라 기본으로 읽기 도구에서 숨고, `accessibilityLabel`을 받으면 그 이름의 그림(`image`)으로 읽힌다.
아이콘의 색과 크기는 쓰는 쪽이 정한다(`IconButton`, `Result`와 같은 `icon` 슬롯).

## 사용법

```tsx
import { IconCircle, PawIcon } from '@src/shared/ui';

<IconCircle
  className="bg-accent"
  icon={<PawIcon width={20} height={20} colorClassName="text-accent-foreground" />}
/>;
```

## Props

`Box`의 props를 그대로 받는다(`children` 제외).

| Prop               | 타입        | 기본값 | 설명                                                                                          |
| ------------------ | ----------- | ------ | --------------------------------------------------------------------------------------------- |
| icon               | `ReactNode` | -      | 가운데 둘 아이콘. 색·크기는 쓰는 쪽이 정한다                                                  |
| accessibilityLabel | `string`    | -      | 있으면 `image`로 읽힌다. 없으면 숨는다                                                        |
| className, style   | -           | -      | 바탕색은 여기서 준다. 기본 44pt(`size-11`)이고 크기도 바꿀 수 있다. 배치 여백은 부모가 정한다 |
