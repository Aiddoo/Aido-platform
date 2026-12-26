import { zodResolver } from '@hookform/resolvers/zod';
import { useEntitlementGate } from '@src/features/billing/subscription/hooks/use-entitlement-gate';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { Button, KeyboardBottomSheet, useSheetRoute, VStack } from '@src/shared/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type ComponentProps, useEffect, useEffectEvent, useState } from 'react';
import { Controller, FormState, useForm, Watch } from 'react-hook-form';

import { CATEGORY_COLOR_OPTIONS } from '../constants/todo-category.constants';
import { getSuggestedCategoryIcon } from '../domains/category-icon.model';
import {
  DUPLICATE_NAME_FIELD_ERROR,
  findCategoryNameFieldError,
} from '../domains/todo-category.error';
import { TodoCategoryPolicy } from '../domains/todo-category.model';
import { useCreateTodoCategoryMutationOptions } from '../queries/todo-category.mutations';
import { useGetTodoCategoriesQueryOptions } from '../queries/todo-category.queries';
import {
  TODO_CATEGORY_FORM_DEFAULT_VALUES,
  todoCategoryFormSchema,
} from '../schemas/todo-category-form.schema';
import { CategoryColorInput } from './category-color-input';
import { CategoryIconInput } from './category-icon-input';
import { CategoryNameInput, getCategoryNameErrorMessage } from './category-name-input';

type CategoryCreateBottomSheetProps = Omit<
  ComponentProps<typeof KeyboardBottomSheet>,
  'children' | 'isOpen' | 'onOpenChange'
>;

export function CategoryCreateBottomSheet(props: CategoryCreateBottomSheetProps) {
  const { t } = useTranslation('todo');
  const sheet = useSheetRoute('/settings/category-settings');
  const gate = useEntitlementGate('TODO_CATEGORY', { surface: 'category_create' });

  // 링크로 바로 열어도 설정의 추가 버튼처럼 이름을 쓰기 전에 막는다. 진입 때 한 번 정해 쓰는 동안 바뀐 한도로 시트를 거두지 않는다
  const [isBlockedOnEntry] = useState(() => gate.isBlocked());
  const createCategory = useMutation(useCreateTodoCategoryMutationOptions());
  // 목록은 처음 색과 겹친 이름 안내를 돕기만 한다. 못 받아도 카테고리는 만들 수 있다
  const { data: categoriesResult } = useQuery({
    ...useGetTodoCategoriesQueryOptions(),
    throwOnError: false,
  });
  const categories = categoriesResult?.categories ?? [];
  const form = useForm({
    resolver: zodResolver(todoCategoryFormSchema),
    defaultValues: {
      ...TODO_CATEGORY_FORM_DEFAULT_VALUES,
      color: TodoCategoryPolicy.getNewCategoryColor(categories, CATEGORY_COLOR_OPTIONS),
    },
    mode: 'onChange',
  });

  // 이름 시트 없이 안내만 띄우고 안내가 끝나면 떠난다. 그사이 한도가 풀렸어도 빈 route가 화면을 막지 않게 떠난다
  const promptLimitOnEntry = useEffectEvent(() => {
    if (!gate.promptIfBlocked({ onFinish: sheet.exit })) {
      sheet.exit();
    }
  });
  useEffect(() => {
    if (isBlockedOnEntry) {
      promptLimitOnEntry();
    }
  }, [isBlockedOnEntry]);

  // 실패는 여기서 받지 않는다. RHF가 실패로 알아야 isSubmitSuccessful이 꺼진 채 남아 다시 보낼 수 있다
  const submitCategory = form.handleSubmit(async (values) => {
    await createCategory.mutateAsync(
      // 고르지 않았으면 이름에 어울려 보이던 그림을 저장한다
      { ...values, icon: values.icon ?? getSuggestedCategoryIcon(values.name) },
      {
        onSuccess: () => sheet.close(),
        // 시트 route 안의 Overlay에 띄워 시트 위에 보인다. 구독하러 가면 시트를 바로 떠난다
        onError: (error) => gate.promptIfBlockedError(error, { onSubscribe: sheet.exit }),
      },
    );
  });
  const handleSubmitError = (error: unknown) => {
    const fieldError = findCategoryNameFieldError(error);
    if (fieldError != null) {
      form.setError('name', fieldError, { shouldFocus: true });
    }
  };
  // 훅이라 조기 반환보다 앞에 둔다. 완료 키는 버튼이 꺼져도 들어와 여기서도 막는다
  const handleSavePress = useSingleTap((isSubmitLocked: boolean) => {
    if (isSubmitLocked) {
      return;
    }
    submitCategory().catch(handleSubmitError);
  });

  if (isBlockedOnEntry) {
    return null;
  }

  return (
    <KeyboardBottomSheet
      {...props}
      isOpen={sheet.isOpen}
      onOpenChange={sheet.onOpenChange}
      onOpenStart={() => form.setFocus('name')}
      footer={
        <FormState
          control={form.control}
          // 추가하면 시트가 내려가는 동안에도 같은 이름이 남아 있다. 그동안 다시 보내지 않는다
          render={({ isValid, isSubmitting, isSubmitSuccessful }) => (
            <Button
              isDisabled={!isValid}
              onPress={() => handleSavePress(isSubmitting || isSubmitSuccessful)}
              isLoading={isSubmitting || isSubmitSuccessful}
            >
              {t('category.add')}
            </Button>
          )}
        />
      }
    >
      <Watch
        control={form.control}
        compute={(values) => ({
          icon: values.icon ?? getSuggestedCategoryIcon(values.name),
          color: values.color,
        })}
        render={(preview) => (
          <VStack gap={20}>
            <Controller
              control={form.control}
              name="name"
              render={({ field, fieldState, formState: { isSubmitting, isSubmitSuccessful } }) => {
                const isSubmitLocked = isSubmitting || isSubmitSuccessful;
                // 저장한 카테고리가 목록에 들어온 뒤 시트가 내려가는 동안에는 자기 이름과 견주지 않는다
                const isNameTaken =
                  !isSubmitLocked && TodoCategoryPolicy.isNameTaken(categories, field.value, null);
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
                    onSubmitEditing={() => handleSavePress(isSubmitLocked)}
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
                  onPickerCloseStart={() => form.setFocus('name')}
                />
              )}
            />
          </VStack>
        )}
      />
    </KeyboardBottomSheet>
  );
}
