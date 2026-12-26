import { zodResolver } from '@hookform/resolvers/zod';
import { EntitlementPolicy } from '@src/features/billing/subscription/domains/entitlement.model';
import { useGetEntitlementsQueryOptions } from '@src/features/billing/subscription/queries/entitlement.queries';
import { CategoryColorInput } from '@src/features/planning/category/components/category-color-input';
import { CategoryIcon } from '@src/features/planning/category/components/category-icon';
import {
  CategoryNameInput,
  getCategoryNameErrorMessage,
} from '@src/features/planning/category/components/category-name-input';
import { getSuggestedCategoryIcon } from '@src/features/planning/category/domains/category-icon.model';
import {
  filterByName,
  type TodoCategory,
  TodoCategoryPolicy,
} from '@src/features/planning/category/domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { todoCategoryFormSchema } from '@src/features/planning/category/schemas/todo-category-form.schema';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  BottomSheet,
  Button,
  H4,
  HStack,
  SearchField,
  KeyboardBottomSheet,
  LockIcon,
  PlusIcon,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  SettingsListGroup,
  Text,
  TextButton,
  VStack,
} from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { noop, pick } from 'es-toolkit';
import { RadioGroup } from 'heroui-native';
import { Fragment, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { match, P } from 'ts-pattern';

import {
  type TodoImportCollection,
  TodoImportCollectionPolicy,
} from '../domains/todo-import-collection.model';
import {
  createMergedCategoryTarget,
  createNewCategoryTarget,
  type NewCategoryTarget,
  type TodoImportTarget,
  TodoImportTargetPolicy,
} from '../domains/todo-import-target.model';
import { useNewCategoryDefaults } from '../hooks/use-new-category-defaults';
import { CalendarColorDot } from './calendar-color-dot';

/** 무엇을 넣는지. 캘린더 하나, 또는 고른 캘린더 모두다 */
type CategoryTargetSubject =
  | { kind: 'calendar'; collection: TodoImportCollection }
  | { kind: 'allCalendars'; collections: readonly TodoImportCollection[] };

export interface CategoryTargetBottomSheetProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  subject: CategoryTargetSubject;
  /** 지금 넣을 곳. 새로 만들 카테고리면 맨 위에 골라진 채 보인다 */
  value: TodoImportTarget;
  /** 다른 캘린더가 가리키는 곳. 새 카테고리를 더 만들 수 있는지 셀 때 함께 센다 */
  otherTargets: readonly TodoImportTarget[];
  onChange: (target: TodoImportTarget) => void;
  /** 새 카테고리를 더 만들 수 없는데 눌렀다. 이 시트를 먼저 내리고 부른 쪽이 안내를 띄운다 */
  onLockedPress: () => void;
}

type SheetView = 'pick' | 'create';

/** 카테고리가 이보다 많으면 맨 위에 이름 찾기 칸을 둔다 */
const SEARCH_THRESHOLD_COUNT = 8;
const NEW_CATEGORY_VALUE = 'new';
const ICON_SIZE = 18;

