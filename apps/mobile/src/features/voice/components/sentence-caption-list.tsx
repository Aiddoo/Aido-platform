import { FlashList } from '@shopify/flash-list';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { Box, FlagIcon, HStack, Text, VStack, WordWrapText } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { PressableFeedback } from 'heroui-native';
import type { ComponentProps } from 'react';
import { match } from 'ts-pattern';

import type { VoiceNoteSentence } from '../domains/voice-note.model';
import { formatMediaTime } from '../utils/media-time.view-model';
import { getCaptionTextParts } from '../utils/voice-caption.view-model';

const AUTOSCROLL_THRESHOLD = 0.2;
/** "0:00"이 들어가는 너비. 한 시간을 넘지 않는 시각이라 다섯 자까지다 */
const TIME_COLUMN_WIDTH = 40;

type CaptionItem =
  | { type: 'sentence'; sentence: VoiceNoteSentence; index: number }
  | { type: 'interim'; text: string };

function CaptionSeparator() {
  return <Box className="h-2" />;
}

interface SentenceCaptionListProps {
  sentences: readonly VoiceNoteSentence[];
  interimText?: string;
  isLive?: boolean;
  activeSentenceIndex?: number;
  onPressSentence?: (sentence: VoiceNoteSentence) => void;
  contentBottomInset?: number;
  className?: string;
}

export function SentenceCaptionList({
  sentences,
  interimText,
  isLive = false,
  activeSentenceIndex,
  onPressSentence,
  contentBottomInset = 0,
  className,
}: SentenceCaptionListProps) {
  const { t } = useTranslation('voiceNote');
  const timeColumnWidth = useFontScaledSize()(TIME_COLUMN_WIDTH);
  const items: CaptionItem[] = [
    ...sentences.map((sentence, index): CaptionItem => ({ type: 'sentence', sentence, index })),
    ...(interimText != null && interimText !== ''
      ? [{ type: 'interim', text: interimText } satisfies CaptionItem]
      : []),
  ];

  const hasLowConfidenceWords = sentences.some(
    ({ lowConfidenceWords }) => lowConfidenceWords.length > 0,
  );

  return (
    <Box className={className}>
      {hasLowConfidenceWords && (
        <Text size="e1" color="muted" className="mb-2" testID="caption-low-confidence-hint">
          {t('captions.lowConfidenceHint')}
        </Text>
      )}
      <Box className="flex-1">
        <FlashList
          data={items}
          keyExtractor={(item) =>
            match(item)
              .with({ type: 'sentence' }, ({ sentence, index }) => `${index}:${sentence.startMs}`)
              .with({ type: 'interim' }, () => 'interim')
              .exhaustive()
          }
          getItemType={(item) => item.type}
          contentContainerStyle={{ paddingBottom: contentBottomInset }}
          maintainVisibleContentPosition={
            isLive
              ? {
                  autoscrollToBottomThreshold: AUTOSCROLL_THRESHOLD,
                  startRenderingFromBottom: true,
                }
              : undefined
          }
          ItemSeparatorComponent={CaptionSeparator}
          ListEmptyComponent={
            <Text size="b3" color="muted" align="center">
              {t('captions.empty')}
            </Text>
          }
          renderItem={({ item }) =>
            match(item)
              .with({ type: 'sentence' }, ({ sentence, index }) => (
                <SentenceCaptionList.Card
                  sentence={sentence}
                  isSelected={index === activeSentenceIndex}
                  onPress={onPressSentence == null ? undefined : () => onPressSentence(sentence)}
                />
              ))
              .with({ type: 'interim' }, ({ text }) => (
                <HStack gap={8} className="items-start px-3 py-1">
                  <Box style={{ width: timeColumnWidth }} />
                  <WordWrapText size="b1" color="muted" className="flex-1">
                    {text}
                  </WordWrapText>
                </HStack>
              ))
              .exhaustive()
          }
        />
      </Box>
    </Box>
  );
}

interface SentenceCaptionListCardProps extends Omit<
  ComponentProps<typeof PressableFeedback>,
  'children' | 'accessibilityLabel'
> {
  sentence: VoiceNoteSentence;
  /** 지금 들리는 문장 */
  isSelected: boolean;
}

/** 시각은 왼쪽 고정 열에 서고 중요 표시는 그 아래에 온다. `onPress`가 있으면 누르는 버튼이 된다 */
function SentenceCaptionListCard({
  sentence,
  isSelected,
  onPress,
  className,
  ...pressableProps
}: SentenceCaptionListCardProps) {
  const { t } = useTranslation('voiceNote');
  const fontScaledSize = useFontScaledSize();
  const time = formatMediaTime(sentence.startMs);

  return (
    <PressableFeedback
      accessibilityRole={onPress == null ? undefined : 'button'}
      accessibilityLabel={onPress == null ? undefined : t('captions.playFrom', { time })}
      isDisabled={onPress == null}
      onPress={onPress}
      className={cn('rounded-3xl px-3 py-1', isSelected && 'bg-accent-soft', className)}
      {...pressableProps}
    >
      <HStack gap={8} className="items-start">
        <VStack gap={4} style={{ width: fontScaledSize(TIME_COLUMN_WIDTH) }}>
          <Text size="b4" color={isSelected ? 'accent' : 'muted'} className="tabular-nums">
            {time}
          </Text>
          {sentence.isBookmarked && (
            <Box className="size-5 items-center justify-center rounded-full bg-accent">
              <FlagIcon
                colorClassName="text-accent-foreground"
                width={12}
                height={12}
                accessibilityLabel={t('captions.marked')}
              />
            </Box>
          )}
        </VStack>
        <WordWrapText size="b1" className="flex-1">
          {getCaptionTextParts(sentence.text, sentence.lowConfidenceWords).map(
            ({ text, isLowConfidence }) => ({
              text,
              isUnderlined: isLowConfidence,
              testID: isLowConfidence ? 'caption-low-confidence-word' : undefined,
            }),
          )}
        </WordWrapText>
      </HStack>
    </PressableFeedback>
  );
}
SentenceCaptionList.Card = SentenceCaptionListCard;
