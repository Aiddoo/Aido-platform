import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { TodoListPolicy } from '@src/features/planning/todo/domains/todo-list.model';
import type { Todo } from '@src/features/planning/todo/domains/todo.model';
import { useTodoSheetDateKey } from '@src/features/planning/todo/hooks/use-todo-params';
import {
  useGetTodoDetailsQueryOptions,
  useGetTodosByDateQueryOptions,
} from '@src/features/planning/todo/queries/todo.queries';
import { todoCreateParamsSchema } from '@src/features/planning/todo/schemas/todo-params.schema';
import { useDraftStorage } from '@src/shared/draft/use-draft-storage';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useLocaleContext } from '@src/shared/hooks/use-locale-context';
import { useRouteParams } from '@src/shared/hooks/use-route-params';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import {
  BottomSheet,
  QueryErrorFallback,
  QueryErrorBoundary,
  type QueryErrorFallbackProps,
  useSheetRoute,
} from '@src/shared/ui';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import { Suspense, useEffect, useState } from 'react';

import { toResumedTodoCreateFormValues, toTodoCreateFormValues } from '../apis/todo-create.mapper';
import { findWrittenScheduleTexts } from '../domains/title-schedule.model';
import { createTodoCopy } from '../domains/todo-copy.model';
import { getResumedStartDate } from '../domains/todo-draft.model';
import { useFindTitleSchedule } from '../hooks/use-find-title-schedule';
import type { TodoCreateFormValues } from '../schemas/todo-create-form.schema';
import { createTodoCreateDraftKey, hasTodoCreateDraftText } from '../utils/todo-create-draft';
import { TodoCreateForm } from './todo-create-form';

interface TodoCreateBottomSheetProps {
  onMemoChanged: () => void;
}

/** 기본 카테고리가 폼 기본값을 정하므로, 카테고리를 읽는 동안에는 시트를 띄우지 않아 폼이 열린 뒤 바뀌지 않게 한다. */
export function TodoCreateBottomSheet({ onMemoChanged }: TodoCreateBottomSheetProps) {
  const [{ copyTodoId }] = useRouteParams(todoCreateParamsSchema);

  return (
    <QueryErrorBoundary fallback={TodoCreateBottomSheet.Error}>
      <Suspense fallback={null}>
        {copyTodoId == null ? (
          <TodoCreateBottomSheet.Form onMemoChanged={onMemoChanged} />
        ) : (
          <TodoCreateBottomSheet.CopyForm copyTodoId={copyTodoId} onMemoChanged={onMemoChanged} />
        )}
      </Suspense>
    </QueryErrorBoundary>
  );
}

TodoCreateBottomSheet.Form = function Form({ onMemoChanged }: TodoCreateBottomSheetProps) {
  const sheet = useSheetRoute('/feed');
  const findTitleSchedule = useFindTitleSchedule();
  const [date] = useTodoSheetDateKey();
  const todayKey = useTodayKey();
  const [{ categoryId: requestedCategoryId, title, time, startVoice }] =
    useRouteParams(todoCreateParamsSchema);
  const { data: categoriesResult } = useSuspenseQuery(useGetTodoCategoriesQueryOptions());
  const categoryId = TodoCategoryPolicy.findInitialCategoryId(
    categoriesResult.categories,
    requestedCategoryId ?? null,
  );
  // 다른 화면이 제목·시각을 채웠거나 바로 말하기로 열었으면 쓰던 초안을 꺼내지 않는다
  const isPrefilled = title != null || time != null || startVoice != null;
  const { restoredDraft, saveDraft, clearDraft, isResumable } = useTodoCreateDraft({ isPrefilled });

  useEffect(() => {
    if (categoryId == null) {
      sheet.exit();
    }
  }, [categoryId, sheet]);

  if (categoryId == null) {
    return null;
  }

  const blankValues: TodoCreateFormValues = {
    title: title ?? '',
    startDate: date,
    endDate: null,
    scheduledTime: time ?? null,
    isAllDay: time == null,
    categoryId,
    priority: 'NONE',
    reminderMinutes: null,
    visibility: 'PUBLIC',
    repeat: null,
    subTodoTitles: [],
    titleSchedule: null,
    ignoredTitleTexts: [],
  };

  const resumeDraft = (draft: TodoCreateFormValues): TodoCreateFormValues => {
    const startDate = getResumedStartDate(draft.startDate, { openedDate: date, todayKey });

    return toResumedTodoCreateFormValues(draft, {
      startDate,
      // 카테고리를 골라 열었으면 그것, 아니면 초안의 것. 없어졌으면 지금 고를 수 있는 카테고리다
      categoryId:
        TodoCategoryPolicy.findInitialCategoryId(
          categoriesResult.categories,
          requestedCategoryId ?? draft.categoryId,
        ) ?? categoryId,
      titleSchedule: findTitleSchedule(draft.title, {
        startDate,
        ignoredTexts: draft.ignoredTitleTexts,
      }),
    });
  };

  return (
    <TodoCreateForm
      defaultValues={restoredDraft == null ? blankValues : resumeDraft(restoredDraft)}
      draft={{ blankValues, saveDraft, clearDraft, isResumable }}
      isCopy={false}
      isVoiceStartRequested={startVoice != null}
      isOpen={sheet.isOpen}
      onOpenChange={sheet.onOpenChange}
      onClose={() => sheet.close()}
      onExit={() => sheet.exit()}
      onMemoChanged={onMemoChanged}
    />
  );
};

