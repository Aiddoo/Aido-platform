import type { TodoCategoryIcon, TodoPriority } from '@aido/api/vocabulary';
import { useMyMascotCoat } from '@src/features/identity/user/hooks/use-my-mascot-coat';
import { CategoryIcon } from '@src/features/planning/category/components/category-icon';
import { TodoRow } from '@src/features/planning/todo/components/todo-row';
import { TodoStamp } from '@src/features/planning/todo/components/todo-stamp';
import { SUB_TODO_THREAD } from '@src/features/planning/todo/constants/todo-row.constants';
import type { TodoRepeat } from '@src/features/planning/todo/domains/todo-repeat.model';
import { HeardWords } from '@src/features/voice/components/heard-words';
import { QuickVoiceBubble } from '@src/features/voice/components/quick-voice-bubble';
import { QuickVoiceButton } from '@src/features/voice/components/quick-voice-button';
import { VoiceYarn } from '@src/features/voice/components/voice-note-recorder/voice-yarn';
import { ANIMATION } from '@src/shared/constants/animation';
import { useIsAnimationActive } from '@src/shared/hooks/use-is-animation-active';
import { useIsReduceMotionEnabled } from '@src/shared/hooks/use-is-reduce-motion-enabled';
import { useLayoutSize } from '@src/shared/hooks/use-layout-size';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  HStack,
  Mascot,
  Text,
  ThreadLineBranch,
  ThreadLineTrunk,
  VStack,
  WordWrapText,
} from '@src/shared/ui';
import { noop } from 'es-toolkit';
import { useEffect, useState } from 'react';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';
import { match } from 'ts-pattern';

import { useDemoScript } from '../hooks/use-demo-script';
import { DEMO_COLOR } from '../utils/release-2-0-0-demo.view-model';
import { WhatsNewStep } from './whats-new-step';

/** 말을 읽을 틈을 둔 뒤 할 일이 하나씩 나타난다 */
const DEMO_FRAME_MS = 700;

const SPOKEN_CASES = ['split', 'subTodos', 'repeat'] as const;
const SPOKEN_CASE_MS = [5_600, 5_600, 5_600] as const;

/** 말풍선과 고양이 위에 할 일이 다 들어가지 않는 무대 높이(작은 iPhone, 접은 Duo) */
const SHORT_STAGE_HEIGHT = 340;

/** 말 한마디가 날짜, 중요도, 카테고리, 하위 할 일, 반복까지 채운 할 일이 된다. 세 가지 말을 번갈아 보인다 */
export function QuickVoiceDemo() {
  const [size, handleLayout] = useLayoutSize();
  const caseIndex = useDemoLoop({ sceneMs: SPOKEN_CASE_MS, stillScene: 0 });
  const spokenCase = SPOKEN_CASES[caseIndex] ?? SPOKEN_CASES[0];

  return (
    <WhatsNewStep.Stage accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Box flex={1} pointerEvents="none" onLayout={handleLayout}>
        {size != null && (
          <SpokenScene
            key={spokenCase}
            spokenCase={spokenCase}
            isShort={size.height < SHORT_STAGE_HEIGHT}
          />
        )}
      </Box>
    </WhatsNewStep.Stage>
  );
}

interface SpokenSceneProps {
  spokenCase: (typeof SPOKEN_CASES)[number];
  /** 할 일이 나오면 말풍선 대신 한 말만 위에 남겨 할 일이 잘리지 않게 한다 */
  isShort: boolean;
}

function SpokenScene({ spokenCase, isShort }: SpokenSceneProps) {
  const { t } = useTranslation('whatsNew');
  const frame = useDemoScript({ frameCount: 3, frameMs: DEMO_FRAME_MS });
  const spoken = t(`v2_0_0.demo.voice.${spokenCase}.spoken`);
  const todos = match(spokenCase)
    .with('split', () => <SplitCase frame={frame} />)
    .with('subTodos', () => <SubTodosCase frame={frame} />)
    .with('repeat', () => <RepeatCase frame={frame} />)
    .exhaustive();

  if (isShort && frame >= 2) {
    return (
      <VStack flex={1} gap={10} justify="center">
        <Text size="b4" color="muted">
          {spoken}
        </Text>
        {todos}
      </VStack>
    );
  }
  return (
    <VStack flex={1} gap={10} justify="end">
      {!isShort && <Box flex={1}>{todos}</Box>}
      <QuickVoiceBubble>
        <HeardWords.Lines>{spoken}</HeardWords.Lines>
      </QuickVoiceBubble>
      <Box className="self-end">
        <QuickVoiceButton action="finish" onPress={noop} onLongPress={noop} />
      </Box>
    </VStack>
  );
}

