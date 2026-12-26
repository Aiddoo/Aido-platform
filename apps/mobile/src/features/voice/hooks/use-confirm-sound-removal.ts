import { useTranslation } from '@src/shared/i18n';
import { useConfirmBottomSheet } from '@src/shared/ui';

/** 글자와 요약은 남고 소리만 사라진다는 확인을 받는다 */
export function useConfirmSoundRemoval(): (title: string) => Promise<boolean> {
  const { t } = useTranslation(['voiceNote', 'common']);
  const confirmBottomSheet = useConfirmBottomSheet();

  return (title) =>
    confirmBottomSheet.openAsync({
      title,
      description: t('list.removeSoundDescription'),
      confirmLabel: t('common:actions.delete'),
      confirmVariant: 'danger',
      cancelLabel: t('common:actions.cancel'),
    });
}
