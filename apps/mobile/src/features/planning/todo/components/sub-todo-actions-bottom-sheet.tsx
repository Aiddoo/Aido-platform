import { useTranslation } from '@src/shared/i18n';
import {
  EditDuoIcon,
  RouteBottomSheet,
  SettingsListGroup,
  type SheetRouteExit,
  Text,
  TextSkeleton,
  TrashDuoIcon,
  VStack,
} from '@src/shared/ui';
import { range } from 'es-toolkit';
import { Skeleton } from 'heroui-native';
import type { ComponentProps } from 'react';

import { useDeleteTodo } from '../hooks/use-delete-todo';
import { useSuspenseSheetSubTodo } from '../hooks/use-suspense-sheet-todo';
import { useTodoSheetDateKey } from '../hooks/use-todo-params';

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
    <VStack gap={12}>
      <Text size="b1" weight="bold" numberOfLines={2}>
        {subTodo.title}
      </Text>
      <SettingsListGroup className="-mx-4 bg-transparent py-0">
        <SettingsListGroup.Item
          icon={<SettingsListGroup.Icon Icon={EditDuoIcon} />}
          label={t('actions.edit')}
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

        <SettingsListGroup.Separator />
        <SettingsListGroup.Item
          icon={<SettingsListGroup.Icon Icon={TrashDuoIcon} tone="danger" />}
          label={t('actions.delete')}
          tone="danger"
          hasArrow={false}
          onPress={handleDelete}
        />
      </SettingsListGroup>
    </VStack>
  );
}
SubTodoActionsBottomSheet.ActionList = SubTodoActionsBottomSheetActionList;

function SubTodoActionsBottomSheetLoading() {
  return (
    <VStack gap={12}>
      <TextSkeleton size="b1" className="w-40" />
      <VStack className="-mx-4">
        {range(2).map((index) => (
          <SettingsListGroup.Item.Loading
            key={index}
            icon={<Skeleton className="size-6 rounded-full" />}
          />
        ))}
      </VStack>
    </VStack>
  );
}
SubTodoActionsBottomSheet.Loading = SubTodoActionsBottomSheetLoading;
