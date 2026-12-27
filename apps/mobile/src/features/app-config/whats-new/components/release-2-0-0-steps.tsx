import { useMyMascotCoat } from '@src/features/identity/user/hooks/use-my-mascot-coat';
import { CatBadgeList } from '@src/features/insights/achievement/components/cat-badge-list';
import type { CatBadge } from '@src/features/insights/achievement/domains/cat-badge.model';
import { CategoryIcon } from '@src/features/planning/category/components/category-icon';
import { CalendarGrid } from '@src/features/planning/todo/components/calendar/calendar-grid';
import { CalendarYearOverview } from '@src/features/planning/todo/components/calendar/calendar-year-overview';
import { WeekdayRow } from '@src/features/planning/todo/components/calendar/weekday-row';
import { TodoCarryOverCard } from '@src/features/planning/todo/components/todo-carry-over-card';
import { TodoDaySummary } from '@src/features/planning/todo/components/todo-day-summary/todo-day-summary';
import { TodoRow } from '@src/features/planning/todo/components/todo-row';
import { HeardWords } from '@src/features/voice/components/heard-words';
import { QuickVoiceBubble } from '@src/features/voice/components/quick-voice-bubble';
import { QuickVoiceButton } from '@src/features/voice/components/quick-voice-button';
import { toInstant } from '@src/shared/date/instant';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useLayoutSize } from '@src/shared/hooks/use-layout-size';
import { useStepper } from '@src/shared/hooks/use-stepper';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  Button,
  Grid,
  HStack,
  Mascot,
  PlusIcon,
  Spacing,
  Steps,
  Text,
  VStack,
} from '@src/shared/ui';
import { noop } from 'es-toolkit';
import { type ComponentProps, useState } from 'react';
// oxlint-disable-next-line no-restricted-imports -- GestureDetector는 네이티브 View 자식 하나에 제스처를 붙인다
import { View } from 'react-native';
import {
  Directions,
  GestureDetector,
  useCompetingGestures,
  useFlingGesture,
} from 'react-native-gesture-handler';

import { RELEASE_2_0_0_STEPS } from '../constants/release-2-0-0.constants';
import { RELEASE_2_0_0, RELEASES } from '../constants/releases.constants';
import { WhatsNewPolicy } from '../domains/whats-new.model';
import { useDemoScript } from '../hooks/use-demo-script';
import { useWhatsNewFlow } from '../hooks/use-whats-new-flow';
import { useWhatsNewParams } from '../hooks/use-whats-new-params';
import {
  createDemoCompletion,
  createDemoYearCompletions,
  DEMO_COLOR,
  DEMO_MONTH_COMPLETIONS,
  DEMO_MONTH_KEY,
  DEMO_WINDING_DATE_KEY,
  DEMO_YEAR_KEY,
} from '../utils/release-2-0-0-demo.view-model';
import { WhatsNewStep } from './whats-new-step';
import { WidgetsDemo } from './widgets-demo';

/** 왼쪽 끝은 iOS 스와이프 뒤로 가기 자리라 밀어 넘기기에서 뺀다 */
const SCREEN_EDGE_INSET = 24;
const DEMO_FRAME_MS = 650;
/** 마지막 단계는 고를 카드가 아래에 붙어 있어, 작은 화면·큰 글꼴에서 그림이 먼저 줄고 제목이 보이게 한다 */
const LAST_STEP_MEDIA_MIN_HEIGHT = 168;

type Release200Step = (typeof RELEASE_2_0_0_STEPS)[number];
type Release200StepContexts = Record<Release200Step, Record<string, never>>;

function getStepPosition(step: Release200Step): number {
  return RELEASE_2_0_0_STEPS.indexOf(step);
}

function findNextStep(step: Release200Step): Release200Step | null {
  return RELEASE_2_0_0_STEPS[getStepPosition(step) + 1] ?? null;
}

