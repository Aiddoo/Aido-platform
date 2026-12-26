import { echoTranslate } from '../__tests__/widget-snapshot.fixtures';
import { getWidgetStrings } from './widget-snapshot.view-model';

describe('getWidgetStrings', () => {
  it('하루에 한 번 정해지는 수는 굽고 위젯이 채울 수는 {count} 자리로 남긴다', () => {
    // When
    const strings = getWidgetStrings(echoTranslate, { currentStreak: 12, yearCompleteDays: 127 });

    // Then
    expect(strings.streak).toBe('widget:progress.streak({"count":12})');
    expect(strings.year.count).toBe('widget:year.count({"count":127})');
    expect(strings.remaining).toBe('widget:progress.remaining({"remaining":"{count}"})');
    expect(strings.calendar.completeDays).toBe('widget:calendar.completeDays({"days":"{count}"})');
  });
});
