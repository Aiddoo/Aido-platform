import { useTrack } from '@src/shared/analytics';
import type { InviteEntrySource } from '@src/shared/analytics/schemas/analytics-event.schema';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { type Href, useRouter } from 'expo-router';

/** 진입점에서 내 초대 화면을 연다. 누른 곳은 invite_entry_tapped.entry로 남긴다(화면 조회는 전역 screen_view가 맡는다) */
export function useOpenMyInvite() {
  const { trackEvent } = useTrack();
  const router = useRouter();
  const push = useNavigationTap(router.push);

  return (entry: InviteEntrySource, navigate: (href: Href) => void = push) => {
    trackEvent('invite_entry_tapped', { entry });
    navigate('/friends/invite');
  };
}