/** 대본의 지금 장면. 2부터 할 일이 나온다 */
interface SpokenCaseProps {
  frame: number;
}

/** 두 가지를 한꺼번에 말해도 카테고리가 갈리고 급한 일에는 깃발이 선다 */
function SplitCase({ frame }: SpokenCaseProps) {
  const { t } = useTranslation('whatsNew');

  return (
    <VStack gap={6}>
      <WhatsNewStep.Reveal isVisible={frame >= 2}>
        <SpokenCategory
          icon="bowl"
          color={DEMO_COLOR.home}
          name={t('v2_0_0.demo.voice.split.homeCategory')}
        />
        <SpokenTodo
          color={DEMO_COLOR.home}
          title={t('v2_0_0.demo.voice.split.homeTodo')}
          timeLabel={t('v2_0_0.demo.voice.split.homeTime')}
        />
      </WhatsNewStep.Reveal>
      <WhatsNewStep.Reveal isVisible={frame >= 3}>
        <SpokenCategory
          icon="paw"
          color={DEMO_COLOR.work}
          name={t('v2_0_0.demo.voice.split.workCategory')}
        />
        <SpokenTodo
          color={DEMO_COLOR.work}
          title={t('v2_0_0.demo.voice.split.workTodo')}
          priority="HIGH"
        />
      </WhatsNewStep.Reveal>
    </VStack>
  );
}

/** 챙길 것을 늘어놓으면 할 일 하나 아래에 실로 매달린다 */
function SubTodosCase({ frame }: SpokenCaseProps) {
  const { t } = useTranslation('whatsNew');
  const items = [t('v2_0_0.demo.voice.subTodos.first'), t('v2_0_0.demo.voice.subTodos.second')];

  return (
    <WhatsNewStep.Reveal isVisible={frame >= 2}>
      <SpokenCategory
        icon="yarn"
        color={DEMO_COLOR.hobby}
        name={t('v2_0_0.demo.voice.subTodos.category')}
      />
      <Box>
        <WhatsNewStep.Reveal isVisible={frame >= 3}>
          <ThreadLineTrunk x={SUB_TODO_THREAD.x} top={SUB_TODO_THREAD.top} />
        </WhatsNewStep.Reveal>
        <SpokenTodo
          color={DEMO_COLOR.hobby}
          title={t('v2_0_0.demo.voice.subTodos.todo')}
          timeLabel={t('v2_0_0.demo.voice.subTodos.date')}
        />
      </Box>
      <WhatsNewStep.Reveal isVisible={frame >= 3}>
        {items.map((title, index) => (
          <Box key={title}>
            <ThreadLineBranch
              x={SUB_TODO_THREAD.x}
              toX={SUB_TODO_THREAD.toX}
              y={SUB_TODO_THREAD.y}
              hasMore={index < items.length - 1}
            />
            <TodoRow
              size="sm"
              className="pl-8"
              left={<TodoStamp size="sm" isDone={false} color={DEMO_COLOR.hobby} />}
              contents={
                <TodoRow.Label size="sm" isCompleted={false}>
                  {title}
                </TodoRow.Label>
              }
            />
          </Box>
        ))}
      </WhatsNewStep.Reveal>
    </WhatsNewStep.Reveal>
  );
}

const DEMO_REPEAT = {
  frequency: 'WEEKLY',
  interval: 1,
  weekdays: ['MON', 'WED', 'FRI'],
  end: { type: 'NEVER' },
} satisfies TodoRepeat;

