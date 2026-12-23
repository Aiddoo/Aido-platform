# TextArea

여러 줄 텍스트 입력을 받는 컴포넌트입니다.

## 사용법

```tsx
import { TextArea } from '@src/shared/ui';

// 기본
<TextArea value={message} onChange={setMessage} placeholder="내용을 입력하세요" />

// 라벨
<TextArea
  label="메시지"
  placeholder="메시지를 입력하세요"
  value={message}
  onChange={setMessage}
/>

// 에러 상태
<TextArea
  label="내용"
  isInvalid
  errorMessage="내용을 입력해 주세요"
/>

// 내용에 맞춰 늘어나는 작성기 입력
<TextArea
  shouldGrowWithContent
  className="min-h-11 max-h-28"
  placeholder="댓글을 입력하세요"
/>
```

## Props

| Prop                       | 타입                                                          | 기본값     | 설명                                                                                  |
| -------------------------- | ------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------- |
| `value`                    | `string`                                                      | -          | 입력값 (필수)                                                                         |
| `onChange`                 | `(value: string) => void`                                     | -          | 값 변경 콜백 (필수)                                                                   |
| `variant`                  | `'filled' \| 'line' \| 'plain' \| 'bare' \| 'title' \| 'row'` | `'filled'` | 입력 필드 스타일                                                                      |
| `label`                    | `string`                                                      | -          | 라벨 텍스트                                                                           |
| `isDisabled`               | `boolean`                                                     | `false`    | 비활성화 상태                                                                         |
| `isInvalid`                | `boolean`                                                     | `false`    | 에러 상태                                                                             |
| `errorMessage`             | `string`                                                      | -          | 에러 메시지 (하단 좌측)                                                               |
| `counter`                  | `ReactNode`                                                   | -          | 오류 문구 줄 오른쪽(글자 수). 칸에 함께 있어야 키보드가 올라올 때 같이 보입니다.      |
| `shouldPreserveErrorSpace` | `boolean`                                                     | `true`     | 오류가 없어도 안내 문구 높이를 유지합니다.                                            |
| `textSize`                 | `TextSize`                                                    | -          | 줄 간격과 자간 토큰입니다. 글자 크기는 `variant`가 정합니다.                          |
| `highlights`               | `{ start, end }[]`                                            | `[]`       | 형광펜처럼 바탕을 칠할 글의 자리입니다. `title`에서 씁니다.                           |
| `shouldGrowWithContent`    | `boolean`                                                     | `false`    | 내용과 입력 표면 padding에 맞춰 자랍니다. `className`의 min/max 높이 안에서 멈춥니다. |
| `className`                | `string`                                                      | -          | 컨테이너 추가 스타일                                                                  |
| `...TextInputProps`        | -                                                             | -          | `TextInput` 기본 props (`multiline`, `textAlignVertical`은 내장)                      |

## 스타일 (variant)

### filled

배경이 채워진 기본 스타일입니다.

```tsx
<TextArea variant="filled" />
```

### line

하단 라인만 있는 스타일입니다.

```tsx
<TextArea variant="line" />
```

### plain

배경과 테두리 없이 상위 표면 안에 넣는 스타일입니다.

```tsx
<TextArea variant="plain" />
```

### bare

여백·배경·테두리 없이 남은 높이를 모두 채우는 전체 화면 편집기 스타일입니다. 메모 작성·상세처럼
화면 자체가 입력 표면일 때 `shouldPreserveErrorSpace={false}`와 함께 씁니다.

```tsx
<TextArea variant="bare" shouldPreserveErrorSpace={false} value={value} onChange={onChange} />
```

### title · row

상자 없이 글자만 보이는 칸입니다. `title`은 할 일을 쓰고 고치는 창의 제목(`t3`, medium), `row`는 체크 상자 옆 한 줄(`b3`)입니다. 높이를 정하지 않아 네이티브가 내용만큼 늘리므로 `shouldGrowWithContent`를 쓰지 않습니다. RN이 여러 줄 칸에 넣는 위 여백 5를 없애 옆 아이콘과 첫 줄이 맞습니다.

### 글 강조

`highlights`를 주면 입력칸 뒤에 `TextHighlighter`를 겹쳐 그 자리에 형광펜을 칠합니다. 입력칸의 글은 건드리지 않아 한글·일본어를 조합하는 중에도 끊기지 않습니다. 할 일 제목에서 날짜·시각으로 읽은 글을 표시합니다.

## 내용에 맞춰 높이 확장

`shouldGrowWithContent`는 입력 내용과 표면의 세로 padding을 측정해 컨테이너 높이를 조절합니다. 기존 폼의
높이 동작을 바꾸지 않도록 opt-in이며, `className`에 최소 높이와 최대 높이를 함께 지정합니다. 최대
높이를 넘은 내용은 TextInput 내부에서 스크롤합니다. `KeyboardBottomSheet` 안에서는 네이티브 시트가 포커스한 칸을 키보드 위로 스크롤합니다.

```tsx
<TextArea shouldGrowWithContent className="min-h-11 max-h-28" />
```

## 글자 크기

입력 글자는 앱 글자 크기 설정을 따릅니다. OS 글꼴 배율은 `Text`처럼 끕니다(`allowFontScaling={false}`). 글자 크기 토큰은 `filled`·`line`·`bare`가 `b2`, `plain`·`row`가 `b3`, `title`이 `t3`이고, 글자 크기만 가진 `text-input-{토큰}` 유틸리티(`INPUT_FONT_SIZE_CLASSES`)를 고릅니다. `textSize`는 `text-{토큰}`을 더해 줄 간격과 자간을 정합니다. `text-input-*`가 CSS에서 뒤에 있어 글자 크기는 그대로 `variant`를 따릅니다. 호출부가 `style`을 넘기면 그 값이 먼저입니다.

## 상태

### 비활성화

`isDisabled`가 `true`면 입력이 불가능하고 투명도가 적용됩니다.

```tsx
<TextArea isDisabled />
```

### 에러

`isInvalid`와 `errorMessage`로 에러 상태를 표시합니다.

```tsx
<TextArea isInvalid errorMessage="오류 메시지" />
```

## Input과의 차이점

| 항목                     | Input                | TextArea                                  |
| ------------------------ | -------------------- | ----------------------------------------- |
| 줄 수                    | 단일 행              | 여러 줄 (`multiline` 내장)                |
| 높이                     | 고정 (`h-12`/`h-14`) | 유동적 (`min-h`, `shouldGrowWithContent`) |
| 크기 variant             | `medium` / `large`   | 없음                                      |
| leftContent/rightContent | 지원                 | 미지원                                    |
