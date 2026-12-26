import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useTranslation } from '@src/shared/i18n';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { Button, InlineAlert } from '@src/shared/ui';
import type { ComponentProps } from 'react';

import { useExportMemos } from '../hooks/use-export-memos';
import { useHasExportableMemo } from '../hooks/use-has-exportable-memo';
import { memoExportNoticeStoredValue } from '../schemas/memo-export-notice-storage.schema';

type MemoExportNoticeProps = Omit<
  ComponentProps<typeof InlineAlert>,
  'image' | 'title' | 'description' | 'action' | 'onClose' | 'closeLabel'
>;

/** 메모가 있던 사람에게 메모 탭이 없어진 것을 알린다. 닫으면 그 계정에서 다시 띄우지 않고 서버에 묻지도 않는다 */
export function MemoExportNotice(props: MemoExportNoticeProps) {
  const { t } = useTranslation('memo');
  const accountId = useMyAccountId();
  const [dismissed, setDismissed] = useStoredValue(memoExportNoticeStoredValue, accountId);
  const hasExportableMemo = useHasExportableMemo({ isEnabled: dismissed == null });
  const [exportMemos, isExporting] = useExportMemos();

  if (!hasExportableMemo) {
    return null;
  }

  return (
    <InlineAlert
      image={null}
      title={t('export.noticeTitle')}
      description={t('export.noticeDescription')}
      action={
        <Button size="sm" variant="secondary" isLoading={isExporting} onPress={exportMemos}>
          {t('export.action')}
        </Button>
      }
      onClose={() => setDismissed('dismissed')}
      closeLabel={t('export.dismissLabel')}
      {...props}
    />
  );
}
