import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { formatYearAwareDateLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { Text, VStack } from '@src/shared/ui';
import type { ComponentProps } from 'react';

import { VoiceNotePolicy } from '../domains/voice-note.model';
import { useCurrentVoiceNote } from '../hooks/use-current-voice-note';
import { formatMediaTime } from '../utils/media-time.view-model';

/** 지금 화면 녹음의 제목과 언제, 얼마나 녹음했는지 */
export function VoiceNoteTitle() {
  const { t } = useTranslation('voiceNote');
  const accountId = useSuspenseMyAccountId();
  const note = useCurrentVoiceNote(accountId);

  return (
    <VStack gap={4}>
      <Text size="t2" weight="bold" accessibilityRole="header">
        {VoiceNotePolicy.findDigestTitle(note) ?? t('result.defaultTitle')}
      </Text>
      <VoiceNoteTitle.Meta />
    </VStack>
  );
}

function VoiceNoteTitleMeta({ align }: Pick<ComponentProps<typeof Text>, 'align'>) {
  const { t } = useTranslation('voiceNote');
  const accountId = useSuspenseMyAccountId();
  const note = useCurrentVoiceNote(accountId);
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  const markCount = VoiceNotePolicy.getMarkCount(note);
  const date = formatYearAwareDateLabel(note.createdAt, todayKey, dateFormatContext);
  const duration = formatMediaTime(note.durationMs);

  return (
    <Text size="b4" color="muted" align={align} className="tabular-nums">
      {markCount > 0
        ? t('result.metaMarks', { date, duration, amount: markCount })
        : t('result.meta', { date, duration })}
    </Text>
  );
}
VoiceNoteTitle.Meta = VoiceNoteTitleMeta;
