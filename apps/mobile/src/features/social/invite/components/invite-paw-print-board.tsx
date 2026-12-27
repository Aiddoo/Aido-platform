import { useHaptics } from '@src/bootstrap/providers/di-context';
import { useStoreReviewMoment } from '@src/features/device/store-review/hooks/use-store-review-moment';
import { UserPolicy } from '@src/features/identity/user/domains/user.model';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useLayoutSize } from '@src/shared/hooks/use-layout-size';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { Trans, useTranslation } from '@src/shared/i18n';
import { readStoredValue, writeStoredValue } from '@src/shared/storage/define-stored-value';
import { useStoredValueStorage } from '@src/shared/storage/use-stored-value';
import {
  Button,
  HStack,
  READABLE_CONTENT_MAX_WIDTH,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { formatCount } from '@src/shared/utils/number-format';
import { useSuspenseQueries, useSuspenseQuery } from '@tanstack/react-query';
import { chunk, range } from 'es-toolkit';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { match, P } from 'ts-pattern';

import { type Invite, InvitePolicy } from '../domains/invite.model';
import { useGetInviteQueryOptions } from '../queries/invite.queries';
import { pawPrintCelebrationStoredValue } from '../schemas/paw-print-celebration-storage.schema';
import {
  calculatePawPrintBoardWidth,
  calculatePawPrintGrid,
  createPawPrintBoard,
  PAW_PRINT_BOARD_SIZE,
  type PawPrintBoard,
} from '../utils/invite-paw-print-board.geometry';
import { PawPrintStrip } from './paw-print-strip';

/** 받는 동안과 받은 뒤가 같은 종이 카드다. 안쪽 좌우 여백은 판 폭을 어림하는 값과 맞춘다 */
const BOARD_CLASS_NAME = 'rounded-3xl bg-surface px-5 pt-4.5 pb-5';
const STRIP_GAP = 12;

/** 지금 판(12칸)만 보여 줘서 발자국이 늘어도 판의 높이가 바뀌지 않는다 */
export function InvitePawPrintBoard() {
  const { t } = useTranslation('invite');
  const { locale } = useDateFormatContext();
  const [{ data: invite }, { data: me }] = useSuspenseQueries({
    queries: [useGetInviteQueryOptions(), useGetMeQueryOptions()],
  });
  const celebratedCount = useCelebrateNewPawPrints(me.id, invite);
  const estimatedWidth = useEstimatedBoardWidth();
  // 창 폭으로 어림한 폭은 첫 그림에만 쓰고, 그 뒤로는 판이 실제로 받은 폭으로 격자를 다시 만든다
  const [boardSize, handleBoardLayout] = useLayoutSize();
  const grid = calculatePawPrintGrid(boardSize?.width ?? estimatedWidth);
  const board = createPawPrintBoard(invite, { celebratedCount });

  return (
    <VStack gap={14} className={BOARD_CLASS_NAME}>
      <Text size="b1" weight="bold" accessibilityRole="header">
        {board.totalPawPrints === 0 ? (
          t('pawPrintBoard.title')
        ) : (
          <Trans
            t={t}
            i18nKey="pawPrintBoard.titleWithCount"
            count={board.totalPawPrints}
            values={{ total: formatCount(board.totalPawPrints, locale) }}
            components={{
              total: <Text size="b1" weight="bold" color="accent" className="tabular-nums" />,
            }}
          />
        )}
      </Text>

      <VStack gap={STRIP_GAP} accessibilityRole="list" onLayout={handleBoardLayout}>
        {chunk(board.cells, grid.columns).map((cells, rowIndex) => (
          // 열 수가 바뀌면(Duo 접기·펼치기, iPad 창 크기) 이전 배치가 남지 않게 열 수마다 줄을 새로 그린다
          <PawPrintStrip
            key={`${grid.columns}-${rowIndex}`}
            cells={cells}
            cellSize={grid.cellSize}
          />
        ))}
      </VStack>

      <BoardNote board={board} />

      {board.totalPawPrints > 0 && <EarnedRewards invite={invite} />}
      {InvitePolicy.isPremiumCapReached(invite) && <KeepPremium />}
    </VStack>
  );
}

/** 판을 다 채웠거나 칸보다 기다리는 친구가 많을 때만 한 줄 적는다 */
function BoardNote({ board }: { board: PawPrintBoard }) {
  const { t } = useTranslation('invite');

  return match(board)
    .with({ isComplete: true }, ({ boardNumber }) => (
      <Text size="b4" weight="bold" color="accent">
        {t('pawPrintBoard.complete', { boardNumber })}
      </Text>
    ))
    .with({ waitingOverflowCount: P.number.positive() }, ({ waitingOverflowCount }) => (
      <Text size="b4" color="muted">
        {t('pawPrintBoard.waitingOverflow', { count: waitingOverflowCount })}
      </Text>
    ))
    .otherwise(() => null);
}

function EarnedRewards({ invite }: { invite: Invite }) {
  const { t } = useTranslation('invite');

  return (
    <HStack
      justify="between"
      wrap="wrap"
      className="gap-x-3 border-t border-separator pt-3.5"
      accessible
    >
      <Text size="b3" color="muted">
        {t('pawPrintBoard.rewardsLabel')}
      </Text>
      <Text size="b3" weight="bold" className="shrink tabular-nums">
        {t('pawPrintBoard.rewardsSummary', {
          count: InvitePolicy.getEarnedPremiumDays(invite),
          slots: InvitePolicy.getEarnedFriendSlots(invite),
        })}
      </Text>
    </HStack>
  );
}

/** 초대로 받을 프리미엄을 다 받은 뒤의 길. 이동만 하고 보상·상한은 서버가 정한다 */
function KeepPremium() {
  const { t } = useTranslation('invite');
  const { data: me } = useSuspenseQuery(useGetMeQueryOptions());
  const router = useRouter();
  const navigate = useNavigationTap(router.navigate);

  return (
    <VStack gap={12}>
      <Text size="b4" color="muted" textBreakStrategy="highQuality">
        {t('pawPrintBoard.capReached')}
      </Text>
      {UserPolicy.canStartSubscription(me) && (
        <Button
          variant="secondary"
          size="md"
          accessibilityHint={t('pawPrintBoard.keepPremiumHint')}
          onPress={() => navigate('/paywall')}
        >
          {t('pawPrintBoard.keepPremium')}
        </Button>
      )}
    </VStack>
  );
}

function InvitePawPrintBoardLoading() {
  // 불러온 판과 같은 격자로 자리를 잡아 내용이 들어와도 높이가 튀지 않는다
  const { columns, cellSize } = calculatePawPrintGrid(useEstimatedBoardWidth());

  return (
    <VStack gap={14} className={BOARD_CLASS_NAME}>
      <TextSkeleton size="b1" className="w-20" />
      <VStack gap={STRIP_GAP} accessibilityState={{ busy: true }}>
        {range(PAW_PRINT_BOARD_SIZE / columns).map((rowIndex) => (
          <PawPrintStrip.Loading key={rowIndex} count={columns} cellSize={cellSize} />
        ))}
      </VStack>
    </VStack>
  );
}
InvitePawPrintBoard.Loading = InvitePawPrintBoardLoading;

/** 처음 그릴 때 본 수를 돌려준다. 저장한 뒤에도 이번 화면에서는 찍히는 애니메이션이 이어져야 한다 */
function useCelebrateNewPawPrints(userId: string, invite: Invite) {
  const { qualifiedCount } = invite;
  const haptics = useHaptics();
  const { requestReviewAt } = useStoreReviewMoment();
  const storage = useStoredValueStorage(pawPrintCelebrationStoredValue);
  // 축하하는 동안 방금 저장한 수로 바뀌지 않게 화면에 들어올 때 한 번만 읽는다
  const [celebratedCount] = useState(() =>
    readStoredValue(storage, pawPrintCelebrationStoredValue, userId),
  );
  const hasNewPawPrint = InvitePolicy.hasNewPawPrints(invite, celebratedCount);

  useEffect(() => {
    if (qualifiedCount === celebratedCount) {
      return;
    }

    // 줄어든 경우(보상 회수 등)에도 그 수로 맞춰 다음 발자국에서 다시 축하한다
    writeStoredValue(storage, pawPrintCelebrationStoredValue, qualifiedCount, userId);
    if (hasNewPawPrint) {
      haptics.notify('success');
      // 찍히는 애니메이션이 끝날 때까지는 서비스가 기다리고, 화면을 떠나면 훅이 취소한다
      requestReviewAt('paw_print_celebration');
    }
  }, [celebratedCount, haptics, hasNewPawPrint, qualifiedCount, requestReviewAt, storage, userId]);

  return celebratedCount;
}

function useEstimatedBoardWidth() {
  const { width: frameWidth } = useSafeAreaFrame();
  const { left: insetLeft, right: insetRight } = useSafeAreaInsets();

  return calculatePawPrintBoardWidth({
    frameWidth,
    insetLeft,
    insetRight,
    maxContentWidth: READABLE_CONTENT_MAX_WIDTH,
  });
}
