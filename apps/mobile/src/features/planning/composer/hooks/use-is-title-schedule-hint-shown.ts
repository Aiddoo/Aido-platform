import { useWhatsNewAutoOpen } from '@src/features/app-config/whats-new/hooks/use-whats-new-auto-open';
import { useMyPendingCoachmark } from '@src/features/device/coachmark/hooks/use-my-pending-coachmark';
import { usePushOnboardingGuardState } from '@src/features/notification/hooks/use-push-onboarding-guard';
import { useState } from 'react';

interface TitleScheduleHintInput {
  /** 말하기 안내가 지금 보인다 */
  isVoiceHintShown: boolean;
  /** 쓰던 글·복제·링크로 제목을 채워 열었거나 바로 말하기로 열었다. 빈 제목에서 쓰기 시작할 때만 권한다 */
  isPrefilled: boolean;
}

/**
 * 제목에 쓴 날짜를 읽는다는 안내를 이번에 연 작성 창에 띄울 차례인지.
 * 안내는 한 번 연 창에 하나다. 말하기 안내가 남았으면 그것이 먼저고, 이 안내는 다음에 연 창에서 띄운다
 */
export function useIsTitleScheduleHintShown({
  isVoiceHintShown,
  isPrefilled,
}: TitleScheduleHintInput): boolean {
  const [isPending] = useMyPendingCoachmark('todo-title-schedule');
  // 첫 피드의 자동 화면(알림 화면 → 새로운 기능)이 남았으면 말풍선은 기다린다. 피드의 말풍선과 같은 순서다
  const isOnboardingSettled = usePushOnboardingGuardState() === 'closed';
  const { shouldShowCoachmarks } = useWhatsNewAutoOpen({ isOnboardingSettled });
  // 말하기 안내를 닫은 손길이 이 안내까지 끝내지 않게, 그 안내가 보인 창에서는 끝까지 띄우지 않는다
  const [hasVoiceHintShown, setHasVoiceHintShown] = useState(isVoiceHintShown);
  if (isVoiceHintShown && !hasVoiceHintShown) {
    setHasVoiceHintShown(true);
  }

  return isPending && !hasVoiceHintShown && !isPrefilled && shouldShowCoachmarks;
}