interface TodoCopyFormProps extends TodoCreateBottomSheetProps {
  copyTodoId: number;
}

/** "하나 더 만들기". 같은 내용이 채워진 창을 열고 쓰던 초안은 건드리지 않는다 */
TodoCreateBottomSheet.CopyForm = function CopyForm({
  copyTodoId,
  onMemoChanged,
}: TodoCopyFormProps) {
  const sheet = useSheetRoute('/feed');
  const todayKey = useTodayKey();
  const { timezone } = useDateFormatContext();
  const { language } = useLocaleContext();
  const { data: categoriesResult } = useSuspenseQuery(useGetTodoCategoriesQueryOptions());
  const todo = useSuspenseCopySourceTodo(copyTodoId);
  const categoryId = TodoCategoryPolicy.findInitialCategoryId(
    categoriesResult.categories,
    todo?.category.id ?? null,
  );

  useEffect(() => {
    if (categoryId == null) {
      sheet.exit();
    }
  }, [categoryId, sheet]);

  if (todo == null || categoryId == null) {
    return null;
  }

  const copiedValues = {
    ...toTodoCreateFormValues(
      createTodoCopy(todo, { todayKey, timezone }),
      findWrittenScheduleTexts(todo.title, { todayKey, language }),
    ),
    categoryId,
  };

  return (
    <TodoCreateForm
      defaultValues={copiedValues}
      draft={{ blankValues: copiedValues, saveDraft: noop, clearDraft: noop, isResumable: false }}
      isCopy
      isVoiceStartRequested={false}
      isOpen={sheet.isOpen}
      onOpenChange={sheet.onOpenChange}
      onClose={() => sheet.close()}
      onExit={() => sheet.exit()}
      onMemoChanged={onMemoChanged}
    />
  );
};

TodoCreateBottomSheet.Error = function ErrorFallback({ reset }: QueryErrorFallbackProps) {
  const sheet = useSheetRoute('/feed');

  return (
    <BottomSheet isOpen={sheet.isOpen} onOpenChange={sheet.onOpenChange}>
      <QueryErrorFallback
        reset={reset}
        illustrationSize="block"
        onInquiry={(href) => sheet.close({ type: 'dismiss-to', href })}
      />
    </BottomSheet>
  );
};

interface TodoCreateDraftActions {
  /** 이어 쓸 초안. 없거나 초안을 쓰지 않는 창이면 undefined다 */
  restoredDraft: TodoCreateFormValues | undefined;
  saveDraft: (values: TodoCreateFormValues) => void;
  clearDraft: () => void;
  /** 닫은 뒤 다시 열면 쓰던 값이 돌아온다 */
  isResumable: boolean;
}

/**
 * 쓰다 닫은 새 할 일을 계정마다 하나 기억한다.
 * 링크·"하나 더 만들기"로 값을 채워 연 창은 초안을 읽지도 쓰지도 않아 채운 값과 쓰던 초안이 서로 덮지 않는다
 */
function useTodoCreateDraft({ isPrefilled }: { isPrefilled: boolean }): TodoCreateDraftActions {
  // 내 정보를 기다리거나 실패로 막지 않는다. 열 때 계정을 모르면 그 창은 초안 없이 쓴다
  const [accountId] = useState(useMyAccountId());
  const { restoredDraft, saveDraft, clearDraft } = useDraftStorage(
    createTodoCreateDraftKey({ userId: accountId ?? '' }),
  );

  if (isPrefilled || accountId == null) {
    return { restoredDraft: undefined, saveDraft: noop, clearDraft: noop, isResumable: false };
  }

  return {
    restoredDraft,
    saveDraft: (values) => {
      if (hasTodoCreateDraftText(values)) {
        saveDraft(values);

        return;
      }
      clearDraft();
    },
    clearDraft,
    isResumable: true,
  };
}

/**
 * "하나 더 만들기"가 가져올 할 일. 메뉴를 연 날의 목록에 있으면 기다리지 않고 쓰고, 없으면 상세로 받는다.
 * 받는 동안은 undefined이고 볼 수 없는 할 일은 오류 경계가 안내한다
 */
function useSuspenseCopySourceTodo(todoId: number): Todo | undefined {
  const [date] = useTodoSheetDateKey();
  const { data: todosByDate } = useSuspenseQuery(useGetTodosByDateQueryOptions({ date }));
  const listedTodo = TodoListPolicy.findTodo(todosByDate, todoId);
  const { data: todoDetails } = useQuery({
    ...useGetTodoDetailsQueryOptions({ todoId }),
    enabled: listedTodo == null,
    throwOnError: true,
  });

  return listedTodo ?? todoDetails?.todo;
}
