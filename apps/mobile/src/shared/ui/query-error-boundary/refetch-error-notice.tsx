import { formatRelativeTimeLabel } from '@src/shared/date/format/date-labels';
import { fromEpochMs } from '@src/shared/date/instant';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTranslation } from '@src/shared/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ComponentProps } from 'react';

import { Text } from '../text/text';
import { QueryErrorFallback } from './query-error-fallback';

interface RefetchErrorNoticeProps extends Omit<
  ComponentProps<typeof QueryErrorFallback.Inline>,
  'message' | 'reset'
> {
  query: Pick<UseQueryResult, 'isRefetchError' | 'isFetching' | 'dataUpdatedAt' | 'refetch'>;
}

/** 전에 받은 내용은 그대로 두고 새로 받지 못했다는 것만 한 줄로 알린다. 다시 받으면 사라진다 */
export function RefetchErrorNotice({ query, ...props }: RefetchErrorNoticeProps) {
  if (!query.isRefetchError) {
    return null;
  }
  return <Notice query={query} {...props} />;
}

function Notice({ query, className, ...props }: RefetchErrorNoticeProps) {
  const { t } = useTranslation('common');
  const now = useMinuteNow();
  const dateFormat = useDateFormatContext();

  if (query.isFetching) {
    return (
      <Text size="b4" color="muted" align="center" className={className}>
        {t('refetchError.retrying')}
      </Text>
    );
  }
  return (
    <QueryErrorFallback.Inline
      message={t('refetchError.message', {
        relative: formatRelativeTimeLabel(fromEpochMs(query.dataUpdatedAt), now, dateFormat),
      })}
      reset={() => {
        query.refetch();
      }}
      className={className}
      {...props}
    />
  );
}
