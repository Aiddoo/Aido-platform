import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import { getTextMetrics, Text, VStack } from '@src/shared/ui';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, type ScrollViewInstance } from 'react-native';

import { LISTENING_EXAMPLE_DELAY_MS } from '../constants/voice.constants';
import { VoiceTranscriptPolicy } from '../domains/voice-transcript.model';
import { useVoiceCaptureState } from '../hooks/use-voice-capture-state';
import type { VoiceCaptureStore } from '../stores/voice-capture.store';
import { HeardText } from './heard-text';

const MAX_LINES = 4;
const PROMPT_GAP = 2;

interface HeardWordsProps {
  store: Pick<VoiceCaptureStore, 'getSnapshot' | 'subscribe'>;
}

/** 듣는 동안 쌓이는 말. 글자가 와도 이 조각만 다시 그린다 */
export function HeardWords({ store }: HeardWordsProps) {
  const text = useVoiceCaptureState(store, ({ transcript }) =>
    VoiceTranscriptPolicy.getTranscriptText(transcript),
  );

  return text === '' ? <HeardWords.Prompt /> : <HeardWords.Lines>{text}</HeardWords.Lines>;
}

/** 아직 한마디도 들리지 않았다. 잠시 말이 없으면 말할 거리를 보기로 보인다 */
function HeardWordsPrompt() {
  const { t } = useTranslation('voice');
  const [isExampleShown, setIsExampleShown] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsExampleShown(true), LISTENING_EXAMPLE_DELAY_MS);

    return () => clearTimeout(timer);
  }, []);

  return (
    <VStack gap={PROMPT_GAP}>
      <Text size="b1" weight="bold">
        {t('listening.prompt')}
      </Text>
      <Text size="b4" color="muted">
        {isExampleShown ? t('listening.example') : t('listening.autoFinish')}
      </Text>
    </VStack>
  );
}
HeardWords.Prompt = HeardWordsPrompt;

/** 네 줄까지 자라고, 더 길면 방금 한 말이 보이게 끝으로 민다 */
function HeardWordsLines({ children }: { children: string }) {
  const { fontScale } = useFontScale();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const { lineHeight } = getTextMetrics('b1', fontScale);
  // 안내 두 줄이 첫 말로 바뀌는 순간 말풍선이 줄어들지 않는다
  const minHeight = lineHeight + PROMPT_GAP + getTextMetrics('b4', fontScale).lineHeight;

  return (
    <ScrollView
      ref={scrollRef}
      style={{ minHeight, maxHeight: lineHeight * MAX_LINES, flexGrow: 0 }}
      showsVerticalScrollIndicator={false}
      onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
    >
      <HeardText size="b1" weight="semibold">
        {children}
      </HeardText>
    </ScrollView>
  );
}
HeardWords.Lines = HeardWordsLines;
