import { createEventChannel } from '@src/core/events/event-channel';

/** `pending`은 내 정보·권한을 아직 몰라 알림 화면을 열지 말지 정하지 못한 때다 */
export type PushOnboardingGuardState = 'open' | 'closed' | 'pending';

export interface PushOnboardingGuardStore {
  getSnapshot(): PushOnboardingGuardState;
  subscribe(listener: () => void): () => void;
  markRendered(state: PushOnboardingGuardState): void;
  clear(): void;
}

/** 화면마다 따로 판정하면 조회 알림이 닿는 순간이 달라 어긋난다. DI가 소유해 루트 다시 시도 뒤 이전 판정이 남지 않는다 */
export function createPushOnboardingGuardStore(): PushOnboardingGuardStore {
  const changed = createEventChannel('push-onboarding-guard');
  let state: PushOnboardingGuardState = 'pending';

  const setState = (next: PushOnboardingGuardState) => {
    if (next === state) {
      return;
    }
    state = next;
    changed.emit();
  };

  return {
    getSnapshot: () => state,
    subscribe: (listener) => changed.subscribe(listener),
    markRendered: setState,
    clear: () => setState('pending'),
  };
}
