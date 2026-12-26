# TextButton

면이 없는 조용한 버튼이다. 주 버튼 아래의 두 번째 행동, 목록 머리의 "모두 보기", 약관 링크에 쓴다. heroui `LinkButton`을 쓴다.

## 사용법

```tsx
<TextButton onPress={close}>{t('upsell.later')}</TextButton>
<TextButton size="sm" variant="arrow" onPress={openList}>{t('list.seeAll')}</TextButton>
<TextButton variant="underline" accessibilityRole="link" onPress={openTerms}>
  {t('consent.privacyLink')}
</TextButton>
```

## Props

heroui `LinkButton`의 속성을 그대로 받는다.

| Prop      | 타입                     | 기본값      | 설명                                                        |
| --------- | ------------------------ | ----------- | ----------------------------------------------------------- |
| `size`    | `'sm' \| 'md'`           | `'md'`      | 글자 `b4`(14)와 `b3`(15). 안내 줄과 목록 머리에는 `sm`      |
| `variant` | `'arrow' \| 'underline'` | -           | `arrow`는 다른 화면으로 갈 때, `underline`은 링크로 보일 때 |
| `tone`    | `'neutral' \| 'onSky'`   | `'neutral'` | 늘 어두운 하늘 위에서는 `onSky`                             |

- 글자는 `muted`(하늘 위에서는 `on-sky`)이고 굵기는 600이다.
- 보이는 높이는 글 한 줄이다. 누르는 자리는 지금 글꼴 단계의 줄 높이로 재서 위아래를 44까지 넓힌다. 옆으로는 8씩 넓힌다.
