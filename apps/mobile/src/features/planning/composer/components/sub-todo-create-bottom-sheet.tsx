import { zodResolver } from '@hookform/resolvers/zod';
import { TodoComposerBottomSheet } from '@src/features/planning/todo/components/todo-composer-bottom-sheet';
import { TodoComposerSubmitButton } from '@src/features/planning/todo/components/todo-composer-submit-button';
import { TodoStamp } from '@src/features/planning/todo/components/todo-stamp';
import { TodoTitleInput } from '@src/features/planning/todo/components/todo-title-input';
import { hasSubTodoRoom } from '@src/features/planning/todo/domains/sub-todo.model';
import type { Todo } from '@src/features/planning/todo/domains/todo.model';
import { useSuspenseSheetTodo } from '@src/features/planning/todo/hooks/use-suspense-sheet-todo';
import { useTodoSheetDateKey } from '@src/features/planning/todo/hooks/use-todo-params';
import { useAddSubTodoMutationOptions } from '@src/features/planning/todo/queries/sub-todo.mutations';
import { subTodoFormSchema } from '@src/features/planning/todo/schemas/sub-todo-form.schema';
import {
  getFirstLineInset,
  SUB_TODO_INDENT_PT,
  SUB_TODO_THREAD,
  TODO_FIRST_LINE_HEIGHT_PT,
  TODO_STAMP_GAP_PT,
} from '@src/features/planning/todo/utils/todo-row.geometry';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import { Box, getTextMetrics, HStack, Text, ThreadLine, useSheetRoute } from '@src/shared/ui';
import { useMutation } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import type { ComponentProps, PropsWithChildren } from 'react';
import { Controller, FormState, useForm, Watch } from 'react-hook-form';

import { SubTodoDictation } from './sub-todo-dictation';
import { TodoFormSheetBoundary } from './todo-form-sheet-boundary';

export function SubTodoCreateBottomSheet() {
  return (
    <TodoFormSheetBoundary>
      <SubTodoCreateBottomSheet.Form />
    </TodoFormSheetBoundary>
  );
}

function SubTodoCreateBottomSheetForm() {
  const sheet = useSheetRoute('/feed');
  const todo = useSuspenseSheetTodo({ onMissing: () => sheet.exit() });

  if (todo == null) {
    return null;
  }

  return (
    <SubTodoCreateForm
      todo={todo}
      isOpen={sheet.isOpen}
      onOpenChange={sheet.onOpenChange}
      onClose={() => sheet.close()}
    />
  );
}
SubTodoCreateBottomSheet.Form = SubTodoCreateBottomSheetForm;

interface SubTodoCreateFormProps extends Pick<
  ComponentProps<typeof TodoComposerBottomSheet>,
  'isOpen' | 'onOpenChange'
> {
  todo: Todo;
  onClose: () => void;
}

function SubTodoCreateForm({ todo, isOpen, onOpenChange, onClose }: SubTodoCreateFormProps) {
  const { t } = useTranslation('todo');
  const [date] = useTodoSheetDateKey();
  const form = useForm({
    resolver: zodResolver(subTodoFormSchema),
    defaultValues: { title: '' },
  });
  const addSubTodo = useMutation(useAddSubTodoMutationOptions());

  const submitSubTodo = (isContinuing: boolean) =>
    form.handleSubmit(async ({ title }) => {
      const sentText = form.getValues('title');
      await addSubTodo.mutateAsync({ todoId: todo.id, title, date });
      if (!isContinuing || !hasSubTodoRoom(todo.subTodos.length + 1)) {
        form.reset();
        onClose();

        return;
      }
      // 보내는 동안 다음 것을 쓰기 시작했으면 그 글은 남긴다
      const text = form.getValues('title');
      form.setValue('title', text.startsWith(sentText) ? text.slice(sentText.length) : text, {
        shouldValidate: true,
      });
    })();

  // isPending은 다음 렌더에야 켜져 같은 프레임의 두 번째 탭·완료 키가 하나 더 만든다
  const saveOnce = useSingleTap((isContinuing: boolean) => {
    if (!addSubTodo.isPending) {
      submitSubTodo(isContinuing).catch(noop);
    }
  });

  // 저장 중에는 아무 일도 하지 않는다. 시트를 닫으면 저장 결과를 볼 수 없다. 빈 칸은 다 적었다는 뜻이라 닫는다
  const handleTitleSubmit = (title: string) => {
    if (addSubTodo.isPending) {
      return;
    }
    if (title.trim() === '') {
      onClose();

      return;
    }
    saveOnce(true);
  };

  return (
    <TodoComposerBottomSheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      onOpenStart={() => form.setFocus('title')}
      title={
        <UnderParentTodo todo={todo}>
          <Controller
            control={form.control}
            name="title"
            render={({ field }) => (
              <TodoTitleInput
                ref={field.ref}
                testID="sub-todo-input"
                placeholder={t('subTodo.placeholder')}
                value={field.value}
                onChange={field.onChange}
                onSubmitEditing={() => handleTitleSubmit(field.value)}
              />
            )}
          />
        </UnderParentTodo>
      }
      save={
        <>
          <Watch
            control={form.control}
            name="title"
            render={(title) => (
              <SubTodoDictation
                value={title}
                // 적은 글자처럼 고친 칸으로 두고 바로 검사해 전송·완료 키가 따른다
                onChange={(text) =>
                  form.setValue('title', text, { shouldDirty: true, shouldValidate: true })
                }
              />
            )}
          />
          <FormState
            control={form.control}
            render={({ isValid }) => (
              <TodoComposerSubmitButton
                testID="sub-todo-submit"
                isDisabled={!isValid || addSubTodo.isPending}
                isSubmitting={addSubTodo.isPending}
                onPress={() => saveOnce(false)}
              />
            )}
          />
        </>
      }
    />
  );
}

const FIRST_LINE_HEIGHT_PT = TODO_FIRST_LINE_HEIGHT_PT.sm;
const { x, top, toX, y } = SUB_TODO_THREAD;

/** 쓰는 칸이 어느 할 일에 딸리는지. 부모의 도장에서 내려온 실이 칸에 닿는다 */
function UnderParentTodo({ todo, children }: PropsWithChildren<{ todo: Todo }>) {
  const { fontScale } = useFontScale();
  const inputLineHeight = getTextMetrics('t3', fontScale).lineHeight;

  return (
    <Box>
      <Box>
        <ThreadLine.Trunk x={x} top={top} />
        <HStack
          gap={TODO_STAMP_GAP_PT}
          align="center"
          style={{ minHeight: TODO_FIRST_LINE_HEIGHT_PT.md }}
        >
          <TodoStamp isDone={todo.completed} color={todo.category.color} priority={todo.priority} />
          <Text size="b3" weight="semibold" color="muted" numberOfLines={1} className="flex-1">
            {todo.title}
          </Text>
        </HStack>
      </Box>

      <Box>
        <ThreadLine.Branch x={x} toX={toX} y={y} hasMore={false} />
        <HStack gap={TODO_STAMP_GAP_PT} align="start" style={{ paddingLeft: SUB_TODO_INDENT_PT }}>
          <Box className="justify-center" style={{ height: FIRST_LINE_HEIGHT_PT }}>
            <TodoStamp size="sm" isDone={false} />
          </Box>
          <Box
            flex={1}
            style={{ paddingTop: getFirstLineInset(FIRST_LINE_HEIGHT_PT, inputLineHeight) }}
          >
            {children}
          </Box>
        </HStack>
      </Box>
    </Box>
  );
}
