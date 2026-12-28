import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { useFeedSelectedTodoId } from '@src/features/planning/todo/hooks/use-feed-params';
import { useTodoId } from '@src/features/planning/todo/hooks/use-todo-params';
import {
  createSelectOwnListDate,
  selectReportTarget,
} from '@src/features/planning/todo/queries/todo-details.queries';
import { useGetTodoDetailsQueryOptions } from '@src/features/planning/todo/queries/todo.queries';
import {
  type ModerationAction,
  ModerationMenu,
} from '@src/features/social/moderation/components/moderation-menu';
import { useAndroidBackHandler } from '@src/shared/hooks/use-android-back-handler';
import { useDismissKeyboard } from '@src/shared/hooks/use-dismiss-keyboard';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  HStack,
  IconButton,
  MoreIcon,
  STACK_BACK_ICON,
  STACK_MENU_ICON,
  STACK_MORE_ICON,
  Text,
  useOpenSheet,
  useStackScreenOptions,
} from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import { Stack, useRouter } from 'expo-router';
import { useWatch } from 'react-hook-form';
import { match } from 'ts-pattern';

import type { TodoCommentComposer } from '../domains/todo-comment-composer.model';
import { useIsTodoCommentSubmitting } from '../hooks/use-is-todo-comment-submitting';
import { useTodoCommentForm } from '../hooks/use-todo-comment-form';
import { EMPTY_TODO_COMMENT_FORM_VALUES } from '../schemas/todo-comment-form.schema';

const MORE_ICON_SIZE = 20;

/** 펼친 피드의 오른쪽 칸 제목 줄. Stack 화면이 아니라 네이티브 헤더가 없다. Android 뒤로 가기는 화면을 닫지 않고 고른 할 일만 푼다 */
export function TodoCommentTitleBar() {
  const { t } = useTranslation('todo');
  const [, setSelectedTodoId] = useFeedSelectedTodoId();
  const { interceptBack } = useTodoCommentBack();

  useAndroidBackHandler({
    onBack: () => {
      if (!interceptBack()) {
        setSelectedTodoId(undefined);
      }
      return true;
    },
  });

  return (
    <HStack align="center" gap={4} className="min-h-14 pr-1 pl-5">
      <Text size="b2" weight="bold" numberOfLines={1} className="min-w-0 flex-1">
        {t('detail.pageTitle')}
      </Text>

      <TodoActionsButton />
      <TodoModerationButton />
    </HStack>
  );
}

function TodoCommentTitleBarStackHeader() {
  const screenOptions = useStackScreenOptions();
  const { t } = useTranslation(['common', 'moderation', 'todo', 'todoComment']);
  const actions = useOwnTodoActions();
  const moderation = useTodoModerationActions();
  const { backAction, interceptBack } = useTodoCommentBack();
  // 작성기를 닫지 않았으면 화면의 기본 뒤로 가기에 맡긴다
  useAndroidBackHandler({ onBack: interceptBack });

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
        <Stack.Toolbar.Button
          hidden={!actions.isAvailable}
          icon={STACK_MORE_ICON}
          accessibilityLabel={t('todo:actions.more')}
          onPress={actions.open}
        />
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

/** 내 할 일이면 기존 할 일 옵션 시트를 연다. 친구 할 일의 신고·차단은 TodoModerationButton이 맡는다. */
function TodoActionsButton() {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const actions = useOwnTodoActions();

  if (!actions.isAvailable) {
    return null;
  }

  return (
    <IconButton
      icon={
        <MoreIcon
          width={fontScaledSize(MORE_ICON_SIZE)}
          height={fontScaledSize(MORE_ICON_SIZE)}
          colorClassName="text-foreground"
        />
      }
      className="size-11 rounded-full"
      accessibilityLabel={t('actions.more')}
      onPress={actions.open}
    />
  );
}

function useOwnTodoActions() {
  const [todoId] = useTodoId();
  const todayKey = useTodayKey();
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const { data: listDate } = useQuery({
    ...useGetTodoDetailsQueryOptions({ todoId }),
    select: createSelectOwnListDate(todayKey),
  });

  if (listDate == null) {
    return { isAvailable: false, open: noop } as const;
  }

  return {
    isAvailable: true,
    open: () => push({ pathname: '/todo/[todoId]/actions', params: { todoId, date: listDate } }),
  } as const;
}

/** 친구 할 일의 신고·차단. 펼친 피드의 오른쪽 칸에는 네이티브 메뉴가 없어 시트로 연다 */
function TodoModerationButton() {
  const { t } = useTranslation('moderation');
  const fontScaledSize = useFontScaledSize();
  const moderation = useTodoModerationActions();
  const openSheet = useOpenSheet();

  if (!moderation.isAvailable) {
    return null;
  }

  const openModeration = async () => {
    const action = await openSheet<ModerationAction>((close) => (
      <ModerationMenu className="-mx-4" onChange={close} />
    ));
    if (action != null) {
      moderation[action]();
    }
  };

  return (
    <IconButton
      icon={
        <MoreIcon
          width={fontScaledSize(MORE_ICON_SIZE)}
          height={fontScaledSize(MORE_ICON_SIZE)}
          colorClassName="text-foreground"
        />
      }
      className="size-11 rounded-full"
      accessibilityLabel={t('menu.more')}
      onPress={openModeration}
    />
  );
}

/** 주인 이름은 차단을 확인하는 문구에 쓴다 */
function useTodoModerationActions() {
  const formatUserName = useFormatUserName();
  const [todoId] = useTodoId();
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const { data: owner } = useQuery({
    ...useGetTodoDetailsQueryOptions({ todoId }),
    select: selectReportTarget,
  });

  if (owner == null) {
    return { isAvailable: false, report: noop, block: noop } as const;
  }

  return {
    isAvailable: true,
    report: () => push({ pathname: '/todo/[todoId]/report', params: { todoId } }),
    block: () =>
      push({
        pathname: '/users/[userId]/block',
        params: { userId: owner.id, name: formatUserName(owner.name, 'friend') },
      }),
  } as const;
}

type TodoCommentBackAction = 'blocked' | 'closeComposer' | 'native';

interface TodoCommentBackActions {
  backAction: TodoCommentBackAction;
  interceptBack: () => boolean;
}

/** Header back과 Android back이 같은 순서로 동작한다. 작성기를 닫았으면 true를 돌려준다 */
function useTodoCommentBack(): TodoCommentBackActions {
  const dismissKeyboard = useDismissKeyboard();
  const { control, reset } = useTodoCommentForm();
  const mode = useWatch({ control, name: 'mode' });
  const isSubmitting = useIsTodoCommentSubmitting();
  const backAction = getBackAction(mode, { isSubmitting });

  const interceptBack = () =>
    match(backAction)
      .with('blocked', () => true)
      .with('native', () => false)
      .with('closeComposer', () => {
        dismissKeyboard({ animated: false });
        reset(EMPTY_TODO_COMMENT_FORM_VALUES);
        return true;
      })
      .exhaustive();

  return { backAction, interceptBack };
}

/** 작성기가 열려 있으면 먼저 닫고, 아니면 화면을 닫는다. 보내는 중에는 초안을 지키려고 막는다 */
function getBackAction(
  composer: TodoCommentComposer,
  { isSubmitting }: { isSubmitting: boolean },
): TodoCommentBackAction {
  return match({ type: composer.type, isSubmitting })
    .returnType<TodoCommentBackAction>()
    .with({ isSubmitting: true }, () => 'blocked')
    .with({ type: 'new' }, () => 'native')
    .otherwise(() => 'closeComposer');
}