/** 카테고리·요금제는 여는 단계가 이미 받아 둔 캐시를 읽는다 */
export function CategoryTargetBottomSheet({
  isOpen,
  onOpenChange,
  subject,
  value,
  otherTargets,
  onChange,
  onLockedPress,
}: CategoryTargetBottomSheetProps) {
  const { t } = useTranslation(['todoImport', 'common']);
  const categories = useSuspenseSelectableCategories();
  const newCategoryDefaults = useNewCategoryDefaults();
  const [view, setView] = useState<SheetView>('pick');

  const suggestedCategory = match(subject)
    .with({ kind: 'calendar' }, ({ collection }) =>
      createNewCategoryTarget(collection, newCategoryDefaults),
    )
    .with({ kind: 'allCalendars' }, () => createMergedCategoryTarget(newCategoryDefaults))
    .exhaustive();
  const newCategory = value.kind === 'NEW_CATEGORY' ? value : suggestedCategory;
  const form = useForm({
    resolver: zodResolver(todoCategoryFormSchema),
    // 가져온 할 일의 새 카테고리는 그림을 묻지 않는다. 이름에 어울리는 그림이 보인다
    defaultValues: { ...pick(newCategory, ['name', 'color']), icon: null },
    mode: 'onChange',
  });

  // 이름을 바꿔 이미 있는 카테고리와 같아지면 새로 만들지 않고 그 카테고리에 넣는다
  const confirmNewCategory = () => {
    form
      .handleSubmit(({ name, color }) => {
        const created = { kind: 'NEW_CATEGORY', name, color } as const;
        const sameNameCategory = TodoImportTargetPolicy.findSameNameCategory(created, categories);
        onChange(
          sameNameCategory == null
            ? created
            : { kind: 'EXISTING_CATEGORY', categoryId: sameNameCategory.id },
        );
      })()
      // 검증 실패는 칸 아래 오류로 보인다
      .catch(noop);
  };

  return (
    <KeyboardBottomSheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      footer={match(view)
        .with('pick', () => undefined)
        .with('create', () => (
          <Button onPress={confirmNewCategory}>{t('common:actions.confirm')}</Button>
        ))
        .exhaustive()}
    >
      {match(view)
        .with('pick', () => (
          <VStack gap={20}>
            <CategoryTargetBottomSheet.Title subject={subject} />
            <CategoryTargetBottomSheet.Choices value={value} onChange={onChange} />
            <CategoryTargetBottomSheet.NewCategoryOption
              newCategory={newCategory}
              otherTargets={otherTargets}
              onChange={onChange}
              onCreate={() => setView('create')}
              onLockedPress={onLockedPress}
            />
          </VStack>
        ))
        .with('create', () => (
          <VStack gap={20}>
            <HStack align="center" justify="between" gap={12}>
              <H4 className="shrink">{t('categories.sheet.newTitle')}</H4>
              <TextButton onPress={() => setView('pick')}>{t('common:actions.back')}</TextButton>
            </HStack>
            <VStack gap={20}>
              <Controller
                control={form.control}
                name="name"
                render={({ field, fieldState }) => (
                  <CategoryNameInput
                    ref={field.ref}
                    autoFocus
                    value={field.value}
                    onChange={field.onChange}
                    isInvalid={fieldState.error != null}
                    errorMessage={getCategoryNameErrorMessage(fieldState.error)}
                    onSubmitEditing={confirmNewCategory}
                  />
                )}
              />
              <Controller
                control={form.control}
                name="color"
                render={({ field }) => (
                  <CategoryColorInput value={field.value} onChange={field.onChange} />
                )}
              />
            </VStack>
          </VStack>
        ))
        .exhaustive()}
    </KeyboardBottomSheet>
  );
}

/** 질문과 무엇을 넣는지. 캘린더 하나면 그 캘린더의 색 점을 함께 둔다 */
function CategoryTargetBottomSheetTitle({ subject }: { subject: CategoryTargetSubject }) {
  const { t } = useTranslation('todoImport');

  return (
    <VStack gap={4}>
      <BottomSheet.Title>{t('categories.sheet.title')}</BottomSheet.Title>
      {match(subject)
        .with({ kind: 'calendar' }, ({ collection }) => (
          <HStack align="center" justify="center" gap={6}>
            <CalendarColorDot color={collection.color} />
            <Text size="b3" color="muted" numberOfLines={2} className="shrink tabular-nums">
              {t('categories.sheet.calendar', {
                name: collection.title,
                count: collection.itemCount,
              })}
            </Text>
          </HStack>
        ))
        .with({ kind: 'allCalendars' }, ({ collections }) => (
          <BottomSheet.Description>
            {t('categories.sheet.allCalendars', {
              calendarCount: collections.length,
              count: TodoImportCollectionPolicy.calculateItemCount(collections),
            })}
          </BottomSheet.Description>
        ))
        .exhaustive()}
    </VStack>
  );
}
CategoryTargetBottomSheet.Title = CategoryTargetBottomSheetTitle;

interface ChoicesProps {
  value: TodoImportTarget;
  onChange: (target: TodoImportTarget) => void;
}

