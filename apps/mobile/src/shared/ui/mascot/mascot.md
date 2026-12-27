# Mascot

아이두 고양이 그림이다. 이미지 파일과 가로세로 비율을 여기서 맡아 호출부가 이미지를 직접 import하지 않는다.

## 사용법

```tsx
<Mascot pose="seated" className="h-28" />
<Mascot pose="holding" coat={profileIconKey} className="h-24" />
```

## Props

| prop        | 타입                                      | 설명                                                |
| ----------- | ----------------------------------------- | --------------------------------------------------- |
| `pose`      | `'seated' \| 'disconnected' \| 'holding'` | 앉은 고양이, 실이 끊긴 고양이, 실타래를 안은 고양이 |
| `coat`      | `MascotCoat`                              | 프로필 고양이 key. `holding`에만 있고 그때는 필수   |
| `className` | `string`                                  | 높이를 준다(`h-28`). 폭은 그림 비율로 정해진다      |

`Image`에서 `source`·`contentFit`을 뺀 나머지는 `...props`다.

## 자세 고르기

- 비어 있으면 `seated`, 못 찾았거나 못 불러왔으면 `disconnected`다. 화면에서는 `Result`가 고른다.
- 시트가 물어볼 때는 `holding`이다. 고른 고양이는 `BottomSheet.Decoration`이 넣는다.

## 동작

- 고양이는 장식이라 화면 읽기에서 빠진다. 뜻은 옆의 글이 전한다.
- 그림은 잘리지 않게 통째로 둔다. 돌리거나 칸 밖으로 내보내 일부만 보이게 하지 않는다.
- 파일은 `assets/images/mascot/mascot-{pose}[-{coat}].webp`다. 새 자세는 원본 렌더를 그대로 쓴다.
- `mascot-seated-{body,tail,arm}.webp`는 같은 앉은 고양이를 실타래 없이 겹으로 나눈 원본이다. 스플래시의 흰 실타래를 몸과 팔 사이에 끼우는 로그인 첫 화면(`login-hero.tsx`)만 쓴다. 다른 화면은 `Mascot`을 쓴다.
