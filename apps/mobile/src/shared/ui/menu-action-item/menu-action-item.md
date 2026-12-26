# MenuActionItem

heroui `Menu` 안에서 누르면 바로 일을 하는 항목이다. 아이콘은 주황이고 `variant="danger"`면 아이콘과 제목이 함께 빨강이다.

## 사용법

```tsx
<MenuActionItem Icon={FlagIcon} title={t('menu.report')} onPress={report} />
<MenuActionItem Icon={TrashIcon} title={t('actions.delete')} variant="danger" onPress={remove} />
```

## Props

heroui `Menu.Item`의 속성을 그대로 받는다(`children` 제외).

| Prop          | 타입         | 설명                              |
| ------------- | ------------ | --------------------------------- |
| `Icon`        | `StyledIcon` | 크기와 색은 항목이 정한다         |
| `title`       | `string`     | 항목 이름                         |
| `description` | `string`     | 제목 아래 한 줄(예: 남은 AI 횟수) |

- 고르는 메뉴는 `Menu.Item`과 `Menu.ItemIndicator`로 만든다.
- 네이티브 `Stack.Toolbar.Menu`의 아이콘 색은 시스템이 정한다.
