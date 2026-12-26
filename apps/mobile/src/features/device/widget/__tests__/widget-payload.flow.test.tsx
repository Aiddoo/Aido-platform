/**
 * @jest-environment <rootDir>/jest.time-zone-environment.cjs
 * @time-zone Asia/Seoul
 */
import { i18n } from '@src/shared/i18n';
import { act } from '@testing-library/react-native';

import { AIDO_CALENDAR_WIDGETS, AIDO_WIDGETS } from '../components/widgets';
import {
  ALL_DONE_TODAY_WITHOUT_TOMORROW,
  setupWidgetPayloadClock,
  syncWidget,
} from './widget-payload.test-utils';

// 홈 화면 위젯이 받는 값은 출시 앱과 위젯 사이의 계약이다. 기대값을 고치면 이미 놓인 위젯의 모양이 바뀐다
function writtenTimelines() {
  return AIDO_WIDGETS.flatMap(({ widget }) => jest.mocked(widget.updateTimeline).mock.calls);
}

function writtenCalendars() {
  return AIDO_CALENDAR_WIDGETS.flatMap(({ widget }) =>
    jest.mocked(widget.updateTimeline).mock.calls.flatMap(([entries]) => entries),
  );
}

const URLS = {
  openAppUrl: 'aido://feed?date=today',
  addTodoUrl: 'aido://feed?date=today&action=add-todo',
};

const KO_LABELS = {
  addTodoLabel: '할 일 만들기',
  progressTitle: '오늘의 할 일',
  allDoneLabel: '다 했어요',
  allDoneCta: '내일 또 만나요',
};

const KO_TOMORROW_PROPS = {
  totalTodos: 0,
  completedTodos: 0,
  isComplete: false,
  remaining: { lead: '', count: '0', tail: '개 남았어요', label: '0개 남았어요' },
  topTodos: [],
  ...URLS,
  ...KO_LABELS,
};

const EN_ALL_DONE_PROPS = {
  totalTodos: 2,
  completedTodos: 2,
  isComplete: true,
  remaining: { lead: '', count: '0', tail: 'left', label: '0 left' },
  topTodos: [
    {
      id: 21,
      title: 'Morning run',
      completed: true,
      color: '#B3E5C1',
      checkColor: '#1F1F1F',
      destination: 'aido://todo/21',
    },
    {
      id: 22,
      title: 'Read',
      completed: true,
      color: '#FFB3B3',
      checkColor: '#1F1F1F',
      destination: 'aido://todo/22',
    },
  ],
  ...URLS,
  addTodoLabel: 'Add to-do',
  progressTitle: "Today's to-dos",
  allDoneLabel: 'All done',
  allDoneCta: 'See you tomorrow',
};

describe('iOS 위젯 timeline에 넘기는 props', () => {
  setupWidgetPayloadClock();

  afterEach(async () => {
    await act(() => i18n.changeLanguage('ko'));
  });

  it('완료가 섞인 오늘과 할 일 없는 내일은 지금·다음 자정·그다음 자정 세 칸으로 넘긴다', async () => {
    // When
    await syncWidget('authenticated');

    // Then
    expect(writtenTimelines()).toEqual([
      [
        [
          {
            date: new Date('2026-07-12T09:00:00.000Z'),
            props: {
              state: 'data',
              totalTodos: 4,
              completedTodos: 2,
              isComplete: false,
              remaining: { lead: '', count: '2', tail: '개 남았어요', label: '2개 남았어요' },
              topTodos: [
                {
                  id: 12,
                  title: '분기 보고서 초안을 정리하고 팀 공유 문서에 올린 뒤 피드백 받기',
                  completed: false,
                  color: '#ffb3b3',
                  checkColor: '#1F1F1F',
                  timeLabel: '15:00',
                  destination: 'aido://todo/12',
                },
                {
                  id: 13,
                  title: '장보기',
                  completed: false,
                  color: '#FF6B43',
                  checkColor: '#FFFFFF',
                  destination: 'aido://todo/13',
                },
                {
                  id: 11,
                  title: '운동하기',
                  completed: true,
                  color: '#B3E5C1',
                  checkColor: '#1F1F1F',
                  destination: 'aido://todo/11',
                },
                {
                  id: 14,
                  title: '물 마시기',
                  completed: true,
                  color: '#FF6B43',
                  checkColor: '#FFFFFF',
                  destination: 'aido://todo/14',
                },
              ],
              ...URLS,
              ...KO_LABELS,
              stateTitle: '비어 있어요',
              stateCta: '할 일 만들기',
            },
          },
          {
            date: new Date('2026-07-12T15:00:00.000Z'),
            props: {
              state: 'empty',
              ...KO_TOMORROW_PROPS,
              stateTitle: '비어 있어요',
              stateCta: '할 일 만들기',
            },
          },
          {
            date: new Date('2026-07-13T15:00:00.000Z'),
            props: {
              state: 'stale',
              ...KO_TOMORROW_PROPS,
              stateTitle: '새 하루예요',
              stateCta: '앱 열기',
            },
          },
        ],
      ],
    ]);
  });

  it('영어로 모두 끝낸 오늘은 내일을 받지 못하면 다음 자정부터 새 날 안내다', async () => {
    // Given
    await act(() => i18n.changeLanguage('en'));

    // When
    await syncWidget('authenticated', ALL_DONE_TODAY_WITHOUT_TOMORROW);

    // Then
    expect(writtenTimelines()).toEqual([
      [
        [
          {
            date: new Date('2026-07-12T09:00:00.000Z'),
            props: {
              state: 'data',
              ...EN_ALL_DONE_PROPS,
              stateTitle: 'Nothing yet',
              stateCta: 'Add a to-do',
            },
          },
          {
            date: new Date('2026-07-12T15:00:00.000Z'),
            props: {
              state: 'stale',
              ...EN_ALL_DONE_PROPS,
              stateTitle: 'It’s a new day',
              stateCta: 'Open Aido',
            },
          },
        ],
      ],
    ]);
  });

  it('로그아웃은 할 일 없이 로그인 안내 한 칸만 넘긴다', async () => {
    // When
    await syncWidget('unauthenticated');

    // Then
    expect(writtenTimelines()).toEqual([
      [
        [
          {
            date: new Date('2026-07-12T09:00:00.000Z'),
            props: {
              state: 'loggedOut',
              ...KO_TOMORROW_PROPS,
              stateTitle: '반가워요',
              stateCta: '로그인하기',
            },
          },
        ],
      ],
    ]);
  });

  it('달력 위젯도 같은 때에 넘기고 지난 값에서는 다 한 날 수와 오늘 표시를 뺀다', async () => {
    // When
    await syncWidget('authenticated');

    // Then
    const calendars = writtenCalendars();
    expect(calendars.map(({ date, props }) => [date.toISOString(), props.state])).toEqual([
      ['2026-07-12T09:00:00.000Z', 'data'],
      ['2026-07-12T15:00:00.000Z', 'empty'],
      ['2026-07-13T15:00:00.000Z', 'stale'],
    ]);
    expect(calendars.map(({ props }) => props.summary)).toEqual([
      '2개 남았어요',
      '오늘은 비었어요',
      '새 하루예요',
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
});
