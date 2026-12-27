# SearchField

heroui-native `SearchField`에 앱 글꼴 단계와 한국어 읽기 이름을 더한 검색 입력입니다. 돋보기와 지우기 버튼이 iOS·Android에서 같습니다.

## 사용법

```tsx
const { query, settledQuery, changeQuery, submitQuery } = useSearchQuery();

<SearchField
  value={query}
  onChange={changeQuery}
  onSubmit={submitQuery}
  placeholder={t('placeholder')}
/>;
```

## Props

| 이름          | 설명                                        |
| ------------- | ------------------------------------------- |
| `value`       | 입력한 글자                                 |
| `onChange`    | 글자가 바뀌거나 지우기 버튼을 누르면 부른다 |
| `placeholder` | 안내 문구. 스크린리더도 이 이름으로 읽는다  |
| `onSubmit`    | 키보드의 검색 키를 누르면 부른다            |

그 밖의 heroui `SearchField.Input` prop(`autoFocus`·`testID`·`onFocus` 등)은 그대로 넘어갑니다.

## 동작

- 글자 크기는 앱 글꼴 설정(`b3`)을 따릅니다.
- 바탕·테두리·모서리는 `Input`과 같고, 적는 동안 테두리가 `accent`가 됩니다.
- 키보드 시트 안에서는 포커스한 칸을 시트에 알려 키보드에 가리지 않습니다.
