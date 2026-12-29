/**
 * @jest-environment <rootDir>/jest.time-zone-environment.cjs
 * @time-zone Asia/Seoul
 */
import { i18n } from '@src/shared/i18n';
import { act, waitFor } from '@testing-library/react-native';

import { AIDO_WIDGETS } from '../components/widgets';
import {
  ALL_DONE_TODAY_WITHOUT_TOMORROW,
  setupWidgetPayloadClock,
  syncWidget,
} from './widget-payload.test-utils';

// 위젯이 마지막으로 받은 값이다. 앱이 켜져 있지 않아도 이 값만으로 자정을 넘긴다
function getWrittenEntries<Props>(widget: {
  updateTimeline: (entries: { date: Date; props: Props }[]) => void;
}) {
  const [entries = []] = jest.mocked(widget.updateTimeline).mock.lastCall ?? [];
  return entries.map(({ date, props }) => ({ date: date.toISOString(), props }));
}

const NOW = '2026-07-12T09:00:00.000Z';
const NEXT_MIDNIGHT = '2026-07-12T15:00:00.000Z';
const SECOND_MIDNIGHT = '2026-07-13T15:00:00.000Z';

const LINKS = {
  openAppUrl: 'aido://feed?date=today',
  addTodo: { url: 'aido://feed?date=today&action=add-todo', label: '할 일 만들기' },
};

const NO_TODOS = {
  kind: 'today',
  ...LINKS,
  remaining: { lead: '', count: '0', tail: '개 남았어요', label: '0개 남았어요', short: '남음' },
  completedCount: 0,
  totalCount: 0,
  todos: [],
};

