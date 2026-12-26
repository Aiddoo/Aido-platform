# 2.0.0 밖에 내는 글 초안

스토어 심사 메모, 랜딩 패치 노트, 전체 알림을 낼 때 읽는다. 모두 초안이고 아직 보내지 않았다. 보내기 전에 실제로 나간 기능과 맞추고 주인이 확인한다. 스토어 출시 노트와 설명의 원본은 `apps/mobile/store-metadata`다.

## 심사 메모(영어)

```text
What changed in 2.0.0

1. Microphone: On the To-dos tab, tap the cat and speak to add to-dos. Speech is turned into text, and audio files are not sent to our servers. The microphone turns off when you stop speaking or leave the screen.
2. Memos: The Memos tab has been removed. Existing memos are not deleted. Accounts that have memos can export them as text from Me > Export memos.
3. AI report: Free accounts can view their first weekly report at no charge. Later reports are part of Aido Premium.
4. Widgets: The Today widget has a new look, and there is a new Calendar widget.

The demo account has to-dos, completed days, one recording, and one memo.
```

## 랜딩 패치 노트(언어마다 500자 안)

```text
끝낸 일이 실타래로 감겨요
- 하루에 끝낸 일이 카테고리 색 실로 달력에 감겨요. 한 해를 한 화면에서 볼 수도 있어요.
- 할 일 화면의 고양이를 누르고 말하면 할 일이 만들어져요.
- 어제 못 끝낸 할 일을 한 번에 오늘로 옮길 수 있어요.
- 꾸준히 기록하면 고양이 배지 아홉 개를 모을 수 있어요.
- 홈 화면에 달력 위젯을 둘 수 있어요.
- 녹음은 화면을 닫아도 정리되고, 끝나면 알려 드려요.
- 메모 탭은 없어졌어요. 쓰던 메모는 그대로 있고, 마이에서 글로 내보낼 수 있어요.
```

```text
Your finished to-dos wind into yarn
- What you finish winds onto your calendar in each category's color, and you can see the whole year on one screen.
- Tap the cat in To-dos and talk to add to-dos.
- Move yesterday's unfinished to-dos to today in one tap.
- Keep going to collect nine cat badges.
- Add the calendar widget to your home screen.
- Recordings are summarized even if you leave. We'll notify you.
- The Memos tab is gone. Your memos are safe. Export them as text from Me.
```

## 전체 알림

두 스토어에 모두 공개된 뒤 언어별로 보낸다. 누르면 할 일 화면이 열린다.

| 언어   | 제목                               | 본문                                                           |
| ------ | ---------------------------------- | -------------------------------------------------------------- |
| 한국어 | 끝낸 일이 달력에 실타래로 감겨요   | 아이두를 업데이트하고 오늘 끝낸 일의 색을 확인해보세요.        |
| 영어   | Finished to-dos now wind into yarn | Update Aido and see what color your day turns on the calendar. |
