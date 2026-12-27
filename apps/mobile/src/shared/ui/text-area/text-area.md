# TextArea

여러 줄 입력 칸입니다. 이름, 테두리, 오류 문장 줄은 [Input](../input/input.md)과 같은 부품을 씁니다.

## 사용법

```tsx
// 상자가 있는 칸: 문의, 신고, 콕 찌르기
<TextArea
  label={t('form.contentLabel')}
  value={value}
  onChange={onChange}
  isInvalid={error != null}
  errorMessage={errorMessage}
  counter={<Text size="e1">{count}</Text>}
/>

// 상자 없이 내용만큼 늘어나는 칸: 댓글
<TextArea variant="row" style={{ paddingTop: lineInset, paddingBottom: lineInset }} {...field} />
```

## Props

| Prop                       | 타입                           | 기본값     | 설명                                                                          |
| -------------------------- | ------------------------------ | ---------- | ----------------------------------------------------------------------------- |
| `value`                    | `string`                       | -          | 입력값(필수)                                                                  |
| `onChange`                 | `(value: string) => void`      | -          | 글자가 바뀌면 부른다(필수)                                                    |
| `variant`                  | `'filled' \| 'title' \| 'row'` | `'filled'` | 칸의 모양. 글자 크기도 정한다                                                 |
| `label`                    | `string`                       | -          | 칸 위의 이름. 읽기 도구도 이 이름으로 읽는다                                  |
| `isDisabled`               | `boolean`                      | `false`    | 쓸 수 없는 칸. 투명도 0.5                                                     |
| `isInvalid`                | `boolean`                      | `false`    | 이름과 `filled`의 테두리를 빨강으로 바꾼다                                    |
| `errorMessage`             | `string`                       | -          | 칸 아래 오류 문장. 나올 때 읽기 도구가 한 번 읽는다                           |
| `counter`                  | `ReactNode`                    | -          | 오류 문장 줄 오른쪽(글자 수). 칸에 함께 있어야 키보드가 올라올 때 같이 보인다 |
| `shouldPreserveErrorSpace` | `boolean`                      | `true`     | 오류가 없어도 오류 문장 줄을 비워 둔다                                        |
| `highlights`               | `{ start, end }[]`             | `[]`       | 형광펜처럼 바탕을 칠할 글의 자리. `title`에서 쓴다                            |
| `className`                | `string`                       | -          | 상자에 더하는 클래스                                                          |
| `...TextInputProps`        | -                              | -          | `TextInput` 기본 props. `multiline`과 `textAlignVertical`은 안에서 정한다     |

## variant

| 이름     | 모양                               | 글자 | 쓰는 곳               |
| -------- | ---------------------------------- | ---- | --------------------- |
| `filled` | `Input`과 같은 상자. 최소 높이 120 | `b2` | 문의, 신고, 콕 찌르기 |
| `title`  | 글자만. 네이티브가 내용만큼 늘린다 | `t3` | 할 일 제목            |
| `row`    | 글자만. 네이티브가 내용만큼 늘린다 | `b3` | 하위 할 일, 댓글      |

RN이 여러 줄 칸에 넣는 위 여백 5를 없애 옆 아이콘과 첫 줄이 맞습니다. 줄 높이를 키우는 여백은 바깥 상자(`className`)가 아니라 글 칸(`style`)에 줍니다. 바깥 여백은 눌러도 키보드가 뜨지 않습니다.

### 글 강조

`highlights`를 주면 입력칸 뒤에 `TextHighlighter`를 겹쳐 그 자리에 형광펜을 칠합니다. 입력칸의 글은 건드리지 않아 한글·일본어를 조합하는 중에도 끊기지 않습니다. 할 일 제목에서 날짜·시각으로 읽은 글을 표시합니다.

## 내용에 맞춰 높이 확장

`title`과 `row`는 높이를 정하지 않아 네이티브가 내용만큼 늘립니다. 높이를 직접 재지 않습니다. iOS는 칸 크기가 바뀔 때만 `onContentSizeChange`를 보내, 그 값으로 칸을 키우면 처음 높이에서 멈춥니다. 너무 길어지는 자리는 바깥 스크롤 뷰에 최대 높이를 줍니다(댓글 작성 칸). `KeyboardBottomSheet` 안에서는 네이티브 시트가 포커스한 칸을 키보드 위로 스크롤합니다.

## 글자 크기

글자는 앱 글자 크기 설정을 따르고 OS 글꼴 배율은 끕니다(`allowFontScaling={false}`). `filled`는 크기만(`text-(length:--text-b2)`), `title`·`row`는 옆 글자와 줄을 맞추려고 줄 높이까지(`text-b3`) 줍니다. 형광펜은 같은 클래스로 글을 다시 재므로 글자 모양은 `textAreaTextVariants` 한 곳에서만 바꿉니다.
