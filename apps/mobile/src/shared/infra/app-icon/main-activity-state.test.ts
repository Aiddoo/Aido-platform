import { doesIconDisableMainActivity } from './main-activity-state';

describe('doesIconDisableMainActivity', () => {
  it.each([
    { iconName: null, expected: false },
    { iconName: 'Default', expected: false },
    { iconName: 'black_cat', expected: true },
    // 앱이 모르는 옛 아이콘이어도 켜져 있으면 MainActivity는 꺼져 있다
    { iconName: 'retired_cat', expected: true },
  ])('아이콘이 $iconName이면 $expected이다', ({ iconName, expected }) => {
    // When
    const isDisabled = doesIconDisableMainActivity(iconName);

    // Then
    expect(isDisabled).toBe(expected);
  });
});
