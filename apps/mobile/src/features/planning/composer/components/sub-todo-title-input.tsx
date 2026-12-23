import { TODO_LIMITS } from '@aido/api/vocabulary';
import { TodoTitleInput } from '@src/features/planning/todo/components/todo-title-input';
import { useTranslation } from '@src/shared/i18n';
import type { ComponentProps } from 'react';

type SubTodoTitleInputProps = Omit<
  ComponentProps<typeof TodoTitleInput>,
  'autoFocus' | 'placeholder' | 'maxLength' | 'onPastedLines'
>;

export function SubTodoTitleInput(props: SubTodoTitleInputProps) {
  const { t } = useTranslation('todo');

  return (
    <TodoTitleInput
      testID="sub-todo-input"
      autoFocus
      placeholder={t('subTodo.placeholder')}
      // 하위 항목 제목은 서버 계약이 할 일 제목과 같은 한도로 받는다
      maxLength={TODO_LIMITS.TITLE_MAX_LENGTH}
      {...props}
    />
  );
}
