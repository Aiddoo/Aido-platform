import { useTranslation } from '@src/shared/i18n';
import { BlockIcon, FlagIcon, SettingsListGroup } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import type { ComponentProps } from 'react';

export type ModerationAction = 'report' | 'block';

interface ModerationMenuProps extends Pick<ComponentProps<typeof SettingsListGroup>, 'className'> {
  /** 고른 일. 신고·차단 화면은 시트가 닫힌 뒤 여는 쪽이 띄운다 */
  onChange: (action: ModerationAction) => void;
}

/** 사람을 신고하거나 차단하는 시트의 두 줄 */
export function ModerationMenu({ onChange, className }: ModerationMenuProps) {
  const { t } = useTranslation('moderation');

  return (
    <SettingsListGroup className={cn('bg-transparent py-0', className)}>
      <SettingsListGroup.Item
        icon={<SettingsListGroup.Icon Icon={FlagIcon} />}
        label={t('menu.report')}
        hasArrow={false}
        onPress={() => onChange('report')}
      />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Item
        icon={<SettingsListGroup.Icon Icon={BlockIcon} tone="danger" />}
        label={t('block.action')}
        tone="danger"
        hasArrow={false}
        onPress={() => onChange('block')}
      />
    </SettingsListGroup>
  );
}
