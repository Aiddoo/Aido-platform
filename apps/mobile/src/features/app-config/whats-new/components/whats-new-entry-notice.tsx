import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { InlineAlert, WhatsNewDuoIcon } from '@src/shared/ui';
import type { ComponentProps } from 'react';

interface WhatsNewEntryNoticeProps extends Pick<
  ComponentProps<typeof InlineAlert>,
  'className' | 'testID'
> {
  onPress: () => void;
  onDismiss: () => void;
}

export function WhatsNewEntryNotice(props: WhatsNewEntryNoticeProps) {
  const { t } = useTranslation('whatsNew');
  const fontScaledSize = useFontScaledSize();

  return (
    <InlineAlert
      image={
        <WhatsNewDuoIcon
          width={fontScaledSize(24)}
          height={fontScaledSize(24)}
          colorClassName="text-foreground"
        />
      }
      title={t('entry.feedTitle')}
      description={t('entry.feedDescription')}
      pressLabel={t('entry.openLabel')}
      dismissLabel={t('entry.dismissLabel')}
      {...props}
    />
  );
}
