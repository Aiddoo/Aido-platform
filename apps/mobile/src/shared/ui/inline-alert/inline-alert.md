# InlineAlert

화면 흐름 안에서 상태나 할 일을 알리는 안내 줄이다. heroui `Alert`와 `CloseButton`을 쓴다. 특정 버튼을 가리키는 첫 안내는 `CoachmarkPopover`다.

## 사용법

```tsx
<InlineAlert
  status="danger"
  title={t('notice.title')}
  description={t('notice.description')}
  action={<Button size="sm">{t('notice.action')}</Button>}
  onDismiss={dismiss}
/>
```

## Props

heroui `Alert`의 속성을 그대로 받는다(`children` 제외).

| Prop           | 타입                                | 기본값      | 설명                                                              |
| -------------- | ----------------------------------- | ----------- | ----------------------------------------------------------------- |
| `status`       | `'default' \| 'accent' \| 'danger'` | `'default'` | 평범한 안내, 강조, 오류와 주의                                    |
| `title`        | `ReactNode`                         | -           | 제목. 일부만 강조하면 글자 조각을 넘긴다. 비우면 설명만 있는 안내 |
| `description`  | `string`                            | -           | 설명                                                              |
| `image`        | `ReactNode`                         | 상태 아이콘 | 제목 앞 그림. `null`이면 그리지 않는다                            |
| `action`       | `ReactNode`                         | -           | 설명 아래 버튼                                                    |
| `onPress`      | `() => void`                        | -           | 닫기 버튼을 뺀 자리 전체가 눌린다                                 |
| `pressLabel`   | `string`                            | -           | 눌리는 자리의 스크린 리더 이름. `onPress`를 넘기면 필수다         |
| `onDismiss`    | `() => void`                        | -           | 넘기면 닫기 버튼을 그린다                                         |
| `dismissLabel` | `string`                            | `"닫기"`    | 닫기 버튼의 스크린 리더 이름                                      |

바깥 여백과 폭은 부모가 정한다.
