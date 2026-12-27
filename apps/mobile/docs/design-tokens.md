# 디자인 토큰

색·모서리·글자 크기를 고르거나 `global.css`를 고칠 때 읽는다. 값의 정본은 `global.css`이고 이 문서는 무엇을 어디에 쓰는지 정한다.

- 이름은 heroui-native가 이미 쓰는 것을 그대로 쓰고 값만 바꾼다. heroui에 없는 것만 더했다: `track`, `outline`, `thread`, `accent-hero`, `info`, `priority-*`, `on-sky`, 로그인 색.
- 토큰이 라이트·다크 값을 함께 갖는다. 화면에서 `dark:` 짝을 쓰지 않는다.
- JS에서 색이 필요하면 `useResolvedColor('text-outline')`이다. 우리가 더한 이름은 `@theme inline`이라 `useCSSVariable`로 읽히지 않는다.
- 모르는 클래스는 빌드가 조용히 건너뛴다. 이름을 바꾸면 쓰는 곳을 `rg`로 0인지 확인한다.

## 색

| 토큰                                   | 라이트                        | 다크                       | 쓰는 곳                                                             |
| -------------------------------------- | ----------------------------- | -------------------------- | ------------------------------------------------------------------- |
| `background`                           | `#ffffff`                     | `#121212`                  | 화면 바탕                                                           |
| `overlay`                              | heroui 기본(흰색)             | `#242322`                  | 시트, 팝오버, 토스트                                                |
| `backdrop`                             | `#1a120d` 48%                 | `#000000` 61%              | 시트·창 뒤 화면을 덮는 색. 투명도까지 토큰이 갖는다                 |
| `surface`                              | `#f8f7f6`                     | `#242322`                  | 카드, 묶음 목록, 안내 줄                                            |
| `surface-secondary`                    | `default`와 같다              | `default`와 같다           | 시트 위에 놓는 칸                                                   |
| `default`, `fill`                      | `#f1efed`                     | `#302e2d`                  | 회색 버튼, 칩, 고르는 칸, `Tabs` 바탕                               |
| `segment`                              | heroui 기본(흰색)             | `#55514e`                  | 고른 탭                                                             |
| `foreground`                           | `#1f1f1f`                     | `#f7f7f6`                  | 본문과 제목                                                         |
| `muted`                                | `#6b6965`                     | `#adaaa6`                  | 설명, 시각, 입력 칸의 안내 글자                                     |
| `accent`                               | `#ff6038`                     | `#ff6038`                  | 주 버튼 면, 켜진 표시, 강조 아이콘                                  |
| `accent-foreground`                    | `#ffffff`                     | `#ffffff`                  | 주황·빨강 버튼 면 위 글자                                           |
| `accent-soft`                          | `#ffe1d6`                     | `#5b2d1e`                  | 두 번째 버튼 면, 고른 태그                                          |
| `accent-soft-foreground`               | `#b8330f`                     | `#ff9474`                  | **주황 글자 전부**                                                  |
| `accent-hero`                          | `#fb5a31`                     | `#d8451f`                  | 할 일 머리, 로그인 머리, 녹음 화면                                  |
| `danger`                               | `#d92b2b`                     | `#d92b2b`                  | 빨간 버튼 면, 위험한 선택의 테두리                                  |
| `danger-soft-foreground`               | `#c92424`                     | `#ff8177`                  | **빨간 글자 전부.** 일요일, 입력 오류, 삭제 줄                      |
| `info`                                 | `#126bc0`                     | `#6db8ff`                  | 토요일, 비 소식                                                     |
| `separator`                            | `#eeece9`                     | `#3a3735`                  | 구분선                                                              |
| `field-background`, `field-border`     | `#f8f7f6`, `#eeece9`          | `#2b2928`, `#3a3735`       | 입력 칸. 클래스는 `bg-field`, `border-field-border`, 테두리는 1.5px |
| `track`                                | `#e7e4df`                     | `#3d3a38`                  | 막대의 바탕, 누를 수 없는 버튼, 스켈레톤, 발자국 판                 |
| `outline`                              | `#8d8781`                     | `#99948e`                  | Checkbox와 Radio 테두리, 꺼진 Switch, 도장 테두리                   |
| `thread`                               | `#dcd8d2`                     | `#4a4744`                  | 하위 할 일과 답글을 잇는 실                                         |
| `priority-high`                        | `#bd2850`                     | `#ff84a5`                  | 우선순위 P1                                                         |
| `priority-medium`                      | `#7353b2`                     | `#bc9cfb`                  | 우선순위 P2                                                         |
| `priority-low`                         | `#146ca9`                     | `#75bcf9`                  | 우선순위 P3                                                         |
| `on-sky`                               | `#ffffff`                     | `#ffffff`                  | 날씨 장면과 주황 머리 위 글자                                       |
| `kakao`, `naver`, `apple-button`       | `#fee500`·`#03c75a`·`#000000` | `apple-button`만 `#ffffff` | 소셜 로그인 버튼                                                    |
| `kakao-foreground`, `naver-foreground` | `#191919`·`#ffffff`           | 같음                       | 소셜 로그인 버튼의 글자와 아이콘                                    |

