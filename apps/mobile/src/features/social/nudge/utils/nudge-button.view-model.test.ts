import '@src/shared/i18n/init';
import { toInstant } from '@src/shared/date/instant';

import { formatSentNudgeMessage } from './nudge-button.view-model';

const FORMAT = {
  timeFormat: 'TWELVE_HOUR',
  dateFormatContext: { locale: 'ko-KR', timezone: 'Asia/Seoul' },
} as const;

describe('formatSentNudgeMessage', () => {
  it('서버가 준 시각을 사용자 시간대로 읽어 언제부터 다시 보낼 수 있는지 반환한다', () => {
    // Given
    const availableAt = toInstant('2026-11-05T03:20:00.000Z');

    // When
    const result = formatSentNudgeMessage({ state: 'SENT', availableAt }, FORMAT);

    // Then
    // 03:20Z는 서울 12:20이다
    expect(result).toBe('오후\u00A012:20부터 다시 콕 찌를 수 있어요');
  });

  it('방금 보내 시각을 아직 모르면 이미 보냈다고 반환한다', () => {
    // When
    const result = formatSentNudgeMessage({ state: 'SENT', availableAt: null }, FORMAT);

    // Then
    expect(result).toBe('이미 콕 찔렀어요');
  });
});
