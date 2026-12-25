import { useTranslation } from '@src/shared/i18n';
import {
  EditDuoIcon,
  RouteBottomSheet,
  type SheetRouteExit,
  TrashDuoIcon,
  VStack,
} from '@src/shared/ui';
import { range } from 'es-toolkit';
import { Skeleton } from 'heroui-native';
import type { ComponentProps } from 'react';

import { useDeleteTodo } from '../hooks/use-delete-todo';
import { useSuspenseSheetSubTodo } from '../hooks/use-suspense-sheet-todo';
import { useTodoSheetDateKey } from '../hooks/use-todo-params';
import { TodoActionRow } from './todo-action-row';

type SubTodoActionsBottomSheetProps = Omit<
  ComponentProps<typeof RouteBottomSheet>,
  'fallbackHref' | 'loading' | 'children'
>;

export function SubTodoActionsBottomSheet(props: SubTodoActionsBottomSheetProps) {
  return (
    <RouteBottomSheet
      {...props}
      fallbackHref="/feed"
      loading={<SubTodoActionsBottomSheet.Loading />}
    >
      {(sheet) => <SubTodoActionsBottomSheet.ActionList onClose={sheet.close} />}
    </RouteBottomSheet>
  );
}

interface SubTodoActionListProps {
  onClose: (next?: SheetRouteExit) => void;
}

function SubTodoActionsBottomSheetActionList({ onClose }: SubTodoActionListProps) {
  const { t } = useTranslation('todo');
  const [date] = useTodoSheetDateKey();
  const target = useSuspenseSheetSubTodo({ onMissing: onClose });
  const deleteTodo = useDeleteTodo();

  if (target == null) {
    return null;
  }
  const { todo, subTodo } = target;

  const handleDelete = () => {
    deleteTodo({ kind: 'sub-todo', todo, subTodo });
    onClose();
  };

  return (
    <VStack gap={8}>
      <TodoActionRow
        Icon={EditDuoIcon}
        label={t('actions.edit')}
        hasArrow
        onPress={() =>
          onClose({
            type: 'replace',
            href: {
              pathname: '/todo/[todoId]/sub-todos/[subTodoId]/edit',
              params: { todoId: todo.id, subTodoId: subTodo.id, date },
            },
          })
        }
      />

      <TodoActionRow
        Icon={TrashDuoIcon}
        label={t('actions.delete')}
        isDanger
        onPress={handleDelete}
      />
    </VStack>
  );
}
SubTodoActionsBottomSheet.ActionList = SubTodoActionsBottomSheetActionList;

function SubTodoActionsBottomSheetLoading() {
  return (
    <VStack gap={8}>
      {range(2).map((index) => (
        <Skeleton key={index} className="h-14 w-full rounded-xl" />
      ))}
    </VStack>
  );
}
SubTodoActionsBottomSheet.Loading = SubTodoActionsBottomSheetLoading;