- 스플래시 바탕은 `accent-hero`와 같은 값을 `app.config.ts`의 `SPLASH_COLORS`에 따로 적는다. 로그인 첫 화면으로 넘어갈 때 바탕이 바뀌지 않는지 `brand-color-contract` 테스트가 본다.
- 표에 없는 heroui 변수는 기본값이거나 위 값을 따른다. `--white`는 늘 흰색이라 덮지 않는다.
- `accent-soft`, `accent-soft-foreground`, `danger-soft-foreground`는 heroui가 섞어 만드는 색을 대비를 맞춘 값으로 바꾼 것이다. `@theme inline static`에 있어야 `useThemeColor`가 읽는다(`global-css-contract` 테스트).
- **앱 안 주황은 `accent`(`#ff6038`), 브랜드 주황은 `#FF6B43`이다.** 브랜드 주황은 앱 아이콘 바탕·알림 색(`app.config.ts`의 `BRAND_COLOR`), 위젯, 기본 카테고리 색에만 쓰고, 셋이 같은지는 `src/bootstrap/__tests__/brand-color-contract.test.ts`가 본다.
- 색을 바꾸면 라이트·다크에서 Switch, Checkbox, Radio, Spinner, Chip, Tabs, Menu·Popover, InputOTP, 구분선을 확인한다.

## 대비

보통 글자 4.5:1, 큰 글자(24 이상이거나 19 이상으로 굵은 것)와 테두리·그림 3:1이다. 값은 WCAG 식으로 계산했다.

| 글자나 선                  | 라이트 화면 | 라이트 카드 | 라이트 회색 칸 | 다크 화면 | 다크 카드 | 다크 회색 칸 |
| -------------------------- | ----------- | ----------- | -------------- | --------- | --------- | ------------ |
| `foreground`               | 16.48       | 15.40       | 14.37          | 17.48     | 14.64     | 12.60        |
| `muted`                    | 5.48        | 5.12        | 4.78           | 8.10      | 6.78      | 5.84         |
| `accent-soft-foreground`   | 5.97        | 5.58        | 5.20           | 8.69      | 7.28      | 6.27         |
| `danger-soft-foreground`   | 5.58        | 5.22        | 4.87           | 7.72      | 6.47      | 5.57         |
| `info`                     | 5.40        | 5.05        | 4.71           | 8.88      | 7.43      | 6.40         |
| `priority-*`(가장 낮은 것) | 5.60        | 5.24        | 4.89           | 8.11      | 6.80      | 5.85         |
| `outline`(테두리)          | 3.55        | 3.32        | 3.10           | 6.23      | 5.22      | 4.49         |

