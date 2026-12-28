import { useHaptics } from '@src/bootstrap/providers/di-context';
import { useEntitlementGate } from '@src/features/billing/subscription/hooks/use-entitlement-gate';
import {
  selectCalendarImportAccess,
  useGetEntitlementsQueryOptions,
} from '@src/features/billing/subscription/queries/entitlement.queries';
import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { DatePickerCalendar } from '@src/features/planning/todo/components/date-picker-calendar';
import { PICKER_CHIP_HIT_SLOP } from '@src/features/planning/todo/components/picker-chips';
import { PickerTitleBar } from '@src/features/planning/todo/components/picker-title-bar';
import type { DateKey } from '@src/shared/date/date-key';
import { formatYearAwareDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import {
  Box,
  QueryErrorBoundary,
  QueryErrorFallback,
  SettingsListGroup,
  Spacing,
  getTextMetrics,
  getTouchTargetInset,
  HStack,
  LockIcon,
  SheetHeaderLayout,
  useOpenSheet,
  VStack,
  WordWrapText,
} from '@src/shared/ui';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { PressableFeedback, Skeleton, TagGroup } from 'heroui-native';
import { Suspense, useEffect, useEffectEvent } from 'react';
import type { ComponentProps } from 'react';

import {
  type TodoImportRange,
  findLastAllowedDate,
  TodoImportRangePolicy,
  type TodoImportRangePreset,
  todoImportRangePresetSchema,
} from '../domains/todo-import-range.model';
import { TodoImportPolicy } from '../domains/todo-import.model';
import { useGetTodoImportQueryOptions } from '../queries/todo-import.queries';
import { lastTodoImportIdsStoredValue } from '../schemas/todo-import-last-storage.schema';
import { formatUnbreakableLabel, getRangePresetLabelKey } from '../utils/todo-import.view-model';
import { CalendarSourceList } from './calendar-source-list';
import { MissingCalendarHelp } from './missing-calendar-help';

interface TodoImportCalendarsStepProps {
  range: TodoImportRange;
  onRangeChange: (range: TodoImportRange) => void;
  /** 고른 캘린더 키. null은 기본 선택이다 */
  collectionKeys: readonly string[] | null;
  onCollectionKeysChange: (collectionKeys: string[]) => void;
}

/** 가져올 기간과 캘린더를 고른다 */
export function TodoImportCalendarsStep({
  range,
  onRangeChange,
  collectionKeys,
  onCollectionKeysChange,
}: TodoImportCalendarsStepProps) {
  return (
    <>
      {/* 지난 가져오기가 없으면 줄도 간격도 없다 */}
      <LastTodoImportRow className="mb-3" />

      <ImportRangeInput value={range} onChange={onRangeChange} />

      <Spacing size={12} />

      <QueryErrorBoundary
        fallback={CalendarSourceList.Error}
        resetKeys={[range.startDate, range.endDate]}
      >
        <Suspense fallback={<CalendarSourceList.Loading />}>
          <CalendarSourceList
            startDate={range.startDate}
            endDate={range.endDate}
            value={collectionKeys}
            onChange={onCollectionKeysChange}
          />
        </Suspense>
      </QueryErrorBoundary>

      <Spacing size={16} />

      <Box className="self-center">
        <MissingCalendarHelp />
      </Box>
    </>
  );
}

const LOCK_ICON_SIZE = 14;

interface ImportRangeInputProps {
  value: TodoImportRange;
  onChange: (range: TodoImportRange) => void;
}

function useCalendarImportAccess() {
  return useQuery({
    ...useGetEntitlementsQueryOptions(),
    select: selectCalendarImportAccess,
    throwOnError: false,
  });
}

function ImportEndDateChips({ value, onChange }: ImportRangeInputProps) {
  const { t } = useTranslation('todoImport');
  const todayKey = useTodayKey();
  const gate = useEntitlementGate('CALENDAR_IMPORT', { surface: 'todo_import' });
  const { data: access, isPending } = useCalendarImportAccess();

  // 안내를 읽지 못해도 날짜 선택은 열어 두고, 가져올 때 서버가 기간을 판정한다.
  if (access == null) {
    return isPending ? <ImportEndDateChips.Loading /> : null;
  }

  const { horizonDays } = access;
  const selectedPreset = TodoImportRangePolicy.findPreset(value);

  const isLocked = (preset: TodoImportRangePreset) =>
    !TodoImportRangePolicy.canUsePreset(value, preset, { todayKey, horizonDays });

  const getChipProps = (preset: TodoImportRangePreset) => ({
    id: preset,
    isSelected: selectedPreset === preset,
    isLocked: isLocked(preset),
  });

  const handleSelectionChange: ComponentProps<typeof TagGroup>['onSelectionChange'] = (keys) => {
    // 고른 칩을 다시 누르면 heroui가 선택을 비운다. 기간은 늘 하나라 그대로 둔다
    const preset = todoImportRangePresetSchema.options.find((candidate) => keys.has(candidate));
    if (preset == null) {
      return;
    }
    if (isLocked(preset)) {
      gate.promptLimit();
      return;
    }
    onChange(TodoImportRangePolicy.withPreset(value, preset));
  };

  return (
    <VStack gap={8}>
      <TagGroup
        size="lg"
        selectionMode="single"
        selectedKeys={selectedPreset == null ? [] : [selectedPreset]}
        onSelectionChange={handleSelectionChange}
      >
        <TagGroup.List role="radiogroup" accessibilityLabel={t('range.title')}>
          <ImportEndDateChips.Chip {...getChipProps('week')} />
          <ImportEndDateChips.Chip {...getChipProps('month')} />
          <ImportEndDateChips.Chip {...getChipProps('quarter')} />
          <ImportEndDateChips.Chip {...getChipProps('half')} />
          <ImportEndDateChips.Chip {...getChipProps('year')} />
        </TagGroup.List>
      </TagGroup>
      {/* 누르는 영역이 줄 끝까지 늘어나지 않게 글 폭에 맞춘다 */}
      <ImportFreePlanNotice
        access={access}
        className="self-start"
        onPremiumPress={() => gate.promptLimit()}
      />
    </VStack>
  );
}

interface ChipProps {
  id: TodoImportRangePreset;
  isSelected: boolean;
  isLocked: boolean;
}

// 하나만 고르는 칩이라 목록이 아니라 라디오로 읽힌다
function ImportEndDateChipsChip({ id, isSelected, isLocked }: ChipProps) {
  const { t } = useTranslation('todoImport');
  const haptics = useHaptics();
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(LOCK_ICON_SIZE);
  const label = t(getRangePresetLabelKey(id));

  return (
    <TagGroup.Item
      id={id}
      hitSlop={PICKER_CHIP_HIT_SLOP}
      role="radio"
      accessibilityState={{ checked: isSelected }}
      accessibilityLabel={isLocked ? t('range.lockedPreset', { label }) : label}
      onPress={() => haptics.selection()}
    >
      {isLocked && (
        <LockIcon
          width={iconSize}
          height={iconSize}
          colorClassName="text-muted"
          faceColorClassName="text-accent-face-muted"
        />
      )}
      <TagGroup.ItemLabel>{label}</TagGroup.ItemLabel>
    </TagGroup.Item>
  );
}
ImportEndDateChips.Chip = ImportEndDateChipsChip;

function ImportEndDateChipsLoading() {
  return (
    <HStack gap={8} className="flex-wrap">
      <Skeleton className="h-8.25 w-14 rounded-3xl" />
      <Skeleton className="h-8.25 w-16 rounded-3xl" />
      <Skeleton className="h-8.25 w-16 rounded-3xl" />
      <Skeleton className="h-8.25 w-16 rounded-3xl" />
      <Skeleton className="h-8.25 w-14 rounded-3xl" />
    </HStack>
  );
}
ImportEndDateChips.Loading = ImportEndDateChipsLoading;

function ImportRangeInput({ value, onChange }: ImportRangeInputProps) {
  const { t } = useTranslation('todoImport');
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();
  const openSheet = useOpenSheet();

  const startLabel = formatYearAwareDateKeyLabel(value.startDate, todayKey, dateFormatContext);
  const endLabel = formatYearAwareDateKeyLabel(value.endDate, todayKey, dateFormatContext);

  const pickDate = (title: string, selected: DateKey, minimum: DateKey) =>
    openSheet<DateKey>(
      (close) => (
        <ImportDateBottomSheet
          title={title}
          value={selected}
          onChange={close}
          onCancel={() => close()}
          minimum={minimum}
        />
      ),
      { hasFixedHeader: true },
    );

  const handleStartPress = async () => {
    const startDate = await pickDate(t('range.start'), value.startDate, todayKey);
    if (startDate != null) {
      onChange(TodoImportRangePolicy.withStartDate(value, startDate));
    }
  };

  const handleEndPress = async () => {
    const endDate = await pickDate(t('range.end'), value.endDate, value.startDate);
    if (endDate != null) {
      onChange(TodoImportRangePolicy.withEndDate(value, endDate));
    }
  };

  return (
    <SettingsListGroup>
      <SettingsListGroup.Custom>
        <ImportEndDateChips value={value} onChange={onChange} />
      </SettingsListGroup.Custom>
      <SettingsListGroup.Item
        label={t('range.start')}
        value={<SettingsListGroup.Value>{startLabel}</SettingsListGroup.Value>}
        accessibilityLabel={`${t('range.start')}, ${startLabel}`}
        onPress={handleStartPress}
      />
      <SettingsListGroup.Separator />
      <SettingsListGroup.Item
        label={t('range.end')}
        value={<SettingsListGroup.Value>{endLabel}</SettingsListGroup.Value>}
        accessibilityLabel={`${t('range.end')}, ${endLabel}`}
        onPress={handleEndPress}
      />
    </SettingsListGroup>
  );
}

interface ImportDateBottomSheetProps {
  // 첫날·끝 날 중 무엇을 고르는지
  title: string;
  value: DateKey;
  onChange: (dateKey: DateKey) => void;
  onCancel: () => void;
  minimum: DateKey;
}

// 날을 누르면 확인 없이 바로 고른다. 무료 플랜이면 고를 수 없는 날이 왜 막혔는지 아래에 적는다
function ImportDateBottomSheet({
  title,
  value,
  onChange,
  onCancel,
  minimum,
}: ImportDateBottomSheetProps) {
  const todayKey = useTodayKey();
  const { data: access } = useCalendarImportAccess();
  const maximum = findLastAllowedDate(todayKey, access?.horizonDays ?? null);

  return (
    <SheetHeaderLayout gap={8} header={<PickerTitleBar title={title} onCancel={onCancel} />}>
      <VStack gap={16}>
        <DatePickerCalendar value={value} onChange={onChange} minimum={minimum} maximum={maximum} />
        {access != null && <ImportFreePlanNotice access={access} />}
      </VStack>
    </SheetHeaderLayout>
  );
}

type LastTodoImportRowProps = Omit<ComponentProps<typeof SettingsListGroup>, 'children'>;

/** 결과 화면을 떠난 뒤 되돌리러 돌아오는 길. 되돌릴 수 있는 동안만 보이고 아니면 자리도 차지하지 않는다 */
function LastTodoImportRow(props: LastTodoImportRowProps) {
  const accountId = useMyAccountId();
  const [lastImportIds, setLastImportIds] = useStoredValue(lastTodoImportIdsStoredValue, accountId);
  // 새것부터 본다. 되돌릴 수 없게 끝났으면(아무것도 만들지 않은 다시 가져오기 등) 빼고 그 앞의 가져오기를 보인다
  const [lastImportId = null] = lastImportIds;

  if (lastImportId == null) {
    return null;
  }

  // 지난 가져오기를 읽지 못해도 새로 가져오는 데는 지장이 없어 줄을 숨긴다
  return (
    <QueryErrorBoundary fallback={QueryErrorFallback.Hidden} resetKeys={[lastImportId]}>
      {/* 기한이 지난 가져오기는 줄이 그려지지 않아, 스켈레톤을 보였다 걷으면 아래 글이 들썩인다 */}
      <Suspense fallback={null}>
        <LastTodoImportRow.Contents
          key={lastImportId}
          importId={lastImportId}
          onExpired={() => setLastImportIds(lastImportIds.filter((id) => id !== lastImportId))}
          {...props}
        />
      </Suspense>
    </QueryErrorBoundary>
  );
}

interface LastTodoImportContentsProps extends LastTodoImportRowProps {
  importId: string;
  // 끝났는데 되돌릴 수 없으면 부른다. 다음에 열 때 조회하지 않게 기억을 지운다
  onExpired: () => void;
}

// 되돌릴 수 있는 동안만 그린다
function LastTodoImportRowContents({ importId, onExpired, ...props }: LastTodoImportContentsProps) {
  const { t } = useTranslation('todoImport');
  const now = useMinuteNow();
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const { data: todoImport } = useSuspenseQuery(useGetTodoImportQueryOptions({ importId }));
  // 처리 중인 가져오기는 끝나는 것을 기다리는 조회가 같은 기억을 쓰므로 끝난 뒤에만 지운다
  const isExpired =
    TodoImportPolicy.isTerminal(todoImport) && !TodoImportPolicy.canUndo(todoImport, now);
  const forgetExpired = useEffectEvent(onExpired);

  useEffect(() => {
    if (isExpired) {
      forgetExpired();
    }
  }, [isExpired]);

  const lastUndoDate = TodoImportPolicy.findLastUndoDate(todoImport, dateFormatContext.timezone);

  if (!TodoImportPolicy.canUndo(todoImport, now) || lastUndoDate == null) {
    return null;
  }

  return (
    <SettingsListGroup {...props}>
      <SettingsListGroup.Item
        label={t('lastImport.label')}
        description={t('lastImport.description', {
          count: todoImport.counts.created,
          date: formatUnbreakableLabel(
            formatYearAwareDateKeyLabel(lastUndoDate, todayKey, dateFormatContext),
          ),
        })}
        onPress={() => push({ pathname: '/todo-import/[importId]', params: { importId } })}
      />
    </SettingsListGroup>
  );
}
LastTodoImportRow.Contents = LastTodoImportRowContents;

interface ImportFreePlanNoticeProps extends Omit<
  ComponentProps<typeof WordWrapText>,
  'children' | 'size' | 'color'
> {
  access: ReturnType<typeof selectCalendarImportAccess>;
  /** 주면 프리미엄 안내로 가는 글자에 밑줄을 긋고 문장 전체를 누를 수 있다 */
  onPremiumPress?: () => void;
}

// 무료 플랜이 가져올 수 있는 기간. 요금제를 모르거나 기간 제한이 없으면 그리지 않는다. className은 누르는 영역(없으면 글)에 건다
function ImportFreePlanNotice({
  access,
  onPremiumPress,
  className,
  ...props
}: ImportFreePlanNoticeProps) {
  const { t } = useTranslation('todoImport');
  const { fontScale } = useFontScale();
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();
  const { canUpgrade, horizonDays } = access;
  const lastAllowedDate = findLastAllowedDate(todayKey, horizonDays);

  if (!canUpgrade || horizonDays == null || lastAllowedDate == null) {
    return null;
  }

  const noticeParts = [
    {
      text: `${t('range.freeUntil', {
        count: horizonDays,
        date: formatUnbreakableLabel(
          formatYearAwareDateKeyLabel(lastAllowedDate, todayKey, dateFormatContext),
        ),
      })} `,
    },
    { text: t('range.freeUntilPremium'), isUnderlined: onPremiumPress != null },
  ];

  if (onPremiumPress == null) {
    return (
      <WordWrapText size="b4" color="muted" className={className} {...props}>
        {noticeParts}
      </WordWrapText>
    );
  }

  // 한 줄일 때도 44가 되게 위아래만 넓힌다
  const verticalInset = getTouchTargetInset(getTextMetrics('b4', fontScale).lineHeight);

  return (
    <PressableFeedback
      hitSlop={{ top: verticalInset, bottom: verticalInset }}
      accessibilityRole="button"
      accessibilityHint={t('range.freeUntilHint')}
      onPress={onPremiumPress}
      className={className}
    >
      <WordWrapText size="b4" color="muted" {...props}>
        {noticeParts}
      </WordWrapText>
    </PressableFeedback>
  );
}
