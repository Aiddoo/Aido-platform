# Icon

앱 아이콘은 한 벌이다. 24칸에 1.8px 둥근 선(`currentColor`)을 긋고, 필요한 그림에만 옅은 주황 면을 하나 깐다. 브랜드 로고(Apple·Google·카카오·네이버), 날씨 그림, 생선·발자국 같은 장식은 이 규칙을 따르지 않는다.

```tsx
<EditIcon width={16} height={16} colorClassName="text-gray-7" />
<ThemeDuoIcon width={18} height={18} colorClassName="text-gray-9" />
```

| Props              | 의미                                                           |
| ------------------ | -------------------------------------------------------------- |
| width / height     | 원본 SvgProps 크기                                             |
| colorClassName     | 선 색. Uniwind 의미 색상                                       |
| faceColorClassName | `XDuoIcon`의 옅은 면 색. 기본 `text-main/32 dark:text-main/55` |
| 기타               | react-native-svg 원본 SvgProps                                 |

## 만드는 함수

| 함수                | 그리는 것            | 쓰는 이름                                 |
| ------------------- | -------------------- | ----------------------------------------- |
| `createStyledIcon`  | SVG 그대로           | 면이 없는 선 아이콘, 채운 `XFilledIcon`   |
| `createLineIcon`    | 면이 든 SVG에서 선만 | 버튼·칩·메뉴처럼 색 하나로 그리는 `XIcon` |
| `createDuotoneIcon` | 선과 면을 두 색으로  | 설정 행·안내의 `XDuoIcon`                 |

- 면이 든 SVG는 뿌리에 `fill="#FF6B43"`를 두고, 면 path에는 `fill`을 적지 않는다. 뿌리 `fill`을 물려받아야 두 함수가 면을 지우거나 토큰 색으로 바꾼다. 선은 `<g fill="none" stroke="currentColor">` 안에 둔다.
- 같은 그림은 파일 하나를 함께 쓴다(`CategoryIcon`·`CategoryDuoIcon`은 `ic_duo_category.svg`).
- 채운 그림은 상태가 바뀐 뜻일 때만 둔다(`HeartIcon` → `HeartFilledIcon`).
- 새 아이콘은 16·20·24와 밝게·어둡게에서 읽히는지 그려 보고 넣는다.

## 네이티브 아이콘 PNG

네이티브 탭과 Android 헤더(`Stack.Toolbar`)는 SVG 컴포넌트를 받지 않아 같은 SVG에서 면을 뺀 PNG를 만들어 넘긴다. 색은 네이티브가 입힌다.

| 자리         | 파일                                                                  | 쓰는 법                                                                  |
| ------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 탭           | `assets/tab-icons/{todo,memo,mypage,search}{,-selected}.png`, @2x·@3x | `native-tab-icons.ts`, `renderingMode="template"`                        |
| Android 헤더 | `assets/toolbar-icons/{이름}.png`, @2x·@3x·@4x                        | 모듈 상수의 삼항에서 Android 값([헤더](../stack-header/stack-header.md)) |

- iOS 헤더는 SF Symbol 이름을 쓴다.
- Android vector drawable(XML)은 쓰지 않는다. 개발 서버와 OTA로 받은 XML은 `@expo/ui`가 선(stroke)을 그리지 못한다.
- 목록은 `scripts/native-icon-images.mjs`다. SVG를 바꾸면 `pnpm generate:native-icons`로 다시 만들고 `pnpm check:native-icons`로 크기와 투명도를 확인한다.
- 할 일·메모·마이 탭은 고양이 귀가 달린 실루엣이다. 할 일은 체크, 메모는 줄과 접힌 모서리, 마이는 고양이 얼굴이고, 선택 상태는 채운 실루엣에서 안쪽 그림을 비운다. 검색 탭은 다른 화면과 같은 돋보기(`ic_search`)이고 선택하면 선이 굵어진다.
