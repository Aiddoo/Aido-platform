import { zodResolver } from '@hookform/resolvers/zod';
import { SERVER_VALUES_RESET_OPTIONS } from '@src/shared/constants/server-values-reset-options';
import { useRetainedValue } from '@src/shared/hooks/use-retained-value';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  BottomSheet,
  Button,
  KeyboardBottomSheet,
  QueryErrorBoundary,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  TextButton,
  useSheetRoute,
  VStack,
} from '@src/shared/ui';
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { type ComponentProps, Suspense, useEffect } from 'react';
import { Controller, FormState, useForm, Watch } from 'react-hook-form';

import { toTodoCategoryChange, toTodoCategoryFormValues } from '../apis/todo-category.mapper';
import {
  DUPLICATE_NAME_FIELD_ERROR,
  findCategoryNameFieldError,
} from '../domains/todo-category.error';
import { type TodoCategory, TodoCategoryPolicy } from '../domains/todo-category.model';
import { useTodoCategoryId } from '../hooks/use-todo-category-params';
import { prefetchDeletionPreview } from '../queries/todo-category-cache';
import { useUpdateTodoCategoryMutationOptions } from '../queries/todo-category.mutations';
import {
  useGetTodoCategoriesQueryOptions,
  useGetTodoCategoryDeletionPreviewQueryOptions,
} from '../queries/todo-category.queries';
import { todoCategoryFormSchema } from '../schemas/todo-category-form.schema';
import { getCategoryIcon } from '../utils/category-icon.view-model';
import { CategoryColorInput } from './category-color-input';
import { CategoryIconInput } from './category-icon-input';
import { CategoryNameInput, getCategoryNameErrorMessage } from './category-name-input';

type CategoryEditBottomSheetProps = Omit<
  ComponentProps<typeof KeyboardBottomSheet>,
  'children' | 'isOpen' | 'onOpenChange'
>;

/** 주 동작 버튼을 키보드 위 고정 영역(`footer`)에 두려면 폼이 시트를 가져야 하므로, 할 일 고치기 시트처럼 읽는 동안에는 시트를 띄우지 않는다 */
export function CategoryEditBottomSheet(props: CategoryEditBottomSheetProps) {
  return (
    <QueryErrorBoundary fallback={CategoryEditBottomSheet.Error}>
      <Suspense fallback={null}>
        <CategoryEditBottomSheet.Form {...props} />
      </Suspense>
    </QueryErrorBoundary>
  );
}

function CategoryEditBottomSheetForm(props: CategoryEditBottomSheetProps) {
  const sheet = useSheetRoute('/settings/category-settings');
  const [categoryId] = useTodoCategoryId();
  const { data: categoriesResult } = useSuspenseQuery(useGetTodoCategoriesQueryOptions());
  const category = useRetainedValue(
    TodoCategoryPolicy.findCategory(categoriesResult.categories, categoryId),
  );

  useEffect(() => {
    if (category == null) {
      sheet.close();
    }
  }, [category, sheet]);

  if (category == null) {
    return null;
  }

  return (
    <CategoryEditForm
      {...props}
      category={category}
      isOpen={sheet.isOpen}
      onOpenChange={sheet.onOpenChange}
      onClose={() => sheet.close()}
      onDeletePress={() =>
        sheet.close({
          type: 'replace',
          href: { pathname: '/todo-categories/[categoryId]/delete', params: { categoryId } },
        })
      }
    />
  );
}
CategoryEditBottomSheet.Form = CategoryEditBottomSheetForm;

function CategoryEditBottomSheetError({ reset }: QueryErrorFallbackProps) {
  const sheet = useSheetRoute('/settings/category-settings');

  return (
    <BottomSheet isOpen={sheet.isOpen} onOpenChange={sheet.onOpenChange}>
      <QueryErrorFallback
        placement="inline"
        reset={reset}
        onInquiry={(href) => sheet.close({ type: 'dismiss-to', href })}
      />
    </BottomSheet>
  );
}
CategoryEditBottomSheet.Error = CategoryEditBottomSheetError;

