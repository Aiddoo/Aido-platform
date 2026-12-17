import { Release1170Steps } from '@src/features/app-config/whats-new/components/release-1-17-0-steps';
import { Release1180Steps } from '@src/features/app-config/whats-new/components/release-1-18-0-steps';
import { RELEASE_ID } from '@src/features/app-config/whats-new/constants/whats-new.constants';
import { useWhatsNewParams } from '@src/features/app-config/whats-new/hooks/use-whats-new-params';
import { ReadableContent, StyledSafeAreaView } from '@src/shared/ui';
import { match } from 'ts-pattern';

export default function WhatsNewScreen() {
  const [{ releaseId }] = useWhatsNewParams();

  return (
    <StyledSafeAreaView className="flex-1 bg-white" testID="whats-new-screen">
      <ReadableContent flex={1} px={20} pb={16}>
        {match(releaseId)
          .with(RELEASE_ID.v1_17_0, () => <Release1170Steps />)
          .with(RELEASE_ID.v1_18_0, () => <Release1180Steps />)
          .exhaustive()}
      </ReadableContent>
    </StyledSafeAreaView>
  );
}
