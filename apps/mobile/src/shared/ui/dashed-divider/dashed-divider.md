# DashedDivider

영수증·리포트처럼 한 카드 안의 구획을 나누는 점선 구분선이다.
실선 구분선은 HeroUI `Separator`를 그대로 쓴다.

## 사용법

```tsx
import { DashedDivider } from '@src/shared/ui';

<DashedDivider />
<DashedDivider className="my-5 mx-5" />
```

## Props

`Box`의 props를 그대로 받는다(`children` 제외). `className`으로는 여백 등 배치만 조정한다.
