import { TextButton } from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';

import { ConsentPolicy } from '../domains/consent.model';
import { useAiDataSharingConsentGate } from '../hooks/use-ai-data-sharing-consent-gate';
import { useGetConsentQueryOptions } from '../queries/consent.queries';

interface AiConsentActionProps {
  /** 동의하면 무엇을 받는지. 문구는 쓰는 화면이 정한다 */
  children: string;
}

/** AI 글이 빠진 자리에서 동의 안내를 여는 글자 버튼. 동의했거나 동의 상태를 아직 모르면 그리지 않는다 */
export function AiConsentAction({ children }: AiConsentActionProps) {
  const { data: consent } = useQuery(useGetConsentQueryOptions());
  const aiConsent = useAiDataSharingConsentGate();

  if (consent == null || ConsentPolicy.hasAgreedToAiDataSharing(consent)) {
    return null;
  }

  return (
    <TextButton
      variant="arrow"
      onPress={() => aiConsent.requestAgreement()}
      testID="ai-consent-action"
    >
      {children}
    </TextButton>
  );
}
