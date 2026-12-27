import {
  useIsMyPageMenuItemSelected,
  useMyPageMenuNavigate,
} from '@src/features/identity/user/hooks/use-my-page-menu-navigation';
import { getUserFacingMessage } from '@src/shared/errors';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowRightIcon,
  HStack,
  QueryErrorActions,
  type QueryErrorFallbackProps,
  Text,
  TextButton,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQuery } from '@tanstack/react-query';
import { PressableFeedback } from 'heroui-native';
import type { ComponentProps } from 'react';
import { match, P } from 'ts-pattern';

import { InvitePolicy } from '../domains/invite.model';
import { useOpenMyInvite } from '../hooks/use-open-my-invite';
import { useGetInviteQueryOptions } from '../queries/invite.queries';
import { createPawPrintBoard } from '../utils/invite-paw-print-board.geometry';
import { PawPrintStrip } from './paw-print-strip';

type InviteRewardButtonProps = Omit<
  ComponentProps<typeof PressableFeedback>,
  'onPress' | 'children'
>;

/** 마이페이지 카드에는 지금 판의 첫 네 칸만 줄여 보여 준다 */
const PREVIEW = { count: 4, cellSize: 44 } as const;
const CARD_CLASS_NAME = 'rounded-3xl bg-surface p-4';
const ARROW_ICON_SIZE = 20;

/** 마이페이지의 친구 초대 카드. 사용 가능 여부와 경계는 마이페이지가 정한다 */
export function InviteRewardButton({ className, ...props }: InviteRewardButtonProps) {
  const { t } = useTranslation('invite');
  const fontScaledSize = useFontScaledSize();
  const { data: invite } = useSuspenseQuery(useGetInviteQueryOptions());
  const openMyInvite = useOpenMyInvite();
  const navigate = useMyPageMenuNavigate();
  const isSelected = useIsMyPageMenuItemSelected('/friends/invite');
  const remaining = InvitePolicy.findRemainingToNextMilestone(invite);
  const { cells } = createPawPrintBoard(invite, { celebratedCount: invite.qualifiedCount });
  const arrowSize = fontScaledSize(ARROW_ICON_SIZE);

  return (
    <PressableFeedback
      testID="mypage-invite-card"
      accessibilityRole="button"
      onPress={() => openMyInvite('mypage_card', navigate)}
      className={cn(CARD_CLASS_NAME, isSelected && 'bg-default', className)}
      {...props}
    >
      <VStack gap={12}>
        <HStack align="center" justify="between" gap={12}>
          <VStack gap={2} className="flex-1">
            <Text size="b2" weight="bold">
              {t('entry.mypageTitle', { count: invite.qualifiedCount })}
            </Text>
            <Text size="b4" color="muted" textBreakStrategy="highQuality">
              {match({ progress: InvitePolicy.getProgress(invite), remaining })
                .with({ progress: 'not-started' }, () => t('entry.mypageStart'))
                .with({ remaining: P.number }, ({ remaining: count }) =>
                  t('entry.mypageNext', { count }),
                )
                .with({ remaining: null }, () => t('entry.mypageKeepGoing'))
                .exhaustive()}
            </Text>
          </VStack>
          <ArrowRightIcon width={arrowSize} height={arrowSize} colorClassName="text-muted" />
        </HStack>

        <PawPrintStrip
          cells={cells.slice(0, PREVIEW.count)}
          cellSize={PREVIEW.cellSize}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      </VStack>
    </PressableFeedback>
  );
}

function InviteRewardButtonLoading({ className }: { className?: string }) {
  return (
    <VStack gap={12} className={cn(CARD_CLASS_NAME, className)} accessibilityState={{ busy: true }}>
      <VStack gap={2}>
        <TextSkeleton size="b2" className="w-40" />
        <TextSkeleton size="b4" className="w-32" />
      </VStack>
      <PawPrintStrip.Loading {...PREVIEW} />
    </VStack>
  );
}
InviteRewardButton.Loading = InviteRewardButtonLoading;

/** 카드와 같은 자리·높이에 다시 불러오기와 문의를 둔다 */
function InviteRewardButtonError({ error, reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation(['invite', 'common']);

  return (
    <VStack gap={12} className={CARD_CLASS_NAME}>
      <VStack gap={2}>
        <Text size="b2" weight="bold">
          {t('invite:result.loadFailed.title')}
        </Text>
        <Text size="b4" color="muted" textBreakStrategy="highQuality">
          {getUserFacingMessage(error) ?? t('common:errorBoundary.description')}
        </Text>
      </VStack>
      <HStack gap={16} className="h-9 items-center">
        <TextButton size="sm" onPress={reset}>
          {t('common:actions.retry')}
        </TextButton>
        <QueryErrorActions.Inquiry />
      </HStack>
    </VStack>
  );
}
InviteRewardButton.Error = InviteRewardButtonError;
