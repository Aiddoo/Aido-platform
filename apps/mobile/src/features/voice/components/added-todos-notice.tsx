import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { HStack, useAppToast } from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useEffectEvent } from 'react';

import type { QuickVoiceState } from '../domains/quick-voice.model';
import { formatAddedTodos } from '../utils/added-todos.view-model';
import { QuickVoiceBubble } from './quick-voice-bubble';

type AddedTodos = Pick<Extract<QuickVoiceState, { status: 'added' }>, 'origin' | 'todos' | 'undo'>;

interface AddedTodosNoticeProps {
  value: AddedTodos;
  onUndo: () => void;
}

/** 무엇을 언제로 적었는지와 되돌리기 */
export function AddedTodosNotice({ value, onUndo }: AddedTodosNoticeProps) {
  const { t } = useTranslation(['voice', 'common']);
  const label = useAddedTodosLabel(value);

  return (
    <HStack gap={12} align="center">
      <QuickVoiceBubble.Message className="flex-1">
        {value.undo === 'failed' ? t('added.undoFailed') : label}
      </QuickVoiceBubble.Message>
      <QuickVoiceBubble.Action isLoading={value.undo === 'sending'} onPress={onUndo}>
        {t('common:actions.undo')}
      </QuickVoiceBubble.Action>
    </HStack>
  );
}

/** 시트나 키보드가 고양이를 가린 동안 같은 되돌리기를 위쪽 알림으로 보이고, 걷히면 거둔다 */
function AddedTodosNoticeToast({ value, onUndo }: AddedTodosNoticeProps) {
  const { t } = useTranslation(['voice', 'common']);
  const label = useAddedTodosLabel(value);
  const toast = useAppToast();
  const show = useEffectEvent(() =>
    value.undo === 'failed'
      ? toast.error(t('added.undoFailed'))
      : toast.success(label, { action: { label: t('common:actions.undo'), onPress: onUndo } }),
  );

  useEffect(() => {
    if (value.undo === 'sending') {
      return;
    }
    return show();
  }, [value.undo]);

  return null;
}
AddedTodosNotice.Toast = AddedTodosNoticeToast;

function useAddedTodosLabel({ origin, todos }: AddedTodos): string {
  const { data: preference } = useSuspenseQuery(useGetPreferenceQueryOptions());
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();

  return formatAddedTodos(
    { origin, todos },
    { todayKey, timeFormat: preference.timeFormat, dateFormatContext },
  );
}
