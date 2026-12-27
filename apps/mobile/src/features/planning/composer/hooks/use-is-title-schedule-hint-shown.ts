import { useWhatsNewAutoOpen } from '@src/features/app-config/whats-new/hooks/use-whats-new-auto-open';
import { useMyPendingCoachmark } from '@src/features/device/coachmark/hooks/use-my-pending-coachmark';
import { usePushOnboardingGuardState } from '@src/features/notification/hooks/use-push-onboarding-guard';

interface TitleScheduleHintInput {
  /** 쓰던 글·복제·링크로 제목을 채워 열었다. 빈 제목에서 쓰기 시작할 때만 권한다 */
  isPrefilled: boolean;
}

/** 제목에 쓴 날짜를 읽는다는 안내를 이번에 연 작성 창에 띄울 차례인지 */
export function useIsTitleScheduleHintShown({ isPrefilled }: TitleScheduleHintInput): boolean {
  const [isPending] = useMyPendingCoachmark('todo-title-schedule');
  // 첫 피드의 자동 화면(알림 화면 → 새로운 기능)이 남았으면 말풍선은 기다린다. 피드의 말풍선과 같은 순서다
  const isOnboardingSettled = usePushOnboardingGuardState() === 'closed';
  const { shouldShowCoachmarks } = useWhatsNewAutoOpen({ isOnboardingSettled });

  return isPending && !isPrefilled && shouldShowCoachmarks;
}
