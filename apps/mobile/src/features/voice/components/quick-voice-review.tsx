import { TODO_SERIES_LIMITS } from '@aido/api/vocabulary';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { useTranslation } from '@src/shared/i18n';
import {
  InlineAlert,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  VStack,
} from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import type { ComponentProps } from 'react';

import { PlanReview } from './plan-review';

interface QuickVoiceReviewProps extends Omit<
  ComponentProps<typeof PlanReview>,
  'fallbackCategoryId' | 'categories'
> {
  /** 저장하다 반복 한도에 걸려 돌아왔다. 어느 반복인지는 서버가 알려 주지 않아 고르게 한다 */
  hasRepeatLimit: boolean;
}

/** AI가 나눈 할 일을 고르는 자리. 카테고리를 말하지 않은 할 일은 첫 카테고리에 넣는다 */
export function QuickVoiceReview({ hasRepeatLimit, ...planReviewProps }: QuickVoiceReviewProps) {
  const { t } = useTranslation('voice');
  const { data: categoriesResult, refetch } = useSuspenseQuery(useGetTodoCategoriesQueryOptions());
  const fallbackCategoryId = TodoCategoryPolicy.findInitialCategoryId(
    categoriesResult.categories,
    null,
  );

  if (fallbackCategoryId == null) {
    return <QuickVoiceReview.Error reset={() => refetch()} />;
  }
  return (
    <VStack gap={16} testID="quick-voice-review">
      {hasRepeatLimit && (
        <InlineAlert
          title={t('note.repeatLimit', { amount: TODO_SERIES_LIMITS.MAX_ACTIVE_PER_USER })}
        />
      )}
      <PlanReview
        {...planReviewProps}
        categories={categoriesResult.categories}
        fallbackCategoryId={fallbackCategoryId}
      />
    </VStack>
  );
}

function QuickVoiceReviewError({ reset }: Pick<QueryErrorFallbackProps, 'reset'>) {
  return <QueryErrorFallback placement="inline" reset={reset} />;
}
QuickVoiceReview.Error = QuickVoiceReviewError;
