import aidoBannerImage from '@assets/images/aido_banner.webp';
import aidoNoBannerImage from '@assets/images/aido_no_banner.webp';
import { EntitlementPolicy } from '@src/features/billing/subscription/domains/entitlement.model';
import { useEntitlementGate } from '@src/features/billing/subscription/hooks/use-entitlement-gate';
import { useGetEntitlementsQueryOptions } from '@src/features/billing/subscription/queries/entitlement.queries';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { Trans, useTranslation } from '@src/shared/i18n';
import {
  Box,
  HStack,
  Image,
  PawIcon,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Text,
  TextSkeleton,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQuery } from '@tanstack/react-query';
import { PressableFeedback, Skeleton } from 'heroui-native';
import type { ComponentProps } from 'react';

const PAW_ICON_SIZE = 18;

/** 오늘 콕을 얼마나 더 보낼 수 있는지. 남은 횟수·초기화 시각은 서버 권한 스냅샷(NUDGE) 하나가 원본이다 */
export function NudgeLimitBanner() {
  const { t } = useTranslation(['todo', 'subscription']);
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());
  const gate = useEntitlementGate('NUDGE', { surface: 'poke_banner' });
  // 지난 초기화 시각의 0은 믿지 않는다
  const quota = EntitlementPolicy.getQuotaStatus(entitlements, 'NUDGE', useMinuteNow());
  const hasNudgedToday = EntitlementPolicy.findUsedCount(entitlements, 'NUDGE') !== 0;

  if (quota.type === 'used-up') {
    return (
      <PressableFeedback accessibilityRole="button" onPress={() => gate.promptIfBlocked()}>
        <Banner className="pr-2">
          <Image source={aidoNoBannerImage} className="size-12 self-end" contentFit="contain" />
          <Text size="b3" weight="semibold" className="flex-1 py-2">
            {t('todo:nudge.limitSpentTitle')}
          </Text>
          <Box className="min-h-9 justify-center rounded-field bg-default px-3">
            <Text size="b3" weight="bold" color="accent">
              {t('subscription:upsell.premium')}
            </Text>
          </Box>
        </Banner>
      </PressableFeedback>
    );
  }

  return (
    <Banner>
      <Image source={aidoBannerImage} className="size-12 self-end" contentFit="contain" />
      {quota.type === 'remaining' && hasNudgedToday ? (
        <Text size="b3" weight="semibold" className="flex-1 py-2">
          {t('todo:nudge.remaining', { count: quota.count })}
        </Text>
      ) : (
        <NudgeHint />
      )}
    </Banner>
  );
}

/** 발바닥이 무엇인지 아직 써 보지 않은 사람에게 그림으로 짚어 준다 */
function NudgeHint() {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(PAW_ICON_SIZE);

  return (
    <HStack
      accessible
      accessibilityLabel={t('nudge.hintLabel')}
      align="center"
      gap={6}
      className="flex-1 flex-wrap py-2"
    >
      <Trans
        t={t}
        i18nKey="nudge.hint"
        components={{
          paw: <PawIcon width={iconSize} height={iconSize} colorClassName="text-accent" />,
          label: <Text size="b3" weight="semibold" />,
        }}
      />
    </HStack>
  );
}

function Banner({ className, ...props }: ComponentProps<typeof HStack>) {
  return (
    <HStack
      align="center"
      gap={10}
      className={cn('min-h-13.5 rounded-3xl bg-surface pr-3.5 pl-3', className)}
      {...props}
    />
  );
}

function NudgeLimitBannerLoading() {
  return (
    <Banner>
      <Skeleton className="size-8 rounded-full" />
      <TextSkeleton size="b3" className="w-1/2" />
    </Banner>
  );
}
NudgeLimitBanner.Loading = NudgeLimitBannerLoading;

function NudgeLimitBannerError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation('todo');

  return (
    <QueryErrorFallback.Inline
      message={t('nudge.statusUnavailable')}
      reset={reset}
      className="min-h-13.5 rounded-3xl bg-surface px-3"
    />
  );
}
NudgeLimitBanner.Error = NudgeLimitBannerError;
