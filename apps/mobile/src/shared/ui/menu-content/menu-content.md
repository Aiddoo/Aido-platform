# MenuContent

heroui `Menu`의 `Portal`·`Overlay`·`Content`를 한데 묶고 앱 메뉴 겉모양(`rounded-3xl border border-separator bg-surface`)을 입힌 팝오버 메뉴 본문. 트리거는 `Menu`·`Menu.Trigger`를 그대로 쓴다.

## 사용법

```tsx
<Menu isOpen={isOpen} onOpenChange={setIsOpen}>
  <Menu.Trigger>{/* ... */}</Menu.Trigger>
  <MenuContent width={180}>
    <Menu.Item id="latest">
      <Menu.ItemTitle>{t('sort.latest')}</Menu.ItemTitle>
      <Menu.ItemIndicator />
    </Menu.Item>
  </MenuContent>
</Menu>
```

## Props

`Menu.Content`의 팝오버 props에서 `presentation`을 뺀 것이다(`width`, `placement`, `align` 등). `className`은 기본 겉모양 뒤에 합쳐진다.

## 동작

- `presentation`은 `popover`로 고정이다. 바텀시트 메뉴는 이 부품이 아니다.
- 기본 `placement="bottom"`, `align="end"`이고 `Menu.Content` props로 바꿀 수 있다.
- 고르는 메뉴의 항목은 `Menu.Item`이고 `Menu.ItemTitle`에 글자를 바로 넣는다.
