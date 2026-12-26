# Text

앱의 글자는 모두 이 부품이다. 크기·굵기·색·정렬은 prop으로만 정하고 `className`에는 배치만 적는다(`aido/text-style-by-props`).

```tsx
<Text>본문</Text>
<Text color="muted">설명</Text>
<Text size="b2" weight="semibold">줄 이름</Text>
```

## Props

React Native `Text`의 속성을 그대로 받는다. `allowFontScaling`만 뺐다. 크기는 앱의 글자 크기 설정이 정한다.

| Prop            | 타입                                                                              | 기본값      | 설명                    |
| --------------- | --------------------------------------------------------------------------------- | ----------- | ----------------------- |
| `size`          | `TextSize`                                                                        | `'b3'`      | 아래 표                 |
| `weight`        | `'normal' \| 'medium' \| 'semibold' \| 'bold'`                                    | `'medium'`  | 굵기                    |
| `color`         | `'default' \| 'muted' \| 'accent' \| 'danger' \| 'info' \| 'onAccent' \| 'onSky'` | `'default'` | 아래 표                 |
| `align`         | `'start' \| 'center' \| 'end'`                                                    | -           | 정렬                    |
| `strikethrough` | `boolean`                                                                         | -           | 취소선                  |
| `underline`     | `boolean`                                                                         | -           | 밑줄                    |
| `className`     | `string`                                                                          | -           | 배치, `tabular-nums` 등 |

## 크기

값의 원본은 `text-metrics.ts`의 `TEXT_METRICS`와 `global.css`의 `--text-*`이고 둘이 같은지는 `global-css-contract` 테스트가 본다.

| `size`    | 크기/줄 높이 | 쓰는 곳                                    |
| --------- | ------------ | ------------------------------------------ |
| `display` | 96/104       | 날씨의 큰 온도                             |
| `h1`      | 32/42        | 큰 숫자(초대 코드, 리포트 비율)            |
| `t2`      | 24/33        | 화면과 폼의 제목. `H3`을 쓴다              |
| `t3`      | 20/28        | 시트·카드·빈 화면·상세의 제목. `H4`를 쓴다 |
| `b1`      | 17/24        | 큰 버튼, 한 줄 입력칸                      |
| `b2`      | 16/23        | 줄 이름(`weight="semibold"`), 토스트       |
| `b3`      | 15/21        | 본문, 작은 버튼, 탭                        |
| `b4`      | 14/20        | 설명, 입력칸 이름, 오류 문장               |
| `e1`      | 13/18        | 칩, 시각, 친구 이름                        |
| `e2`      | 12/17        | 달력과 차트의 작은 글                      |

- 사용자가 고른 글자 크기는 `FontScaleProvider`가 `--text-*` 변수를 바꿔 우리 글자와 heroui 글자에 함께 건다. `display`와 `h1`은 바뀌지 않는다.
- 줄 높이로 칸 높이를 재야 하면 `getTextMetrics(size, fontScale)`를 쓴다. 첫 줄을 정해진 높이의 가운데에 둘 때는 `getFirstLineInset(rowHeight, lineHeight)`를 위 여백으로 준다.
- WantedSans에는 가나와 한자가 없어 일본어는 시스템 글꼴로 그려진다. 줄 높이는 같은 단계 값을 쓴다.
- 한 화면에서만 쓰는 크기는 단계에 더하지 않고 그 기능 폴더에서 `text-[52px]`처럼 적는다.

## 색

| `color`    | 토큰                     | 쓰는 곳                               |
| ---------- | ------------------------ | ------------------------------------- |
| `default`  | `foreground`             | 본문, 줄 이름, 제목                   |
| `muted`    | `muted`                  | 설명, 시각, 고르지 않은 것, 끝낸 일   |
| `accent`   | `accent-soft-foreground` | 강조, 고른 것                         |
| `danger`   | `danger-soft-foreground` | 오류, 주의, 지우기                    |
| `info`     | `info`                   | 토요일                                |
| `onAccent` | `accent-foreground`      | 주황 면 위                            |
| `onSky`    | `on-sky`                 | 날씨 하늘 위. 옅게는 `text-on-sky/60` |

대비는 [design-tokens.md](../../../../docs/design-tokens.md)에 있다.

## 줄바꿈

`lineBreakStrategyIOS="hangul-word"`가 기본이라 iOS에서는 한글이 단어 단위로 넘어간다. Android에는 같은 속성이 없어 긴 안내 글은 `WordWrapText`로 그린다.

## 제목

`H3`(`t2` bold)과 `H4`(`t3` bold)는 `accessibilityRole="header"`를 스스로 준다. `size`와 `weight`는 받지 않는다.

```tsx
<H3 align="center">{t('welcome.title')}</H3>
```

## TextSkeleton

같은 `size`의 `Text`가 지금 글자 크기 설정에서 차지하는 줄 높이만큼 자리를 잡는다. 불러온 뒤에도 높이가 같다.

```tsx
<TextSkeleton size="b2" className="w-24" />
```

| Prop        | 타입       | 기본값 | 설명                               |
| ----------- | ---------- | ------ | ---------------------------------- |
| `size`      | `TextSize` | `'b3'` | 자리를 맞출 `Text` 크기            |
| `className` | `string`   | -      | 너비·flex 등 바깥 크기             |
| `color`     | `string`   | -      | 배경이 특수한 화면의 스켈레톤 색상 |
