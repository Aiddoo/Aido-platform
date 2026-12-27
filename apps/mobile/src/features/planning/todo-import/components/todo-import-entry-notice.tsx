import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useTrack } from '@src/shared/analytics';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { CalendarImportDuoIcon, InlineAlert } from '@src/shared/ui';
import { useRouter } from 'expo-router';
import type { ComponentProps } from 'react';

import { todoImportFeedEntryStoredValue } from '../schemas/todo-import-feed-entry-storage.schema';

const ICON_SIZE = 24;

type TodoImportEntryNoticeProps = Pick<ComponentProps<typeof InlineAlert>, 'className' | 'testID'>;

/** 캘린더 일정 가져오기로 보낸다. 띄울지는 화면이 `useIsTodoImportOffered`로 보고, 닫으면 그 계정에서 다시 띄우지 않는다 */
export function TodoImportEntryNotice(props: TodoImportEntryNoticeProps) {
  const { t } = useTranslation('todoImport');
  const router = useRouter();
  const accountId = useMyAccountId();
  const [, setClosedReason] = useStoredValue(todoImportFeedEntryStoredValue, accountId);
  const fontScaledSize = useFontScaledSize();
  const { trackEvent } = useTrack();

  // 진행 중인 가져오기가 있으면 가져오기 화면이 진행 화면으로 보낸다
  const handleOpenPress = useSingleTap(() => {
    trackEvent('todo_import_entry_tapped', { source: 'feed_card' });
    router.push('/todo-import');
  });

  const dismiss = () => {
    trackEvent('todo_import_entry_dismissed', { source: 'feed_card' });
    setClosedReason('dismissed');
  };

  return (
    <InlineAlert
      image={
        <CalendarImportDuoIcon
          width={fontScaledSize(ICON_SIZE)}
          height={fontScaledSize(ICON_SIZE)}
          colorClassName="text-foreground"
        />
      }
      title={t('entry.feedTitle')}
      description={t('entry.feedDescription')}
      onPress={handleOpenPress}
      pressLabel={t('entry.feedOpenLabel')}
      onDismiss={dismiss}
      dismissLabel={t('entry.feedDismissLabel')}
      {...props}
    />
  );
}
