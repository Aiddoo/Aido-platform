import {
  selectAccountId,
  useGetMeQueryOptions,
} from '@src/features/identity/user/queries/user.queries';
import {
  selectHasListedTodo,
  selectHasTodo,
  useGetTodoOverviewQueryOptions,
  useGetTodosByDateQueryOptions,
} from '@src/features/planning/todo/queries/todo.queries';
import { useTrack, useTrackView } from '@src/shared/analytics';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { CalendarImportDuoIcon, InlineAlert } from '@src/shared/ui';
import { getOsPermissionAccess } from '@src/shared/utils/get-os-permission-access';
import { useQuery, useSuspenseQueries } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { type ComponentProps, type ReactNode, useEffect } from 'react';

import { type TodoImportOffer, TodoImportOfferPolicy } from '../domains/todo-import-offer.model';
import { useGetCalendarPermissionQueryOptions } from '../queries/todo-import-source.queries';
import { todoImportFeedEntryStoredValue } from '../schemas/todo-import-feed-entry-storage.schema';

const ICON_SIZE = 24;

interface TodoImportEntryNoticeProps extends Pick<
  ComponentProps<typeof InlineAlert>,
  'className' | 'testID'
> {
  /** 보일 것이 없을 때 이 자리에 그릴 다음 차례의 안내 */
  fallback?: ReactNode;
}

/** 할 일이 하나도 없는 계정에 캘린더 일정 가져오기를 권한다. 닫거나 할 일이 있다고 확인되면 그 계정에서 다시 띄우지 않는다 */
export function TodoImportEntryNotice({ fallback, ...props }: TodoImportEntryNoticeProps) {
  const { t } = useTranslation('todoImport');
  const router = useRouter();
  const todayKey = useTodayKey();
  const fontScaledSize = useFontScaledSize();
  const { trackEvent } = useTrack();
  // 오늘 목록 키는 내 피드가 이미 읽는다(오늘을 보면 할 일 목록이, 다른 날을 보면 알림 꺼짐 안내가 읽는다)
  const [{ data: accountId }, { data: permission }, { data: hasTodayTodo }] = useSuspenseQueries({
    queries: [
      { ...useGetMeQueryOptions(), select: selectAccountId },
      useGetCalendarPermissionQueryOptions(),
      { ...useGetTodosByDateQueryOptions({ date: todayKey }), select: selectHasListedTodo },
    ],
  });
  const [closedReason, setClosedReason] = useStoredValue(todoImportFeedEntryStoredValue, accountId);
  // 서버 기록을 물을지는 기록 없이 정해진다
  const offerBeforeRecord: TodoImportOffer = {
    closedReason,
    calendarAccess: getOsPermissionAccess(permission),
    hasTodayTodo,
    hasTodoRecord: null,
  };
  const { data: hasTodoRecord, isLoading: isAskingTodoRecord } = useQuery({
    ...useGetTodoOverviewQueryOptions(),
    select: selectHasTodo,
    enabled: TodoImportOfferPolicy.shouldAskTodoRecord(offerBeforeRecord),
  });

  const offer: TodoImportOffer = { ...offerBeforeRecord, hasTodoRecord: hasTodoRecord ?? null };
  // 읽지 못했으면 권하지 않는다
  const isVisible = TodoImportOfferPolicy.isOffered(offer);
  const shouldRememberHasTodo = TodoImportOfferPolicy.shouldRememberHasTodo(offer);

  // 서버 답을 기기 저장소에 남겨 할 일이 있는 계정은 피드를 다시 열어도 할 일 기록을 묻지 않는다
  useEffect(() => {
    if (shouldRememberHasTodo) {
      setClosedReason('hasTodo');
    }
  }, [shouldRememberHasTodo, setClosedReason]);

  useTrackView(
    'todo_import_entry_shown',
    isVisible ? { key: 'feed_card', params: { source: 'feed_card' } } : null,
  );

  // 진행 중인 가져오기가 있으면 가져오기 화면이 진행 화면으로 보낸다
  const handleOpenPress = useSingleTap(() => {
    trackEvent('todo_import_entry_tapped', { source: 'feed_card' });
    router.push('/todo-import');
  });

  if (isAskingTodoRecord) {
    return null;
  }
  if (!isVisible) {
    return fallback;
  }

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