/** 남은 자리는 고른 뒤 넣을 곳 카드가 서버 값으로 알려 줄마다 묻지 않는다 */
function CategoryTargetBottomSheetChoices({ value, onChange }: ChoicesProps) {
  const { t } = useTranslation('todoImport');
  const categories = useSuspenseSelectableCategories();
  const [query, setQuery] = useState('');

  const visibleCategories = categories.filter((category) => filterByName(category, query));
  const selectedKey = match(value)
    .with({ kind: 'NEW_CATEGORY' }, () => NEW_CATEGORY_VALUE)
    .with({ kind: 'EXISTING_CATEGORY' }, ({ categoryId }) => String(categoryId))
    .exhaustive();

  // 고른 줄을 다시 눌러도 고른 것으로 보고 시트를 닫는다
  const handleKeyChange = (key: string) => {
    if (key === selectedKey) {
      onChange(value);
      return;
    }
    const category = categories.find(({ id }) => String(id) === key);
    if (category != null) {
      onChange({ kind: 'EXISTING_CATEGORY', categoryId: category.id });
    }
  };

  return (
    <VStack gap={8}>
      {SEARCH_THRESHOLD_COUNT < categories.length && (
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={t('categories.sheet.searchPlaceholder')}
        />
      )}
      <Text size="b3" weight="semibold" accessibilityRole="header">
        {t('categories.sheet.existingTitle')}
      </Text>
      <SettingsListGroup>
        <RadioGroup value={selectedKey} onValueChange={handleKeyChange} className="gap-0">
          {value.kind === 'NEW_CATEGORY' && (
            <SettingsListGroup.Radio
              value={NEW_CATEGORY_VALUE}
              label={value.name}
              description={t('categories.sheet.pendingNew')}
              icon={
                <CategoryIcon
                  icon={getSuggestedCategoryIcon(value.name)}
                  color={value.color}
                  size="sm"
                />
              }
            />
          )}
          {visibleCategories.map((category, index) => (
            <Fragment key={category.id}>
              {(index > 0 || value.kind === 'NEW_CATEGORY') && <SettingsListGroup.Separator />}
              <SettingsListGroup.Radio
                value={String(category.id)}
                label={category.name}
                icon={
                  <CategoryIcon
                    icon={TodoCategoryPolicy.getIcon(category)}
                    color={category.color}
                    size="sm"
                  />
                }
              />
            </Fragment>
          ))}
        </RadioGroup>
        {visibleCategories.length === 0 && (
          <SettingsListGroup.Custom>
            <Text size="b3" color="muted">
              {t('categories.sheet.noMatch')}
            </Text>
          </SettingsListGroup.Custom>
        )}
      </SettingsListGroup>
    </VStack>
  );
}
CategoryTargetBottomSheet.Choices = CategoryTargetBottomSheetChoices;

interface NewCategoryOptionProps {
  /** 만들기로 하면 채워 줄 이름과 색 */
  newCategory: NewCategoryTarget;
  otherTargets: readonly TodoImportTarget[];
  /** 같은 이름의 카테고리가 이미 있으면 새로 만들지 않고 그 카테고리를 고른다 */
  onChange: (target: TodoImportTarget) => void;
  onCreate: () => void;
  onLockedPress: () => void;
}