interface Release200StepsProps {
  /** 메모를 쓰던 사람에게만 메모가 어떻게 되는지 한 줄로 알린다 */
  hasExportableMemo: boolean;
}

export function Release200Steps({ hasExportableMemo }: Release200StepsProps) {
  const [{ source }] = useWhatsNewParams();
  const { t } = useTranslation(['whatsNew', 'common']);
  const flow = useWhatsNewFlow({ release: RELEASE_2_0_0, source });
  const coat = useMyMascotCoat();
  const stepper = useStepper<Release200StepContexts>({
    id: 'whats-new-2.0.0',
    initial: { step: 'design' },
    onStepChange: ({ step }) => flow.trackStepViewed({ step, index: getStepPosition(step) }),
  });
  const { step, history } = stepper;
  const position = getStepPosition(step);

  const goNext = () => {
    const next = findNextStep(step);
    if (next != null) {
      history.push(next);
    }
  };
  // 페이저 없이 현재 단계만 그리고, 옆으로 밀면 단계를 넘긴다. 움직이는 동안 React는 다시 그려지지 않는다
  const flingNext = useFlingGesture({
    direction: Directions.LEFT,
    runOnJS: true,
    onDeactivate: goNext,
  });
  const flingBack = useFlingGesture({
    direction: Directions.RIGHT,
    hitSlop: { left: -SCREEN_EDGE_INSET },
    runOnJS: true,
    onDeactivate: history.back,
  });
  const fling = useCompetingGestures(flingNext, flingBack);

  return (
    <>
      <WhatsNewStep.Header
        isNew={WhatsNewPolicy.getLatest(RELEASES).id === RELEASE_2_0_0.id}
        version={RELEASE_2_0_0.version}
        onClose={flow.close}
      />

      <Spacing size={8} />

      <GestureDetector gesture={fling}>
        <View className="flex-1">
          <stepper.Render
            design={() => (
              <WhatsNewStep
                media={<DesignDemo />}
                title={t('whatsNew:v2_0_0.design.title')}
                description={t('whatsNew:v2_0_0.design.description')}
              />
            )}
            calendar={() => (
              <WhatsNewStep
                media={<CalendarDemo />}
                title={t('whatsNew:v2_0_0.calendar.title')}
                description={t('whatsNew:v2_0_0.calendar.description')}
              />
            )}
            yearCalendar={() => (
              <WhatsNewStep
                media={<YearCalendarDemo />}
                title={t('whatsNew:v2_0_0.yearCalendar.title')}
                description={t('whatsNew:v2_0_0.yearCalendar.description')}
              />
            )}
            widgets={() => (
              <WhatsNewStep
                media={<WidgetsDemo />}
                title={t('whatsNew:v2_0_0.widgets.title')}
                description={
                  process.env.EXPO_OS === 'ios'
                    ? t('whatsNew:v2_0_0.widgets.descriptionWithLockScreen')
                    : t('whatsNew:v2_0_0.widgets.description')
                }
                note={
                  process.env.EXPO_OS === 'android'
                    ? t('whatsNew:v2_0_0.widgets.addAgainNote')
                    : undefined
                }
              />
            )}
            carryOver={() => (
              <WhatsNewStep
                media={<CarryOverDemo />}
                title={t('whatsNew:v2_0_0.carryOver.title')}
                description={t('whatsNew:v2_0_0.carryOver.description')}
              />
            )}
            catBadges={() => (
              <WhatsNewStep
                media={<CatBadgesDemo />}
                title={t('whatsNew:v2_0_0.catBadges.title')}
                description={t('whatsNew:v2_0_0.catBadges.description')}
              />
            )}
            quickVoice={() => (
              <WhatsNewStep
                media={<QuickVoiceDemo />}
                mediaMinHeight={LAST_STEP_MEDIA_MIN_HEIGHT}
                title={t('whatsNew:v2_0_0.quickVoice.title')}
                description={t('whatsNew:v2_0_0.quickVoice.description')}
                note={hasExportableMemo ? t('whatsNew:v2_0_0.quickVoice.memoNote') : undefined}
              />
            )}
          />
        </View>
      </GestureDetector>

      <Spacing size={12} />

      {step === 'quickVoice' ? (
        <>
          <WhatsNewStep.FeatureCard
            icon={<Mascot pose="holding" coat={coat} className="h-10" />}
            title={t('whatsNew:v2_0_0.quickVoice.action')}
            description={t('whatsNew:v2_0_0.quickVoice.card')}
            onPress={() => {
              flow.trackCta({ step, feature: RELEASE_2_0_0.cta.feature });
              flow.leaveTo(RELEASE_2_0_0.cta.href);
            }}
            testID="whats-new-quick-voice"
          />

          <Spacing size={12} />

          <Button variant="tertiary" onPress={flow.complete} testID="whats-new-later">
            {t('whatsNew:v2_0_0.quickVoice.later')}
          </Button>
        </>
      ) : (
        <>
          <Steps.Dots index={position} count={RELEASE_2_0_0_STEPS.length} className="self-center" />

          <Spacing size={16} />

          <Steps.Buttons
            index={position}
            isLast={false}
            backLabel={t('common:actions.back')}
            nextLabel={t('common:actions.continue')}
            onBack={history.back}
            onNext={goNext}
          />
        </>
      )}
    </>
  );
}