describe('위젯에 넘기는 값', () => {
  setupWidgetPayloadClock();

  afterEach(async () => {
    await act(() => i18n.changeLanguage('ko'));
  });

  it('오늘 위젯은 지금·다음 자정·그다음 자정 세 칸을 받는다', async () => {
    // When
    await syncWidget('authenticated');

    // Then
    expect(getWrittenEntries(AIDO_WIDGETS.today)).toEqual([
      {
        date: NOW,
        props: {
          ...NO_TODOS,
          remaining: { ...NO_TODOS.remaining, count: '2', label: '2개 남았어요' },
          completedCount: 2,
          totalCount: 4,
          todos: [
            {
              title: '분기 보고서 초안을 정리하고 팀 공유 문서에 올린 뒤 피드백 받기',
              completed: false,
              color: '#ffb3b3',
              checkColor: '#4d3636',
              timeLabel: '15:00',
              destination: 'aido://todo/12',
            },
            {
              title: '장보기',
              completed: false,
              color: '#FF6B43',
              checkColor: '#ffffff',
              destination: 'aido://todo/13',
            },
            {
              title: '운동하기',
              completed: true,
              color: '#B3E5C1',
              checkColor: '#36453a',
              destination: 'aido://todo/11',
            },
            {
              title: '물 마시기',
              completed: true,
              color: '#FF6B43',
              checkColor: '#ffffff',
              destination: 'aido://todo/14',
            },
          ],
        },
      },
      {
        date: NEXT_MIDNIGHT,
        props: {
          ...NO_TODOS,
          notice: { kind: 'empty', title: '비어 있어요', cta: '할 일 만들기', short: '만들기' },
        },
      },
      {
        date: SECOND_MIDNIGHT,
        props: {
          ...NO_TODOS,
          notice: { kind: 'stale', title: '새 하루예요', cta: '오늘 할 일 보기', short: '열기' },
        },
      },
    ]);
  });

  it('영어로 모두 끝낸 오늘은 내일을 받지 못하면 다음 자정부터 새 날 안내다', async () => {
    // Given
    await act(() => i18n.changeLanguage('en'));

    // When
    await syncWidget('authenticated', ALL_DONE_TODAY_WITHOUT_TOMORROW);

    // Then
    expect(
      getWrittenEntries(AIDO_WIDGETS.today).map(({ date, props }) => [date, props.notice]),
    ).toEqual([
      [NOW, { kind: 'allDone', title: 'All done', cta: 'See you tomorrow', short: 'Done' }],
      [NEXT_MIDNIGHT, { kind: 'stale', title: "It's a new day", cta: 'See today', short: 'Open' }],
    ]);
  });

  it.each([
    {
      isComplete: true,
      completedTodos: 1,
      notice: 'allDone',
      summary: '오늘 다 했어요',
      tone: 'complete',
      days: '2',
    },
    {
      isComplete: false,
      completedTodos: 2,
      notice: undefined,
      summary: '0개 남았어요',
      tone: 'remaining',
      days: '1',
    },
  ])(
    '요약의 달성 여부가 $isComplete이면 개수와 달라도 오늘 안내와 달력의 문구·칸·날 수가 일치한다',
    async ({ isComplete, completedTodos, notice, summary, tone, days }) => {
      // Given
      const summaries = {
        ...ALL_DONE_TODAY_WITHOUT_TOMORROW,
        '2026-07-12': {
          ...ALL_DONE_TODAY_WITHOUT_TOMORROW['2026-07-12'],
          isComplete,
          completedTodos,
        },
      };

      // When
      await syncWidget('authenticated', summaries);

      // Then
      const [today] = getWrittenEntries(AIDO_WIDGETS.today);
      const [calendar] = getWrittenEntries(AIDO_WIDGETS.calendar);
      expect(today?.props.completedCount).toBe(completedTodos);
      expect(today?.props.notice?.kind).toBe(notice);
      expect(calendar?.props.summary).toBe(summary);
      expect(calendar?.props.thisWeek.find((day) => day.isToday)?.tone).toBe(tone);
      expect(calendar?.props.completeDays?.count).toBe(days);
    },
  );

  it('로그아웃은 세 위젯 모두 로그인 안내 한 칸만 받는다', async () => {
    // When
    await syncWidget('unauthenticated');

    // Then
    const notice = { kind: 'loggedOut', title: '반가워요', cta: '로그인하기', short: '로그인' };
    expect(getWrittenEntries(AIDO_WIDGETS.today)).toEqual([
      { date: NOW, props: { ...NO_TODOS, notice } },
    ]);
    expect(getWrittenEntries(AIDO_WIDGETS.calendar).map(({ props }) => props.notice)).toEqual([
      notice,
    ]);
    expect(getWrittenEntries(AIDO_WIDGETS.year).map(({ props }) => props.notice)).toEqual([notice]);
  });

  it('달력 위젯도 같은 때에 넘기고 지난 값에서는 다 한 날 수와 오늘 표시를 뺀다', async () => {
    // When
    await syncWidget('authenticated');

    // Then
    const calendars = getWrittenEntries(AIDO_WIDGETS.calendar);
    expect(calendars.map(({ date, props }) => [date, props.summary])).toEqual([
      [NOW, '2개 남았어요'],
      [NEXT_MIDNIGHT, '오늘은 비었어요'],
      [SECOND_MIDNIGHT, '새 하루예요'],
    ]);
    expect(calendars.map(({ props }) => props.completeDays?.label)).toEqual([
      '이번 달에 다 한 날 1일',
      '이번 달에 다 한 날 1일',
      undefined,
    ]);
    expect(
      calendars.map(({ props }) => props.weeks.flat().find((day) => day.isToday)?.dayLabel),
    ).toEqual(['12', '13', undefined]);
  });

  it('올해 위젯은 다 한 날을 세고 달마다 색이 다른 점 그림을 받는다', async () => {
    // When
    await syncWidget('authenticated');
    // 한 해 기록은 요약을 받은 다음에 받는다
    await waitFor(() => expect(AIDO_WIDGETS.year.updateTimeline).toHaveBeenCalled());

    // Then
    const [today, tomorrow, stale] = getWrittenEntries(AIDO_WIDGETS.year).map(({ props }) => props);
    expect([today?.countLabel, tomorrow?.countLabel]).toEqual(['1일', '1일']);
    // 7월은 지난날 열, 앞날 열아홉, 다 한 날 하나, 오늘이다
    expect(today?.months[6]).toEqual({
      label: '7월',
      isCurrent: true,
      dots: [
        { tone: 'past', uri: 'file://widgets/dot-10.png' },
        { tone: 'upcoming', uri: 'file://widgets/dot-19.png' },
        { tone: 'complete', uri: 'file://widgets/dot-1.png' },
        { tone: 'today', uri: 'file://widgets/ring-1.png' },
      ],
    });
    expect(stale?.notice?.kind).toBe('stale');
  });
});
