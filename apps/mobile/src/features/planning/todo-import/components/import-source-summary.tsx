import { useTranslation } from '@src/shared/i18n';
import { HStack, Text, VStack } from '@src/shared/ui';
import { compact, take } from 'es-toolkit';
import type { ComponentProps } from 'react';

import {
  type TodoImportCollection,
  TodoImportCollectionPolicy,
} from '../domains/todo-import-collection.model';
import { CalendarColorDot } from './calendar-color-dot';

interface ImportSourceSummaryProps extends Pick<ComponentProps<typeof VStack>, 'className'> {
  collections: readonly TodoImportCollection[];
}

/** 이름을 다 적는 캘린더 수. 넘으면 나머지는 수로 줄여 20개를 골라도 넣을 곳이 화면 밖으로 밀리지 않는다 */
const NAMED_CALENDAR_COUNT = 3;

export function ImportSourceSummary({ collections, className }: ImportSourceSummaryProps) {
  const { t } = useTranslation('todoImport');

  const namedCollections = take(collections, NAMED_CALENDAR_COUNT);
  const restCount = collections.length - namedCollections.length;
  const events = t('categories.eventCount', {
    count: TodoImportCollectionPolicy.calculateItemCount(collections),
  });
  const rest = restCount === 0 ? null : t('categories.moreCalendars', { count: restCount });

  return (
    <VStack
      gap={4}
      accessible
      accessibilityLabel={compact([
        events,
        ...namedCollections.map(({ title }) => title),
        rest,
      ]).join(', ')}
      className={className}
    >
      <Text size="b1" weight="bold" className="tabular-nums">
        {events}
      </Text>
      <HStack className="flex-wrap gap-x-3 gap-y-0.5">
        {namedCollections.map(({ collectionKey, color, title }) => (
          <HStack key={collectionKey} align="center" gap={6} className="max-w-full">
            <CalendarColorDot color={color} />
            <Text size="b4" color="muted" numberOfLines={1} className="shrink">
              {title}
            </Text>
          </HStack>
        ))}
        {rest != null && (
          <Text size="b4" color="muted">
            {rest}
          </Text>
        )}
      </HStack>
    </VStack>
  );
}
