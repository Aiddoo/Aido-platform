import type { ViewCaptureHandle } from '@src/core/ports/view-capture-gateway';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { useTrack } from '@src/shared/analytics';
import { formatDateKeyRange, formatIsoWeekLabel } from '@src/shared/date/format/date-labels';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { CapturableView } from '@src/shared/infra/view-capture/capturable-view';
import {
  Box,
  H4,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  Spacing,
  Text,
  TextSkeleton,
  VStack,
  SearchIllustration,
} from '@src/shared/ui';
import { formatPercent } from '@src/shared/utils/number-format';
import { useSuspenseQueries } from '@tanstack/react-query';
import { range } from 'es-toolkit';
import { useRouter } from 'expo-router';
import { Separator, Skeleton } from 'heroui-native';
import { useRef } from 'react';

import { isWeeklyAchievementNotFoundError } from '../domains/achievement.error';
import { WeeklyAchievementPolicy } from '../domains/weekly-achievement.model';
import { useAchievementWeek } from '../hooks/use-achievement-params';
import { useShareViewCapture } from '../hooks/use-share-view-capture';
import { useGetWeeklyAchievementQueryOptions } from '../queries/achievement.queries';
import { getBadgeNameKey } from '../utils/weekly-badge.view-model';
import { BadgeIcon } from './badge-icon';
import { Certificate } from './certificate';

const CERTIFICATE_LINE_COUNT = 4;

export function WeeklyAchievementCertificate() {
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
            <Text size="b4" color="muted">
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
            <Text size="e1" color="muted">
              {t('card.nameLabel')}
            </Text>
            <Box className="border-b border-separator px-8 pb-1">
              <H4 align="center" textBreakStrategy="highQuality">
                {user.name}
              </H4>
            </Box>
          </VStack>

          <Spacing size={16} />

          <Text size="b3" color="muted" align="center" textBreakStrategy="highQuality">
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

          <Separator />

          <Spacing size={14} />

          <VStack align="center" gap={2}>
            <Text size="e1" color="muted">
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

      <Certificate.ShareButton isDisabled={isSharing} onPress={shareCapture} />
    </>
  );
}

function WeeklyAchievementCertificateLoading() {
  return (
    <>
      <Certificate subtitle={<TextSkeleton size="b4" className="w-20" />}>
        <Spacing size={16} />

        <VStack align="center">
          <Skeleton className="size-22 rounded-full" />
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

        <Separator />

        <Spacing size={14} />

        <VStack align="center">
          <TextSkeleton size="e1" className="w-40" />
        </VStack>
      </Certificate>

      <Spacing size={8} />

      <Certificate.ShareButton.Loading />
    </>
  );
}
WeeklyAchievementCertificate.Loading = WeeklyAchievementCertificateLoading;

/** 배지를 받지 못한 주는 목록으로 보내고, 그 밖의 실패는 다시 시도를 준다. 예전 알림·링크가 기록 없는 주를 열 때 보인다 */
function WeeklyAchievementCertificateError({ error, reset }: QueryErrorFallbackProps) {
  const router = useRouter();
  const { t } = useTranslation('achievement');

  if (isWeeklyAchievementNotFoundError(error)) {
    return (
      <Result
        testID="weekly-achievement-not-found"
        icon={<SearchIllustration size="block" />}
        placement="inline"
        title={t('notFound.title')}
        button={
          <Result.Button onPress={() => router.dismissTo('/achievements')}>
            {t('notFound.backToList')}
          </Result.Button>
        }
      />
    );
  }

  return (
    <Certificate>
      <QueryErrorFallback placement="inline" reset={reset} />
    </Certificate>
  );
}
WeeklyAchievementCertificate.Error = WeeklyAchievementCertificateError;
