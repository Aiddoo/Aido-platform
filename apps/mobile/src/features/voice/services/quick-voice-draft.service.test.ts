import { toInstant } from '@src/shared/date/instant';
import { createMemorySyncStorage } from '@src/testing/core';
import { setupFakeTimersPerTest } from '@src/testing/timers';

import { createSpokenDraft } from '../__tests__/voice.fixtures';
import { QUICK_VOICE_DRAFT_SAVE_INTERVAL_MS } from '../constants/voice.constants';
import { QuickVoiceDraftService } from './quick-voice-draft.service';

const ACCOUNT_ID = 'user-1';
const NOW = toInstant('2026-11-05T04:00:00.000Z');

function createService() {
  const storage = createMemorySyncStorage();
  const service = new QuickVoiceDraftService({ storage, isStorageOpen: true, now: () => NOW });
  return { storage, service, findText: () => service.find(ACCOUNT_ID)?.text };
}

describe('QuickVoiceDraftService', () => {
  setupFakeTimersPerTest();

  it('조각 글자가 몰려도 첫 글자는 바로, 그 뒤로는 정한 간격마다 마지막 글자만 쓴다', () => {
    // Given
    const { storage, service, findText } = createService();

    // When
    for (const text of ['내일', '내일 장', '내일 장보기']) {
      service.scheduleSave(ACCOUNT_ID, createSpokenDraft({ text }));
    }

    // Then
    expect(findText()).toBe('내일');

    // When
    jest.advanceTimersByTime(QUICK_VOICE_DRAFT_SAVE_INTERVAL_MS);

    // Then
    expect(findText()).toBe('내일 장보기');
    expect(storage.set).toHaveBeenCalledTimes(2);
  });

  it('앱이 뒤로 가면 기다리던 글자를 바로 쓰고 타이머를 남기지 않는다', () => {
    // Given
    const { service, findText } = createService();
    service.scheduleSave(ACCOUNT_ID, createSpokenDraft({ text: '내일' }));
    service.scheduleSave(ACCOUNT_ID, createSpokenDraft({ text: '내일 장보기' }));

    // When
    service.flush();

    // Then
    expect(findText()).toBe('내일 장보기');
    expect(jest.getTimerCount()).toBe(0);
  });

  it.each([
    {
      scenario: '키를 남긴 뒤에는',
      act: (service: QuickVoiceDraftService) =>
        service.save(ACCOUNT_ID, createSpokenDraft({ text: '내일 장보기', stage: 'splitting' })),
      expected: '내일 장보기',
    },
    {
      scenario: '지운 뒤에는',
      act: (service: QuickVoiceDraftService) => service.remove(ACCOUNT_ID),
      expected: undefined,
    },
  ])('$scenario 기다리던 옛 글자가 뒤늦게 덮거나 되살리지 않는다', ({ act, expected }) => {
    // Given
    const { service, findText } = createService();
    service.scheduleSave(ACCOUNT_ID, createSpokenDraft({ text: '내일' }));
    service.scheduleSave(ACCOUNT_ID, createSpokenDraft({ text: '내일 장' }));

    // When
    act(service);
    jest.advanceTimersByTime(QUICK_VOICE_DRAFT_SAVE_INTERVAL_MS);

    // Then
    expect(findText()).toBe(expected);
  });

  it.each([
    { scenario: '24시간에서 1밀리초 모자란', at: '2026-11-04T04:00:00.001Z', kept: '남긴 말' },
    { scenario: '정확히 24시간이 된', at: '2026-11-04T04:00:00.000Z', kept: undefined },
  ])('말한 지 $scenario 기록을 정리하면 남은 말은 $kept다', ({ at, kept }) => {
    // Given
    const { service, findText } = createService();
    service.save(ACCOUNT_ID, createSpokenDraft({ text: '남긴 말', spokenAt: toInstant(at) }));

    // When
    service.removeExpired(ACCOUNT_ID);

    // Then
    expect(findText()).toBe(kept);
  });
});
