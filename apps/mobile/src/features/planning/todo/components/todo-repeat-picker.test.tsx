import type { DateKey } from '@src/shared/date/date-key';
import { givenAndroidBack } from '@src/testing/android-back';
import {
  createErrorReporterStub,
  createHapticsGatewayStub,
  createAnalyticsStub,
  createTestDi,
} from '@src/testing/core';
import '@src/shared/i18n/init';
import { createDateKey } from '@src/testing/date-key';
import { renderScreen } from '@src/testing/render';
import { setupFakeTimersPerTest } from '@src/testing/timers';
import { fireEvent, screen, userEvent } from '@testing-library/react-native';

import { type TodoRepeat, TodoRepeatPolicy } from '../domains/todo-repeat.model';
import { TodoRepeatPicker } from './todo-repeat-picker';

const START_DATE = createDateKey('2026-11-05');

const WEEKLY_THURSDAY_FOREVER: TodoRepeat = {
  frequency: 'WEEKLY',
  interval: 1,
  weekdays: ['THU'],
  end: { type: 'NEVER' },
};

const WEEKENDS_FOREVER: TodoRepeat = {
  frequency: 'WEEKLY',
  interval: 1,
  weekdays: ['SAT', 'SUN'],
  end: { type: 'NEVER' },
};

async function renderSheet({
  repeat = null,
  startDate = START_DATE,
  occurrenceDate = null,
}: { repeat?: TodoRepeat | null; startDate?: DateKey; occurrenceDate?: DateKey | null } = {}) {
  const onChange = jest.fn();
  const onCancel = jest.fn();
  const haptics = createHapticsGatewayStub();

  await renderScreen(
    <TodoRepeatPicker
      value={{ startDate, repeat, occurrenceDate }}
      onChange={onChange}
      onCancel={onCancel}
    />,
    {
      withLocalDate: true,
      di: createTestDi({
        ports: {
          analytics: createAnalyticsStub(),
          errorReporter: createErrorReporterStub(),
          haptics,
        },
      }),
    },
  );

  return { onChange, onCancel, haptics };
}

const choice = (name: string) => screen.getByRole('radio', { name });
const weekday = (name: string) => screen.getByRole('checkbox', { name });
const confirmButton = () => screen.getByRole('button', { name: '확인' });
const pressElement = (element: Parameters<typeof userEvent.press>[0]) => userEvent.press(element);
const press = (text: string) => userEvent.press(screen.getByText(text));
const confirm = () => pressElement(confirmButton());
const openCustom = () => press('직접 고르기');
const openEnd = () => press('언제까지');

