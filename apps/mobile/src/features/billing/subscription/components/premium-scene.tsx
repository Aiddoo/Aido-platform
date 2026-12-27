import { APP_ICONS } from '@src/shared/constants/app-icons';
import { PROFILE_ICONS } from '@src/shared/constants/profile-icons';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowRightIcon,
  Avatar,
  Box,
  HeartFilledIcon,
  HStack,
  MicIcon,
  PawIcon,
  RepeatIcon,
  ScallopedShape,
  type StyledIcon,
  Text,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { Chip, Surface } from 'heroui-native';
import type { ComponentProps } from 'react';
import { match } from 'ts-pattern';

import type { EntitlementFeature } from '../domains/feature-quota.model';

const ICON_SIZE = 20;

interface PremiumSceneProps extends Omit<ComponentProps<typeof Surface>, 'children'> {
  feature: EntitlementFeature;
}

/** 그 기능으로 무엇이 되는지 보여 주는 예시 한 장면. 옆의 제목과 숫자가 뜻을 말하므로 화면 읽기에서 뺀다. 한도 숫자는 서버 값이라 여기 적지 않는다 */
export function PremiumScene({ feature, ...props }: PremiumSceneProps) {
  return (
    <Surface accessibilityElementsHidden importantForAccessibility="no-hide-descendants" {...props}>
      {match(feature)
        .with('AI_PARSE', () => <SpokenTodos />)
        .with('VOICE_NOTE', () => <OrganizedRecording />)
        .with('AI_REPORT', () => <WeeklyReport />)
        .with('AI_SUGGESTION', () => <SuggestedRepeat />)
        .with('FRIEND', () => <CatFaces cats={PROFILE_ICONS} className="rounded-full" />)
        .with('APP_ICON', () => <CatFaces cats={APP_ICONS} className="rounded-field" />)
        .with('NUDGE', () => <SentReactions Icon={PawIcon} />)
        .with('CHEER', () => <SentReactions Icon={HeartFilledIcon} />)
        .with('TODO_CATEGORY', () => <Categories />)
        .with('CALENDAR_IMPORT', () => <ImportedEvents />)
        .with('CUSTOM_REMINDER_TIME', () => <ReminderTimes />)
        .exhaustive()}
    </Surface>
  );
}

function SpokenTodos() {
  const { t } = useTranslation('subscription');

  return (
    <VStack gap={12}>
      <Text size="b1" weight="bold" align="center" textBreakStrategy="highQuality">
        {t('scene.spoken.quote')}
      </Text>
      <VStack>
        <TodoRow title={t('scene.spoken.meeting')} when={t('scene.spoken.meetingWhen')} />
        <TodoRow title={t('scene.spoken.gym')} when={t('scene.spoken.gymWhen')} />
        <TodoRow title={t('scene.spoken.groceries')} when={t('scene.spoken.groceriesWhen')} />
      </VStack>
    </VStack>
  );
}

function OrganizedRecording() {
  const { t } = useTranslation('subscription');
  const fontScaledSize = useFontScaledSize();

  return (
    <VStack gap={12}>
      <HStack gap={8} align="center">
        <MicIcon
          width={fontScaledSize(ICON_SIZE)}
          height={fontScaledSize(ICON_SIZE)}
          colorClassName="text-foreground"
        />
        <Text size="b2" weight="bold" className="flex-1">
          {t('scene.recording.title')}
        </Text>
      </HStack>
      <Text size="b3" color="muted" textBreakStrategy="highQuality">
        {t('scene.recording.summary')}
      </Text>
      <VStack>
        <TodoRow title={t('scene.recording.draft')} when={t('scene.recording.draftWhen')} />
        <TodoRow title={t('scene.recording.room')} when={t('scene.recording.roomWhen')} />
      </VStack>
    </VStack>
  );
}

