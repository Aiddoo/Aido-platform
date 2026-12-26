import { completionRate, isAllCompleted } from '@aido/api/vocabulary';
import { useMyMascotCoat } from '@src/features/identity/user/hooks/use-my-mascot-coat';
import { CatBadgeList } from '@src/features/insights/achievement/components/cat-badge-list';
import type { CatBadge } from '@src/features/insights/achievement/domains/cat-badge.model';
import { CATEGORY_COLORS } from '@src/features/planning/category/constants/todo-category.constants';
import { CalendarGrid } from '@src/features/planning/todo/components/calendar/calendar-grid';
import { WeekdayRow } from '@src/features/planning/todo/components/calendar/weekday-row';
import { TodoCarryOverCard } from '@src/features/planning/todo/components/todo-carry-over-card';
import { TodoRow } from '@src/features/planning/todo/components/todo-row';
import type { DailyCompletionSummary } from '@src/features/planning/todo/domains/daily-completion.model';
import { HeardWords } from '@src/features/voice/components/heard-words';
import { QuickVoiceBubble } from '@src/features/voice/components/quick-voice-bubble';
import { QuickVoiceButton } from '@src/features/voice/components/quick-voice-button';
import { dateKeySchema } from '@src/shared/date/date-key';
import { toInstant } from '@src/shared/date/instant';
import { useLayoutSize } from '@src/shared/hooks/use-layout-size';
import { useStepper } from '@src/shared/hooks/use-stepper';
import { useTranslation } from '@src/shared/i18n';
import { Box, Button, Grid, Mascot, Spacing, Steps, VStack } from '@src/shared/ui';
import { keyBy, noop, sumBy } from 'es-toolkit';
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
import { WhatsNewStep } from './whats-new-step';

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
    initial: { step: 'calendar' },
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
            calendar={() => (
              <WhatsNewStep
                media={<CalendarDemo />}
                title={t('whatsNew:v2_0_0.calendar.title')}
                description={t('whatsNew:v2_0_0.calendar.description')}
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

const DEMO_COLOR = {
  work: CATEGORY_COLORS[9],
  health: CATEGORY_COLORS[7],
  home: CATEGORY_COLORS[0],
} as const;
/** 카테고리 하나의 [끝낸 수, 모든 수] */
type DemoCount = readonly [completed: number, total: number];
interface DemoDay {
  work?: DemoCount;
  health?: DemoCount;
  home?: DemoCount;
}

function createDemoCompletion(date: string, day: DemoDay): DailyCompletionSummary {
  const categoryBreakdown = [
    { categoryId: 1, color: DEMO_COLOR.work, count: day.work },
    { categoryId: 2, color: DEMO_COLOR.health, count: day.health },
    { categoryId: 3, color: DEMO_COLOR.home, count: day.home },
  ].flatMap(({ categoryId, color, count }) =>
    count == null ? [] : [{ categoryId, color, completedTodos: count[0], totalTodos: count[1] }],
  );
  const totalTodos = sumBy(categoryBreakdown, (category) => category.totalTodos);
  const completedTodos = sumBy(categoryBreakdown, (category) => category.completedTodos);

  return {
    date: dateKeySchema.parse(date),
    totalTodos,
    completedTodos,
    isComplete: isAllCompleted(completedTodos, totalTodos),
    completionRate: completionRate(completedTodos, totalTodos),
    categoryBreakdown,
  };
}

/** 일요일에 시작해 딱 네 줄로 끝나는 달이라 무대 안에 다 보인다 */
const DEMO_MONTH_KEY = dateKeySchema.parse('2026-02-01');
/** 잘릴 수 있는 아랫줄을 피해 둘째 줄의 날을 감는다 */
const DEMO_WINDING_DATE_KEY = dateKeySchema.parse('2026-02-11');
const DEMO_PAST_COMPLETIONS = [
  createDemoCompletion('2026-02-01', { home: [2, 2] }),
  createDemoCompletion('2026-02-02', { work: [3, 3], health: [1, 1] }),
  createDemoCompletion('2026-02-03', { work: [2, 3] }),
  createDemoCompletion('2026-02-04', { work: [2, 2], home: [2, 2] }),
  createDemoCompletion('2026-02-05', { work: [1, 2], health: [1, 1] }),
  createDemoCompletion('2026-02-06', { work: [2, 2], health: [1, 1], home: [1, 1] }),
  createDemoCompletion('2026-02-07', { health: [2, 2] }),
  createDemoCompletion('2026-02-08', { home: [1, 3] }),
  createDemoCompletion('2026-02-09', { work: [3, 3] }),
  createDemoCompletion('2026-02-10', { work: [2, 2], health: [2, 2] }),
];
// 배열과 표가 바뀌면 달력이 그림을 새로 만들어, 두 장면의 값을 한 번만 만들어 둔다
const DEMO_COMPLETIONS = {
  unfinished: keyBy(
    [
      ...DEMO_PAST_COMPLETIONS,
      createDemoCompletion(DEMO_WINDING_DATE_KEY, { work: [1, 2], health: [0, 1], home: [0, 1] }),
    ],
    (completion) => completion.date,
  ),
  finished: keyBy(
    [
      ...DEMO_PAST_COMPLETIONS,
      createDemoCompletion(DEMO_WINDING_DATE_KEY, { work: [2, 2], health: [1, 1], home: [1, 1] }),
    ],
    (completion) => completion.date,
  ),
} as const;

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
            completions={frame >= 1 ? DEMO_COMPLETIONS.finished : DEMO_COMPLETIONS.unfinished}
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
            <TodoRow
              left={
                <TodoRow.Checkbox
                  color={DEMO_COLOR.health}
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
