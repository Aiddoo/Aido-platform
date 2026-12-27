# SortMenu

목록 머리 끝에서 정렬을 고르는 메뉴. 지금 정렬 이름과 아래 화살표를 누르면 `MenuContent`가 열린다.

## 사용법

```tsx
<SortMenu
  value={sort}
  onChange={setSort}
  options={[
    { value: 'LATEST', label: t('sort.latest') },
    { value: 'SCHEDULED_DATE', label: t('sort.scheduledDate') },
  ]}
  getAccessibilityLabel={(label) => t('sort.label', { value: label })}
/>
```

## Props

| Prop                    | 뜻                                                                       |
| ----------------------- | ------------------------------------------------------------------------ |
| `value`·`onChange`      | 고른 정렬. 이미 고른 것을 다시 누르면 `onChange`를 부르지 않는다         |
| `options`               | 메뉴에 놓이는 차례대로 `{ value, label }`                                |
| `getAccessibilityLabel` | 지금 정렬 이름을 받아 스크린리더가 읽을 말을 만든다                      |
| `isPending`             | 고른 정렬을 받는 동안. 화살표 자리에 도는 표시를 두고 다시 누르지 못한다 |
