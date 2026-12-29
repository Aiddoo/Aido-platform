import { useHaptics } from '@src/bootstrap/providers/di-context';
import { UserAvatar } from '@src/features/identity/user/components/user-avatar';
import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { todoCompletionWritesFilter } from '@src/features/planning/todo/queries/todo-cache';
import { ANIMATION } from '@src/shared/constants/animation';
import { formatRelativeTimeLabel } from '@src/shared/date/format/date-labels';
import { type Instant } from '@src/shared/date/instant';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useIsReduceMotionEnabled } from '@src/shared/hooks/use-is-reduce-motion-enabled';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import {
  Box,
  Button,
  HeartFilledIcon,
  HStack,
  InlineAlert,
  QueryErrorActions,
  type QueryErrorFallbackProps,
  Text,
  TextButton,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useIsMutating, useQuery, useSuspenseInfiniteQuery } from '@tanstack/react-query';
import type { Href } from 'expo-router';
import { type ComponentProps, type ReactNode, useEffect, useRef } from 'react';
import type { ViewStyle } from 'react-native';
import Animated, {
  type AnimatedStyle,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { match } from 'ts-pattern';

import {
  NudgeThanksPreviewPolicy,
  type NudgeThanksRecipient,
} from '../domains/nudge-thanks-preview.model';
import {
  useGetNudgeInteractionAvailabilityQueryOptions,
  useGetNudgeThanksPreviewInfiniteQueryOptions,
} from '../queries/todo-nudge.queries';

const VISIBLE_AVATAR_COUNT = 2;
const HEART_SPRING = { damping: 12, stiffness: 320 } as const;

/** 겹친 얼굴의 테두리는 카드 바탕과 같은 색이라야 얼굴이 나뉘어 보인다 */
const SURFACE_CLASS_NAME = {
  screen: { card: 'bg-surface', avatar: 'border-surface' },
  sheet: { card: 'bg-surface-secondary', avatar: 'border-surface-secondary' },
} as const;

type ThanksSummarySurface = keyof typeof SURFACE_CLASS_NAME;

interface ThanksSummaryRowProps {
  todoId: number;
  onOpenThanks: () => void;
  /** 카드를 놓는 바탕. 시트 바탕은 화면 카드와 색이 같다 */
  surface?: ThanksSummarySurface;
}

/** 두 번 조회해야 보일지 알아 로딩 자리를 잡지 않는다. 완료 저장 중에는 서버가 아직 완료 전이라 묻지 않는다 */
export function ThanksSummaryRow(props: ThanksSummaryRowProps) {
  const availability = useQuery(useGetNudgeInteractionAvailabilityQueryOptions());
  const isCompletionSaving =
    useIsMutating(todoCompletionWritesFilter({ todoId: props.todoId })) > 0;
  if (availability.data !== true || isCompletionSaving) {
    return null;
  }

  return <ThanksSummaryRow.Preview {...props} />;
}

function ThanksSummaryRowPreview({
  todoId,
  onOpenThanks,
  surface = 'screen',
}: ThanksSummaryRowProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const { data: thanksPreviewPages } = useSuspenseInfiniteQuery(
    useGetNudgeThanksPreviewInfiniteQueryOptions({ todoId }),
  );
  const preview = thanksPreviewPages.pages[0];
  const heartStyle = useThanksCelebration(preview?.thankedRecipientCount ?? 0);

  if (preview == null) {
    return null;
  }

  const { state, pendingRecipientCount } = NudgeThanksPreviewPolicy.getThanksSummary(preview);
  const thanksButtonLabel = t('interaction.thanksQuickActionLabel', {
    count: pendingRecipientCount,
  });

  return match(state)
    .with('NONE', () => null)
    .with('PENDING', () => (
      <ThanksSummaryCard
        surface={surface}
        left={<RecipientAvatars recipients={preview.items} surface={surface} />}
        contents={
          <>
            <CardTitle>
              {t('interaction.thanksPendingTitle', { count: pendingRecipientCount })}
            </CardTitle>
            <CardDescription>{t('interaction.thanksPendingDescription')}</CardDescription>
          </>
        }
        right={
          <Button size="md" accessibilityLabel={thanksButtonLabel} onPress={onOpenThanks}>
            <HeartFilledIcon
              width={fontScaledSize(16)}
              height={fontScaledSize(16)}
              colorClassName="text-accent-foreground"
            />
            <Button.Label>{t('interaction.thanksQuickAction')}</Button.Label>
          </Button>
        }
      />
    ))
    .with('SENT', () => (
      <ThanksSummaryCard
        surface={surface}
        left={<SentHeart style={heartStyle} />}
        contents={
          <>
            <CardTitle>
              {t('interaction.thanksSentTitle', { count: preview.thankedRecipientCount })}
            </CardTitle>
            <LastThankedAt lastThankedAt={preview.lastThankedAt} />
          </>
        }
      />
    ))
    .with('SENT_WITH_PENDING', () => (
      <ThanksSummaryCard
        surface={surface}
        left={<SentHeart style={heartStyle} />}
        contents={
          <>
            <CardTitle>
              {t('interaction.thanksSentTitle', { count: preview.thankedRecipientCount })}
            </CardTitle>
            <CardDescription>
              {t('interaction.thanksNewPendingDescription', { count: pendingRecipientCount })}
            </CardDescription>
          </>
        }
        right={
          <Button
            size="md"
            variant="secondary"
            accessibilityLabel={thanksButtonLabel}
            onPress={onOpenThanks}
          >
            {t('interaction.thanksSendMore')}
          </Button>
        }
      />
    ))
    .exhaustive();
}
ThanksSummaryRow.Preview = ThanksSummaryRowPreview;

interface ThanksSummaryRowErrorProps
  extends QueryErrorFallbackProps, Pick<ComponentProps<typeof InlineAlert>, 'className'> {
  /** 시트 안에서는 시트를 닫고 문의 화면으로 가도록 바꿔 준다 */
  onInquiry?: (href: Href) => void;
}

/** 고마움 보내기 입구라 숨기지 않고 같은 자리에 다시 시도·문의를 둔다. 다른 인라인 안내처럼 조용히 알린다 */
function ThanksSummaryRowError({ reset, onInquiry, className }: ThanksSummaryRowErrorProps) {
  const { t } = useTranslation(['todo', 'common']);

  return (
    <InlineAlert
      className={className}
      description={t('todo:interaction.thanksLoadFailed')}
      action={
        <HStack align="center" gap={16}>
          <TextButton size="sm" testID="thanks-summary-retry" onPress={reset}>
            {t('common:actions.retry')}
          </TextButton>
          <QueryErrorActions.Inquiry {...(onInquiry != null && { onPress: onInquiry })} />
        </HStack>
      }
    />
  );
}
ThanksSummaryRow.Error = ThanksSummaryRowError;

function useThanksCelebration(thankedRecipientCount: number) {
  const haptics = useHaptics();
  const isReducedMotion = useIsReduceMotionEnabled();
  const scale = useSharedValue(1);
  const previousCount = useRef(thankedRecipientCount);

  useEffect(() => {
    if (thankedRecipientCount <= previousCount.current) {
      previousCount.current = thankedRecipientCount;
      return;
    }
    previousCount.current = thankedRecipientCount;
    haptics.notify('success');
    if (isReducedMotion) {
      return;
    }
    scale.set(withSequence(withSpring(1.2, HEART_SPRING), withSpring(1, HEART_SPRING)));
  }, [thankedRecipientCount, isReducedMotion, scale, haptics]);

  return useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
}

interface ThanksSummaryCardProps {
  surface: ThanksSummarySurface;
  left: ReactNode;
  contents: ReactNode;
  /** 글자가 아주 크면 아래로 내려가 한 줄을 다 쓴다 */
  right?: ReactNode;
}

function ThanksSummaryCard({ surface, left, contents, right }: ThanksSummaryCardProps) {
  const { fontScale } = useFontScale();
  const isRightStacked = fontScale === 'xlarge';

  // 자리를 잡지 않고 받은 뒤에 나타나는 카드라 튀어나오지 않게 페이드로 들인다
  return (
    <Animated.View entering={FadeIn.duration(ANIMATION.durationMs.normal)}>
      <HStack
        align="center"
        gap={12}
        wrap={isRightStacked ? 'wrap' : 'nowrap'}
        className={cn('min-h-16 rounded-3xl py-3 pr-3 pl-4', SURFACE_CLASS_NAME[surface].card)}
      >
        {left}
        <VStack flex={1} gap={2} className="min-w-0">
          {contents}
        </VStack>
        {right != null && <Box className={cn(isRightStacked && 'w-full')}>{right}</Box>}
      </HStack>
    </Animated.View>
  );
}

function CardTitle({ children }: { children: string }) {
  return (
    <Text size="b3" weight="semibold" numberOfLines={2}>
      {children}
    </Text>
  );
}

function CardDescription({ children }: { children: string }) {
  return (
    <Text size="e1" color="muted">
      {children}
    </Text>
  );
}

interface RecipientAvatarsProps {
  recipients: NudgeThanksRecipient[];
  surface: ThanksSummarySurface;
}

function RecipientAvatars({ recipients, surface }: RecipientAvatarsProps) {
  const formatUserName = useFormatUserName();

  return (
    <HStack accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {recipients.slice(0, VISIBLE_AVATAR_COUNT).map((recipient, index) => (
        <Box key={recipient.id} className={cn(index > 0 && '-ml-2')}>
          <UserAvatar
            alt={formatUserName(recipient.name, 'friend')}
            className={cn('size-8 border-2', SURFACE_CLASS_NAME[surface].avatar)}
            profileImage={recipient.profileImage}
          />
        </Box>
      ))}
    </HStack>
  );
}

function SentHeart({ style }: { style: AnimatedStyle<ViewStyle> }) {
  const fontScaledSize = useFontScaledSize();

  return (
    <Box
      className="size-8 items-center justify-center rounded-full bg-accent-soft"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={style}>
        <HeartFilledIcon
          width={fontScaledSize(18)}
          height={fontScaledSize(18)}
          colorClassName="text-accent"
        />
      </Animated.View>
    </Box>
  );
}

function LastThankedAt({ lastThankedAt }: { lastThankedAt: Instant | null }) {
  const dateFormatContext = useDateFormatContext();
  const now = useMinuteNow();

  if (lastThankedAt == null) {
    return null;
  }

  return (
    <CardDescription>
      {formatRelativeTimeLabel(lastThankedAt, now, dateFormatContext)}
    </CardDescription>
  );
}
