import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  Checkbox,
  HStack,
  ListRow,
  Result,
  SettingsListGroup,
  Text,
  TextSkeleton,
  VStack,
  CalendarIllustration,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Accordion, ControlField, Skeleton } from 'heroui-native';
import { type ComponentProps, useDeferredValue } from 'react';
import { match, P } from 'ts-pattern';

import {
  type TodoImportCollection,
  TodoImportCollectionPolicy,
} from '../domains/todo-import-collection.model';
import type { TodoImportRange } from '../domains/todo-import-range.model';
import {
  selectCollectionsByAccount,
  useGetImportCollectionsQueryOptions,
} from '../queries/todo-import-source.queries';
import { CalendarColorDot } from './calendar-color-dot';

interface CalendarSourceListProps extends TodoImportRange {
  // null은 아직 고르지 않아 기본 선택(공휴일·생일·구독 제외)을 보인다
  value: readonly string[] | null;
  onChange: (collectionKeys: string[]) => void;
}

const RECEIVED_ACCORDION_VALUE = 'received';

// 고른 기간에 일정이 있는 캘린더를 계정마다 묶어 고르게 한다
export function CalendarSourceList({
  startDate,
  endDate,
  value,
  onChange,
}: CalendarSourceListProps) {
  const { t } = useTranslation('todoImport');
  const formatCalendarSource = useFormatCalendarSource();
  // 기간을 바꿔 다시 읽는 동안 앞 목록을 흐리게 두고 스켈레톤으로 바꾸지 않는다
  const listedStartDate = useDeferredValue(startDate);
  const listedEndDate = useDeferredValue(endDate);

  const { data: groups } = useSuspenseQuery({
    ...useGetImportCollectionsQueryOptions({ startDate: listedStartDate, endDate: listedEndDate }),
    select: selectCollectionsByAccount,
  });

  const isStale = listedStartDate !== startDate || listedEndDate !== endDate;

  const { collections, accounts, receivedCollections } = groups;
  const selected = TodoImportCollectionPolicy.getSelectedCollections(collections, value);
  const selectedKeys = new Set(selected.map((collection) => collection.collectionKey));
  const isAtLimit = TodoImportCollectionPolicy.isAtCollectionLimit(selected);
  const hasSelectedReceived = receivedCollections.some((collection) =>
    selectedKeys.has(collection.collectionKey),
  );

  const hasEvents = collections.some((collection) =>
    TodoImportCollectionPolicy.isSelectable(collection),
  );

  const getItemProps = (collection: TodoImportCollection) => ({
    collection,
    isSelected: selectedKeys.has(collection.collectionKey),
    // 한 번에 고를 수 있는 캘린더 수에 닿으면 고르지 않은 캘린더를 막는다. 이유는 스크린이 버튼 위에 보인다
    isDisabled: isAtLimit && !selectedKeys.has(collection.collectionKey),
    onSelectedChange: (isSelected: boolean) =>
      onChange(
        collections
          .filter(({ collectionKey }) =>
            collectionKey === collection.collectionKey
              ? isSelected
              : selectedKeys.has(collectionKey),
          )
          .map(({ collectionKey }) => collectionKey),
      ),
  });

  return (
    <VStack gap={12} className={cn(isStale && 'opacity-50')}>
      {/* 일정이 없어도 캘린더는 아래에 남겨, 캘린더를 못 찾은 것과 가려진다 */}
      {!hasEvents && <CalendarSourceList.Empty />}

      {accounts.map(({ accountKey, account, collections: group }) => (
        // 회사 로고는 상표 규정상 쓰지 않고, iOS 캘린더처럼 계정 이름만 글자로 보인다
        <SettingsListGroup key={accountKey} label={formatCalendarSource(account)}>
          {group.map((collection, index) => (
            <Box key={collection.collectionKey}>
              {index > 0 && <SettingsListGroup.Separator />}
              <CalendarSourceList.Item {...getItemProps(collection)} />
            </Box>
          ))}
        </SettingsListGroup>
      ))}

      {receivedCollections.length > 0 && (
        <Accordion
          variant="surface"
          selectionMode="multiple"
          defaultValue={hasSelectedReceived ? [RECEIVED_ACCORDION_VALUE] : []}
          hideSeparator
        >
          <Accordion.Item value={RECEIVED_ACCORDION_VALUE}>
            <Accordion.Trigger className="min-h-13.5 px-4 py-2">
              <Text size="b2" weight="semibold" numberOfLines={1} className="flex-1">
                {t('calendars.receivedTitle', { count: receivedCollections.length })}
              </Text>
              <Accordion.Indicator />
            </Accordion.Trigger>
            <Accordion.Content className="px-0 pb-0">
              {/* 접는 목록은 머리말이 묶음 이름이라 묶음에 다시 적지 않는다 */}
              {receivedCollections.map((collection) => (
                <Box key={collection.collectionKey}>
                  <SettingsListGroup.Separator />
                  <CalendarSourceList.Item {...getItemProps(collection)} />
                </Box>
              ))}
            </Accordion.Content>
          </Accordion.Item>
        </Accordion>
      )}
    </VStack>
  );
}