// 할 일 하나를 끝내면 머리의 수가 줄고 실이 감긴다
const DEMO_TODAY = {
  unfinished: createDemoCompletion(DEMO_WINDING_DATE_KEY, { work: [0, 3] }),
  finished: createDemoCompletion(DEMO_WINDING_DATE_KEY, { work: [1, 3] }),
} as const;

/** 할 일 화면의 머리, 카테고리, 할 일, 고양이가 새 모습 그대로 보인다 */
function DesignDemo() {
  const { t } = useTranslation('whatsNew');
  const coat = useMyMascotCoat();
  const frame = useDemoScript({ frameCount: 1, frameMs: DEMO_FRAME_MS });
  const isFirstCompleted = frame >= 1;

  return (
    <WhatsNewStep.Stage accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {/* 주황 머리가 할 일 화면처럼 무대 양끝까지 닿는다 */}
      <Box className="absolute inset-0" pointerEvents="none">
        <TodoDaySummary.Example
          completion={isFirstCompleted ? DEMO_TODAY.finished : DEMO_TODAY.unfinished}
        />
        <VStack gap={8} className="px-4 pt-3">
          <DemoCategory icon="paw" color={DEMO_COLOR.work} name={t('v2_0_0.demo.category')} />
          <Box>
            <DemoWorkTodo title={t('v2_0_0.demo.todayTodo')} isCompleted={isFirstCompleted} />
            <DemoWorkTodo title={t('v2_0_0.demo.todaySecond')} isCompleted={false} />
            <DemoWorkTodo title={t('v2_0_0.demo.todayThird')} isCompleted={false} />
          </Box>
        </VStack>
        <Mascot pose="holding" coat={coat} className="absolute right-3 bottom-3 h-14" />
      </Box>
    </WhatsNewStep.Stage>
  );
}

interface DemoCategoryProps extends Pick<ComponentProps<typeof CategoryIcon>, 'icon' | 'color'> {
  name: string;
}

/** 할 일 화면의 카테고리 머리. 이름 옆 더하기까지 그대로 보인다 */
function DemoCategory({ icon, color, name }: DemoCategoryProps) {
  const fontScaledSize = useFontScaledSize();

  return (
    <HStack gap={8} align="center">
      <CategoryIcon icon={icon} color={color} />
      <HStack gap={6} align="center" className="shrink">
        <Text size="b1" weight="bold" numberOfLines={1} className="shrink">
          {name}
        </Text>
        <PlusIcon
          width={fontScaledSize(24)}
          height={fontScaledSize(24)}
          colorClassName="text-muted"
          faceColorClassName="text-default"
        />
      </HStack>
    </HStack>
  );
}

