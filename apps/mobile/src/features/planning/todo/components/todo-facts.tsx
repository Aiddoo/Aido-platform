import {
  selectTimeFormat,
  useGetPreferenceQueryOptions,
} from '@src/features/identity/preference/queries/preference.queries';
import { CategoryIcon } from '@src/features/planning/category/components/category-icon';
import { TodoCategoryPolicy } from '@src/features/planning/category/domains/todo-category.model';
import { formatHHmmTime } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  BellOffIcon,
  Box,
  CalendarIcon,
  ClockIcon,
  FlagFilledIcon,
  HStack,
  LockIcon,
  RepeatIcon,
  type StyledIcon,
  Text,
  TextSkeleton,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useQuery, useSuspenseQueries } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { PressableFeedback, Skeleton } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';

import { useIsPushOff } from '../hooks/use-is-push-off';
import { useTodoId } from '../hooks/use-todo-params';
import { createSelectFacts, createSelectRepeat } from '../queries/todo-details.queries';
import {
  useGetTodoDetailsQueryOptions,
  useGetTodosByDateQueryOptions,
} from '../queries/todo.queries';
import { formatTodoPeriod } from '../utils/todo-period.view-model';
import { TODO_PRIORITY_STYLE } from '../utils/todo-priority.view-model';
import { formatRepeatSummary } from '../utils/todo-repeat-summary.view-model';
import { getScheduleSpokenLabel } from '../utils/todo-row.view-model';

/** 할 일에 정해 둔 카테고리·날짜·시간·반복·우선순위·공개 범위. 내 할 일이면 눌러서 바로 바꾼다 */
export function TodoFacts() {
  const { t, i18n } = useTranslation('todo');
  const [todoId] = useTodoId();
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();
  const { timezone } = dateFormatContext;
  const isPushOff = useIsPushOff();
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const [{ data: facts }, { data: preference }] = useSuspenseQueries({
    queries: [
      {
        ...useGetTodoDetailsQueryOptions({ todoId }),
        select: createSelectFacts({ todayKey, timezone, isPushOff }),
      },
      useGetPreferenceQueryOptions(),
    ],
  });
  const { canEdit, category, period, localTime, isReminderSilent, isRepeating, priority } = facts;
  // 친구의 할 일은 규칙을 받을 곳이 없다. 받기 전이나 실패하면 반복이라고만 보인다
  const { data: repeat = null } = useQuery({
    ...useGetTodosByDateQueryOptions({ date: period.startDate }),
    enabled: canEdit && isRepeating,
    select: createSelectRepeat(todoId),
  });
  const timeLabel =
    localTime == null
      ? null
      : formatHHmmTime(localTime, selectTimeFormat(preference), dateFormatContext);
  const sheetParams = { todoId, date: facts.listDate };

  const openEdit = () => push({ pathname: '/todo/[todoId]/edit', params: sheetParams });

  return (
    <HStack wrap="wrap" className="gap-x-1.5">
      <Fact
        left={
          <CategoryIcon
            size="sm"
            icon={TodoCategoryPolicy.getIcon(category)}
            color={category.color}
          />
        }
        label={category.name}
        accessibilityHint={t('actions.changeCategory')}
        onPress={
          canEdit
            ? () => push({ pathname: '/todo/[todoId]/category', params: sheetParams })
            : undefined
        }
      />
      <Fact
        left={<Fact.Icon Icon={CalendarIcon} />}
        label={formatTodoPeriod(period, todayKey, dateFormatContext)}
        accessibilityHint={t('actions.changeDate')}
        onPress={
          canEdit ? () => push({ pathname: '/todo/[todoId]/date', params: sheetParams }) : undefined
        }
      />
      {timeLabel != null && (
        <Fact
          left={<Fact.Icon Icon={isReminderSilent ? BellOffIcon : ClockIcon} />}
          label={timeLabel}
          accessibilityLabel={getScheduleSpokenLabel({
            repeat: null,
            isRepeating: false,
            timeLabel,
            isReminderSilent,
            language: i18n.language,
          })}
          accessibilityHint={t('actions.changeTime')}
          onPress={
            canEdit
              ? () => push({ pathname: '/todo/[todoId]/time', params: sheetParams })
              : undefined
          }
        />
      )}
      {isRepeating && (
        <Fact
          left={<Fact.Icon Icon={RepeatIcon} />}
          label={
            repeat == null
              ? t('chip.repeat')
              : formatRepeatSummary(repeat, todayKey, dateFormatContext)
          }
          accessibilityHint={t('actions.edit')}
          onPress={canEdit ? openEdit : undefined}
        />
      )}
      {priority !== 'NONE' && (
        <Fact
          left={
            <Fact.Icon
              Icon={FlagFilledIcon}
              colorClassName={TODO_PRIORITY_STYLE[priority].foreground}
            />
          }
          label={TODO_PRIORITY_STYLE[priority].code}
          labelClassName={TODO_PRIORITY_STYLE[priority].foreground}
          accessibilityLabel={t('priority.accessibility', { value: t(`priority.${priority}`) })}
          accessibilityHint={t('actions.edit')}
          onPress={canEdit ? openEdit : undefined}
        />
      )}
      {facts.isPrivate && (
        <Fact left={<Fact.Icon Icon={LockIcon} />} label={t('list.privateOnly')} />
      )}
    </HStack>
  );
}

/** 카테고리와 날짜만 자리를 잡는다. 시간·반복·우선순위는 받아야 있는지 안다 */
function TodoFactsLoading() {
  return (
    <HStack className="gap-x-1.5">
      <Fact left={<Skeleton className="size-6 rounded-full" />} label={null} />
      <Fact left={<Skeleton className="size-4 rounded-full" />} label={null} />
    </HStack>
  );
}
TodoFacts.Loading = TodoFactsLoading;

interface FactProps extends Pick<
  ComponentProps<typeof PressableFeedback>,
  // onPress를 넘기지 않으면 보기만 한다
  'accessibilityHint' | 'onPress'
> {
  accessibilityLabel?: string;
  left: ReactNode;
  /** 받는 중이면 null */
  label: string | null;
  labelClassName?: string;
}

/** 알약 하나. 보이는 것보다 넓게 44pt로 눌린다 */
function Fact({
  left,
  label,
  labelClassName,
  accessibilityLabel,
  accessibilityHint,
  onPress,
}: FactProps) {
  const pill = (
    <HStack gap={6} align="center" className="min-h-8.5 rounded-full bg-default py-1 pr-3 pl-1.5">
      <Box className="min-w-6 items-center">{left}</Box>
      {label == null ? (
        <TextSkeleton size="b4" className="w-12" />
      ) : (
        <Text size="b4" weight="semibold" className={cn('shrink tabular-nums', labelClassName)}>
          {label}
        </Text>
      )}
    </HStack>
  );

  if (onPress == null) {
    return (
      <Box
        accessible={label != null}
        accessibilityLabel={accessibilityLabel ?? label ?? undefined}
        className="min-h-11 max-w-full justify-center"
      >
        {pill}
      </Box>
    );
  }

  return (
    <PressableFeedback
      className="min-h-11 max-w-full justify-center"
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label ?? undefined}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
    >
      {pill}
    </PressableFeedback>
  );
}

const FACT_ICON_SIZE = 16;

function FactIcon({
  Icon,
  colorClassName = 'text-foreground',
}: {
  Icon: StyledIcon;
  colorClassName?: string;
}) {
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(FACT_ICON_SIZE);

  return <Icon width={iconSize} height={iconSize} colorClassName={colorClassName} />;
}
Fact.Icon = FactIcon;
