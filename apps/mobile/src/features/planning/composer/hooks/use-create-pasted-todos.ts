import { TODO_BATCH_LIMITS, TODO_LIMITS } from '@aido/api/vocabulary';
import { useIdGenerator } from '@src/bootstrap/providers/di-context';
import { createSubTodoTitles } from '@src/features/planning/todo/domains/sub-todo.model';
import type { Todo } from '@src/features/planning/todo/domains/todo.model';
import {
  type CreateTodoBatchVariables,
  useCreateTodoBatchMutationOptions,
} from '@src/features/planning/todo/queries/todo-batch.mutations';
import { useTranslation } from '@src/shared/i18n';
import { useConfirmDialog } from '@src/shared/ui';
import { useMutation } from '@tanstack/react-query';
import { isEqual } from 'es-toolkit';
import { useRef } from 'react';
import { Keyboard } from 'react-native';

import { toTodoCreation } from '../apis/todo-create.mapper';
import type { PastedTodoTitles } from '../domains/pasted-todo-titles.model';
import type { TodoCreateFormValues } from '../schemas/todo-create-form.schema';
import { useFindTitleSchedule } from './use-find-title-schedule';

interface UseCreatePastedTodosOptions {
  /** 줄마다 함께 쓰는 날짜·카테고리·공개 범위 */
  getValues: () => TodoCreateFormValues;
  isCopy: boolean;
  onCreated: (todos: readonly Todo[]) => void;
  /** 나누지 않고 한 줄 제목으로 이어 쓴다 */
  onKeptAsOne: () => void;
}

interface PastedTodosActions {
  /** 줄마다 할 일로 만들지 묻고, 그러자고 하면 한 번에 만든다. 실패하면 다이얼로그가 남아 다시 누를 수 있다 */
  offer: (pasted: PastedTodoTitles) => Promise<void>;
  /** 만들었다. 시트가 내려가는 동안 같은 글을 다시 저장하지 않게 막는 데 쓴다 */
  isCreated: boolean;
}

/** 제목 칸에 여러 줄을 붙여넣었을 때 할 일 여러 개로 나누어 만든다 */
export function useCreatePastedTodos({
  getValues,
  isCopy,
  onCreated,
  onKeptAsOne,
}: UseCreatePastedTodosOptions): PastedTodosActions {
  const { t } = useTranslation('todo');
  const confirmDialog = useConfirmDialog();
  const idGenerator = useIdGenerator();
  const findTitleSchedule = useFindTitleSchedule();
  const createTodoBatch = useMutation(useCreateTodoBatchMutationOptions());
  const isOfferingRef = useRef(false);
  const lastAttemptRef = useRef<CreateTodoBatchVariables | null>(null);

  // 응답을 못 받고 닫았다가 같은 글을 다시 붙여넣어도 두 번 만들지 않게 같은 시도로 본다
  const startAttempt = (todos: CreateTodoBatchVariables['todos']): CreateTodoBatchVariables => {
    const lastAttempt = lastAttemptRef.current;
    if (lastAttempt != null && isEqual(lastAttempt.todos, todos)) {
      return lastAttempt;
    }
    const attempt = { requestId: idGenerator.create(), todos };
    lastAttemptRef.current = attempt;

    return attempt;
  };

  const describeOffer = ({ titles, lineCount, hasShortenedTitle }: PastedTodoTitles) =>
    [
      t('paste.description'),
      lineCount > titles.length &&
        t('paste.overLimit', { limit: TODO_BATCH_LIMITS.MAX_TODOS, lineCount }),
      hasShortenedTitle && t('paste.shortened', { limit: TODO_LIMITS.TITLE_MAX_LENGTH }),
    ]
      .filter(Boolean)
      .join(' ');

  const offer = async (pasted: PastedTodoTitles) => {
    const values = getValues();
    // 하위 할 일을 쓰던 창은 할 일 하나를 만드는 중이다. 나누면 하위 할 일이 갈 곳이 없다
    if (isOfferingRef.current || createSubTodoTitles(values.subTodoTitles).length > 0) {
      return;
    }
    const attempt = startAttempt(
      pasted.titles.map((title) =>
        toTodoCreation(
          {
            ...values,
            title,
            titleSchedule: findTitleSchedule(title, {
              startDate: values.startDate,
              ignoredTexts: values.ignoredTitleTexts,
            }),
          },
          { isCopy },
        ),
      ),
    );
    const count = pasted.titles.length;
    let created: readonly Todo[] = [];

    isOfferingRef.current = true;
    // 다이얼로그는 화면 가운데라 키보드가 버튼을 가린다
    Keyboard.dismiss();
    const isCreated = await confirmDialog
      .openAsync({
        title: t('paste.title', { count }),
        description: describeOffer(pasted),
        confirmLabel: t('paste.confirm', { count }),
        cancelLabel: t('paste.keepAsOne'),
        confirmTestID: 'todo-paste-confirm',
        onConfirm: async () => {
          created = await createTodoBatch.mutateAsync(attempt);
        },
      })
      .finally(() => {
        isOfferingRef.current = false;
      });
    if (isCreated) {
      onCreated(created);
    } else {
      onKeptAsOne();
    }
  };

  return { offer, isCreated: createTodoBatch.isSuccess };
}