function DemoWorkTodo({ title, isCompleted }: { title: string; isCompleted: boolean }) {
  return (
    <TodoRow
      left={
        <TodoRow.Checkbox
          color={DEMO_COLOR.work}
          isSelected={isCompleted}
          onSelectedChange={noop}
        />
      }
      contents={
        <TodoRow.Label isCompleted={isCompleted} numberOfLines={1}>
          {title}
        </TodoRow.Label>
      }
    />
  );
}

/** 남은 할 일을 끝낸 순간 그날의 실이 감긴다 */
function CalendarDemo() {
  const [size, handleLayout] = useLayoutSize();
  const frame = useDemoScript({ frameCount: 1, frameMs: DEMO_FRAME_MS });

  return (
    <WhatsNewStep.Stage accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {/* 남는 높이는 위아래로 나누고, 모자라면 첫 줄부터 보인다 */}
      <Box className="my-auto" pointerEvents="none" onLayout={handleLayout}>
        <WeekdayRow />
        {size != null && (
          <CalendarGrid
            viewMode="month"
            pageKey={DEMO_MONTH_KEY}
            pageWidth={size.width}
            value={DEMO_WINDING_DATE_KEY}
            isShown
            onChange={noop}
            completions={
              frame >= 1 ? DEMO_MONTH_COMPLETIONS.finished : DEMO_MONTH_COMPLETIONS.unfinished
            }
          />
        )}
      </Box>
    </WhatsNewStep.Stage>
  );
}

/** 열두 달에 한 해 동안 끝낸 날이 나타난다 */
function YearCalendarDemo() {
  const [size, handleLayout] = useLayoutSize();
  const [completions] = useState(createDemoYearCompletions);
  const frame = useDemoScript({ frameCount: 1, frameMs: DEMO_FRAME_MS });

  return (
    <WhatsNewStep.Stage accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Box flex={1} className="justify-center" pointerEvents="none" onLayout={handleLayout}>
        {size != null && (
          <CalendarYearOverview
            yearKey={DEMO_YEAR_KEY}
            width={size.width}
            height={size.height}
            completions={frame >= 1 ? completions : undefined}
          />
        )}
      </Box>
    </WhatsNewStep.Stage>
  );
}

/** 오늘 할 일 위에 어제 남은 할 일 카드가 나타난다 */
function CarryOverDemo() {
  const { t } = useTranslation('whatsNew');
  const frame = useDemoScript({ frameCount: 1, frameMs: DEMO_FRAME_MS });

  return (
    <WhatsNewStep.Stage accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <VStack gap={16} className="flex-1 justify-center" pointerEvents="none">
        <WhatsNewStep.Reveal isVisible={frame >= 1}>
          <TodoCarryOverCard.Item
            titles={[t('v2_0_0.demo.leftFirst'), t('v2_0_0.demo.leftSecond')]}
            onMove={noop}
            onDismiss={noop}
          />
        </WhatsNewStep.Reveal>
        <TodoRow
          left={
            <TodoRow.Checkbox color={DEMO_COLOR.work} isSelected={false} onSelectedChange={noop} />
          }
          contents={<TodoRow.Label isCompleted={false}>{t('v2_0_0.demo.todayTodo')}</TodoRow.Label>}
        />
      </VStack>
    </WhatsNewStep.Stage>
  );
}

const DEMO_MET_AT = toInstant('2026-02-08T15:00:00.000Z');
const DEMO_CAT_BADGES = [
  {
    id: 'default',
    goalType: 'RECORDED_WEEKS',
    targetCount: 1,
    currentCount: 1,
    achievedAt: DEMO_MET_AT,
  },
  {
    id: 'orange_tabby',
    goalType: 'PERFECT_WEEKS',
    targetCount: 1,
    currentCount: 1,
    achievedAt: DEMO_MET_AT,
  },
] as const satisfies readonly CatBadge[];
const DEMO_NEXT_CAT_BADGE = {
  waiting: {
    id: 'scottish_fold',
    goalType: 'RECORDED_WEEKS',
    targetCount: 4,
    currentCount: 3,
    achievedAt: null,
  },
  met: {
    id: 'scottish_fold',
    goalType: 'RECORDED_WEEKS',
    targetCount: 4,
    currentCount: 4,
    achievedAt: DEMO_MET_AT,
  },
} as const satisfies Record<string, CatBadge>;

