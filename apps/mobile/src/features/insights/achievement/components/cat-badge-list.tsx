import { PROFILE_ICON_KEYS } from '@aido/api/vocabulary';
import { useTrack } from '@src/shared/analytics';
import { formatYearAwareDateLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowRightIcon,
  Grid,
  GridItem,
  HStack,
  Image,
  Meter,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { useRouter } from 'expo-router';
import { PressableFeedback, Skeleton, Surface } from 'heroui-native';

import { type CatBadge, CatBadgePolicy } from '../domains/cat-badge.model';
import { useGetCatBadgesQueryOptions } from '../queries/achievement.queries';
import {
  getCatBadgeGoalKey,
  getCatBadgeImage,
  getCatBadgeNameKey,
  getCatBadgeRemainingKey,
} from '../utils/cat-badge.view-model';

const COLUMN_COUNT = 3;
const LOADING_ITEM_COUNT = PROFILE_ICON_KEYS.length;

export function CatBadgeList() {
  const { t } = useTranslation('achievement');
  const router = useRouter();
  const { trackEvent } = useTrack();
  const { data: badges } = useSuspenseQuery(useGetCatBadgesQueryOptions());
  const nearest = CatBadgePolicy.findNearest(badges);
  const metCount = CatBadgePolicy.getAchievedIds(badges).length;

  // 시트를 여는 이동은 어느 고양이든 한 번만 쌓이게 목록이 가드 하나를 갖는다
  const openCatBadge = useSingleTap((badge: CatBadge) => {
    trackEvent('cat_badge_tapped', {
      cat_badge_id: badge.id,
      is_met: CatBadgePolicy.isAchieved(badge),
    });
    router.push({ pathname: '/cat-badges/[catBadgeId]', params: { catBadgeId: badge.id } });
  });

  return (
    <Surface className="gap-4 px-2">
      <HStack
        align="center"
        justify="between"
        className="px-2"
        accessible
        accessibilityRole="header"
        accessibilityLabel={t('catBadges.headerLabel', { count: metCount, total: badges.length })}
      >
        <Text size="b2" weight="bold">
          {t('catBadges.title')}
        </Text>
        <Text size="b3" color="muted" weight="semibold" className="tabular-nums">
          {t('catBadges.ratio', { current: metCount, target: badges.length })}
        </Text>
      </HStack>

      {nearest == null ? (
        <Text size="b3" color="muted" className="px-2">
          {t('catBadges.allMet', { count: metCount })}
        </Text>
      ) : (
        <CatBadgeList.Nearest badge={nearest} onPress={() => openCatBadge(nearest)} />
      )}

      <Grid columns={COLUMN_COUNT} gap={8}>
        {badges.map((badge) => (
          <GridItem key={badge.id}>
            <CatBadgeList.Item badge={badge} onPress={() => openCatBadge(badge)} />
          </GridItem>
        ))}
      </Grid>
    </Surface>
  );
}

interface CatBadgeListItemProps {
  badge: CatBadge;
  onPress: () => void;
}

/** 다음에 만날 고양이와 거기까지 남은 수 */
function CatBadgeListNearest({ badge, onPress }: CatBadgeListItemProps) {
  const { t } = useTranslation(['achievement', 'appIcon']);
  const fontScaledSize = useFontScaledSize();
  const remaining = t(getCatBadgeRemainingKey(badge), {
    count: CatBadgePolicy.getRemainingCount(badge),
  });

  return (
    <PressableFeedback
      className="flex-row items-center gap-3 rounded-field px-2 py-1"
      accessibilityRole="button"
      accessibilityLabel={t('achievement:catBadges.nearestLabel', {
        name: t(getCatBadgeNameKey(badge)),
        remaining,
      })}
      onPress={onPress}
    >
      <PressableFeedback.Highlight className="rounded-field" />
      <Image source={getCatBadgeImage(badge)} style={{ width: 52, height: 52 }} />
      <VStack flex={1} gap={8}>
        <Text size="b3" weight="semibold">
          {remaining}
        </Text>
        <Meter value={badge.currentCount} max={badge.targetCount} size="medium" />
      </VStack>
      <ArrowRightIcon
        width={fontScaledSize(16)}
        height={fontScaledSize(16)}
        colorClassName="text-muted"
      />
    </PressableFeedback>
  );
}
CatBadgeList.Nearest = CatBadgeListNearest;

function CatBadgeListItem({ badge, onPress }: CatBadgeListItemProps) {
  const { t } = useTranslation(['achievement', 'appIcon']);
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  const name = t(getCatBadgeNameKey(badge));
  const goal = t(getCatBadgeGoalKey(badge), { count: badge.targetCount });
  const metDate = CatBadgePolicy.isAchieved(badge)
    ? formatYearAwareDateLabel(badge.achievedAt, todayKey, dateFormatContext)
    : null;

  return (
    <PressableFeedback
      className="items-center gap-1 rounded-field px-1 py-2"
      accessibilityRole="button"
      accessibilityLabel={
        metDate == null
          ? t('achievement:catBadges.lockedLabel', {
              name,
              goal,
              remaining: t(getCatBadgeRemainingKey(badge), {
                count: CatBadgePolicy.getRemainingCount(badge),
              }),
            })
          : t('achievement:catBadges.metLabel', { name, goal, date: metDate })
      }
      onPress={onPress}
    >
      <PressableFeedback.Highlight className="rounded-field" />
      <Image source={getCatBadgeImage(badge)} className="aspect-square w-full max-w-26" />
      {/* 큰 글자에서는 "턱시도 고양이"가 두 줄이 된다 */}
      <Text
        size="b4"
        weight="semibold"
        align="center"
        color={metDate == null ? 'muted' : 'default'}
        numberOfLines={2}
      >
        {name}
      </Text>
      <Text size="e1" color="muted" align="center" className="tabular-nums">
        {metDate ??
          t('achievement:catBadges.ratio', {
            current: badge.currentCount,
            target: badge.targetCount,
          })}
      </Text>
    </PressableFeedback>
  );
}
CatBadgeList.Item = CatBadgeListItem;

function CatBadgeListLoading() {
  return (
    <Surface className="gap-4 px-2" accessibilityState={{ busy: true }}>
      <HStack align="center" justify="between" className="px-2">
        <TextSkeleton size="b2" className="w-24" />
        <TextSkeleton size="b3" className="w-8" />
      </HStack>
      <HStack align="center" gap={12} className="px-2 py-1">
        <Skeleton className="size-13 rounded-full" />
        <VStack flex={1} gap={8}>
          <TextSkeleton size="b3" className="w-32" />
          <Skeleton className="h-2 rounded-full" />
        </VStack>
      </HStack>
      <Grid columns={COLUMN_COUNT} gap={8}>
        {range(LOADING_ITEM_COUNT).map((index) => (
          <GridItem key={index}>
            <VStack align="center" gap={4} className="px-1 py-2">
              <Skeleton className="aspect-square w-full max-w-26 rounded-full" />
              <TextSkeleton size="b4" className="w-16" />
              <TextSkeleton size="e1" className="w-10" />
            </VStack>
          </GridItem>
        ))}
      </Grid>
    </Surface>
  );
}
CatBadgeList.Loading = CatBadgeListLoading;

function CatBadgeListError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation('achievement');

  return (
    <Surface>
      <QueryErrorFallback placement="inline" title={t('catBadges.loadFailed')} reset={reset} />
    </Surface>
  );
}
CatBadgeList.Error = CatBadgeListError;
