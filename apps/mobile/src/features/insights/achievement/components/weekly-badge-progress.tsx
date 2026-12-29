import { useGetDailyCompletionsInRangeQueriesOptions } from '@src/features/planning/todo/queries/todo.queries';
import { getIsoWeekDateRange } from '@src/shared/date/date-key';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  HStack,
  Meter,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { useSuspenseQueries } from '@tanstack/react-query';
import { Skeleton, Surface } from 'heroui-native';
import { match } from 'ts-pattern';

import type { BadgeType } from '../domains/weekly-achievement.model';
import { createWeeklyProgress, WeeklyProgressPolicy } from '../domains/weekly-progress.model';
import { getBadgeNameKey } from '../utils/weekly-badge.view-model';
import { BadgeIcon } from './badge-icon';

/** 이번 주에 무엇을 몇 개 더 끝내면 어떤 배지인지. 월요일에 받을 배지의 앞면이다 */
export function WeeklyBadgeProgress() {
  const { t } = useTranslation('achievement');
  const todayKey = useTodayKey();
  const week = getIsoWeekDateRange(todayKey);
  const completionsByDate = useSuspenseQueries(useGetDailyCompletionsInRangeQueriesOptions(week));
  const progress = createWeeklyProgress({
    endDate: week.endDate,
    days: Object.values(completionsByDate ?? {}),
  });
  const { totalTodos, completedTodos } = progress;
  const goalTodos = WeeklyProgressPolicy.getGoalTodos(progress);
  const daysLeft = WeeklyProgressPolicy.getDaysLeft(progress, todayKey);

  return (
    <Surface className="gap-4" testID="weekly-badge-progress">
      {match(WeeklyProgressPolicy.getNextGoal(progress))
        .with({ type: 'noTodos' }, () => (
          <WeeklyBadgeProgress.Goal
            badgeType="completed"
            isLocked
            title={t('thisWeek.noTodos')}
            description={t('thisWeek.noTodosDescription')}
          />
        ))
        .with({ type: 'next' }, ({ badgeType, remainingCount }) => (
          <WeeklyBadgeProgress.Goal
            badgeType={badgeType}
            isLocked
            title={t('thisWeek.remaining', {
              count: remainingCount,
              name: t(getBadgeNameKey(badgeType)),
            })}
            description={
              daysLeft === 0 ? t('thisWeek.lastDay') : t('thisWeek.daysLeft', { count: daysLeft })
            }
          />
        ))
        .with({ type: 'allDone' }, () => (
          <WeeklyBadgeProgress.Goal
            badgeType="perfect"
            title={t('thisWeek.allDone')}
            description={t('thisWeek.allDoneDescription', { name: t(getBadgeNameKey('perfect')) })}
          />
        ))
        .exhaustive()}

      {0 < totalTodos && (
        <HStack align="center" gap={12}>
          <Meter value={completedTodos} maximum={goalTodos} size="md" className="flex-1" />
          <Text size="b4" weight="semibold" color="muted" className="tabular-nums">
            {t('thisWeek.ratio', { completed: completedTodos, total: goalTodos })}
          </Text>
        </HStack>
      )}
    </Surface>
  );
}

interface WeeklyBadgeProgressGoalProps {
  badgeType: BadgeType;
  title: string;
  description: string;
  /** 아직 닿지 않은 배지 */
  isLocked?: boolean;
}

function WeeklyBadgeProgressGoal({
  badgeType,
  title,
  description,
  isLocked = false,
}: WeeklyBadgeProgressGoalProps) {
  return (
    <HStack align="center" gap={16}>
      <BadgeIcon type={badgeType} size="large" isLocked={isLocked} />
      <VStack flex={1} gap={4}>
        <Text size="b1" weight="bold" textBreakStrategy="highQuality">
          {title}
        </Text>
        <Text size="b4" color="muted">
          {description}
        </Text>
      </VStack>
    </HStack>
  );
}
WeeklyBadgeProgress.Goal = WeeklyBadgeProgressGoal;

function WeeklyBadgeProgressLoading() {
  return (
    <Surface className="gap-4" accessibilityState={{ busy: true }}>
      <HStack align="center" gap={16}>
        <Skeleton className="size-22 rounded-full" />
        <VStack flex={1} gap={4}>
          <VStack>
            <TextSkeleton size="b1" className="w-28" />
            <TextSkeleton size="b1" className="w-32" />
          </VStack>
          <TextSkeleton size="b4" className="w-20" />
        </VStack>
      </HStack>
      <HStack align="center" gap={12}>
        <Skeleton className="h-2 flex-1 rounded-full" />
        <TextSkeleton size="b4" className="w-8" />
      </HStack>
    </Surface>
  );
}
WeeklyBadgeProgress.Loading = WeeklyBadgeProgressLoading;

function WeeklyBadgeProgressError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation('achievement');

  return (
    <Surface>
      <QueryErrorFallback.Inline message={t('thisWeek.loadFailed')} reset={reset} />
    </Surface>
  );
}
WeeklyBadgeProgress.Error = WeeklyBadgeProgressError;
