# Icon

앱 아이콘은 한 벌이다. 24칸에 1.8px 둥근 선(`currentColor`)을 긋고, 뜻을 가진 그림에는 옅은 주황 면을 하나 깐다. 그림마다 이름은 `XIcon` 하나이고 면은 기본으로 보인다.

```tsx
<ClockIcon width={16} height={16} colorClassName="text-foreground" />
<LockIcon
  width={14}
  height={14}
  colorClassName="text-muted"
  faceColorClassName="text-accent-face-muted"
/>
```

| Props              | 의미                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------- |
| width / height     | 원본 SvgProps 크기                                                                           |
| colorClassName     | 선 색. Uniwind 의미 색상                                                                     |
| faceColorClassName | 옅은 면 색. 기본 `text-accent-face`이고 비우려면 `text-transparent`. 면이 있는 그림만 받는다 |
| 기타               | react-native-svg 원본 SvgProps                                                               |

## 색 고르기

| 자리                                                          | 선                            | 면                       |
| ------------------------------------------------------------- | ----------------------------- | ------------------------ |
| 칩, 버튼, 메뉴, 시트, 안내                                    | `text-foreground`             | 기본                     |
| 보조 글 옆, 잠김·꺼짐                                         | `text-muted`                  | `text-accent-face-muted` |
| 더하기 줄과 카테고리 이름 옆 더하기                           | `text-muted`                  | `text-default`           |
| 지우기·차단·입력 오류                                         | `text-danger-soft-foreground` | `text-danger/20`         |
| 동그란 바탕(`bg-accent-soft`)이 이미 면인 자리                | `text-foreground`             | `text-transparent`       |
| 비었다는 뜻이 중요한 자리(누르기 전 하트, 우선순위 없음 깃발) | 그 자리의 색                  | `text-transparent`       |

`accent`로 채운 버튼 위에서는 선만 흰색(`text-accent-foreground`)으로 준다. 면은 바탕과 같은 색이라 보이지 않는다.

## 만드는 함수

| 함수                | 타입          | 그리는 것                                                                         |
| ------------------- | ------------- | --------------------------------------------------------------------------------- |
| `createDuotoneIcon` | `DuotoneIcon` | 선과 면. 뜻을 가진 그림                                                           |
| `createStyledIcon`  | `StyledIcon`  | SVG 그대로. 화살표·닫기·체크·더보기, 채운 `XFilledIcon`, 생선·발자국, 브랜드 로고 |

- 면이 든 SVG는 뿌리에 `fill="#FF6B43"`를 두고, 면 path에는 `fill`을 적지 않는다. 뿌리 `fill`을 물려받아야 토큰 색으로 바뀐다. 선은 `<g fill="none" stroke="currentColor">` 안에 둔다.
- 면은 닫힌 몸통 하나에 깐다. 플러스만 테두리 선이 없는 동그라미 면이다.
- 채운 그림은 상태가 바뀐 뜻일 때만 둔다(`HeartIcon` → `HeartFilledIcon`).
- 이름이 기능 컴포넌트와 겹치면 그림을 부른다(`ShapesIcon` 카테고리, `MedalIcon` 배지, `CloudSunIcon` 날씨).
- 새 아이콘은 16·20·24와 밝게·어둡게에서 읽히는지 그려 보고 넣는다.

## 네이티브 아이콘 PNG

네이티브 탭과 Android 헤더(`Stack.Toolbar`)는 SVG 컴포넌트를 받지 않아 같은 SVG에서 면을 뺀 PNG를 만들어 넘긴다. 고른 탭만 옅은 면을 남긴다. 플러스는 면을 빼면 작아 보여 `ic_toolbar_plus.svg`를 따로 둔다. 색은 네이티브가 입힌다.

| 자리         | 파일                                                      | 쓰는 법                                                                  |
| ------------ | --------------------------------------------------------- | ------------------------------------------------------------------------ |
| 탭           | `assets/tab-icons/{todo,mypage}{,-selected}.png`, @2x·@3x | `native-tab-icons.ts`, `renderingMode="template"`                        |
| Android 헤더 | `assets/toolbar-icons/{이름}.png`, @2x·@3x·@4x            | 모듈 상수의 삼항에서 Android 값([헤더](../stack-header/stack-header.md)) |

- iOS 헤더는 SF Symbol 이름을 쓴다.
- Android vector drawable(XML)은 쓰지 않는다. 개발 서버와 OTA로 받은 XML은 `@expo/ui`가 선(stroke)을 그리지 못한다.
- 목록은 `scripts/native-icon-images.mjs`다. SVG를 바꾸면 `pnpm generate:native-icons`로 다시 만들고 `pnpm check:native-icons`로 크기와 투명도를 확인한다.
- 할 일 탭은 체크 칸, 마이 탭은 사람이다. 고르면 선이 주황으로 바뀌고 면이 옅게 찬다. Android의 고른 탭 배경은 기기 테마색이라 끈다.
