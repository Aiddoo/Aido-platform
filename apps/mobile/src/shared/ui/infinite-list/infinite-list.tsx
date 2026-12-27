import { FlashList, type FlashListProps, type FlashListRef } from '@shopify/flash-list';
import { useTranslation } from '@src/shared/i18n';
import type { FetchNextPageOptions } from '@tanstack/react-query';
import { Spinner } from 'heroui-native';
import type { Ref } from 'react';

import { HStack } from '../h-stack/h-stack';
import { QueryErrorFallback } from '../query-error-boundary/query-error-fallback';
import { TintedRefreshControl } from '../tinted-refresh-control/tinted-refresh-control';
import { useFetchNextPage } from './use-fetch-next-page';

const END_REACHED_THRESHOLD = 0.5;

export interface InfiniteListProps<T> extends Omit<
  FlashListProps<T>,
  'onEndReached' | 'onEndReachedThreshold' | 'refreshControl' | 'ListFooterComponent'
> {
  ref?: Ref<FlashListRef<T>>;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  fetchNextPage: (options?: FetchNextPageOptions) => Promise<unknown>;
}

export function InfiniteList<T>({
  ref,
  hasNextPage,
  isFetchingNextPage,
  isFetchNextPageError,
  fetchNextPage,
  refreshing,
  onRefresh,
  progressViewOffset,
  ...props
}: InfiniteListProps<T>) {
  const { fetchOnEndReached, retry } = useFetchNextPage({
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  });

  return (
    <FlashList
      {...props}
      ref={ref}
      ListFooterComponent={
        <InfiniteListFooter
          isFetchingNextPage={isFetchingNextPage}
          isFetchNextPageError={isFetchNextPageError}
          onRetry={retry}
        />
      }
      onEndReached={fetchOnEndReached}
      onEndReachedThreshold={END_REACHED_THRESHOLD}
      refreshControl={
        onRefresh == null ? undefined : (
          <TintedRefreshControl
            refreshing={refreshing ?? false}
            onRefresh={onRefresh}
            progressViewOffset={progressViewOffset}
          />
        )
      }
    />
  );
}

export function InfiniteListFooter({
  isFetchingNextPage,
  isFetchNextPageError,
  onRetry,
}: {
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation('common');

  if (isFetchingNextPage) {
    return (
      <HStack className="py-4" align="center" justify="center">
        <Spinner size="sm" />
      </HStack>
    );
  }

  if (isFetchNextPageError) {
    return (
      <HStack className="min-h-11 py-2" align="center" justify="center">
        <QueryErrorFallback.InlineRetryButton
          accessibilityLabel={t('infiniteList.loadMoreFailedLabel')}
          onPress={onRetry}
        />
      </HStack>
    );
  }

  return null;
}
