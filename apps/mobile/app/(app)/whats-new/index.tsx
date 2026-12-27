import { Release1180Steps } from '@src/features/app-config/whats-new/components/release-1-18-0-steps';
import { Release1190Steps } from '@src/features/app-config/whats-new/components/release-1-19-0-steps';
import { RELEASE_ID } from '@src/features/app-config/whats-new/constants/whats-new.constants';
import { useWhatsNewParams } from '@src/features/app-config/whats-new/hooks/use-whats-new-params';
import { ReadableContent, StyledSafeAreaView } from '@src/shared/ui';
import { match } from 'ts-pattern';

export default function WhatsNewScreen() {
  const [{ releaseId }] = useWhatsNewParams();

  return (
    <StyledSafeAreaView className="flex-1 bg-background" testID="whats-new-screen">
      <ReadableContent flex={1} className="px-5 pb-4">
        {match(releaseId)
          .with(RELEASE_ID.v1_19_0, () => <Release1190Steps />)
          .with(RELEASE_ID.v1_18_0, () => <Release1180Steps />)
          .exhaustive()}
      </ReadableContent>
    </StyledSafeAreaView>
  );
}
