import type { ViewCaptureHandle } from '@src/core/ports/view-capture-gateway';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { useTrack } from '@src/shared/analytics';
import { formatDateKeyRange, formatIsoWeekLabel } from '@src/shared/date/format/date-labels';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { CapturableView } from '@src/shared/infra/view-capture/capturable-view';
import {
  Box,
  DashedDivider,
  H4,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  ShareIcon,
  Spacing,
  Text,
  TextSkeleton,
  VStack,
} from '@src/shared/ui';
import { formatPercent } from '@src/shared/utils/number-format';
import { useSuspenseQueries } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { PressableFeedback, Skeleton } from 'heroui-native';
import { useRef } from 'react';

import { WeeklyAchievementPolicy } from '../domains/weekly-achievement.model';
import { useAchievementWeek } from '../hooks/use-achievement-params';
import { useShareViewCapture } from '../hooks/use-share-view-capture';
import { useGetWeeklyAchievementQueryOptions } from '../queries/achievement.queries';
import { getBadgeNameKey } from '../utils/badge-label.view-model';
import { BadgeIcon } from './badge-icon';
import { Certificate } from './certificate';

const CERTIFICATE_LINE_COUNT = 4;

export function WeeklyAchievementCertificate() {
  const fontScaledSize = useFontScaledSize();
  const [{ year, week }] = useAchievementWeek();
  const [{ data: achievement }, { data: user }] = useSuspenseQueries({
    queries: [useGetWeeklyAchievementQueryOptions({ year, week }), useGetMeQueryOptions()],
  });
  const { t } = useTranslation('achievement');
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();

  const { trackEvent } = useTrack();
  const viewShotRef = useRef<ViewCaptureHandle>(null);
  const badgeType = WeeklyAchievementPolicy.getBadgeType(achievement);
  const { shareCapture, isSharing } = useShareViewCapture({
    viewShotRef,
    onShare: () => trackEvent('badge_share_attempted', { badge_type: badgeType, year, week }),
  });

  return (
    <>
      <CapturableView ref={viewShotRef}>
        <Certificate
          subtitle={
            <Text size="b4" shade={6} weight="medium">
              {t(getBadgeNameKey(badgeType))}
            </Text>
          }
        >
          <Spacing size={16} />

          <VStack align="center" gap={8}>
            <BadgeIcon type={badgeType} size="large" />
          </VStack>

          <Spacing size={16} />

          <Certificate.Ornament />

          <Spacing size={16} />

          <VStack align="center" gap={4}>
            <Text size="e1" shade={5}>
              {t('card.nameLabel')}
            </Text>
            <Box className="border-b border-gray-3 px-8 pb-1">
              <H4
                weight="bold"
                align="center"
                lineBreakStrategyIOS="hangul-word"
                textBreakStrategy="highQuality"
              >
                {user.name}
              </H4>
            </Box>
          </VStack>

          <Spacing size={16} />

          <Text
            size="b3"
            shade={7}
            align="center"
            weight="medium"
            lineBreakStrategyIOS="hangul-word"
            textBreakStrategy="highQuality"
          >
            {t('card.certificate', {
              weekLabel: formatIsoWeekLabel(
                achievement.dateRange.startDate,
                todayKey,
                dateFormatContext,
              ),
              total: achievement.totalTodos,
              completed: achievement.completedTodos,
              rate: formatPercent(achievement.completionRate, dateFormatContext.locale),
            })}
          </Text>

          <Spacing size={20} />

          <DashedDivider />

          <Spacing size={14} />

          <VStack align="center" gap={2}>
            <Text size="e1" shade={5}>
              {formatDateKeyRange(
                achievement.dateRange.startDate,
                achievement.dateRange.endDate,
                todayKey,
                dateFormatContext,
              )}
            </Text>
          </VStack>
        </Certificate>
      </CapturableView>

      <Spacing size={8} />

      <PressableFeedback
        onPress={shareCapture}
        isDisabled={isSharing}
        className="flex-row items-center gap-1.5 self-end py-1"
      >
        <Text size="b3" shade={6} weight="medium">
          {t('card.share')}
        </Text>
        <ShareIcon
          width={fontScaledSize(16)}
          height={fontScaledSize(16)}
          colorClassName="text-gray-6"
        />
      </PressableFeedback>
    </>
  );
}

function WeeklyAchievementCertificateLoading() {
  return (
    <>
      <Certificate subtitle={<TextSkeleton size="b4" className="w-20" />}>
        <Spacing size={16} />

        <VStack align="center">
          <Skeleton className="size-20 rounded-full dark:bg-gray-2" />
        </VStack>

        <Spacing size={16} />

        <Certificate.Ornament />

        <Spacing size={16} />

        <VStack align="center" gap={4}>
          <TextSkeleton size="e1" className="w-10" />
          <Box className="border-b border-transparent px-8 pb-1">
            <TextSkeleton size="t3" className="w-32" />
          </Box>
        </VStack>

        <Spacing size={16} />

        <VStack align="center">
          {range(CERTIFICATE_LINE_COUNT).map((index) => (
            <TextSkeleton key={index} size="b3" className="w-full" />
          ))}
        </VStack>

        <Spacing size={20} />

        <DashedDivider />

        <Spacing size={14} />

        <VStack align="center">
          <TextSkeleton size="e1" className="w-40" />
        </VStack>
      </Certificate>

      <Spacing size={8} />

      <Box className="self-end py-1">
        <TextSkeleton size="b3" className="w-16" />
      </Box>
    </>
  );
}
WeeklyAchievementCertificate.Loading = WeeklyAchievementCertificateLoading;

function WeeklyAchievementCertificateError({ reset }: QueryErrorFallbackProps) {
  return (
    <Certificate>
      <Spacing size={16} />
      <QueryErrorFallback reset={reset} />
    </Certificate>
  );
}
WeeklyAchievementCertificate.Error = WeeklyAchievementCertificateError;
