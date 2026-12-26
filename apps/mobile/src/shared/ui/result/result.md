# Result

비었거나, 못 찾았거나, 못 불러온 화면의 한 가지 틀이다. 그림 하나, 제목, 설명 한 줄, 다음에 할 일 하나를 같은 자리에 그린다.

## 사용법

```tsx
import { FriendIllustration, Result, SearchIllustration } from '@src/shared/ui';

// 비어 있다. 탭이 있는 화면은 탭 높이를 알려 준다
<Result
  icon={<FriendIllustration />}
  title={t('list.emptyReceived')}
  offsetTop={PILL_TABS_HEIGHT}
/>

// 못 찾았다
<Result
  icon={<SearchIllustration />}
  title={t('notFound.title')}
  description={t('notFound.description')}
  button={<Result.Button onPress={goBack}>{t('actions.goBack')}</Result.Button>}
/>

// 카드·시트 안, 키보드가 올라온 검색
<Result
  icon={<SearchIllustration size="block" />}
  placement="inline"
  title={t('empty.title', { term })}
/>
```

조회 실패는 직접 그리지 않고 [`QueryErrorFallback`](../query-error-boundary/query-error-boundary.md)을 쓴다. 다시 시도와 문의가 함께 있다.

## Props

바깥 `VStack`의 props를 그대로 받는다(`children` 제외).

| Prop          | 타입                   | 기본값     | 설명                                                                                      |
| ------------- | ---------------------- | ---------- | ----------------------------------------------------------------------------------------- |
| `icon`        | `ReactNode`            | -          | [`Illustration`](../illustration/illustration.md) 하나(필수). `inline`이면 `size="block"` |
| `title`       | `string`               | -          | 제목 한 줄(필수)                                                                          |
| `description` | `string`               | -          | 무엇이 여기에 보이는지, 무엇을 하면 되는지 한 줄                                          |
| `button`      | `ReactNode`            | -          | 다음에 할 일 하나. `Result.Button`, 둘이면 `TextButton`을 더함                            |
| `placement`   | `'screen' \| 'inline'` | `'screen'` | 화면 하나를 채우면 `screen`, 카드·시트·키보드 위면 `inline`                               |
| `offsetTop`   | `number`               | `0`        | `screen`에서 헤더와 이 안내 사이에 있는 탭·검색칸의 높이                                  |

## 자리

- `screen`은 부모의 남은 높이가 아니라 창 높이와 헤더 높이로 위쪽 여백을 정한다(`getResultOffset`). 그래서 빈 화면과 실패 화면을 오가도, 탭이 있어도 그림이 같은 높이에 있다.
- 부모에서 가운데로 맞추지 않는다. 안쪽 여백도 이 부품이 갖는다.
- 버튼은 `Result.Button`이다. 연한 주황 면(`secondary`, 다시 시도는 회색 `tertiary`)에 높이 44, 글자만큼 넓고 128보다 좁아지지 않으며 가운데에 놓인다. 그림과 제목보다 무거운 `Button` 기본 크기(54)를 쓰지 않는다.
- 버튼이 둘이면 `<VStack align="center" gap={12}>`로 쌓는다. 같은 무게의 선택 둘이면 `ButtonGroup className="w-full"`이다.
- 제목 `b3`·설명 `b4`는 어디서나 같다. 그림만 `screen`은 72, `inline`은 56이다.

## 글

- 제목은 무엇이 없는지 또는 무엇을 하면 되는지 한 줄로 적는다.

## 접근성

- 그림은 장식이라 읽지 않는다. 제목은 heading이고, 화면이 이 안내로 바뀌면 Android에서 제목을 알린다.
