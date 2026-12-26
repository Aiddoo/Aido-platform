import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { useTranslation } from '@src/shared/i18n';
import { readStoredValue, writeStoredValue } from '@src/shared/storage/define-stored-value';
import { useStoredValueStorage } from '@src/shared/storage/use-stored-value';
import { BottomSheet, Button, Grid, GridItem, Text, useOpenSheet, VStack } from '@src/shared/ui';
import { useSuspenseQueries } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';

import { type CatBadge, CatBadgePolicy } from '../domains/cat-badge.model';
import { useGetCatBadgesQueryOptions } from '../queries/achievement.queries';
import { catBadgeCelebrationStoredValue } from '../schemas/cat-badge-celebration-storage.schema';
import {
  getCatBadgeGoalKey,
  getCatBadgeImage,
  getCatBadgeNameKey,
} from '../utils/cat-badge.view-model';
import { EarnedBadgeImage } from './earned-badge-image';

/**
 * 새로 만난 고양이를 시트 하나로 축하한다. 이미 여럿을 만난 채 처음 열면 시트 대신 이 자리에 한 줄만 보인다.
 * 목록을 받으면 다시 만들어지는 목록 머리 안에 두면 띄운 시트가 함께 사라져 화면이 바로 갖는다
 */
export function CatBadgeCelebration() {
  const { t } = useTranslation('achievement');
  const [{ data: badges }, { data: me }] = useSuspenseQueries({
    queries: [useGetCatBadgesQueryOptions(), useGetMeQueryOptions()],
  });
  const metSoFarCount = useCelebrateNewCats(me.id, badges);

  if (metSoFarCount === 0) {
    return null;
  }

  return (
    <Text size="b3" color="muted" align="center" className="px-4 pt-3">
      {t('catBadges.metSoFar', { count: metSoFarCount })}
    </Text>
  );
}

const GRID_COLUMN_COUNT = 3;

/** 시트 안의 새 고양이들. 하나면 크게, 여럿이면 나란히 보인다 */
function CatBadgeCelebrationCats({ badges }: { badges: readonly CatBadge[] }) {
  const { t } = useTranslation(['achievement', 'appIcon']);
  const [firstBadge] = badges;

  if (firstBadge != null && badges.length === 1) {
    return (
      <VStack align="center" gap={8} className="pb-2">
        <BottomSheet.Title>{t('achievement:catBadges.celebration.title')}</BottomSheet.Title>
        <EarnedBadgeImage source={getCatBadgeImage(firstBadge)} size={184} />
        <Text size="b1" weight="bold" align="center">
          {t(getCatBadgeNameKey(firstBadge))}
        </Text>
        <BottomSheet.Description>
          {t(getCatBadgeGoalKey(firstBadge), { count: firstBadge.targetCount })}
        </BottomSheet.Description>
      </VStack>
    );
  }

  return (
    <VStack gap={16} className="pb-2">
      <BottomSheet.Title>
        {t('achievement:catBadges.celebration.titleMany', { count: badges.length })}
      </BottomSheet.Title>
      <Grid columns={Math.min(badges.length, GRID_COLUMN_COUNT)} gap={12}>
        {badges.map((badge) => (
          <GridItem key={badge.id}>
            <VStack align="center" gap={4}>
              <EarnedBadgeImage source={getCatBadgeImage(badge)} size={96} />
              <Text size="b4" weight="semibold" align="center">
                {t(getCatBadgeNameKey(badge))}
              </Text>
            </VStack>
          </GridItem>
        ))}
      </Grid>
    </VStack>
  );
}
CatBadgeCelebration.Cats = CatBadgeCelebrationCats;

/** 시트 없이 한 줄로만 알릴 고양이 수를 돌려준다. 알릴 것이 없으면 0이다 */
function useCelebrateNewCats(accountId: string, badges: readonly CatBadge[]): number {
  const { t } = useTranslation('achievement');
  const storage = useStoredValueStorage(catBadgeCelebrationStoredValue);
  const openSheet = useOpenSheet();
  const isFocused = useIsFocused();
  // 아래에서 모두 본 것으로 적어도 이번에 연 동안은 한 줄이 남게 들어올 때 한 번만 읽는다
  const [firstCelebration] = useState(() =>
    CatBadgePolicy.getCelebration(
      badges,
      readStoredValue(storage, catBadgeCelebrationStoredValue, accountId),
    ),
  );

  const celebrate = useEffectEvent((shownBadges: readonly CatBadge[]) => {
    const celebration = CatBadgePolicy.getCelebration(
      shownBadges,
      readStoredValue(storage, catBadgeCelebrationStoredValue, accountId),
    );
    // 시트를 띄우기 전에 적어 배지마다 한 번만 나온다. 만난 고양이가 없어도 빈 목록을 적어야 다음에 여럿을 한꺼번에 만나도 축하한다
    writeStoredValue(
      storage,
      catBadgeCelebrationStoredValue,
      CatBadgePolicy.getAchievedIds(shownBadges),
      accountId,
    );
    if (celebration.type === 'celebrate') {
      openSheet(() => <CatBadgeCelebration.Cats badges={celebration.badges} />, {
        footer: (close) => (
          <Button onPress={() => close()}>{t('catBadges.celebration.confirm')}</Button>
        ),
      });
    }
  });

  // 가려진 탭에서 새로 받은 배지는 이 화면이 다시 보일 때 축하한다
  useEffect(() => {
    if (isFocused) {
      celebrate(badges);
    }
  }, [badges, isFocused]);

  return firstCelebration.type === 'catchUp' ? firstCelebration.badges.length : 0;
}
