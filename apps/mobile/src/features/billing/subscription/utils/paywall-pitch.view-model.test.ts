import { PLAN_CATALOG } from '@aido/api/vocabulary';
import { toInstant } from '@src/shared/date/instant';

import {
  createEntitlementSnapshot,
  ENTITLEMENT_NOW,
  MONTHLY_RESETS_AT,
} from '../__tests__/entitlement.fixtures';
import { getPaywallPitch } from './paywall-pitch.view-model';

const NOW = toInstant(ENTITLEMENT_NOW.toISOString());
const VOICE_NOTE_LIMIT = PLAN_CATALOG.VOICE_NOTE.free;

describe('getPaywallPitch', () => {
  it.each([
    ['한 번 남았으면 한 번 길이를 말한다', VOICE_NOTE_LIMIT - 1, NOW, 'perUseLimit', 'perUse'],
    ['다 썼으면 횟수를 말한다', VOICE_NOTE_LIMIT, NOW, 'blocked', 'upgrade'],
    [
      '다 썼어도 횟수가 다시 찼으면 한 번 길이를 말한다',
      VOICE_NOTE_LIMIT,
      toInstant(MONTHLY_RESETS_AT),
      'perUseLimit',
      'perUse',
    ],
  ] as const)('녹음에서 왔고 %s', (_case, used, now, reasonType, quotaType) => {
    // Given
    const snapshot = createEntitlementSnapshot({ used: { VOICE_NOTE: used } });

    // When
    const pitch = getPaywallPitch(snapshot, 'VOICE_NOTE', now);

    // Then
    expect(pitch.reason?.type).toBe(reasonType);
    expect(pitch.quota.type).toBe(quotaType);
  });

  it('한 번 길이는 서버가 준 무료와 프리미엄 분으로 견준다', () => {
    // Given
    const snapshot = createEntitlementSnapshot();

    // When
    const pitch = getPaywallPitch(snapshot, 'VOICE_NOTE', NOW);

    // Then
    expect(pitch).toEqual({
      reason: { type: 'perUseLimit', minutes: 3 },
      quota: { type: 'perUse', freeMinutes: 3, premiumMinutes: 30 },
    });
  });

  it.each([
    ['횟수가 남은 AI 할 일', 'AI_PARSE', null],
    ['프리미엄 전용인 AI 리포트', 'AI_REPORT', { type: 'blocked' }],
    ['더 먼 일정', 'CALENDAR_IMPORT', { type: 'blocked' }],
  ] as const)('%s에서 막혔는지 알려 준다', (_case, feature, expected) => {
    // Given
    const snapshot = createEntitlementSnapshot();

    // When
    const { reason } = getPaywallPitch(snapshot, feature, NOW);

    // Then
    expect(reason).toEqual(expected);
  });

  it('프리미엄 기간에 보러 온 사람에게는 막혔다고 말하지 않는다', () => {
    // Given
    const snapshot = createEntitlementSnapshot({ tier: 'PREMIUM' });

    // When
    const { reason } = getPaywallPitch(snapshot, 'VOICE_NOTE', NOW);

    // Then
    expect(reason).toBeNull();
  });
});
