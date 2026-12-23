import { TODO_LIMITS } from '@aido/api/vocabulary';
import { DictationButton } from '@src/features/voice/components/dictation-button';
import { truncateGraphemes } from '@src/shared/domains/text-limit.model';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { HintPopoverContent, HStack, InfoIcon, MicIcon, Text } from '@src/shared/ui';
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
      {/* 입력칸은 최대 길이를 막지만 받아쓴 글은 넘을 수 있어, 넘으면 조용히 전송이 멈추지 않게 자른다.
          한도에 걸친 이모지는 반으로 자르지 않고 그 앞까지 담는다 */}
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
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Popover isOpen={isOpen} onOpenChange={setIsOpen}>
      <Popover.Trigger asChild>
        <PressableFeedback onPress={() => setIsOpen(true)} className="items-center justify-center">
          <HStack gap={4} align="center">
            <Text size="e2" weight="medium" shade={6}>
              {t('subTodo.voiceInput')}
            </Text>

            <InfoIcon
              width={fontScaledSize(16)}
              height={fontScaledSize(16)}
              colorClassName="text-gray-6"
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
