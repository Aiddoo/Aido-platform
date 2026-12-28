import { refreshDailyCompletions } from '@src/features/planning/todo/queries/todo-cache';
import { useTrack } from '@src/shared/analytics';
import { formatDateKeyRange, formatIsoWeekLabel } from '@src/shared/date/format/date-labels';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useRefresh } from '@src/shared/hooks/use-refresh';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  Button,
  HStack,
  InfiniteList,
  ListRow,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  Text,
  TextSkeleton,
  TodoIllustration,
  useOpenSheet,
  VStack,
  BottomSheet,
} from '@src/shared/ui';
import { formatPercent } from '@src/shared/utils/number-format';
import { useQueryClient, useSuspenseInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { Link, useRouter } from 'expo-router';
import { Skeleton } from 'heroui-native';
import type { ReactElement } from 'react';

import {
  type WeeklyAchievement,
  WeeklyAchievementPolicy,
} from '../domains/weekly-achievement.model';
import { useAchievementYear } from '../hooks/use-achievement-params';
import { refreshWeeklyAchievements } from '../queries/achievement-cache';
import {
  useGetAchievementYearsQueryOptions,
  useGetWeeklyAchievementsInfiniteQueryOptions,
} from '../queries/achievement.queries';
import {
  getBadgeImage,
  getBadgeMeaningKey,
  getBadgeNameKey,
} from '../utils/weekly-badge.view-model';
import { BadgeIcon } from './badge-icon';
import { EarnedBadgeImage } from './earned-badge-image';

const LOADING_ROW_COUNT = 5;
const LIST_BOTTOM_SPACE = 32;

interface WeeklyAchievementListProps {
  /** 목록 위 요약. 읽는 동안·실패에도 같은 자리에 그려 목록 실패가 요약을 지우지 않는다 */
  header: ReactElement;
}

export function WeeklyAchievementList({ header }: WeeklyAchievementListProps) {
  const queryClient = useQueryClient();
  const { data: achievementYears } = useSuspenseQuery(useGetAchievementYearsQueryOptions());
  // 보이는 해는 기록 있는 연도를 받아야 정해진다
  const [year] = useAchievementYear(achievementYears);
  const {
    data: weeklyAchievements,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useSuspenseInfiniteQuery(useGetWeeklyAchievementsInfiniteQueryOptions({ year }));
  const [isRefreshing, handleRefresh] = useRefresh(() =>
    Promise.all([refreshWeeklyAchievements(queryClient), refreshDailyCompletions(queryClient)]),
  );

  return (
    <InfiniteList
      data={weeklyAchievements.items}
      keyExtractor={(item) => String(item.id)}
      // 화면이 아래 safe area를 빼지 않아 iOS가 탭 막대·홈 인디케이터만큼 끝을 띄우고 행은 유리 밑으로 스크롤된다
      contentInsetAdjustmentBehavior="automatic"
      contentContainerClassName="px-4"
      // 빈 안내만 칸을 채운다. 행이 있을 때도 채우면 짧은 목록이 iOS 자동 inset만큼 끌려 올라간 채 머문다
      contentContainerStyle={{
        flexGrow: weeklyAchievements.items.length === 0 ? 1 : 0,
        paddingBottom: LIST_BOTTOM_SPACE,
      }}
      ListHeaderComponent={header}
      renderItem={({ item }) => <WeeklyAchievementList.Item achievement={item} />}
      ListEmptyComponent={<WeeklyAchievementList.Empty />}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      isFetchNextPageError={isFetchNextPageError}
      fetchNextPage={fetchNextPage}
      refreshing={isRefreshing}
      onRefresh={handleRefresh}
    />
  );
}

function WeeklyAchievementListItem({ achievement }: { achievement: WeeklyAchievement }) {
  const { t } = useTranslation('achievement');
  const router = useRouter();
  const openSheet = useOpenSheet();
  const { trackEvent } = useTrack();
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  const badgeType = WeeklyAchievementPolicy.getBadgeType(achievement);
  const href = {
    pathname: '/achievements/[year]/[week]',
    params: { year: String(achievement.year), week: String(achievement.week) },
  } as const;

  const trackTap = () =>
    trackEvent('badge_item_tapped', {
      badge_type: badgeType,
      completion_rate: achievement.completionRate,
      year: achievement.year,
      week: achievement.week,
    });

  // 같은 상장이 겹쳐 쌓이지 않게 navigate로 연다
  const openCertificate = useNavigationTap(() => router.navigate(href));
  const openMeaning = useNavigationTap(async () => {
    trackTap();
    const answer = await openSheet<'certificate'>(
      () => <WeeklyAchievementList.BadgeMeaning achievement={achievement} />,
      {
        footer: (close) => (
          <Button onPress={() => close('certificate')}>{t('list.shareCertificate')}</Button>
        ),
      },
    );
    if (answer === 'certificate') {
      router.navigate(href);
    }
  });

  return (
    // 길게 누르면 상장을 미리 보고, 누르면 목록을 떠나지 않게 시트로 뜻을 보인다
    <Link
      href={href}
      asChild
      onPress={(event) => {
        event.preventDefault();
        openMeaning();
      }}
    >
      <Link.Trigger>
        {/* Link가 넘기는 누름 props를 ListRow가 그대로 받아 행 전체가 눌린다 */}
        <ListRow
          left={<BadgeIcon type={badgeType} size="small" />}
          contents={
            <ListRow.Texts
              type="2RowTypeA"
              top={formatIsoWeekLabel(achievement.dateRange.startDate, todayKey, dateFormatContext)}
              topProps={{ weight: 'semibold' }}
              bottom={t('list.periodWithCompletedRatio', {
                period: formatDateKeyRange(
                  achievement.dateRange.startDate,
                  achievement.dateRange.endDate,
                  todayKey,
                  dateFormatContext,
                ),
                completed: achievement.completedTodos,
                total: achievement.totalTodos,
              })}
            />
          }
          right={
            <HStack align="center" gap={4}>
              <Text size="b3" color="accent" weight="semibold">
                {formatPercent(achievement.completionRate, dateFormatContext.locale)}
              </Text>
              <ListRow.Arrow />
            </HStack>
          }
          verticalPadding="medium"
        />
      </Link.Trigger>
      <Link.Preview />
      <Link.Menu>
        <Link.MenuAction
          icon="rosette"
          onPress={() => {
            trackTap();
            openCertificate();
          }}
        >
          {t('list.openCertificate')}
        </Link.MenuAction>
      </Link.Menu>
    </Link>
  );
}
WeeklyAchievementList.Item = WeeklyAchievementListItem;

function WeeklyAchievementListLoading({ header }: WeeklyAchievementListProps) {
  return (
    <VStack className="px-4">
      {header}
      {range(LOADING_ROW_COUNT).map((index) => (
        <ListRow
          key={index}
          left={<Skeleton className="size-12 rounded-full" />}
          contents={<ListRow.Texts.Loading type="2RowTypeA" />}
          right={<TextSkeleton size="b3" className="w-12" />}
          verticalPadding="medium"
        />
      ))}
    </VStack>
  );
}
WeeklyAchievementList.Loading = WeeklyAchievementListLoading;

function WeeklyAchievementListError({
  reset,
  header,
}: QueryErrorFallbackProps & WeeklyAchievementListProps) {
  return (
    <VStack flex={1} className="px-4">
      {header}
      <QueryErrorFallback placement="inline" reset={reset} />
    </VStack>
  );
}
WeeklyAchievementList.Error = WeeklyAchievementListError;

function WeeklyAchievementListEmpty() {
  const { t } = useTranslation('achievement');

  return (
    <Result
      icon={<TodoIllustration size="block" />}
      placement="inline"
      title={t('list.emptyRecordTitle')}
    />
  );
}
WeeklyAchievementList.Empty = WeeklyAchievementListEmpty;

/** 지난 주 배지 하나의 뜻과 그 주의 숫자. 목록을 떠나지 않고 `useOpenSheet`로 띄운다 */
function WeeklyAchievementListBadgeMeaning({ achievement }: { achievement: WeeklyAchievement }) {
  const { t } = useTranslation('achievement');
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  const badgeType = WeeklyAchievementPolicy.getBadgeType(achievement);
  const { startDate, endDate } = achievement.dateRange;

  return (
    <VStack align="center" gap={8} className="pb-2">
      <EarnedBadgeImage source={getBadgeImage(badgeType)} size={148} />
      <BottomSheet.Title>{t(getBadgeNameKey(badgeType))}</BottomSheet.Title>
      <BottomSheet.Description>{t(getBadgeMeaningKey(badgeType))}</BottomSheet.Description>
      <HStack align="baseline" gap={8} className="pt-1">
        <Text size="t2" weight="bold" className="tabular-nums">
          {formatPercent(achievement.completionRate, dateFormatContext.locale)}
        </Text>
        <Text size="b3" color="muted" weight="semibold" className="tabular-nums">
          {t('thisWeek.ratio', {
            completed: achievement.completedTodos,
            total: achievement.totalTodos,
          })}
        </Text>
      </HStack>
      <Text size="b4" color="muted" align="center">
        {t('card.weekWithPeriod', {
          weekLabel: formatIsoWeekLabel(startDate, todayKey, dateFormatContext),
          period: formatDateKeyRange(startDate, endDate, todayKey, dateFormatContext),
        })}
      </Text>
    </VStack>
  );
}
WeeklyAchievementList.BadgeMeaning = WeeklyAchievementListBadgeMeaning;
