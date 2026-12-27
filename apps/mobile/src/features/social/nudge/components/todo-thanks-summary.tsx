import { useTodoId } from '@src/features/planning/todo/hooks/use-todo-params';
import { useGetTodoDetailsQueryOptions } from '@src/features/planning/todo/queries/todo.queries';
import { QueryErrorBoundary, type SheetRouteExit } from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';
import { Suspense } from 'react';

import { selectCanThank } from '../queries/todo-nudge.queries';
import { ThanksSummaryRow } from './thanks-summary-row';

interface TodoThanksSummaryProps {
  onClose: (next?: SheetRouteExit) => void;
}

/** 내 완료한 공개 할 일에 받은 콕이 있으면 감사 요약 줄을 보여 준다. 할 일 메뉴 시트의 자식으로 놓는다 */
export function TodoThanksSummary({ onClose }: TodoThanksSummaryProps) {
  const [todoId] = useTodoId();
  // 받기 전·실패하면 줄을 보이지 않는다
  const { data: canThank = false } = useQuery({
    ...useGetTodoDetailsQueryOptions({ todoId }),
    select: selectCanThank,
    throwOnError: false,
  });
  if (!canThank) {
    return null;
  }

  return (
    <QueryErrorBoundary
      resetKeys={[todoId]}
      fallback={(fallbackProps) => (
        <ThanksSummaryRow.Error
          {...fallbackProps}
          // 다크에서 시트 바탕과 안내 면의 색이 같아 시트 위에 놓는 칸의 색을 쓴다
          className="bg-surface-secondary"
          onInquiry={(href) => onClose({ type: 'dismiss-to', href })}
        />
      )}
    >
      {/* 보낼 대상이 있는지 조회해야 보일지 아는 줄이라 로딩 때 자리를 잡지 않는다(ThanksSummaryRow 머리 주석) */}
      <Suspense fallback={null}>
        <ThanksSummaryRow
          todoId={todoId}
          surface="sheet"
          onOpenThanks={() =>
            onClose({
              type: 'replace',
              href: { pathname: '/todo/[todoId]/thanks', params: { todoId } },
            })
          }
        />
      </Suspense>
    </QueryErrorBoundary>
  );
}