interface ItemProps extends Omit<ComponentProps<typeof ControlField>, 'children'> {
  collection: TodoImportCollection;
}

// 일정이 없는 캘린더는 스스로 막는다
function CalendarSourceListItem({
  collection,
  isSelected,
  isDisabled: isDisabledByParent = false,
  className,
  ...props
}: ItemProps) {
  const { t } = useTranslation('todoImport');
  const hasEvents = TodoImportCollectionPolicy.isSelectable(collection);
  const isDisabled = !hasEvents || isDisabledByParent;
  // 고른 기간에 일정이 없어 고를 수 없는 이유를 개수 대신 말로 보인다
  const countLabel = hasEvents
    ? t('calendars.itemCount', { count: collection.itemCount })
    : t('calendars.noEventsInRange');

  return (
    <ControlField
      isSelected={isSelected}
      isDisabled={isDisabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: isSelected === true, disabled: isDisabled }}
      accessibilityLabel={`${collection.title}, ${countLabel}`}
      className={cn('min-h-13.5 px-4', className)}
      {...props}
    >
      <ListRow
        verticalPadding="medium"
        isDisabled={isDisabled}
        className="flex-1"
        left={<CalendarColorDot color={collection.color} />}
        contents={
          <Text size="b2" weight="semibold" numberOfLines={2}>
            {collection.title}
          </Text>
        }
        right={
          <HStack align="center" gap={12}>
            <Text size="b3" color="muted" className="tabular-nums">
              {countLabel}
            </Text>
            <ControlField.Indicator>
              {/* 막히면 줄이 통째로 흐려져 칸이 한 번 더 흐려지지 않게 한다 */}
              <Checkbox className="disabled:opacity-100" />
            </ControlField.Indicator>
          </HStack>
        }
      />
    </ControlField>
  );
}

function CalendarSourceListItemLoading() {
  return (
    <ListRow
      verticalPadding="medium"
      horizontalPadding="medium"
      className="min-h-13.5"
      left={<Skeleton className="size-3 rounded-full" />}
      contents={<TextSkeleton size="b2" className="w-28" />}
      right={<Skeleton className="size-6 rounded-full" />}
    />
  );
}
CalendarSourceListItem.Loading = CalendarSourceListItemLoading;

CalendarSourceList.Item = CalendarSourceListItem;

function CalendarSourceListLoading() {
  return (
    <SettingsListGroup>
      <Box className="px-4 pt-2.5 pb-0.5">
        <TextSkeleton size="b4" className="w-24" />
      </Box>
      <CalendarSourceList.Item.Loading />
      <SettingsListGroup.Separator />
      <CalendarSourceList.Item.Loading />
      <SettingsListGroup.Separator />
      <CalendarSourceList.Item.Loading />
    </SettingsListGroup>
  );
}
CalendarSourceList.Loading = CalendarSourceListLoading;

CalendarSourceList.Error = SettingsListGroup.Error;

function CalendarSourceListEmpty() {
  const { t } = useTranslation('todoImport');

  return (
    <Result
      icon={<CalendarIllustration size="block" />}
      placement="inline"
      title={t('calendars.emptyTitle')}
      description={t('calendars.emptyDescription')}
    />
  );
}
CalendarSourceList.Empty = CalendarSourceListEmpty;

// 계정 캘린더는 계정 이름이고, 공휴일·생일·구독 캘린더는 계정과 상관없이 따로 모은 묶음 이름이다
function useFormatCalendarSource(): (collection: TodoImportCollection) => string {
  const { t } = useTranslation('todoImport');

  return (collection) => {
    if (TodoImportCollectionPolicy.isReceivedCalendar(collection)) {
      return t('calendars.accounts.received');
    }
    const email = TodoImportCollectionPolicy.findAccountEmail(collection);
    return match(collection.accountProvider)
      .with('icloud', () => t('calendars.accounts.icloud'))
      .with('google', () =>
        email == null
          ? t('calendars.accounts.google')
          : t('calendars.accounts.googleWithEmail', { email }),
      )
      .with('outlook', () =>
        email == null
          ? t('calendars.accounts.outlook')
          : t('calendars.accounts.outlookWithEmail', { email }),
      )
      .with('device', () => t('calendars.accounts.device'))
      .with(P.union('subscribed', 'birthdays'), () => t('calendars.otherAccount'))
      .with('other', () => collection.accountName ?? t('calendars.otherAccount'))
      .exhaustive();
  };
}
