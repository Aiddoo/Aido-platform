import { TodoDetailsPolicy } from '@src/features/planning/todo/domains/todo-details.model';
import { useTodoId } from '@src/features/planning/todo/hooks/use-todo-params';
import { getOptimisticListDate } from '@src/features/planning/todo/queries/todo-cache';
import { useGetTodoDetailsQueryOptions } from '@src/features/planning/todo/queries/todo.queries';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  BlockIcon,
  FlagIcon,
  MenuActionItem,
  STACK_MENU_ICON,
  HStack,
  IconButton,
  MoreIcon,
  STACK_BACK_ICON,
  STACK_MORE_ICON,
  Text,
  useStackScreenOptions,
  MenuContent,
} from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import { Stack, useRouter } from 'expo-router';
import { Menu } from 'heroui-native';
import { useState } from 'react';

import { useTodoCommentBack } from '../hooks/use-todo-comment-back';

const ACTION_MENU_WIDTH = 180;

/** 펼친 피드의 상세 pane 제목 바. pane은 Stack 화면이 아니라 네이티브 헤더가 없고, 선택 해제는 목록 pane이 맡는다 */
export function TodoCommentTitleBar() {
  const { t } = useTranslation('todo');

  return (
    <HStack align="center" gap={4} className="min-h-14 pr-1 pl-5">
      <Text size="b2" weight="bold" numberOfLines={1} className="min-w-0 flex-1">
        {t('detail.pageTitle')}
      </Text>

      <TodoActionsButton />
      <TodoModerationMenu />
    </HStack>
  );
}

function TodoCommentTitleBarStackHeader() {
  const screenOptions = useStackScreenOptions();
  const { t } = useTranslation(['common', 'moderation', 'todo', 'todoComment']);
  const [todoId] = useTodoId();
  const moderation = useTodoModerationActions({ todoId });
  const { backAction, interceptBack } = useTodoCommentBack();

  const router = useRouter();
  const handleBackPress = useSingleTap(() => {
    if (interceptBack()) {
      return;
    }
    router.back();
  });

  return (
    <>
      <Stack.Screen
        options={{
          ...screenOptions,
          // 작성기가 열려 있으면 swipe가 화면을 닫지 않고 뒤로가기가 작성기부터 닫는다
          gestureEnabled: backAction === 'native',
          title: t('todo:detail.pageTitle'),
        }}
      />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          icon={STACK_BACK_ICON}
          accessibilityLabel={
            backAction === 'closeComposer'
              ? t('todoComment:actions.closeComposer')
              : t('actions.goBack')
          }
          disabled={backAction === 'blocked'}
          onPress={handleBackPress}
        />
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu
          hidden={!moderation.isAvailable}
          icon={STACK_MORE_ICON}
          accessibilityLabel={t('moderation:menu.more')}
        >
          <Stack.Toolbar.MenuAction icon={STACK_MENU_ICON.report} onPress={moderation.report}>
            {t('moderation:menu.report')}
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            icon={STACK_MENU_ICON.block}
            destructive
            onPress={moderation.block}
          >
            {t('moderation:block.action')}
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
    </>
  );
}
TodoCommentTitleBar.StackHeader = TodoCommentTitleBarStackHeader;

/** 내 할 일이면 기존 할 일 옵션 시트를 연다. 친구 할 일의 신고·차단은 TodoModerationMenu가 맡는다. */
function TodoActionsButton() {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const [todoId] = useTodoId();
  const todayKey = useTodayKey();
  const router = useRouter();
  const push = useSingleTap(router.push);
  const { data: detail } = useQuery(useGetTodoDetailsQueryOptions({ todoId }));

  if (detail == null || !detail.permissions.canEdit) {
    return null;
  }

  return (
    <IconButton
      icon={
        <MoreIcon
          width={fontScaledSize(20)}
          height={fontScaledSize(20)}
          colorClassName="text-gray-9"
        />
      }
      className="size-11 rounded-full"
      accessibilityLabel={t('actions.more')}
      onPress={() =>
        push({
          pathname: '/todo/[todoId]/actions',
          params: { todoId, date: getOptimisticListDate(detail.todo, todayKey) },
        })
      }
    />
  );
}

function TodoModerationMenu() {
  const { t } = useTranslation('moderation');
  const fontScaledSize = useFontScaledSize();
  const [todoId] = useTodoId();
  const moderation = useTodoModerationActions({ todoId });
  const [isOpen, setIsOpen] = useState(false);

  if (!moderation.isAvailable) {
    return null;
  }

  return (
    <Menu isOpen={isOpen} onOpenChange={setIsOpen}>
      <Menu.Trigger asChild>
        <IconButton
          icon={
            <MoreIcon
              width={fontScaledSize(20)}
              height={fontScaledSize(20)}
              colorClassName="text-gray-9"
            />
          }
          className="size-11 rounded-full"
          accessibilityLabel={t('menu.more')}
          accessibilityState={{ expanded: isOpen }}
        />
      </Menu.Trigger>
      <MenuContent width={ACTION_MENU_WIDTH}>
        <MenuActionItem Icon={FlagIcon} title={t('menu.report')} onPress={moderation.report} />
        <MenuActionItem
          Icon={BlockIcon}
          title={t('block.action')}
          variant="danger"
          onPress={moderation.block}
        />
      </MenuContent>
    </Menu>
  );
}

/** 할 일 상세 캐시를 함께 읽어 주인 이름을 차단 확인 문구에 넣는다 */
function useTodoModerationActions({ todoId }: { todoId: number }) {
  const { t } = useTranslation('moderation');
  const router = useRouter();
  const push = useSingleTap(router.push);
  const { data: detail } = useQuery(useGetTodoDetailsQueryOptions({ todoId }));

  if (detail == null || !TodoDetailsPolicy.canReport(detail)) {
    return { isAvailable: false, report: noop, block: noop } as const;
  }

  const owner = { userId: detail.owner.id, displayName: detail.owner.name ?? t('fallbackName') };
  return {
    isAvailable: true,
    report: () => push({ pathname: '/todo/[todoId]/report', params: { todoId } }),
    block: () =>
      push({
        pathname: '/users/[userId]/block',
        params: { userId: owner.userId, name: owner.displayName },
      }),
  } as const;
}
