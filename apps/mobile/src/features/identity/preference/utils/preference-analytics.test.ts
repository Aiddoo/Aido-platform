import { toPreferenceMetrics } from './preference-analytics';

describe('설정 변경 지표', () => {
  it('꺼짐과 0분도 변경한 설정마다 한 번씩 문자열로 남긴다', () => {
    // Given
    const change = {
      pushEnabled: false,
      morningReminderMinute: 0,
      timeFormat: 'TWENTY_FOUR_HOUR',
    } as const;

    // When
    const metrics = toPreferenceMetrics(change);

    // Then
    expect(metrics).toEqual([
      { setting: 'pushEnabled', value: 'false' },
      { setting: 'morningReminderMinute', value: '0' },
      { setting: 'timeFormat', value: 'TWENTY_FOUR_HOUR' },
    ]);
  });

  it('시간대와 서버가 추가한 필드는 변경 값에 섞여도 보내지 않는다', () => {
    // Given
    const change = { timezone: 'Asia/Seoul', displayName: '사용자', weatherEveningEnabled: true };

    // When
    const metrics = toPreferenceMetrics(change);

    // Then
    expect(metrics).toEqual([{ setting: 'weatherEveningEnabled', value: 'true' }]);
  });
});
