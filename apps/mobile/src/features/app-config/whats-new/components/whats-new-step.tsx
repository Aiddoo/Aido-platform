import { ANIMATION } from '@src/shared/constants/animation';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useIsReduceMotionEnabled } from '@src/shared/hooks/use-is-reduce-motion-enabled';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowRightIcon,
  Box,
  H3,
  HStack,
  IconCircle,
  STACK_CLOSE_ICON,
  Spacing,
  type StyledIcon,
  Text,
  VStack,
  WordWrapText,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { Stack } from 'expo-router';
import { Chip, PressableFeedback } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';
import { ScrollView } from 'react-native';
import Animated, { FadeIn, FadeInDown, ReduceMotion } from 'react-native-reanimated';

/** 큰 글꼴에서도 예시 화면이 알아볼 만큼 남는 높이. 더 줄면 글이 아니라 스크롤로 넘긴다 */
const MEDIA_MIN_HEIGHT = 240;
/** iPad에서 예시만 화면 높이만큼 늘어나 휑해지지 않게 폰에서 보이는 크기로 묶는다 */
const MEDIA_MAX_HEIGHT = 560;
const FEATURE_ICON_CIRCLE_SIZE = 40;
// 원(FEATURE_ICON_CIRCLE_SIZE 40) 안 글리프라 원의 약 55%에 맞추고 아이콘 단계를 따르지 않는다
const FEATURE_ICON_SIZE = 22;
/** 제자리 가까이에서 살짝 떠올라 옆의 예시와 겹치지 않는다 */
const REVEAL = FadeInDown.duration(ANIMATION.durationMs.slow)
  .withInitialValues({ translateY: 8 })
  .reduceMotion(ReduceMotion.System);

interface WhatsNewStepProps {
  media: ReactNode;
  title: string;
  description: string;
  /** 설명과 다른 이야기를 덧붙이는 한 줄 */
  note?: string;
  /** 그림만 있는 장면은 더 줄여 작은 화면에서도 제목이 아래 버튼에 밀리지 않게 한다 */
  mediaMinHeight?: number;
}