- 주황 면(`accent`) 위 흰 글자는 3.01:1이라 보통 글자 기준에 못 미친다. 버튼에서만 굵게 쓰고, 그 밖에서는 주황 면 위에 흰 글자를 놓지 않는다.
- 연한 주황 면(`accent-soft`) 위에는 `accent-soft-foreground`(4.83, 다크 5.30)만 놓는다. `muted`는 라이트에서 4.43이라 놓지 않는다.
- 누를 수 없는 버튼은 `track` 면 위에 `foreground`를 70%로 놓는다(5.43, 다크 6.08). 50%는 3.03, `muted`는 4.32라 라이트에서 모자란다.
- `accent`를 글자색으로 쓰지 않는다. 흰 화면에서 3.01:1이다.
- `thread`(1.42, 다크 2.03)와 `separator`는 장식이라 뜻을 혼자 나르지 않는다.

## 모서리

| 단계            | 값(px) | 쓰는 곳                                    |
| --------------- | ------ | ------------------------------------------ |
| `rounded-field` | 14     | 버튼, 입력 칸, 안내 줄, 고르는 칸          |
| `rounded-3xl`   | 20     | 카드, 묶음 목록, 메뉴, 토스트, 선택 카드   |
| `SHEET_RADIUS`  | 34     | 시트. 네이티브 값이라 토큰이 아니라 상수다 |
| `rounded-full`  | 원     | 작은 버튼, 칩, 탭, 아바타                  |

- 새로 쓰는 단계는 이 넷이다. 크기에 맞춘 임의 값은 그 줄에 이유를 적고 둔다: 앱 아이콘 썸네일 `rounded-[10px]`(40의 1/4), 날씨 체크박스 `rounded-[7px]`(22 칸에 기본 체크박스 비율), 날씨 장면의 칸·알약 값.

## 옛 이름

이어 둔 이름이다. 새 코드에는 쓰지 않는다. 화면을 고치는 PR이 자기 폴더의 이름을 새 이름으로 바꾸고, `global.css`의 이어 두는 구역과 이 표는 D16(`76-drop-legacy-ui`)이 통째로 지운다.

| 옛 이름                      | 지금 가리키는 값                        | 새 이름                                                                    |
| ---------------------------- | --------------------------------------- | -------------------------------------------------------------------------- |
| `white`                      | `#ffffff`, 다크 `background`            | 화면은 `background`, 시트는 `overlay`, 색 면 위 글자는 `accent-foreground` |
| `main`                       | `accent`                                | 면·아이콘은 `accent`, 글자는 `accent-soft-foreground`                      |
| `highlight`                  | `accent-soft`                           | `accent-soft`                                                              |
| `gray-1`                     | `surface`                               | `surface`                                                                  |
| `gray-2`                     | `default`                               | `default`. 시트 안 카드의 `dark:bg-gray-2`는 `surface-secondary`           |
| `gray-3`                     | `separator`                             | 선은 `separator`, 면은 `default`                                           |
| `gray-4`                     | `track`                                 | `track`                                                                    |
| `gray-5`                     | `outline`                               | 테두리는 `outline`, 글자는 `muted`                                         |
| `gray-6`, `gray-7`, `gray-8` | `muted`                                 | `muted`                                                                    |
| `gray-9`, `gray-10`          | `foreground`                            | `foreground`                                                               |
| `error`                      | `danger`, 다크 `danger-soft-foreground` | 면은 `danger`, 글자는 `danger-soft-foreground`                             |
| `error-light`                | `#fbe4e2`, 다크 `#4a2320`               | 없다. 오류는 테두리 `danger`와 글자로 알린다                               |
| `border`                     | `separator`                             | `separator`                                                                |
| `success`, `secondary`       | 예전 초록·노랑                          | 없다. 채워진 조건은 `foreground`                                           |
| `warning`                    | 예전 노랑                               | 없다. 주의는 `danger-soft-foreground`                                      |
| `fish`                       | `#23a2ff`                               | 없다                                                                       |
| `rounded-xl`                 | 14px                                    | `rounded-field`                                                            |
| `rounded-2xl`                | 20px                                    | `rounded-3xl`                                                              |
| `rounded-sm`·`md`·`lg`·`4xl` | heroui 기본(4·6·8·32px)                 | 버튼·카드는 위 두 단계, 원에 가까운 것은 `rounded-full`                    |
