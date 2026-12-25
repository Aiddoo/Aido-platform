import { PremiumRequired } from '@src/features/billing/subscription/components/premium-required';
import { useFeatureAccess } from '@src/features/billing/subscription/hooks/use-feature-access';
import { CategoryPicker } from '@src/features/planning/category/components/category-picker';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import {
  findTodoSeriesFailure,
  findTodoSeriesLimit,
} from '@src/features/planning/todo/domains/todo-series.error';
import { useRetainedValue } from '@src/shared/hooks/use-retained-value';
import { useRouteParams } from '@src/shared/hooks/use-route-params';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  InlineAlert,
  QueryErrorBoundary,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  RouteBottomSheet,
  type SheetRouteExit,
  TextButton,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useMutation, useSuspenseQueries } from '@tanstack/react-query';
import { type ComponentProps, useEffect } from 'react';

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
            <SuggestionCategoryBottomSheet.CategoryForm onClose={sheet.close} />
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

function SuggestionCategoryBottomSheetCategoryForm({
  onClose,
}: {
  onClose: (next?: SheetRouteExit) => void;
}) {
  const [{ suggestionId }] = useRouteParams(suggestionParamsSchema);
  const [{ source }] = useRouteParams(suggestionSourceParamSchema);
  const [{ data: list }, { data: categoriesData }] = useSuspenseQueries({
    queries: [useGetSuggestionsQueryOptions(), useGetTodoCategoriesQueryOptions()],
  });
  const suggestion = useRetainedValue(
    list.suggestions.find((candidate) => candidate.id === suggestionId) ?? null,
  );
  const defaultCategoryId = TodoCategoryPolicy.findInitialCategoryId(
    categoriesData.categories,
    suggestion?.suggestedCategoryId ?? null,
  );
  const promptSuggestionLimit = usePromptSuggestionLimit();
  // 한도 안내는 mutation 단계에 건다. 호출 단계 콜백은 응답 전에 시트가 내려가면 불리지 않는다
  const actOnSuggestion = useMutation({
    ...useActOnSuggestionMutationOptions(),
    onError: promptSuggestionLimit,
  });
  // isPending은 다시 그린 뒤에야 켜져 같은 프레임의 두 번째 누름이 수락을 한 번 더 보낸다
  const acceptSuggestion = useSingleTap((acceptedSuggestionId: number, categoryId: number) =>
    actOnSuggestion.mutate(
      {
        suggestionId: acceptedSuggestionId,
        input: { action: 'accept', categoryId, repeatEnd: 'NEVER' },
        source,
      },
      { onSuccess: () => onClose({ type: 'dismiss-to', href: '/feed' }) },
    ),
  );

  useEffect(() => {
    if (suggestion == null || defaultCategoryId == null) {
      onClose();
    }
  }, [suggestion, defaultCategoryId, onClose]);

  if (suggestion == null || defaultCategoryId == null) {
    return null;
  }

  const { isPending, variables, error } = actOnSuggestion;

  return (
    <VStack gap={16}>
      {findTodoSeriesFailure(error) === 'limit' && (
        <SuggestionCategoryBottomSheet.RepeatLimit
          limit={findTodoSeriesLimit(error)}
          onManage={() => onClose({ type: 'dismiss-to', href: '/feed' })}
        />
      )}
      {/* 응답을 기다리는 동안 다른 카테고리로 한 번 더 만들지 않는다 */}
      <Box
        pointerEvents={isPending ? 'none' : 'auto'}
        className={cn(isPending && 'opacity-50')}
        accessibilityState={{ busy: isPending }}
      >
        <CategoryPicker
          value={variables?.input.categoryId ?? defaultCategoryId}
          onChange={(categoryId) => acceptSuggestion(suggestion.id, categoryId)}
        />
      </Box>
    </VStack>
  );
}
SuggestionCategoryBottomSheet.CategoryForm = SuggestionCategoryBottomSheetCategoryForm;

interface SuggestionCategoryBottomSheetRepeatLimitProps {
  limit: number | null;
  onManage: () => void;
}

/** 반복이 꽉 차 만들지 못한 까닭과 정리하러 가는 길. 제안은 목록에 남아 정리한 뒤 다시 만들 수 있다 */
function SuggestionCategoryBottomSheetRepeatLimit({
  limit,
  onManage,
}: SuggestionCategoryBottomSheetRepeatLimitProps) {
  const { t } = useTranslation(['ai', 'todo']);

  return (
    <InlineAlert
      status="danger"
      title={t('todo:toast.series.limit.title', { limit })}
      description={t('todo:toast.series.limit.description')}
      accessibilityLiveRegion="polite"
      testID="suggestion-repeat-limit"
      action={
        <TextButton size="sm" variant="arrow" onPress={onManage}>
          {t('ai:suggestions.manageRepeats')}
        </TextButton>
      }
    />
  );
}
SuggestionCategoryBottomSheet.RepeatLimit = SuggestionCategoryBottomSheetRepeatLimit;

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

SuggestionCategoryBottomSheet.Loading = CategoryPicker.Loading;