describe('TodoRepeatPicker', () => {
  setupFakeTimersPerTest({ now: new Date(2026, 10, 5, 9), advanceTimers: true });

  it('값이 없으면 반복 안 함이 골라져 있고, 직접 고르면 시작일의 요일로 계속 반복한다', async () => {
    // Given
    const { onChange } = await renderSheet();
    expect(choice('반복 안 함')).toBeChecked();

    // When
    await openCustom();
    await confirm();

    // Then
    expect(screen.getByText('매주 목에 반복해요')).toBeOnTheScreen();
    expect(weekday('목요일')).toBeChecked();
    expect(onChange).toHaveBeenCalledWith({
      startDate: START_DATE,
      repeat: WEEKLY_THURSDAY_FOREVER,
    });
  });

  it('목록에서 한 줄을 누르면 확인 없이 바로 정해지고 짧게 진동한다', async () => {
    // Given
    const { onChange, haptics } = await renderSheet();

    // When
    await press('매주 목요일');

    // Then
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({
      startDate: START_DATE,
      repeat: WEEKLY_THURSDAY_FOREVER,
    });
    expect(haptics.selection).toHaveBeenCalledTimes(1);
  });

  it('매월을 켜면 요일 선택이 꺼지고 시작일의 날짜로 매월 반복한다', async () => {
    // Given
    const { onChange } = await renderSheet();

    // When
    await openCustom();
    await press('매월');
    await confirm();

    // Then
    expect(screen.getByText('매월 5일에 반복해요')).toBeOnTheScreen();
    expect(screen.queryByRole('checkbox', { name: '목요일' })).toBeNull();
    expect(onChange).toHaveBeenCalledWith({
      startDate: START_DATE,
      repeat: { frequency: 'MONTHLY', monthDay: 5, end: { type: 'NEVER' } },
    });
  });

  it('매월을 거쳐 격주로 바꿔도 앞서 고른 요일을 기억하고 월요일부터 정렬해 보낸다', async () => {
    // Given
    const { onChange } = await renderSheet();
    await openCustom();
    await pressElement(weekday('월요일'));
    await press('매월');

    // When
    await press('2주마다');
    await confirm();

    // Then
    expect(weekday('월요일')).toBeChecked();
    expect(weekday('목요일')).toBeChecked();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({
      startDate: START_DATE,
      repeat: {
        frequency: 'WEEKLY',
        interval: 2,
        weekdays: ['MON', 'THU'],
        end: { type: 'NEVER' },
      },
    });
  });

  it('말로 만든 횟수 반복을 열면 횟수를 보이고 그대로 저장하며 계속 반복으로 바꿀 수 있다', async () => {
    // Given
    const counted: TodoRepeat = {
      ...WEEKLY_THURSDAY_FOREVER,
      end: { type: 'COUNT', count: 10 },
    };
    const { onChange, haptics } = await renderSheet({ repeat: counted });

    // When
    await openCustom();
    await confirm();

    // Then
    expect(screen.getByText('10번')).toBeOnTheScreen();
    expect(onChange).toHaveBeenCalledWith({
      startDate: START_DATE,
      repeat: counted,
    });

    // When
    await openEnd();
    await press('계속 반복');

    // Then
    expect(screen.getByRole('button', { name: '언제까지, 계속 반복' })).toBeOnTheScreen();
    expect(haptics.selection).toHaveBeenCalledTimes(1);
  });

  it('언제까지는 달력에서 날을 누르면 바로 정해지고 몇 번인지 보인다', async () => {
    // Given
    const { onChange } = await renderSheet();
    await openCustom();

    // When
    await openEnd();
    await press('12');
    await confirm();

    // Then
    expect(screen.getByText('11월 12일까지 · 2번')).toBeOnTheScreen();
    expect(onChange).toHaveBeenCalledWith({
      startDate: START_DATE,
      repeat: { ...WEEKLY_THURSDAY_FOREVER, end: { type: 'UNTIL', date: '2026-11-12' } },
    });
  });

  it('날짜 종료 기간 안에 반복되는 날이 없으면 이유를 보여주고 확인이 막힌다', async () => {
    // Given
    const { onChange } = await renderSheet({ repeat: WEEKENDS_FOREVER });
    await openCustom();

    // When
    await openEnd();
    await press('6');
    await confirm();

    // Then
    expect(screen.getByText('기간 안에 반복되는 날이 없어요')).toBeOnTheScreen();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('시작일이 반복 요일이 아니면 앞으로의 날은 첫 회차부터 보이고 시작일은 그대로 둔다', async () => {
    // Given
    const { onChange } = await renderSheet({ repeat: WEEKENDS_FOREVER });

    // When
    await openCustom();
    await confirm();

    // Then
    expect(screen.getByLabelText(/^앞으로 11월 7일, 11월 8일/)).toBeOnTheScreen();
    expect(onChange).toHaveBeenCalledWith({ startDate: START_DATE, repeat: WEEKENDS_FOREVER });
  });

  it('기존 반복이 있으면 반복 안 함이 반복 없음으로 돌려준다', async () => {
    // Given
    const { onChange } = await renderSheet({ repeat: WEEKLY_THURSDAY_FOREVER });

    // When
    await press('반복 안 함');

    // Then
    expect(onChange).toHaveBeenCalledWith({ startDate: START_DATE, repeat: null });
  });

  it('목록에 없는 규칙은 직접 고르기 줄에 적혀 골라진 채 열리고 그대로 저장된다', async () => {
    // Given
    const repeat: TodoRepeat = {
      frequency: 'WEEKLY',
      interval: 2,
      weekdays: ['MON', 'THU'],
      end: { type: 'NEVER' },
    };
    const { onChange } = await renderSheet({ repeat });
    expect(screen.getByRole('button', { name: '직접 고르기, 2주마다 월·목' })).toBeSelected();

    // When
    await openCustom();
    await confirm();

    // Then
    expect(onChange).toHaveBeenCalledWith({ startDate: START_DATE, repeat });
  });

  it('요일을 모두 끄면 무엇을 골라야 하는지 묻고 확인이 막힌다', async () => {
    // Given
    const { onChange } = await renderSheet();
    await openCustom();

    // When
    await pressElement(weekday('목요일'));
    await confirm();

    // Then
    expect(screen.getByText('무슨 요일에 반복할까요?')).toBeOnTheScreen();
    expect(confirmButton()).toBeDisabled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('요일 하나를 누르면 폼을 한 번 검사하고 앞으로의 날을 한 번만 걷는다', async () => {
    // Given
    await renderSheet();
    await openCustom();
    const validate = jest.spyOn(TodoRepeatPolicy, 'findFirstRepeatOccurrenceDateKey');
    const walkDays = jest.spyOn(TodoRepeatPolicy, 'getPreview');

    // When
    await fireEvent.press(weekday('월요일'));

    // Then
    expect(weekday('월요일')).toBeChecked();
    expect(validate).toHaveBeenCalledTimes(1);
    expect(walkDays).toHaveBeenCalledTimes(1);
  });

  it('직접 고르다 돌아가면 고친 것을 버린다', async () => {
    // Given
    const { onChange } = await renderSheet();
    await openCustom();
    await pressElement(weekday('월요일'));

    // When
    await pressElement(screen.getByRole('button', { name: '이전' }));
    await openCustom();

    // Then
    expect(screen.getByText('매주 목에 반복해요')).toBeOnTheScreen();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('안드로이드 뒤로 가기는 한 단계씩 돌아가고, 목록에서는 시트가 닫게 둔다', async () => {
    // Given
    const back = givenAndroidBack();
    const { onCancel } = await renderSheet();
    await openCustom();
    await openEnd();

    // When
    await back.press();

    // Then
    expect(confirmButton()).toBeOnTheScreen();

    // When
    await back.press();

    // Then
    expect(choice('반복 안 함')).toBeOnTheScreen();
    expect(await back.press()).toBeUndefined();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('다른 날로 옮긴 회차는 원래 날짜의 요일로 고르고 옮긴 날짜는 그대로 둔다', async () => {
    // Given
    const movedDate = createDateKey('2026-11-06');
    const { onChange } = await renderSheet({
      repeat: { frequency: 'DAILY', end: { type: 'NEVER' } },
      startDate: movedDate,
      occurrenceDate: START_DATE,
    });

    // When
    await press('매주 목요일');

    // Then
    expect(onChange).toHaveBeenCalledWith({
      startDate: movedDate,
      repeat: WEEKLY_THURSDAY_FOREVER,
    });
  });
});