/** 한 주가 남았던 고양이를 만난다 */
function CatBadgesDemo() {
  const frame = useDemoScript({ frameCount: 1, frameMs: DEMO_FRAME_MS });
  const nextStatus = frame >= 1 ? 'met' : 'waiting';

  return (
    <WhatsNewStep.Stage accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <VStack className="flex-1 justify-center" pointerEvents="none">
        <Grid columns={3} gap={8}>
          {DEMO_CAT_BADGES.map((badge) => (
            <Grid.Item key={badge.id}>
              <CatBadgeList.Item badge={badge} onPress={noop} />
            </Grid.Item>
          ))}
          <Grid.Item>
            <WhatsNewStep.Reveal key={nextStatus} isVisible>
              <CatBadgeList.Item badge={DEMO_NEXT_CAT_BADGE[nextStatus]} onPress={noop} />
            </WhatsNewStep.Reveal>
          </Grid.Item>
        </Grid>
      </VStack>
    </WhatsNewStep.Stage>
  );
}

/** 한 번에 말한 두 가지가 날짜와 시간이 채워진 할 일로 나뉜다. 할 일 화면처럼 목록 위에 말풍선과 고양이가 뜬다 */
function QuickVoiceDemo() {
  const { t } = useTranslation('whatsNew');
  const frame = useDemoScript({ frameCount: 3, frameMs: DEMO_FRAME_MS });

  return (
    <WhatsNewStep.Stage accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <VStack flex={1} gap={14} className="pb-3" pointerEvents="none">
        {/* 작은 화면에서는 목록이 먼저 잘리고 말풍선과 고양이가 남는다 */}
        <Box flex={1} className="overflow-hidden">
          <WhatsNewStep.Reveal isVisible={frame >= 2}>
            <DemoCategory
              icon="bowl"
              color={DEMO_COLOR.home}
              name={t('v2_0_0.demo.spokenCategory')}
            />
            <TodoRow
              left={
                <TodoRow.Checkbox
                  color={DEMO_COLOR.home}
                  isSelected={false}
                  onSelectedChange={noop}
                />
              }
              contents={
                <>
                  <TodoRow.Label isCompleted={false}>{t('v2_0_0.demo.spokenFirst')}</TodoRow.Label>
                  <TodoRow.ScheduleLine
                    repeat={null}
                    isRepeating={false}
                    timeLabel={t('v2_0_0.demo.spokenFirstTime')}
                  />
                </>
              }
            />
          </WhatsNewStep.Reveal>
          <WhatsNewStep.Reveal isVisible={frame >= 3}>
            <TodoRow
              left={
                <TodoRow.Checkbox
                  color={DEMO_COLOR.home}
                  isSelected={false}
                  onSelectedChange={noop}
                />
              }
              contents={
                <TodoRow.Label isCompleted={false}>{t('v2_0_0.demo.spokenSecond')}</TodoRow.Label>
              }
            />
          </WhatsNewStep.Reveal>
        </Box>
        <QuickVoiceBubble>
          {frame >= 1 ? (
            <HeardWords.Lines>{t('v2_0_0.demo.spoken')}</HeardWords.Lines>
          ) : (
            <HeardWords.Prompt />
          )}
        </QuickVoiceBubble>
        <Box className="self-end">
          <QuickVoiceButton
            action={frame >= 1 ? 'finish' : 'stop'}
            onPress={noop}
            onLongPress={noop}
          />
        </Box>
      </VStack>
    </WhatsNewStep.Stage>
  );
}
