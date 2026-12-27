import { useTranslation } from '@src/shared/i18n';
import { EditDuoIcon, SettingsListGroup } from '@src/shared/ui';
import type { ComponentProps } from 'react';

import { useExportMemos } from '../hooks/use-export-memos';

type MemoExportRowProps = Omit<
  ComponentProps<typeof SettingsListGroup.Item>,
  'icon' | 'label' | 'value' | 'right' | 'isDisabled' | 'onPress'
>;

/** 메모를 글로 내보내는 설정 줄. 내보낼 메모가 있는지는 화면이 `useHasExportableMemo`로 보고 그린다 */
export function MemoExportRow(props: MemoExportRowProps) {
  const { t } = useTranslation('memo');
  const [exportMemos, isExporting] = useExportMemos();

  return (
    <SettingsListGroup.Item
      icon={<SettingsListGroup.Icon Icon={EditDuoIcon} />}
      label={t('export.action')}
      isDisabled={isExporting}
      onPress={exportMemos}
      {...props}
    />
  );
}
