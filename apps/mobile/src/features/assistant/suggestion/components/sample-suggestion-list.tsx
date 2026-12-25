import { AI_SUGGESTION_LIMITS, DAYS_OF_WEEK } from '@aido/api/vocabulary';
import { useInlinePremiumGate } from '@src/features/billing/subscription/hooks/use-inline-premium-gate';
import {
  selectTimeFormat,
  useGetPreferenceQueryOptions,
} from '@src/features/identity/preference/queries/preference.queries';
import { useTranslation } from '@src/shared/i18n';
import { Box, Button, VStack } from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';
import { Chip, Surface } from 'heroui-native';

import type { AiSuggestion } from '../domains/ai-suggestion.model';
import { SuggestionRow } from './suggestion-row';
import { SuggestionStatus } from './suggestion-status';

/** 서버에 없는 제안이라 처리 요청에 쓰지 않는 id다 */
const SAMPLE_SUGGESTION_ID = 0;

/** 무료 계정에 보이는 예시 제안. 줄의 버튼도 결제 안내를 연다 */
export function SampleSuggestionList() {
  const { t } = useTranslation('ai');
  const handleSubscribePress = useInlinePremiumGate('AI_SUGGESTION', { surface: 'suggestions' });

  return (
    <VStack gap={16} testID="suggestions-status">
      <SuggestionStatus.Free />

      <Surface>
        <Box className="items-start">
          <Chip size="sm" variant="soft" color="accent" pointerEvents="none">
            <Chip.Label numberOfLines={1}>{t('suggestions.paywall.exampleBadge')}</Chip.Label>
          </Chip>
        </Box>
        <SampleSuggestion
          title={t('suggestions.paywall.examples.vitamins')}
          daysOfWeek={[...DAYS_OF_WEEK]}
          scheduledTime="08:30"
          recordedCount={14}
          completedCount={13}
          onPress={handleSubscribePress}
        />
        <SampleSuggestion
          title={t('suggestions.paywall.examples.gym')}
          daysOfWeek={['MON', 'WED', 'FRI']}
          scheduledTime="19:00"
          recordedCount={6}
          completedCount={5}
          onPress={handleSubscribePress}
        />
        <SampleSuggestion
          title={t('suggestions.paywall.examples.recycling')}
          daysOfWeek={['TUE', 'THU']}
          scheduledTime="21:00"
          recordedCount={4}
          completedCount={3}
          onPress={handleSubscribePress}
        />
        <SampleSuggestion
          title={t('suggestions.paywall.examples.weeklyReview')}
          daysOfWeek={['SUN']}
          scheduledTime={null}
          recordedCount={2}
          completedCount={2}
          onPress={handleSubscribePress}
          isLast
        />
      </Surface>

      <Button size="md" onPress={handleSubscribePress}>
        {t('suggestions.paywall.subscribeCta')}
      </Button>
    </VStack>
  );
}

interface SampleSuggestionProps extends Pick<
  AiSuggestion,
  'title' | 'daysOfWeek' | 'scheduledTime'
> {
  recordedCount: number;
  completedCount: number;
  onPress: () => void;
  isLast?: boolean;
}

function SampleSuggestion({
  title,
  daysOfWeek,
  scheduledTime,
  recordedCount,
  completedCount,
  onPress,
  isLast,
}: SampleSuggestionProps) {
  // 예시라 설정을 받기까지 기다리지 않고 기본 표기로 먼저 보인다
  const { data: preference } = useQuery(useGetPreferenceQueryOptions());

  return (
    <SuggestionRow
      suggestion={{
        id: SAMPLE_SUGGESTION_ID,
        suggestedCategoryId: null,
        title,
        daysOfWeek,
        scheduledTime,
        evidence: {
          recordedCount,
          completedCount,
          periodDays: AI_SUGGESTION_LIMITS.ANALYSIS_PERIOD_DAYS,
        },
      }}
      timeFormat={selectTimeFormat(preference)}
      onMake={onPress}
      onDismiss={onPress}
      isLast={isLast}
    />
  );
}
