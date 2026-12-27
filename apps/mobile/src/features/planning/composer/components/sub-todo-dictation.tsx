import { TODO_LIMITS } from '@aido/api/vocabulary';
import { DictationButton } from '@src/features/voice/components/dictation-button';
import { truncateGraphemes } from '@src/shared/domains/text-limit.model';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import {
  getTextMetrics,
  getTouchTargetInset,
  HintPopoverContent,
  HStack,
  InfoIcon,
  MicIcon,
  Text,
} from '@src/shared/ui';
import { Popover, PressableFeedback } from 'heroui-native';
import { useState } from 'react';

interface SubTodoDictationProps {
  value: string;
  onChange: (title: string) => void;
}

export function SubTodoDictation({ value, onChange }: SubTodoDictationProps) {
  return (
    <>
      <SpeechTooltip />
      {/* 받아쓴 글은 손으로 줄이기 번거로워 한도까지만 담는다. 한도에 걸친 이모지는 반으로 자르지 않는다 */}
      <DictationButton
        value={value}
        onChange={(text) => onChange(truncateGraphemes(text, TODO_LIMITS.TITLE_MAX_LENGTH))}
      />
    </>
  );
}

function SpeechTooltip() {
  const fontScaledSize = useFontScaledSize();
  const { t } = useTranslation('todo');
  const { fontScale } = useFontScale();
  const [isOpen, setIsOpen] = useState(false);
  const verticalInset = getTouchTargetInset(getTextMetrics('e2', fontScale).lineHeight);

  return (
    <Popover isOpen={isOpen} onOpenChange={setIsOpen}>
      <Popover.Trigger asChild>
        <PressableFeedback
          hitSlop={{ top: verticalInset, bottom: verticalInset }}
          onPress={() => setIsOpen(true)}
          className="items-center justify-center"
        >
          <HStack gap={4} align="center">
            <Text size="e2" color="muted">
              {t('subTodo.voiceInput')}
            </Text>

            <InfoIcon
              width={fontScaledSize(16)}
              height={fontScaledSize(16)}
              colorClassName="text-muted"
              faceColorClassName="text-accent-face-muted"
            />
          </HStack>
        </PressableFeedback>
      </Popover.Trigger>
      <HintPopoverContent
        Icon={MicIcon}
        title={t('subTodo.voiceTitle')}
        description={t('subTodo.voiceHint')}
      />
    </Popover>
  );
}