function RepeatCase({ frame }: SpokenCaseProps) {
  const { t } = useTranslation('whatsNew');

  return (
    <WhatsNewStep.Reveal isVisible={frame >= 2}>
      <SpokenCategory
        icon="bone"
        color={DEMO_COLOR.health}
        name={t('v2_0_0.demo.voice.repeat.category')}
      />
      <SpokenTodo
        color={DEMO_COLOR.health}
        title={t('v2_0_0.demo.voice.repeat.todo')}
        timeLabel={t('v2_0_0.demo.voice.repeat.time')}
        repeat={DEMO_REPEAT}
      />
    </WhatsNewStep.Reveal>
  );
}

function SpokenCategory({
  icon,
  color,
  name,
}: {
  icon: TodoCategoryIcon;
  color: string;
  name: string;
}) {
  return (
    <HStack gap={8} align="center">
      <CategoryIcon icon={icon} color={color} size="sm" />
      <Text size="b2" weight="bold" numberOfLines={1} className="shrink">
        {name}
      </Text>
    </HStack>
  );
}

interface SpokenTodoProps {
  color: string;
  title: string;
  timeLabel?: string;
  priority?: TodoPriority;
  repeat?: TodoRepeat;
}

function SpokenTodo({ color, title, timeLabel, priority = 'NONE', repeat }: SpokenTodoProps) {
  return (
    <TodoRow
      left={
        <TodoRow.Checkbox
          color={color}
          priority={priority}
          isSelected={false}
          onSelectedChange={noop}
        />
      }
      contents={
        <>
          <TodoRow.Label isCompleted={false}>{title}</TodoRow.Label>
          <TodoRow.Priority priority={priority} />
          {(timeLabel != null || repeat != null) && (
            <TodoRow.ScheduleLine
              repeat={repeat ?? null}
              isRepeating={repeat != null}
              timeLabel={timeLabel ?? null}
            />
          )}
        </>
      }
    />
  );
}

const NOTE_SCENES = ['press', 'record', 'result'] as const;
const NOTE_SCENE_MS = [2_400, 4_600, 6_000] as const;

/** 고양이를 길게 누르면 녹음이 시작되고, 끝나면 요약과 할 일이 남는다 */
export function VoiceNoteDemo() {
  const sceneIndex = useDemoLoop({
    sceneMs: NOTE_SCENE_MS,
    stillScene: NOTE_SCENES.length - 1,
  });
  const scene = NOTE_SCENES[sceneIndex] ?? NOTE_SCENES[0];

  return (
    <WhatsNewStep.Stage accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View
        key={scene}
        entering={FadeIn.duration(ANIMATION.durationMs.slow)}
        style={{ flex: 1 }}
        pointerEvents="none"
      >
        {match(scene)
          .with('press', () => <PressScene />)
          .with('record', () => <RecordScene />)
          .with('result', () => <ResultScene />)
          .exhaustive()}
      </Animated.View>
    </WhatsNewStep.Stage>
  );
}

const PRESS_RING_SIZE = 168;
const FINGERTIP_SIZE = 48;
const PRESS_MS = 1_600;
const PRESS_RING = ZoomIn.duration(PRESS_MS).easing(Easing.linear);
const FINGERTIP = ZoomIn.duration(ANIMATION.durationMs.normal);

/** 손가락이 닿아 있는 동안 둘레가 차오른다 */
function PressScene() {
  const { t } = useTranslation('whatsNew');

  return (
    <VStack flex={1} gap={12} align="center" justify="center">
      <Box
        className="items-center justify-center"
        style={{ width: PRESS_RING_SIZE, height: PRESS_RING_SIZE }}
      >
        <Animated.View
          entering={PRESS_RING}
          className="absolute inset-0 rounded-full bg-accent-soft"
        />
        <Box style={{ transform: [{ scale: 1.4 }] }}>
          <QuickVoiceButton action="listen" onPress={noop} onLongPress={noop} />
        </Box>
        <Animated.View
          entering={FINGERTIP}
          className="absolute rounded-full border-2 border-background bg-foreground/25"
          style={{ width: FINGERTIP_SIZE, height: FINGERTIP_SIZE }}
        />
      </Box>
      <Text size="b1" weight="bold" align="center">
        {t('v2_0_0.demo.note.press')}
      </Text>
    </VStack>
  );
}

