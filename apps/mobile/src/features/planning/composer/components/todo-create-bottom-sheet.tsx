import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { useTodoSheetDateKey } from '@src/features/planning/todo/hooks/use-todo-params';
import { todoCreateParamsSchema } from '@src/features/planning/todo/schemas/todo-params.schema';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useLocaleContext } from '@src/shared/hooks/use-locale-context';
import { useRouteParams } from '@src/shared/hooks/use-route-params';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  BottomSheet,
  QueryErrorActions,
  QueryErrorBoundary,
  type QueryErrorFallbackProps,
  Result,
  useSheetRoute,
} from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import { Suspense, useEffect } from 'react';

import { toResumedTodoCreateFormValues, toTodoCreateFormValues } from '../apis/todo-create.mapper';
import { findWrittenScheduleTexts } from '../domains/title-schedule.model';
import { createTodoCopy } from '../domains/todo-copy.model';
import { useSuspenseCopySourceTodo } from '../hooks/use-copy-source-todo';
import { useFindTitleSchedule } from '../hooks/use-find-title-schedule';
import { useTodoCreateDraft } from '../hooks/use-todo-create-draft';
import type { TodoCreateFormValues } from '../schemas/todo-create-form.schema';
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
    visibility: 'PUBLIC',
    repeat: null,
    subTodoTitles: [],
    titleSchedule: null,
    ignoredTitleTexts: [],
  };

  return (
    <TodoCreateForm
      defaultValues={
        restoredDraft == null
          ? blankValues
          : toResumedTodoCreateFormValues(restoredDraft, {
              todayKey,
              startDate: date,
              categoryId:
                TodoCategoryPolicy.findInitialCategoryId(
                  categoriesResult.categories,
                  requestedCategoryId ?? restoredDraft.categoryId,
                ) ?? categoryId,
              findTitleSchedule,
            })
      }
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
  const { t } = useTranslation('common');
  const sheet = useSheetRoute('/feed');

  return (
    <BottomSheet isOpen={sheet.isOpen} onOpenChange={sheet.onOpenChange}>
      <Result
        title={t('errorBoundary.title')}
        button={
          <QueryErrorActions
            onRetry={reset}
            onInquiry={(href) => sheet.close({ type: 'dismiss-to', href })}
          />
        }
      />
    </BottomSheet>
  );
};
