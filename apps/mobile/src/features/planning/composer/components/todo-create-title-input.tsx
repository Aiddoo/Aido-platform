import { TODO_LIMITS } from '@aido/api/vocabulary';
import { TodoTitleInput } from '@src/features/planning/todo/components/todo-title-input';
import {
  findPastedTodoTitles,
  type PastedTodoTitles,
} from '@src/features/planning/todo/domains/pasted-todo-titles.model';
import { isTodoTitleTooLong } from '@src/features/planning/todo/domains/todo.model';
import { useTranslation } from '@src/shared/i18n';
import type { ComponentProps } from 'react';

interface TodoCreateTitleInputProps extends Omit<
  ComponentProps<typeof TodoTitleInput>,
  'isInvalid' | 'errorMessage'
> {
  /** 여러 줄을 붙여넣었다. 칸에는 이미 한 줄로 이은 글이 들어 있다 */
  onLinesPaste: (pasted: PastedTodoTitles) => void;
}

/** 새 할 일의 제목 칸. 한도를 넘은 글을 지우지 않고 알리며, 붙여넣은 여러 줄은 나눌지 묻게 넘긴다 */
export function TodoCreateTitleInput({ value, onLinesPaste, ...props }: TodoCreateTitleInputProps) {
  const { t } = useTranslation('validation');
  // 저장이 꺼진 이유를 칸 아래에 바로 보인다
  const isTooLong = isTodoTitleTooLong(value);

  return (
    // maxLength는 붙여넣은 여러 줄과 말한 글의 200자 뒤를 지워 쓰지 않는다
    <TodoTitleInput
      value={value}
      onPastedLines={(text) => {
        const pasted = findPastedTodoTitles(text);
        if (pasted != null) {
          onLinesPaste(pasted);
        }
      }}
      isInvalid={isTooLong}
      errorMessage={
        isTooLong ? t('todoTitle.tooLong', { count: TODO_LIMITS.TITLE_MAX_LENGTH }) : undefined
      }
      testID="todo-add-title-input"
      {...props}
    />
  );
}
