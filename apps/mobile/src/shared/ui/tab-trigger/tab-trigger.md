# TabTrigger

목록을 거르는 나란한 알약 탭입니다. `PillTabList`는 heroui `Tabs.List`, `PillTabTrigger`는 `Tabs.Trigger`를 확장합니다.

```tsx
<ViewTabs schema={invitedFriendsViewSchema} value={view} onValueChange={setView}>
  <PillTabList>
    <PillTabTrigger value="all" count={totalCount}>
      {t('friendList.tab.all')}
    </PillTabTrigger>
    <PillTabTrigger value="waiting">{t('friendList.tab.waiting')}</PillTabTrigger>
  </PillTabList>
</ViewTabs>
```

| 부품                     | 더한 Prop            | 설명                                                |
| ------------------------ | -------------------- | --------------------------------------------------- |
| `PillTabTrigger`         | `children`(`string`) | 탭 이름                                             |
| `PillTabTrigger`         | `count`              | 이름 옆 개수. 없으면 자리를 잡지 않습니다           |
| `PillTabTrigger.Loading` | `className`(필수)    | 글자 자리의 폭(`w-12`). 고른 바탕은 그대로 보입니다 |

## 동작

- 보이는 알약은 36이고 누르는 자리는 44입니다. 줄 높이도 44입니다.
- 좌우 여백 16은 줄 안에 있습니다. 줄을 화면 끝에서 끝까지 두어야 넘칠 때 가장자리에서 잘리지 않으므로 바깥에 `px-4`를 또 주지 않습니다.
- `Tabs.Indicator`를 넣지 않습니다. 고른 바탕을 탭이 직접 칠합니다.
- 화면이나 내용을 둘셋으로 나누는 칸 탭(요약과 원문, 하루 종일과 시간)은 이 부품이 아니라 heroui `Tabs.List`·`Tabs.Indicator`·`Tabs.Trigger`를 바로 쓰고 글자만 `TabLabel`로 넣습니다. 크기와 굵기는 `global.css`가 맞추고, `TabLabel`은 heroui가 `Tabs.Label`에 넘기지 않는 기기 글자 확대 끄기를 더합니다.