function WeeklyReport() {
  const { t } = useTranslation('subscription');

  return (
    <VStack gap={12}>
      <HStack align="end" justify="between">
        <DayBar label={t('scene.weekday.mon')} className="h-8" />
        <DayBar label={t('scene.weekday.tue')} className="h-12" />
        <DayBar label={t('scene.weekday.wed')} className="h-20" isBest />
        <DayBar label={t('scene.weekday.thu')} className="h-10" />
        <DayBar label={t('scene.weekday.fri')} className="h-14" />
        <DayBar label={t('scene.weekday.sat')} className="h-6" />
        <DayBar label={t('scene.weekday.sun')} className="h-4" />
      </HStack>
      <Text size="b2" weight="bold" align="center">
        {t('scene.report.best')}
      </Text>
    </VStack>
  );
}

interface DayBarProps {
  label: string;
  className: string;
  isBest?: boolean;
}

function DayBar({ label, className, isBest = false }: DayBarProps) {
  return (
    <VStack flex={1} gap={6} align="center">
      <Box className={cn('w-5 rounded-full', isBest ? 'bg-accent' : 'bg-track', className)} />
      <Text size="e1" weight={isBest ? 'bold' : 'medium'} color={isBest ? 'default' : 'muted'}>
        {label}
      </Text>
    </VStack>
  );
}

function SuggestedRepeat() {
  const { t } = useTranslation('subscription');
  const fontScaledSize = useFontScaledSize();

  return (
    <VStack gap={16}>
      <Text size="b1" weight="bold" align="center">
        {t('scene.repeat.title')}
      </Text>
      <HStack justify="between">
        <Weekday label={t('scene.weekday.mon')} isRepeated />
        <Weekday label={t('scene.weekday.tue')} isRepeated />
        <Weekday label={t('scene.weekday.wed')} />
        <Weekday label={t('scene.weekday.thu')} isRepeated />
        <Weekday label={t('scene.weekday.fri')} />
        <Weekday label={t('scene.weekday.sat')} />
        <Weekday label={t('scene.weekday.sun')} />
      </HStack>
      <HStack gap={8} align="center" justify="center">
        <RepeatIcon
          width={fontScaledSize(ICON_SIZE)}
          height={fontScaledSize(ICON_SIZE)}
          colorClassName="text-foreground"
        />
        <Text size="b3" weight="semibold" className="shrink">
          {t('scene.repeat.rule')}
        </Text>
      </HStack>
    </VStack>
  );
}

function Weekday({ label, isRepeated = false }: { label: string; isRepeated?: boolean }) {
  return (
    <Box className={cn('min-w-9 items-center rounded-full py-2', isRepeated && 'bg-accent-soft')}>
      <Text
        size="b4"
        weight={isRepeated ? 'bold' : 'medium'}
        color={isRepeated ? 'accent' : 'muted'}
      >
        {label}
      </Text>
    </Box>
  );
}

interface CatFacesProps {
  /** 친구 자리는 얼굴 사진, 앱 아이콘 자리는 홈 화면 아이콘이다 */
  cats: typeof PROFILE_ICONS | typeof APP_ICONS;
  className: string;
}

function CatFaces({ cats, className }: CatFacesProps) {
  return (
    <HStack justify="center" className="flex-wrap gap-x-4 gap-y-3 px-4">
      {cats.map(({ key, preview }) => (
        <Avatar key={key} alt="" className={cn('size-12', className)}>
          <Avatar.Image source={preview} />
        </Avatar>
      ))}
    </HStack>
  );
}

function SentReactions({ Icon }: { Icon: StyledIcon }) {
  const { t } = useTranslation('subscription');

  return (
    <VStack>
      <SentReactionRow Icon={Icon} name={t('scene.people.first')} />
      <SentReactionRow Icon={Icon} name={t('scene.people.second')} />
      <SentReactionRow Icon={Icon} name={t('scene.people.third')} />
      <SentReactionRow Icon={Icon} name={t('scene.people.fourth')} />
    </VStack>
  );
}

