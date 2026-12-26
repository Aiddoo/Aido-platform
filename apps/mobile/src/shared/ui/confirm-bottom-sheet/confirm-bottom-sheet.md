# ConfirmBottomSheet

중요한 동작 전에 확인을 받는 시트. 띄우기는 `useConfirmBottomSheet().openAsync` 하나이고, 확인 뒤 일이 끝날 때까지의 진행 상태와 실패 처리를 시트가 스스로 갖는다.

## 사용법

```tsx
const confirmBottomSheet = useConfirmBottomSheet();

const handleWithdrawPress = async () => {
  await confirmBottomSheet.openAsync({
    title: t('withdraw.confirmTitle'),
    description: t('withdraw.confirmDescription', {
      date: formatLastRestorableDate(getNowInstant()),
    }),
    cancelLabel: t('common:actions.cancel'),
    confirmLabel: t('withdraw.confirmAction'),
    confirmVariant: 'danger',
    onConfirm: () => deleteAccount.mutateAsync({}),
  });
};
```

`onConfirm`이 없으면 누르는 즉시 닫고 `true`다. 확인만 받고 일은 호출부가 한다(로그아웃은 오프라인에도 멈추지 않고 끝나 남길 실패가 없다).

## 옵션

| 옵션                | 타입                    | 설명                                                      |
| ------------------- | ----------------------- | --------------------------------------------------------- |
| `title`             | `string`                | 제목. 화면 읽기가 시트 이름으로 읽는다                    |
| `description`       | `string`                | 설명. 단어 단위로 줄을 바꾼다                             |
| `confirmLabel`      | `string`                | 확인 버튼 글자                                            |
| `confirmVariant`    | `'primary' \| 'danger'` | 되돌릴 수 없는 일은 `danger`(기본 `primary`)              |
| `cancelLabel`       | `string`                | 없으면 확인 버튼 하나를 폭 가득 둔다                      |
| `confirmTestID`     | `string`                | Maestro가 확인 버튼을 찾는 testID                         |
| `isConfirmDisabled` | `boolean`               | 안내만 하고 확인을 막는다(마지막 카테고리)                |
| `onConfirm`         | `() => unknown`         | 확인 뒤 기다릴 일. 보통 `mutation.mutateAsync`            |
| `onCloseStart`      | `() => void`            | 내려가기 시작할 때. 아래 입력에 다시 포커스할 때만 넘긴다 |

`Promise<boolean>`을 돌려준다. 확인하고 일이 끝나면 `true`, 취소·바깥 누름·끌어내림·뒤로 가기·답 없이 사라짐은 `false`다.

## 동작

- `onConfirm`이 도는 동안 시트는 열려 있고 확인 버튼이 진행 중, 취소·바깥 누름·끌어내림·뒤로 가기는 막힌다.
- `onConfirm`이 던지면 시트를 남기고 버튼을 되살려 다시 누르거나 취소할 수 있다. 실패 토스트는 mutation의 `meta.errorFeedback`이 한 번 띄운다.
- 답은 시트가 내려가기 시작할 때 온다. 내려가는 동안에도 버튼이 남아 있지만, 취소한 뒤에는 확인이 실행되지 않는다.
- 열리면 아래 입력의 키보드를 내리고, 내려갈 때도 거둔다. 닫은 뒤 다시 쓰게 할 입력은 답을 받은 뒤가 아니라 `onCloseStart`에서 포커스한다(여러 줄 붙여넣기).
- 서버에 보내는 확인은 모두 `onConfirm`을 쓴다. 쓰지 않는 곳은 확인 뒤 일이 기기 안에서 끝나거나 다른 화면·OS로 넘어가 남길 실패가 없는 곳뿐이다: 로그아웃(오프라인에도 끝난다), 녹음·초안 지우기, 작성·녹음 버리기, 설정 앱 열기, 앱 아이콘 바꾸기, 기기 음성 모델 받기, 결제 문의 열기, 최신 버전 안내.
- 낙관적 갱신으로 행이 바로 빠지는 mutation(친구 끊기·댓글 삭제)은 행보다 오래 사는 목록·세션이 띄운다(`useOverlay`는 부른 컴포넌트와 함께 내려가 행이 띄우면 행이 빠질 때 사라진다). 그래서 진행 중으로 남고, 실패하면 행이 제자리로 돌아오며 시트가 남는다.
- 다시 눌러도 같은 실패는 `onConfirm` 안에서 삼켜 닫는다. 비밀번호가 틀린 탈퇴는 닫고 그 칸에 오류를 보이고, 이미 지워진 댓글은 지운 것과 같아 닫는다.
- 열 때의 내용이 굳으므로 진행 상태는 시트 안의 컴포넌트가 갖는다([overlay](../overlay/overlay.md)).
- `Button`·`BottomSheet`의 나머지 props를 열지 않는다. 버튼 잠금과 닫기 막기를 진행 상태가 함께 정한다.
- 버튼 배치는 시트가 정한다: 취소 + 확인은 나란히 같은 폭, 가장 큰 글자에서는 확인 위·취소 아래로 쌓는다. 버튼은 시트 아래에 고정돼 설명이 길어도 보인다.

## route가 그리는 확인

route 자체가 확인인 화면(차단 `/users/[userId]/block`, 남길 할 일이 없는 카테고리 지우기)은 `ConfirmBottomSheet`를 직접 그린다. `openAsync`와 같은 옵션에 `isOpen`·`onOpenChange`·`onFinish(isConfirmed)`를 더한 것이고, 진행 상태와 실패 시 남기는 동작도 같다. 열림은 route(`useSheetRoute`)가 갖고, 답하면 시트가 내려간 뒤 route를 떠난다. route가 그리므로 설명·확인 막기 같은 내용은 조회 값을 따라 바뀐다.

```tsx
const sheet = useSheetRoute('/feed');

<ConfirmBottomSheet
  isOpen={sheet.isOpen}
  onOpenChange={sheet.onOpenChange}
  title={t('block.confirmTitle', { name })}
  cancelLabel={t('common:actions.cancel')}
  confirmLabel={t('block.confirm')}
  confirmVariant="danger"
  onConfirm={() => blockUser.mutateAsync({ userId, displayName: name })}
  onFinish={() => sheet.close()}
/>;
```

진행 가드(지우는 중 닫기 막기, 버튼 잠금)를 호출부가 다시 만들지 않는다. 기다리는 사이 알림 링크로 다른 화면이 위에 쌓였으면 `useSheetRoute`가 그 화면을 건드리지 않고, 돌아왔을 때 떠난다.
