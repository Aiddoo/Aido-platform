import { Release1190Steps } from '@src/features/app-config/whats-new/components/release-1-19-0-steps';
import { Release200Steps } from '@src/features/app-config/whats-new/components/release-2-0-0-steps';
import { RELEASE_ID } from '@src/features/app-config/whats-new/constants/whats-new.constants';
import { useWhatsNewParams } from '@src/features/app-config/whats-new/hooks/use-whats-new-params';
import { useHasExportableMemo } from '@src/features/notes/memo/hooks/use-has-exportable-memo';
import { useWindowSizeClass } from '@src/shared/hooks/use-window-size-class';
import { ReadableContent, StyledSafeAreaView } from '@src/shared/ui';
import { match } from 'ts-pattern';

/** 그림과 글을 나란히 놓는 넓은 창에서 두 칸이 너무 벌어지지 않는 폭 */
const TWO_COLUMN_MAX_WIDTH = 1040;

export default function WhatsNewScreen() {
  const [{ releaseId }] = useWhatsNewParams();
  const isWide = useWindowSizeClass() === 'expanded';
  const hasExportableMemo = useHasExportableMemo({ isEnabled: releaseId === RELEASE_ID.v2_0_0 });

  return (
    <StyledSafeAreaView className="flex-1 bg-background" testID="whats-new-screen">
      <ReadableContent
        flex={1}
        className="px-5 pb-4"
        style={isWide && { maxWidth: TWO_COLUMN_MAX_WIDTH }}
      >
        {match(releaseId)
          .with(RELEASE_ID.v2_0_0, () => (
            <Release200Steps hasExportableMemo={hasExportableMemo === true} />
          ))
          .with(RELEASE_ID.v1_19_0, () => <Release1190Steps />)
          .exhaustive()}
      </ReadableContent>
    </StyledSafeAreaView>
  );
}
