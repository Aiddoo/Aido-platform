# 2.0.0 밖에 내는 글 초안

스토어 심사 메모, 랜딩 패치 노트, 전체 알림을 낼 때 읽는다. 모두 초안이고 아직 보내지 않았다. 보내기 전에 실제로 나간 기능과 맞추고 주인이 확인한다. 스토어 출시 노트와 설명의 원본은 `apps/mobile/store-metadata`다.

## 심사 메모(영어)

```text
What changed in 2.0.0

1. Microphone: On the To-dos tab, tap the cat and speak to add to-dos. Speech is turned into text, and audio files are not sent to our servers. The microphone turns off when you stop speaking or leave the screen.
2. Memos: The Memos tab has been removed. Existing memos are not deleted. Accounts that have memos can export them as text from Me > Export memos.
3. AI report: Free accounts can view their first weekly report at no charge. Later reports are part of Aido Premium.
4. Widgets: There are three widgets: Today, Calendar, and This year. On iOS, Today and Calendar can also be added to the Lock Screen. On Android the widgets were rebuilt, so widgets placed with an earlier version are removed and need to be added again.

The demo account has to-dos, completed days, one recording, and one memo.
```

## 랜딩 패치 노트(언어마다 500자 안)

```text
새 디자인과 한 해 달력, 위젯을 만나보세요
- 모든 화면을 새 디자인으로 바꿨어요.
- 끝낸 일이 카테고리 색 실타래로 달력에 감기고, 한 해를 한 화면에서 볼 수 있어요.
- 오늘 할 일·달력·올해 위젯이 있어요. iOS는 오늘 할 일과 달력을 잠금 화면에도 둘 수 있어요.
- 안드로이드에서 쓰던 위젯은 사라지니 홈 화면에 다시 추가해주세요.
- 할 일 화면의 고양이를 누르고 말하면 날짜와 카테고리까지 적혀요.
- 어제 못 끝낸 할 일을 한 번에 오늘로 옮길 수 있어요.
- 꾸준히 기록하면 고양이 배지 아홉 개를 모을 수 있어요.
- 녹음은 화면을 닫아도 정리되고, 끝나면 알려 드려요.
- 메모 탭은 없어졌어요. 쓰던 메모는 그대로 있고, 마이에서 글로 내보낼 수 있어요.
```

```text
A new design, a year view and new widgets
- Every screen has a new design.
- Finished to-dos wind into yarn. See your whole year at once.
- Add Today, Calendar and This year widgets. On iOS, Today and Calendar on the Lock Screen too.
- On Android, old widgets are removed. Please add them again.
- Tap the cat and talk. Date and category fill in.
- Move yesterday's to-dos to today.
- Collect nine cat badges.
- Recordings are summarized even if you leave.
- The Memos tab is gone. Your memos are safe. Export them from Me.
```

## 전체 알림

두 스토어에 모두 공개된 뒤 언어별로 보낸다. 누르면 할 일 화면이 열린다.

| 언어   | 제목                  | 본문                                                           |
| ------ | --------------------- | -------------------------------------------------------------- |
| 한국어 | 아이두가 새로워졌어요 | 업데이트하고 새 디자인과 한 해 달력, 새 위젯을 만나보세요.     |
| 영어   | Aido has a new look   | Update to see the new design, your whole year and new widgets. |