/** 큰 글꼴이나 작은 화면에서는 미디어가 먼저 줄고, 그래도 넘치면 스크롤해 설명 끝까지 읽는다 */
export function WhatsNewStep({
  media,
  title,
  description,
  note,
  mediaMinHeight = MEDIA_MIN_HEIGHT,
}: WhatsNewStepProps) {
  const isReducedMotion = useIsReduceMotionEnabled();

  return (
    <Animated.View
      entering={isReducedMotion ? undefined : FadeIn.duration(ANIMATION.durationMs.normal)}
      style={{ flex: 1 }}
    >
      <ScrollView
        alwaysBounceVertical={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
      >
        <Box flex={1} style={{ minHeight: mediaMinHeight, maxHeight: MEDIA_MAX_HEIGHT }}>
          {media}
        </Box>

        <Spacing size={24} />

        <H3 textBreakStrategy="highQuality">{title}</H3>

        <Spacing size={6} />

        <Text size="b3" color="muted" textBreakStrategy="highQuality">
          {description}
        </Text>

        {note != null && (
          <>
            <Spacing size={8} />

            <Text size="b4" color="muted" textBreakStrategy="highQuality">
              {note}
            </Text>
          </>
        )}

        <Spacing size={4} />
      </ScrollView>
    </Animated.View>
  );
}

interface HeaderProps {
  isNew: boolean;
  /** 패치 노트의 버전 */
  version: string;
  onClose: () => void;
}

/** 닫기는 흐름형 화면 규칙대로 네이티브 헤더 오른쪽(Duo 레일 포함)에 두고, 본문에는 새 기능 표시와 버전만 둔다 */
function WhatsNewStepHeader({ isNew, version, onClose }: HeaderProps) {
  const { t } = useTranslation(['whatsNew', 'common']);

  return (
    <>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={STACK_CLOSE_ICON}
          accessibilityLabel={t('common:actions.close')}
          onPress={onClose}
        />
      </Stack.Toolbar>
      <HStack align="center" gap={8}>
        {isNew && (
          <Chip size="sm" variant="soft">
            <Chip.Label>{t('list.newBadge')}</Chip.Label>
          </Chip>
        )}
        <Text size="e1" color="muted" accessibilityLabel={t('list.versionLabel', { version })}>
          {t('list.version', { version })}
        </Text>
      </HStack>
    </>
  );
}
WhatsNewStep.Header = WhatsNewStepHeader;

interface StageProps extends Omit<ComponentProps<typeof Box>, 'children'> {
  children: ReactNode;
}

function WhatsNewStepStage({ children, className, ...boxProps }: StageProps) {
  const { t } = useTranslation('whatsNew');

  return (
    <Box
      flex={1}
      className={cn('overflow-hidden rounded-3xl bg-accent-soft px-3 pt-3', className)}
      {...boxProps}
    >
      <Chip size="sm" variant="secondary" className="self-start bg-background/70">
        <Chip.Label className="text-muted">{t('stage.badge')}</Chip.Label>
      </Chip>
      <Spacing size={8} />
      <Box flex={1} className="overflow-hidden rounded-t-3xl bg-background">
        {/* 예시가 길어도 무대 높이를 늘리지 않고 잘린다. 늘면 큰 글꼴에서 제목·설명이 화면 밖으로 밀린다 */}
        <Box className="absolute inset-0 px-4 pt-2">
          <Box className="h-1 w-9 self-center rounded-full bg-separator" />
          <Spacing size={12} />
          {children}
        </Box>
      </Box>
    </Box>
  );
}
WhatsNewStep.Stage = WhatsNewStepStage;

interface RevealProps {
  isVisible: boolean;
  children: ReactNode;
}

/** 대본이 닿으면 한 번 떠오른다. 떠오르기 전에도 자리를 잡아 둬 옆의 예시가 밀리지 않는다 */
function WhatsNewStepReveal({ isVisible, children }: RevealProps) {
  return (
    <Animated.View
      key={isVisible ? 'shown' : 'hidden'}
      entering={isVisible ? REVEAL : undefined}
      aria-hidden={!isVisible}
      style={{ opacity: isVisible ? 1 : 0 }}
    >
      {children}
    </Animated.View>
  );
}
WhatsNewStep.Reveal = WhatsNewStepReveal;

interface FeatureCardProps extends Omit<
  ComponentProps<typeof PressableFeedback>,
  'children' | 'onPress'
> {
  /** 갈 곳을 알아보게 하는 그림 하나. 단색 아이콘은 `WhatsNewStep.FeatureIcon`에 담는다 */
  icon: ReactNode;
  title: string;
  description: string;
  onPress: () => void;
}

/** 소개와 마무리가 같은 카드로 이어진다. 바탕은 놓인 면에 따라 쓰는 쪽이 정한다 */
function WhatsNewStepFeatureCard({
  icon,
  title,
  description,
  onPress,
  className,
  ...pressableProps
}: FeatureCardProps) {
  const fontScaledSize = useFontScaledSize();
  const handlePress = useSingleTap(onPress);

  return (
    <PressableFeedback
      accessibilityRole="button"
      onPress={handlePress}
      className={cn('rounded-3xl bg-surface p-4', className)}
      {...pressableProps}
    >
      <HStack gap={12} align="center">
        {icon}
        <VStack flex={1} gap={4}>
          <Text size="b3" weight="semibold" textBreakStrategy="highQuality">
            {title}
          </Text>
          <WordWrapText size="e1" color="muted">
            {description}
          </WordWrapText>
        </VStack>
        <ArrowRightIcon
          width={fontScaledSize(16)}
          height={fontScaledSize(16)}
          colorClassName="text-outline"
        />
      </HStack>
    </PressableFeedback>
  );
}
WhatsNewStep.FeatureCard = WhatsNewStepFeatureCard;

function WhatsNewStepFeatureIcon({ Icon }: { Icon: StyledIcon }) {
  const fontScaledSize = useFontScaledSize();

  return (
    <IconCircle
      className="bg-accent/10"
      style={{
        width: fontScaledSize(FEATURE_ICON_CIRCLE_SIZE),
        height: fontScaledSize(FEATURE_ICON_CIRCLE_SIZE),
      }}
      icon={
        <Icon
          width={fontScaledSize(FEATURE_ICON_SIZE)}
          height={fontScaledSize(FEATURE_ICON_SIZE)}
          colorClassName="text-foreground"
        />
      }
    />
  );
}
WhatsNewStep.FeatureIcon = WhatsNewStepFeatureIcon;
