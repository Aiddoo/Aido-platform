import aidoBannerImage from '@assets/images/aido_banner.webp';
import aidoNoBannerImage from '@assets/images/aido_no_banner.webp';
import { EntitlementPolicy } from '@src/features/billing/subscription/domains/entitlement.model';
import { useEntitlementGate } from '@src/features/billing/subscription/hooks/use-entitlement-gate';
import { useFormatRefillSentence } from '@src/features/billing/subscription/hooks/use-format-refill-sentence';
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
  VStack,
} from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { PressableFeedback, Skeleton } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';

const PAW_ICON_SIZE = 14;

/** 오늘 콕을 얼마나 더 보낼 수 있는지. 남은 횟수·초기화 시각은 서버 권한 스냅샷(NUDGE) 하나가 원본이다 */
export function NudgeLimitBanner() {
  const { t } = useTranslation(['todo', 'subscription']);
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());
  const gate = useEntitlementGate('NUDGE', { surface: 'poke_banner' });
  const formatRefillSentence = useFormatRefillSentence();
  const now = useMinuteNow();
  // 지난 초기화 시각의 0은 믿지 않는다
  const quota = EntitlementPolicy.getQuotaStatus(entitlements, 'NUDGE', now);
  const hasNudgedToday = EntitlementPolicy.findUsedCount(entitlements, 'NUDGE') !== 0;

  if (quota.type === 'used-up') {
    const refill = formatRefillSentence(entitlements, 'NUDGE', now);

    return (
      <PressableFeedback accessibilityRole="button" onPress={() => gate.promptIfBlocked()}>
        <Banner image={aidoNoBannerImage}>
          {/* 큰 글자나 좁은 칸에서는 글을 쪼개지 않고 프리미엄을 아래 줄로 내린다 */}
          <Box className="flex-1 flex-row flex-wrap items-center gap-x-3 gap-y-1 py-3">
            <VStack className="shrink grow">
              <Text size="b3" weight="semibold">
                {t('todo:nudge.limitSpentTitle')}
              </Text>
              {refill != null && (
                <Text size="e1" color="muted">
                  {refill}
                </Text>
              )}
            </VStack>
            <Text size="b4" weight="bold" color="accent">
              {t('subscription:upsell.premium')}
            </Text>
          </Box>
        </Banner>
      </PressableFeedback>
    );
  }

  return (
    <Banner image={aidoBannerImage}>
      <VStack flex={1} className="py-3">
        <Text size="b3" weight="semibold">
          <Trans
            t={t}
            i18nKey="todo:nudge.prompt"
            components={{ highlight: <Text size="b3" weight="bold" color="accent" /> }}
          />
        </Text>
        {quota.type === 'remaining' && hasNudgedToday ? (
          <Text size="e1" color="muted">
            {t('todo:nudge.remaining', { count: quota.count })}
          </Text>
        ) : (
          <NudgeHint />
        )}
      </VStack>
    </Banner>
  );
}

/** 발바닥이 무엇인지 아직 써 보지 않은 사람에게 그림으로 짚어 준다 */
function NudgeHint() {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(PAW_ICON_SIZE);

  return (
    <Text
      size="e1"
      color="muted"
      // Android는 한글을 음절에서 끊어 마지막 한 글자만 다음 줄에 남을 수 있다
      textBreakStrategy="balanced"
      accessibilityLabel={t('nudge.hintLabel')}
    >
      <Trans
        t={t}
        i18nKey="nudge.hint"
        components={{
          paw: <PawIcon width={iconSize} height={iconSize} colorClassName="text-accent" />,
        }}
      />
    </Text>
  );
}

interface BannerProps {
  image: ComponentProps<typeof Image>['source'];
  children: ReactNode;
}

function Banner({ image, children }: BannerProps) {
  return (
    <HStack align="center" gap={12} className="rounded-3xl bg-surface px-3">
      <Image source={image} className="size-18 self-end" contentFit="contain" />
      {children}
    </HStack>
  );
}

function NudgeLimitBannerLoading() {
  return (
    <HStack align="center" gap={12} className="rounded-3xl bg-surface px-3">
      <Skeleton className="size-18 rounded-full" />
      <VStack flex={1} className="py-3">
        <TextSkeleton size="b3" className="w-3/4" />
        <TextSkeleton size="e1" className="w-1/2" />
      </VStack>
    </HStack>
  );
}
NudgeLimitBanner.Loading = NudgeLimitBannerLoading;

function NudgeLimitBannerError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation('todo');

  return (
    <QueryErrorFallback.Inline
      message={t('nudge.statusUnavailable')}
      reset={reset}
      className="min-h-18 rounded-3xl bg-surface px-3"
    />
  );
}
NudgeLimitBanner.Error = NudgeLimitBannerError;