interface CategoryEditFormProps extends Omit<
  ComponentProps<typeof KeyboardBottomSheet>,
  'children'
> {
  category: TodoCategory;
  onClose: () => void;
  onDeletePress: () => void;
}

function CategoryEditForm({ category, onClose, onDeletePress, ...props }: CategoryEditFormProps) {
  const { t } = useTranslation(['todo', 'common']);
  const queryClient = useQueryClient();
  const { data: categoriesResult } = useSuspenseQuery(useGetTodoCategoriesQueryOptions());
  const deletionPreviewOptions = useGetTodoCategoryDeletionPreviewQueryOptions({
    categoryId: category.id,
  });
  const updateCategory = useMutation(useUpdateTodoCategoryMutationOptions());

  // 다시 받은 카테고리로 비교 기준을 맞춘다. 고치지 않은 칸은 새 값을 보이고 고치던 칸은 남는다
  const form = useForm({
    resolver: zodResolver(todoCategoryFormSchema),
    values: toTodoCategoryFormValues(category),
    resetOptions: SERVER_VALUES_RESET_OPTIONS,
    mode: 'onChange',
  });

  // 실패는 호출부가 받는다. 시트와 입력값은 그대로 둔다
  const submitCategory = form.handleSubmit(async (values) => {
    if (!TodoCategoryPolicy.hasChanges(category, values)) {
      onClose();

      return;
    }

    await updateCategory.mutateAsync(
      { id: category.id, input: toTodoCategoryChange(values) },
      { onSuccess: onClose },
    );
  });
  const handleSubmitError = (error: unknown) => {
    const fieldError = findCategoryNameFieldError(error);
    if (fieldError != null) {
      form.setError('name', fieldError, { shouldFocus: true });
    }
  };
  const handleSavePress = useSingleTap(() => {
    submitCategory().catch(handleSubmitError);
  });
  // 삭제 시트가 미리보기를 기다리지 않게 이 시트가 내려가는 동안 받는다
  const handleDeletePress = useSingleTap(() => {
    prefetchDeletionPreview(queryClient, deletionPreviewOptions);
    onDeletePress();
  });

  return (
    <KeyboardBottomSheet
      {...props}
      onOpenStart={() => form.setFocus('name')}
      footer={
        <FormState
          control={form.control}
          render={({ isValid, isSubmitting }) => (
            <Button
              testID="category-edit-submit"
              isDisabled={!isValid}
              onPress={() => handleSavePress()}
              isLoading={isSubmitting}
            >
              {t('common:actions.save')}
            </Button>
          )}
        />
      }
    >
      <Watch
        control={form.control}
        compute={(values) => ({ icon: getCategoryIcon(values), color: values.color })}
        render={(preview) => (
          <VStack gap={20}>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState }) => {
                const isNameTaken = TodoCategoryPolicy.isNameTaken(
                  categoriesResult.categories,
                  field.value,
                  category.id,
                );
                const error =
                  fieldState.error ?? (isNameTaken ? DUPLICATE_NAME_FIELD_ERROR : undefined);

                return (
                  <CategoryNameInput
                    ref={field.ref}
                    preview={preview}
                    value={field.value}
                    onChange={field.onChange}
                    isInvalid={error != null}
                    errorMessage={getCategoryNameErrorMessage(error)}
                    onSubmitEditing={() => handleSavePress()}
                  />
                );
              }}
            />

            <Controller
              control={form.control}
              name="icon"
              render={({ field }) => (
                <CategoryIconInput
                  value={preview.icon}
                  onChange={field.onChange}
                  color={preview.color}
                />
              )}
            />

            <Controller
              control={form.control}
              name="color"
              render={({ field }) => (
                <CategoryColorInput
                  value={field.value}
                  onChange={field.onChange}
                  icon={preview.icon}
                />
              )}
            />

            <TextButton
              testID="category-edit-delete"
              className="self-center"
              onPress={() => handleDeletePress()}
            >
              {t('category.delete')}
            </TextButton>
          </VStack>
        )}
      />
    </KeyboardBottomSheet>
  );
}