function SentReactionRow({ Icon, name }: { Icon: StyledIcon; name: string }) {
  const { t } = useTranslation('subscription');
  const fontScaledSize = useFontScaledSize();

  return (
    <HStack gap={12} align="center" justify="between" className="min-h-10">
      <Text size="b2" weight="semibold" className="shrink">
        {name}
      </Text>
      <HStack gap={6} align="center">
        <Icon
          width={fontScaledSize(ICON_SIZE)}
          height={fontScaledSize(ICON_SIZE)}
          colorClassName="text-accent"
        />
        <Text size="b4" weight="bold" color="accent">
          {t('scene.people.sent')}
        </Text>
      </HStack>
    </HStack>
  );
}

function Categories() {
  const { t } = useTranslation('subscription');

  return (
    <HStack justify="center" className="flex-wrap gap-x-2 gap-y-2.5">
      <CategoryChip name={t('scene.category.work')} />
      <CategoryChip name={t('scene.category.workout')} />
      <CategoryChip name={t('scene.category.home')} />
      <CategoryChip name={t('scene.category.study')} />
      <CategoryChip name={t('scene.category.hobby')} />
      <CategoryChip name={t('scene.category.family')} />
      <CategoryChip name={t('scene.category.travel')} />
    </HStack>
  );
}

function CategoryChip({ name }: { name: string }) {
  return (
    <Chip size="lg" variant="soft" pointerEvents="none">
      <Chip.Label>{name}</Chip.Label>
    </Chip>
  );
}

function ImportedEvents() {
  const { t } = useTranslation('subscription');

  return (
    <VStack>
      <TodoRow title={t('scene.calendar.trip')} when={t('scene.calendar.tripWhen')} />
      <TodoRow title={t('scene.calendar.checkup')} when={t('scene.calendar.checkupWhen')} />
      <TodoRow title={t('scene.calendar.birthday')} when={t('scene.calendar.birthdayWhen')} />
    </VStack>
  );
}

function ReminderTimes() {
  const { t } = useTranslation('subscription');

  return (
    <VStack gap={16}>
      <ReminderTime
        title={t('scene.reminder.morning')}
        before={t('scene.reminder.morningBefore')}
        after={t('scene.reminder.morningAfter')}
      />
      <ReminderTime
        title={t('scene.reminder.evening')}
        before={t('scene.reminder.eveningBefore')}
        after={t('scene.reminder.eveningAfter')}
      />
    </VStack>
  );
}

function ReminderTime({ title, before, after }: { title: string; before: string; after: string }) {
  const fontScaledSize = useFontScaledSize();

  return (
    <VStack gap={2}>
      <Text size="b4" color="muted">
        {title}
      </Text>
      <HStack align="center" className="flex-wrap gap-x-2">
        <Text size="b2" color="muted" strikethrough className="tabular-nums">
          {before}
        </Text>
        <ArrowRightIcon
          width={fontScaledSize(16)}
          height={fontScaledSize(16)}
          colorClassName="text-muted"
        />
        <Text size="t3" weight="bold" className="tabular-nums">
          {after}
        </Text>
      </HStack>
    </VStack>
  );
}

/** 할 일 화면의 줄처럼 도장, 이름, 때 순서다 */
function TodoRow({ title, when }: { title: string; when: string }) {
  const fontScaledSize = useFontScaledSize();
  const lineColor = useResolvedColor('text-outline');

  return (
    <HStack gap={12} align="center" className="min-h-10 py-1">
      <ScallopedShape size={fontScaledSize(ICON_SIZE)} lineColor={lineColor} />
      <HStack align="center" justify="between" className="flex-1 flex-wrap gap-x-3">
        <Text size="b2" weight="semibold">
          {title}
        </Text>
        <Text size="b4" color="muted">
          {when}
        </Text>
      </HStack>
    </HStack>
  );
}
