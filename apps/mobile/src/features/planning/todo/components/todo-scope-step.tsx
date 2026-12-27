import { Box } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import type { PropsWithChildren } from 'react';

import type { TodoEditScope } from '../domains/todo-repeat.model';
import type { ScopeRequest } from '../hooks/use-select-todo-scope';
import { TodoScopeSelect } from './todo-scope-select';

interface TodoScopeStepProps extends PropsWithChildren {
  /** 물을 범위. null이면 자식을 보인다 */
  request: ScopeRequest | null;
  /** 고른 범위. 뒤로 가면 null */
  onChange: (scope: TodoEditScope | null) => void;
}

/** 범위를 묻는 동안 같은 시트에서 자식을 가린다. 자식은 남아 있어 쓰던 값이 지워지지 않는다 */
export function TodoScopeStep({ request, onChange, children }: TodoScopeStepProps) {
  return (
    <>
      <Box className={cn(request != null && 'hidden')}>{children}</Box>
      {request != null && (
        <TodoScopeSelect
          action={request.action}
          date={request.date}
          scopes={request.scopes}
          onChange={onChange}
          onBack={() => onChange(null)}
        />
      )}
    </>
  );
}