/** 누르면 늘 무언가 보인다: 이름·색 입력, 같은 이름의 카테고리 고르기, 또는 왜 더 만들 수 없는지 알리는 안내 */
function CategoryTargetBottomSheetNewCategoryOption({
  newCategory,
  otherTargets,
  onChange,
  onCreate,
  onLockedPress,
}: NewCategoryOptionProps) {
  const { t } = useTranslation('todoImport');
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(ICON_SIZE);
  const categories = useSuspenseSelectableCategories();
  const { data: snapshot } = useSuspenseQuery(useGetEntitlementsQueryOptions());

  const sameNameCategoryId =
    TodoImportTargetPolicy.findSameNameCategory(newCategory, categories)?.id ?? null;
  const availability = TodoImportTargetPolicy.getNewCategoryAvailability(newCategory, {
    otherTargets,
    remainingCategoryCount: EntitlementPolicy.findRemainingCount(snapshot, 'TODO_CATEGORY'),
  });
  // 초대로 늘어난 한도도 서버가 준 값이다. 프리미엄이면 null이다
  const freeCategoryLimit = EntitlementPolicy.hasFullAccess(snapshot)
    ? null
    : EntitlementPolicy.findLimit(snapshot, 'TODO_CATEGORY');

  const creatable = { isLocked: false, onPress: onCreate };
  const locked = { isLocked: true, onPress: onLockedPress };
  // 무료 문구는 무료 사용자(freeCategoryLimit가 있음)에게만 보인다
  const option = match({ sameNameCategoryId, availability, freeCategoryLimit })
    .returnType<{ description: string; isLocked: boolean; onPress: () => void }>()
    .with({ sameNameCategoryId: P.nonNullable }, ({ sameNameCategoryId: categoryId }) => ({
      description: t('categories.sheet.sameName', { name: newCategory.name }),
      isLocked: false,
      onPress: () => onChange({ kind: 'EXISTING_CATEGORY', categoryId }),
    }))
    .with(
      { availability: { kind: 'available' }, freeCategoryLimit: P.nonNullable },
      ({ availability: { remainingCount } }) => ({
        ...creatable,
        description: t('categories.sheet.newDescriptionFree', {
          count: remainingCount,
          name: newCategory.name,
        }),
      }),
    )
    .with({ availability: { kind: P.union('available', 'unlimited') } }, () => ({
      ...creatable,
      description: t('categories.sheet.newDescription', { name: newCategory.name }),
    }))
    .with(
      { availability: { kind: 'locked', reason: 'limit' }, freeCategoryLimit: P.nonNullable },
      ({ freeCategoryLimit: limit }) => ({
        ...locked,
        description: t('categories.sheet.lockedFree', { limit }),
      }),
    )
    .with(
      {
        availability: { kind: 'locked', reason: 'otherCalendars' },
        freeCategoryLimit: P.nonNullable,
      },
      ({ freeCategoryLimit: limit }) => ({
        ...locked,
        description: t('categories.sheet.lockedFreeOthers', { limit }),
      }),
    )
    .with({ availability: { kind: 'locked' }, freeCategoryLimit: null }, () => ({
      ...locked,
      description: t('categories.sheet.locked'),
    }))
    .exhaustive();

  return (
    <SettingsListGroup>
      <SettingsListGroup.Item
        label={t('categories.sheet.newTitle')}
        description={option.description}
        icon={
          option.isLocked ? (
            <LockIcon
              width={iconSize}
              height={iconSize}
              colorClassName="text-muted"
              faceColorClassName="text-accent-face-muted"
            />
          ) : (
            <PlusIcon width={iconSize} height={iconSize} colorClassName="text-foreground" />
          )
        }
        onPress={option.onPress}
      />
    </SettingsListGroup>
  );
}
CategoryTargetBottomSheet.NewCategoryOption = CategoryTargetBottomSheetNewCategoryOption;

interface ErrorProps extends QueryErrorFallbackProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

/** 카테고리를 읽지 못해도 누른 자리에 시트가 떠 다시 시도할 수 있다 */
function CategoryTargetBottomSheetError({ isOpen, onOpenChange, reset }: ErrorProps) {
  const { t } = useTranslation('todoImport');

  return (
    <BottomSheet isOpen={isOpen} onOpenChange={onOpenChange}>
      <QueryErrorFallback.Inline message={t('categories.loadFailed')} reset={reset} />
    </BottomSheet>
  );
}
CategoryTargetBottomSheet.Error = CategoryTargetBottomSheetError;

/** 고를 수 있는 내 카테고리. 만드는 중인 카테고리는 아직 id가 없어 뺀다 */
function useSuspenseSelectableCategories(): TodoCategory[] {
  const { data: categoriesResult } = useSuspenseQuery(useGetTodoCategoriesQueryOptions());

  return categoriesResult.categories.filter(
    (category) => !TodoCategoryPolicy.isOptimisticCategory(category),
  );
}
