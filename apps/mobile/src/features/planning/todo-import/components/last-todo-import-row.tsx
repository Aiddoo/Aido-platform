import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { formatYearAwareDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import { QueryErrorBoundary, QueryErrorFallback, SettingsListGroup } from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { type ComponentProps, Suspense, useEffect, useEffectEvent } from 'react';

import { TodoImportPolicy } from '../domains/todo-import.model';
import { useGetTodoImportQueryOptions } from '../queries/todo-import.queries';
import { lastTodoImportIdsStoredValue } from '../schemas/todo-import-last-storage.schema';
import { formatUnbreakableLabel } from '../utils/todo-import.view-model';

type LastTodoImportRowProps = Omit<ComponentProps<typeof SettingsListGroup>, 'children'>;

/** 결과 화면을 떠난 뒤 되돌리러 돌아오는 길. 되돌릴 수 있는 동안만 보이고 아니면 자리도 차지하지 않는다 */
export function LastTodoImportRow(props: LastTodoImportRowProps) {
  const accountId = useMyAccountId();
  const [lastImportIds, setLastImportIds] = useStoredValue(lastTodoImportIdsStoredValue, accountId);
  // 새것부터 본다. 되돌릴 수 없게 끝났으면(아무것도 만들지 않은 다시 가져오기 등) 빼고 그 앞의 가져오기를 보인다
  const [lastImportId = null] = lastImportIds;

  if (lastImportId == null) {
    return null;
  }

  // 지난 가져오기를 읽지 못해도 새로 가져오는 데는 지장이 없어 줄을 숨긴다
  return (
    <QueryErrorBoundary fallback={QueryErrorFallback.Hidden} resetKeys={[lastImportId]}>
      {/* 기한이 지난 가져오기는 줄이 그려지지 않아, 스켈레톤을 보였다 걷으면 아래 글이 들썩인다 */}
      <Suspense fallback={null}>
        <LastTodoImportRow.Contents
          key={lastImportId}
          importId={lastImportId}
          onExpired={() => setLastImportIds(lastImportIds.filter((id) => id !== lastImportId))}
          {...props}
        />
      </Suspense>
    </QueryErrorBoundary>
  );
}

interface ContentsProps extends LastTodoImportRowProps {
  importId: string;
  // 끝났는데 되돌릴 수 없으면 부른다. 다음에 열 때 조회하지 않게 기억을 지운다
  onExpired: () => void;
}

// 되돌릴 수 있는 동안만 그린다
function LastTodoImportRowContents({ importId, onExpired, ...props }: ContentsProps) {
  const { t } = useTranslation('todoImport');
  const now = useMinuteNow();
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const { data: todoImport } = useSuspenseQuery(useGetTodoImportQueryOptions({ importId }));
  // 처리 중인 가져오기는 끝나는 것을 기다리는 조회가 같은 기억을 쓰므로 끝난 뒤에만 지운다
  const isExpired =
    TodoImportPolicy.isTerminal(todoImport) && !TodoImportPolicy.canUndo(todoImport, now);
  const forgetExpired = useEffectEvent(onExpired);

  useEffect(() => {
    if (isExpired) {
      forgetExpired();
    }
  }, [isExpired]);

  const lastUndoDate = TodoImportPolicy.findLastUndoDate(todoImport, dateFormatContext.timezone);

  if (!TodoImportPolicy.canUndo(todoImport, now) || lastUndoDate == null) {
    return null;
  }

  return (
    <SettingsListGroup {...props}>
      <SettingsListGroup.Item
        label={t('lastImport.label')}
        description={t('lastImport.description', {
          count: todoImport.counts.created,
          date: formatUnbreakableLabel(
            formatYearAwareDateKeyLabel(lastUndoDate, todayKey, dateFormatContext),
          ),
        })}
        onPress={() => push({ pathname: '/todo-import/[importId]', params: { importId } })}
      />
    </SettingsListGroup>
  );
}
LastTodoImportRow.Contents = LastTodoImportRowContents;
