# ScreenCenter

빈 화면·오류 안내를 **보이는 영역**의 가운데에 둔다. 목록과 화면은 유리 탭 막대 뒤까지 깔려, 칸 전체의 가운데는 눈에 보이는 가운데보다 아래다.

```tsx
<ScreenCenter>
  <Result icon={<SearchIllustration />} title={t('empty.title')} />
</ScreenCenter>
```

- 화면 바닥까지 닿는 칸에서 쓴다. 목록의 `ListEmptyComponent`면 `contentContainerStyle`에 `flexGrow: 1`을 주고 아래 여백은 0으로 둔다.
- 키보드가 열리면 키보드 위 영역의 가운데로 함께 움직인다.
- 카드·시트·`SafeAreaScrollView` 안에서는 쓰지 않는다. 부모가 이미 아래를 뺐거나 바닥에 닿지 않아 위로 밀린다.
