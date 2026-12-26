import { EntitlementPolicy } from '@src/features/billing/subscription/domains/entitlement.model';
import { useGetEntitlementsQueryOptions } from '@src/features/billing/subscription/queries/entitlement.queries';
import { useQuery } from '@tanstack/react-query';

/** 지금 요금제로 한 번에 녹음할 수 있는 길이. 끝이 없거나 아직 모르면 null이다 */
export function useVoiceNoteMaxSeconds(): number | null {
  const { data: snapshot } = useQuery(useGetEntitlementsQueryOptions());

  return snapshot == null ? null : EntitlementPolicy.findMaxSeconds(snapshot, 'VOICE_NOTE');
}
