import { getPlanLimitFeatures } from './plan-feature-label.view-model';

describe('getPlanLimitFeatures', () => {
  it.each([
    ['막힌 기능 없이 오면 정한 순서다', null, 'VOICE_NOTE'],
    ['친구에서 막혔으면 친구가 맨 위다', 'FRIEND', 'FRIEND'],
    ['응원에서 막혔으면 같은 한도인 콕 찌르기가 맨 위다', 'CHEER', 'NUDGE'],
    ['견줄 숫자가 없는 AI 리포트에서 왔으면 정한 순서다', 'AI_REPORT', 'VOICE_NOTE'],
  ] as const)('%s', (_case, blockedFeature, expectedFirst) => {
    // When
    const features = getPlanLimitFeatures(blockedFeature);

    // Then
    expect(features[0]).toBe(expectedFirst);
    expect(new Set(features)).toEqual(new Set(getPlanLimitFeatures(null)));
  });

  it('막힌 기능만 위로 올리고 나머지 순서는 그대로 둔다', () => {
    // When
    const features = getPlanLimitFeatures('FRIEND');

    // Then
    expect(features).toEqual([
      'FRIEND',
      'VOICE_NOTE',
      'AI_PARSE',
      'NUDGE',
      'TODO_CATEGORY',
      'CALENDAR_IMPORT',
    ]);
  });
});
