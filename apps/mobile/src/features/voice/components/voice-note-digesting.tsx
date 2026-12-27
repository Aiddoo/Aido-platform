import { useMyMascotCoat } from '@src/features/identity/user/hooks/use-my-mascot-coat';
import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { getNowInstant } from '@src/shared/date/clock';
import { useIsOnline } from '@src/shared/hooks/use-is-online';
import { useNow } from '@src/shared/hooks/use-now';
import { useTranslation } from '@src/shared/i18n';
import { Button, Mascot, Text, VStack } from '@src/shared/ui';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { match } from 'ts-pattern';

import { useCurrentVoiceNote } from '../hooks/use-current-voice-note';
import { useLeaveVoiceNote } from '../hooks/use-leave-voice-note';
import { useIsVoiceNoteDigestReady } from '../hooks/use-voice-note-params';
import {
  DIGEST_STAGE_TICK_MS,
  getDigestSlowAt,
  getDigestStage,
} from '../utils/digest-stage.view-model';
import { TangledYarn } from './tangled-yarn';
import { VoiceNoteToolbar } from './voice-note-toolbar';

const YARN_SIZE = 140;

/** 정리하는 동안. 닫아도 앱에 하나인 세션이 이어 간다 */
export function VoiceNoteDigesting() {
  const { t } = useTranslation('voiceNote');
  const coat = useMyMascotCoat();
  const leave = useLeaveVoiceNote(t('digest.willNotify'));

  return (
    <VStack flex={1} gap={16} className="pb-3" testID="voice-note-digesting">
      <Stack.Screen options={{ title: '' }} />
      <VoiceNoteToolbar />
      <VStack flex={1} gap={24} align="center" justify="center">
        <TangledYarn size={YARN_SIZE} />
        <VoiceNoteDigesting.Progress />
        <Mascot pose="holding" coat={coat} className="h-24" />
      </VStack>
      <Button variant="tertiary" onPress={leave} testID="voice-note-digesting-close">
        {t('result.close')}
      </Button>
    </VStack>
  );
}

/** 말이 바뀌는 만큼만 다시 그리게 시계를 여기서 본다 */
function VoiceNoteDigestingProgress() {
  const { t } = useTranslation('voiceNote');
  const accountId = useSuspenseMyAccountId();
  const note = useCurrentVoiceNote(accountId);
  const [isDigestReady] = useIsVoiceNoteDigestReady();
  const isOnline = useIsOnline();
  const [openedAt] = useState(getNowInstant);
  const sentAt = note.digestRequest?.sentAt ?? openedAt;
  const now = useNow({ tickMs: DIGEST_STAGE_TICK_MS, until: getDigestSlowAt(sentAt) });
  const stage = getDigestStage(sentAt, now);

  return (
    <VStack gap={4} align="center">
      <Text size="t3" weight="bold" align="center" accessibilityLiveRegion="polite">
        {match({ isOnline, isDigestReady, stage })
          .with({ isOnline: false }, () => t('digest.running.offline'))
          .with({ stage: 'slow' }, () => t('digest.running.slow'))
          .with({ isDigestReady: true }, () => t('digest.running.fetching'))
          .otherwise(() => t(`digest.running.${stage}`))}
      </Text>
      <Text size="b4" color="muted" align="center">
        {stage === 'slow' ? t('digest.backgroundSlow') : t('digest.background')}
      </Text>
    </VStack>
  );
}
VoiceNoteDigesting.Progress = VoiceNoteDigestingProgress;
