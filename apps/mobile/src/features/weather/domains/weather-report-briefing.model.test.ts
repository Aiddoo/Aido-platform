import { toInstant } from '@src/shared/date/instant';

import { createReportBriefing, createRescheduleOption } from '../__tests__/weather-report.fixtures';
import {
  filterByUpcomingOption,
  WeatherReportBriefingPolicy,
} from './weather-report-briefing.model';

const BRIEFING = createReportBriefing({
  reason: 'rain',
  affectedTodoIds: [1],
  rescheduleOptions: [
    {
      todoId: 1,
      options: [
        createRescheduleOption({ isRecommended: true }),
        createRescheduleOption({ startsAt: toInstant('2026-11-02T12:00:00.000Z') }),
      ],
    },
  ],
});

describe('filterByUpcomingOption', () => {
  it('리포트를 받은 뒤 정시를 넘겨 지난 후보는 빼고 서버 순서를 지킨다', () => {
    // Given
    const options = WeatherReportBriefingPolicy.getOptions(BRIEFING, 1);
    const now = toInstant('2026-11-02T10:00:00.000Z');

    // When
    const upcoming = options.filter((option) => filterByUpcomingOption(option, now));

    // Then
    expect(upcoming.map((option) => option.startsAt)).toEqual(['2026-11-02T12:00:00.000Z']);
  });
});

describe('WeatherReportBriefingPolicy', () => {
  describe('getOptions', () => {
    it('서버가 후보 줄을 주지 않은 할 일은 옮길 시각이 없다', () => {
      // When
      const options = WeatherReportBriefingPolicy.getOptions(BRIEFING, 2);

      // Then
      expect(options).toEqual([]);
    });
  });
});
