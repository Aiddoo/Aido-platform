import { useTranslation } from '@src/shared/i18n';
import { BottomSheet, Button, ButtonGroup } from '@src/shared/ui';
import type { ReactNode } from 'react';
import { match } from 'ts-pattern';

import type { QuickVoiceState } from '../domains/quick-voice.model';
import { useOpenSpeechSettings } from '../hooks/use-open-speech-settings';
import { QuickVoiceNote } from './quick-voice-note';

type BlockedProblem = Extract<QuickVoiceState, { status: 'mic-blocked' }>['problem'];

interface MicBlockedNoteProps {
  problem: BlockedProblem;
  /** 언어가 까닭일 때 바로 바꾸는 탭처럼 안내 아래에 둘 것 */
  children?: ReactNode;
}

/** 듣지 못한 까닭과 다시 들으려면 할 일 */
export function MicBlockedNote({ problem, children }: MicBlockedNoteProps) {
  const { t } = useTranslation('voice');
  const speechSettings = useOpenSpeechSettings();
  const hint = match(problem)
    .with('permission-off', () =>
      speechSettings.canOpen ? t('mic.hint.permission-off') : t('mic.hint.permission-off-mac'),
    )
    .with('recognizer-missing', 'language-missing', (known) => t(`mic.hint.${known}`))
    .with('nothing-heard', 'offline', () => null)
    .exhaustive();

  return (
    <QuickVoiceNote title={t(`mic.title.${problem}`)}>
      {hint != null && <BottomSheet.Description>{hint}</BottomSheet.Description>}
      {children}
    </QuickVoiceNote>
  );
}

interface MicBlockedNoteActionsProps {
  problem: BlockedProblem;
  onTypeInstead: () => void;
  onListenAgain: () => void;
  /** 설정으로 떠난다. 돌아오면 고양이를 다시 누르게 쪽지를 닫는다 */
  onLeaveForSettings: () => void;
}

function MicBlockedNoteActions({
  problem,
  onTypeInstead,
  onListenAgain,
  onLeaveForSettings,
}: MicBlockedNoteActionsProps) {
  const { t } = useTranslation(['voice', 'common']);
  const speechSettings = useOpenSpeechSettings();
  const recovery = match(problem)
    .returnType<ReactNode>()
    .with('permission-off', () =>
      speechSettings.canOpen ? (
        <Button
          onPress={() => {
            onLeaveForSettings();
            speechSettings.open();
          }}
          testID="quick-voice-permission-settings"
        >
          {t('common:permissions.openSettings')}
        </Button>
      ) : null,
    )
    .with('recognizer-missing', () => null)
    .with('nothing-heard', 'language-missing', 'offline', () => (
      <Button onPress={onListenAgain} testID="quick-voice-listen-again">
        {t('actions.sayAgain')}
      </Button>
    ))
    .exhaustive();

  if (recovery == null) {
    return (
      <Button onPress={onTypeInstead} testID="quick-voice-type-instead">
        {t('actions.typeInstead')}
      </Button>
    );
  }
  return (
    <ButtonGroup
      primary={recovery}
      secondary={
        <Button variant="tertiary" onPress={onTypeInstead} testID="quick-voice-type-instead">
          {t('actions.typeInstead')}
        </Button>
      }
    />
  );
}
MicBlockedNote.Actions = MicBlockedNoteActions;
