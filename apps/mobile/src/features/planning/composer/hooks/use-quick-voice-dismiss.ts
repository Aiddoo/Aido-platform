import {
  VoiceCapturePolicy,
  type VoiceCaptureState,
} from '@src/features/voice/domains/voice-capture.model';
import { useReportUnexpectedError } from '@src/shared/hooks/use-report-unexpected-error';
import { useTranslation } from '@src/shared/i18n';
import { useConfirmBottomSheet } from '@src/shared/ui';
import { match, P } from 'ts-pattern';

interface UseQuickVoiceDismissOptions {
  state: VoiceCaptureState;
  onCancelCapture: () => void;
  onCancelPlanning: () => void;
  /** 계획을 버리겠다고 확인했다 */
  onDiscardPlan: () => void;
}

interface QuickVoiceDismiss {
  isDraggable: boolean;
  /** 없으면 시트가 그대로 닫힌다 */
  onDismissRequest: (() => void) | undefined;
}

/** 시트의 바깥 탭과 Android 뒤로 가기. 듣기·정리는 X와 같고, 고를 카드가 있으면 계획을 잃기 전에 묻는다 */
export function useQuickVoiceDismiss({
  state,
  onCancelCapture,
  onCancelPlanning,
  onDiscardPlan,
}: UseQuickVoiceDismissOptions): QuickVoiceDismiss {
  const { t } = useTranslation(['voice', 'common']);
  const confirmBottomSheet = useConfirmBottomSheet();
  const reportUnexpectedError = useReportUnexpectedError('todo');

  const confirmDiscardPlan = async () => {
    const isCharged = VoiceCapturePolicy.isChargedReview(state);
    const shouldDiscard = await confirmBottomSheet.openAsync({
      title: t('review.leaveTitle'),
      description: t(isCharged ? 'review.leaveDescriptionCharged' : 'review.leaveDescription'),
      confirmLabel: t('common:actions.close'),
      cancelLabel: t('review.leaveCancel'),
    });
    if (shouldDiscard) {
      onDiscardPlan();
    }
  };

  return match(state)
    .returnType<QuickVoiceDismiss>()
    .with({ status: P.union('idle', 'failed') }, () => ({
      isDraggable: true,
      onDismissRequest: undefined,
    }))
    .with({ status: P.union('preparing', 'listening', 'paused', 'finalizing') }, () => ({
      isDraggable: false,
      onDismissRequest: () => onCancelCapture(),
    }))
    .with({ status: 'planning' }, () => ({
      isDraggable: false,
      onDismissRequest: () => onCancelPlanning(),
    }))
    .with({ status: 'review' }, ({ plan }) => ({
      isDraggable: false,
      onDismissRequest:
        plan.actions.length === 0
          ? undefined
          : () => {
              confirmDiscardPlan().catch(reportUnexpectedError);
            },
    }))
    .exhaustive();
}
