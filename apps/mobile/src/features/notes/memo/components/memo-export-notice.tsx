import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useTranslation } from '@src/shared/i18n';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { Button, InlineAlert } from '@src/shared/ui';
import type { ComponentProps, ReactNode } from 'react';

import { useExportMemos } from '../hooks/use-export-memos';
import { useHasExportableMemo } from '../hooks/use-has-exportable-memo';
import { memoExportNoticeStoredValue } from '../schemas/memo-export-notice-storage.schema';

interface MemoExportNoticeProps extends Pick<
  ComponentProps<typeof InlineAlert>,
  'className' | 'testID'
> {
  /** 보일 것이 없을 때 이 자리에 그릴 다음 차례의 안내 */
  fallback?: ReactNode;
}

/** 메모가 있던 사람에게 메모 탭이 없어진 것을 알린다. 닫으면 그 계정에서 다시 띄우지 않고 서버에 묻지도 않는다 */
export function MemoExportNotice({ fallback, ...props }: MemoExportNoticeProps) {
  const { t } = useTranslation('memo');
  const accountId = useMyAccountId();
  const [dismissed, setDismissed] = useStoredValue(memoExportNoticeStoredValue, accountId);
  const hasExportableMemo = useHasExportableMemo({ isEnabled: dismissed == null });
  const [exportMemos, isExporting] = useExportMemos();

  // 정해지기 전에 다음 안내를 그리면 메모 안내로 바뀌며 깜빡인다
  if (hasExportableMemo == null) {
    return null;
  }
  if (!hasExportableMemo) {
    return fallback;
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
      onDismiss={() => setDismissed('dismissed')}
      dismissLabel={t('export.dismissLabel')}
      {...props}
    />
  );
}
