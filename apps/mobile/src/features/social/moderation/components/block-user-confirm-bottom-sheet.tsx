import { useRouteParams } from '@src/shared/hooks/use-route-params';
import { useTranslation } from '@src/shared/i18n';
import { ConfirmBottomSheet, useSheetRoute } from '@src/shared/ui';
import { useMutation } from '@tanstack/react-query';

import { useBlockUserMutationOptions } from '../queries/moderation.mutations';
import { blockUserParamsSchema } from '../schemas/moderation-params.schema';

/** 차단 확인. 차단하는 동안 시트를 남기고, 실패하면 mutation이 토스트로 한 번 알린 뒤 다시 누를 수 있다 */
export function BlockUserConfirmBottomSheet() {
  const { t } = useTranslation(['moderation', 'common']);
  const [{ userId, name }] = useRouteParams(blockUserParamsSchema);
  const sheet = useSheetRoute('/feed');
  const blockUser = useMutation(useBlockUserMutationOptions());

  return (
    <ConfirmBottomSheet
      isOpen={sheet.isOpen}
      onOpenChange={sheet.onOpenChange}
      title={t('block.confirmTitle', { name })}
      description={t('block.confirmDescription')}
      cancelLabel={t('common:actions.cancel')}
      confirmLabel={t('block.confirm')}
      confirmVariant="danger"
      confirmTestID="block-user-confirm"
      onConfirm={() => blockUser.mutateAsync({ userId, displayName: name })}
      onFinish={() => sheet.close()}
    />
  );
}