const CLOCK_FONT_SIZE = 48;
const YARN_HEIGHT = 64;

function RecordScene() {
  const { t } = useTranslation('whatsNew');
  const coat = useMyMascotCoat();
  const level = useDemoVoiceLevel();

  return (
    <VStack className="absolute -inset-4">
      <VStack gap={8} className="bg-accent-hero py-5">
        <Text
          size="display"
          weight="bold"
          color="onSky"
          align="center"
          numberOfLines={1}
          className="tabular-nums"
          style={{ fontSize: CLOCK_FONT_SIZE, lineHeight: CLOCK_FONT_SIZE }}
        >
          {t('v2_0_0.demo.note.clock')}
        </Text>
        <VoiceYarn level={level} isActive bookmarksMs={[]} height={YARN_HEIGHT} />
      </VStack>
      <VStack flex={1} gap={12} justify="between" align="center" className="overflow-hidden p-4">
        <WordWrapText size="b2" weight="semibold" align="center">
          {t('v2_0_0.demo.note.caption')}
        </WordWrapText>
        <Mascot pose="holding" coat={coat} className="h-20" />
      </VStack>
    </VStack>
  );
}

function ResultScene() {
  const { t } = useTranslation('whatsNew');
  const frame = useDemoScript({ frameCount: 1, frameMs: DEMO_FRAME_MS });

  return (
    <VStack flex={1} gap={14} justify="center">
      <VStack gap={6}>
        <Text size="b1" weight="bold">
          {t('v2_0_0.demo.note.title')}
        </Text>
        <WordWrapText size="b3" color="muted">
          {t('v2_0_0.demo.note.summary')}
        </WordWrapText>
      </VStack>
      <WhatsNewStep.Reveal isVisible={frame >= 1}>
        <Text size="b4" weight="semibold" color="muted">
          {t('v2_0_0.demo.note.todos')}
        </Text>
        <SpokenTodo
          color={DEMO_COLOR.work}
          title={t('v2_0_0.demo.note.first')}
          timeLabel={t('v2_0_0.demo.note.firstDate')}
        />
        <SpokenTodo
          color={DEMO_COLOR.work}
          title={t('v2_0_0.demo.note.second')}
          timeLabel={t('v2_0_0.demo.note.secondDate')}
        />
      </WhatsNewStep.Reveal>
    </VStack>
  );
}

/** 말소리처럼 오르내리는 크기 */
const DEMO_LEVELS = [0.7, 0.25, 0.9, 0.4, 0.65, 0.1] as const;
const DEMO_LEVEL_MS = 260;

function useDemoVoiceLevel() {
  const level = useSharedValue(0);

  useEffect(() => {
    level.set(
      withRepeat(
        withSequence(...DEMO_LEVELS.map((next) => withTiming(next, { duration: DEMO_LEVEL_MS }))),
        -1,
      ),
    );

    return () => cancelAnimation(level);
  }, [level]);

  return level;
}

interface DemoLoopInput {
  /** 장면마다 머무는 시간 */
  sceneMs: readonly number[];
  /** 움직임을 줄인 화면에서 멈춰 보일 장면 */
  stillScene: number;
}

/** 보고 있는 동안만 장면을 차례로 넘기고 끝나면 처음으로 돌아온다 */
function useDemoLoop({ sceneMs, stillScene }: DemoLoopInput): number {
  const isReducedMotion = useIsReduceMotionEnabled();
  const isActive = useIsAnimationActive();
  const [scene, setScene] = useState(0);

  useEffect(() => {
    if (!isActive) {
      return;
    }
    const timer = setTimeout(
      () => setScene((current) => (current + 1) % sceneMs.length),
      sceneMs[scene],
    );

    return () => clearTimeout(timer);
  }, [isActive, scene, sceneMs]);

  return isReducedMotion ? stillScene : scene;
}
