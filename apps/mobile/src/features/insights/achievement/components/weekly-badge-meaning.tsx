import { formatDateKeyRange, formatIsoWeekLabel } from '@src/shared/date/format/date-labels';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { BottomSheet, HStack, Text, VStack } from '@src/shared/ui';
import { formatPercent } from '@src/shared/utils/number-format';

import {
  type WeeklyAchievement,
  WeeklyAchievementPolicy,
} from '../domains/weekly-achievement.model';
import {
  getBadgeImage,
  getBadgeMeaningKey,
  getBadgeNameKey,
} from '../utils/weekly-badge.view-model';
import { EarnedBadgeImage } from './earned-badge-image';

/** 지난 주 배지 하나의 뜻과 그 주의 숫자. 목록을 떠나지 않고 `useOpenSheet`로 띄운다 */
export function WeeklyBadgeMeaning({ achievement }: { achievement: WeeklyAchievement }) {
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
