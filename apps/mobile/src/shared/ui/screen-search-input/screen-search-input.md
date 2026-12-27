# ScreenSearchInput

검색이 전부인 화면(할 일 검색·친구 찾기)의 입력칸입니다. 화면이 열리면 바로 포커스합니다.

## 사용법

```tsx
const { query, settledQuery, changeQuery, submitQuery } = useSearchQuery();

<Stack.Screen options={{ title: t('title') }} />
<ScreenSearchInput
  value={query}
  onChange={changeQuery}
  onSubmit={submitQuery}
  placeholder={t('placeholder')}
/>;
```

## 동작

- 원본 props를 열지 않습니다. 기기에 따라 네이티브 `Stack.SearchBar`와 `SearchField`로 갈려 둘이 함께 받는 이름만 둡니다.
- iPhone·Android는 헤더 아래에 늘 보이는 `Stack.SearchBar`입니다. iPad·Mac은 헤더 검색창이 뜰 때 UIKit이 앱을 죽여 목록 위 `SearchField`를 그립니다(`shared/constants/search-bar.ts`).
- 헤더 검색창은 글자를 스스로 가집니다. 최근 검색어처럼 화면이 글자를 바꿀 때는 `ref.current?.setText(text)`도 부릅니다.
- 화면 안의 작은 검색칸은 [`SearchField`](../search-field/search-field.md)를 씁니다.
