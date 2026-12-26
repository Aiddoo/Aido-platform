import '@src/shared/i18n/init';
import { createDateKey } from '@src/testing/date-key';
import { renderScreen } from '@src/testing/render';
import { screen, userEvent } from '@testing-library/react-native';

import { DatePickerCalendar } from './date-picker-calendar';

const VALUE = createDateKey('2026-10-15');

describe('DatePickerCalendar', () => {
  it('고른 날의 달에서 시작하고, 다음 달로 넘겨 누르면 그 날짜를 알린다', async () => {
    // Given
    const onChange = jest.fn();
    await renderScreen(<DatePickerCalendar value={VALUE} onChange={onChange} />, {
      withLocalDate: true,
    });

    // When
    await userEvent.press(screen.getByRole('button', { name: '다음 달' }));
    await userEvent.press(screen.getByRole('button', { name: /11월 3일/ }));

    // Then
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('2026-11-03');
  });

  it.each([
    { name: '첫날 전날은 누를 수 없다', day: /10월 9일/, callCount: 0 },
    { name: '첫날은 고른다', day: /10월 10일/, callCount: 1 },
    { name: '끝 날은 고른다', day: /10월 20일/, callCount: 1 },
    { name: '끝 날 다음 날은 누를 수 없다', day: /10월 21일/, callCount: 0 },
    { name: '고른 날이 없어도 첫날의 달에서 고른다', value: null, day: /10월 12일/, callCount: 1 },
  ])('10일부터 20일까지로 정하면 $name', async ({ value = VALUE, day, callCount }) => {
    // Given
    const onChange = jest.fn();
    await renderScreen(
      <DatePickerCalendar
        value={value}
        onChange={onChange}
        minimum={createDateKey('2026-10-10')}
        maximum={createDateKey('2026-10-20')}
      />,
      { withLocalDate: true },
    );

    // When
    await userEvent.press(screen.getByRole('button', { name: day }));

    // Then
    expect(onChange).toHaveBeenCalledTimes(callCount);
  });
});
