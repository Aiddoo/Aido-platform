import { PremiumRequired } from '@src/features/billing/subscription/components/premium-required';
import { useFeatureAccess } from '@src/features/billing/subscription/hooks/use-feature-access';
import { CategoryPicker } from '@src/features/planning/category/components/category-picker';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { useRetainedValue } from '@src/shared/hooks/use-retained-value';
import { useRouteParams } from '@src/shared/hooks/use-route-params';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  Button,
  QueryErrorBoundary,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  RouteBottomSheet,
  type SheetRouteExit,
  VStack,
} from '@src/shared/ui';
import { useMutation, useSuspenseQueries } from '@tanstack/react-query';
import { Skeleton } from 'heroui-native';
import { type ComponentProps, useEffect, useState } from 'react';

import { isSuggestionsPremiumRequiredError } from '../domains/suggestion.error';
import { usePromptSuggestionLimit } from '../hooks/use-prompt-suggestion-limit';
import { useActOnSuggestionMutationOptions } from '../queries/suggestion.mutations';
import { useGetSuggestionsQueryOptions } from '../queries/suggestion.queries';
import {
  suggestionParamsSchema,
  suggestionSourceParamSchema,
} from '../schemas/suggestion-params.schema';

type SuggestionCategoryBottomSheetProps = Omit<
  ComponentProps<typeof RouteBottomSheet>,
  'fallbackHref' | 'loading' | 'children'
>;

export function SuggestionCategoryBottomSheet(props: SuggestionCategoryBottomSheetProps) {
  const featureAccess = useFeatureAccess('AI_SUGGESTION');

  return (
    <RouteBottomSheet
      {...props}
      fallbackHref="/suggestions"
      loading={<SuggestionCategoryBottomSheet.Loading />}
    >
      {(sheet) => {
        if (!sheet.isOpen) {
          return null;
        }
        if (featureAccess.status === 'free') {
          return <SuggestionCategoryBottomSheet.PremiumRequired onClose={sheet.close} />;
        }
        return (
          <QueryErrorBoundary
            resetScope="parent"
            fallback={(fallbackProps) => (
              <SuggestionCategoryBottomSheet.Error {...fallbackProps} onClose={sheet.close} />
            )}
          >
            <SuggestionCategoryBottomSheet.AcceptForm onClose={sheet.close} />
          </QueryErrorBoundary>
        );
      }}
    </RouteBottomSheet>
  );
}

/** 구독이 끝난 뒤 예전 링크로 열면 고칠 수 없는 오류 대신 프리미엄을 안내한다. 페이월은 시트를 닫고 연다 */
function SuggestionCategoryBottomSheetPremiumRequired({
  onClose,
}: {
  onClose: (next?: SheetRouteExit) => void;
}) {
  return (
    <PremiumRequired
      feature="AI_SUGGESTION"
      surface="suggestions"
      placement="inline"
      onSubscribe={(href) => onClose({ type: 'replace', href })}
    />
  );
}
SuggestionCategoryBottomSheet.PremiumRequired = SuggestionCategoryBottomSheetPremiumRequired;

function SuggestionCategoryBottomSheetAcceptForm({
  onClose,
}: {
  onClose: (next?: SheetRouteExit) => void;
}) {
  const { t } = useTranslation('ai');
  const [{ suggestionId }] = useRouteParams(suggestionParamsSchema);
  const [{ source }] = useRouteParams(suggestionSourceParamSchema);
  const [{ data: list }, { data: categoriesData }] = useSuspenseQueries({
    queries: [useGetSuggestionsQueryOptions(), useGetTodoCategoriesQueryOptions()],
  });
  const suggestion = useRetainedValue(
    list.suggestions.find((candidate) => candidate.id === suggestionId) ?? null,
  );
  const [categoryId, setCategoryId] = useState(() =>
    TodoCategoryPolicy.findInitialCategoryId(
      categoriesData.categories,
      suggestion?.suggestedCategoryId ?? null,
    ),
  );
  const promptSuggestionLimit = usePromptSuggestionLimit();
  // 한도 안내는 mutation 단계에 건다. 호출 단계 콜백은 응답 전에 시트가 내려가면 불리지 않는다
  const actOnSuggestion = useMutation({
    ...useActOnSuggestionMutationOptions(),
    onError: promptSuggestionLimit,
  });
  // isPending은 다시 그린 뒤에야 켜져 같은 프레임의 두 번째 누름이 수락을 한 번 더 보낸다
  const handleSubmit = useSingleTap((acceptedSuggestionId: number, acceptedCategoryId: number) =>
    actOnSuggestion.mutate(
      {
        suggestionId: acceptedSuggestionId,
        input: { action: 'accept', categoryId: acceptedCategoryId },
        source,
      },
      { onSuccess: () => onClose({ type: 'dismiss-to', href: '/feed' }) },
    ),
  );

  useEffect(() => {
    if (suggestion == null || categoryId == null) {
      onClose();
    }
  }, [suggestion, categoryId, onClose]);

  if (suggestion == null || categoryId == null) {
    return null;
  }

  return (
    <VStack gap={20}>
      <CategoryPicker value={categoryId} onChange={setCategoryId} />
      <Button
        testID="category-select-submit"
        onPress={() => handleSubmit(suggestion.id, categoryId)}
        isLoading={actOnSuggestion.isPending}
      >
        {t('suggestions.item.make')}
      </Button>
    </VStack>
  );
}
SuggestionCategoryBottomSheet.AcceptForm = SuggestionCategoryBottomSheetAcceptForm;

/** 권한 스냅샷이 늦어 프리미엄으로 물었다 막히면 프리미엄을, 그 밖의 실패는 다시 시도를 안내한다 */
function SuggestionCategoryBottomSheetError({
  error,
  reset,
  onClose,
}: QueryErrorFallbackProps & { onClose: (next?: SheetRouteExit) => void }) {
  if (isSuggestionsPremiumRequiredError(error)) {
    return <SuggestionCategoryBottomSheet.PremiumRequired onClose={onClose} />;
  }

  return (
    <QueryErrorFallback
      placement="inline"
      reset={reset}
      onInquiry={(href) => onClose({ type: 'dismiss-to', href })}
    />
  );
}
SuggestionCategoryBottomSheet.Error = SuggestionCategoryBottomSheetError;

function SuggestionCategoryBottomSheetLoading() {
  return (
    <VStack gap={20}>
      <CategoryPicker.Loading />
      <Skeleton className="h-12 w-full rounded-field" />
    </VStack>
  );
}
SuggestionCategoryBottomSheet.Loading = SuggestionCategoryBottomSheetLoading;
