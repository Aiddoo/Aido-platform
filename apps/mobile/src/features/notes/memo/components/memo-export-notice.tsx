import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useTranslation } from '@src/shared/i18n';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { Button, InlineAlert } from '@src/shared/ui';
import type { ComponentProps } from 'react';

import { useExportMemos } from '../hooks/use-export-memos';
import { memoExportNoticeStoredValue } from '../schemas/memo-export-notice-storage.schema';

type MemoExportNoticeProps = Pick<ComponentProps<typeof InlineAlert>, 'className' | 'testID'>;

/** 메모 탭이 없어진 것을 알리고 메모를 내보내게 한다. 띄울지는 화면이 `useIsMemoExportOffered`로 보고, 닫으면 그 계정에서 다시 띄우지 않는다 */
export function MemoExportNotice(props: MemoExportNoticeProps) {
  const { t } = useTranslation('memo');
  const accountId = useMyAccountId();
  const [, setDismissed] = useStoredValue(memoExportNoticeStoredValue, accountId);
  const [exportMemos, isExporting] = useExportMemos();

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
      onDismiss={() => setDismissed('dismissed')}
      dismissLabel={t('export.dismissLabel')}
      {...props}
    />
  );
}
