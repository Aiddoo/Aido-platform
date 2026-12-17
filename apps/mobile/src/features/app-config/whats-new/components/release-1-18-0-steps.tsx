import type { TodoPriority } from '@aido/api/vocabulary';
import { TodoRow } from '@src/features/planning/todo/components/todo-row';
import { useStepper } from '@src/shared/hooks/use-stepper';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  Button,
  FlagFilledIcon,
  Spacing,
  Steps,
  Text,
  VStack,
  HStack,
  ClockIcon,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { noop } from 'es-toolkit';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import {
  Directions,
  GestureDetector,
  useCompetingGestures,
  useFlingGesture,
} from 'react-native-gesture-handler';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import { RELEASE_1_18_0_STEPS } from '../constants/release-1-18-0.constants';
import { RELEASE_1_18_0, RELEASES } from '../constants/releases.constants';
import { WhatsNewPolicy } from '../domains/whats-new.model';
import { useDemoScript } from '../hooks/use-demo-script';
import { useWhatsNewFlow } from '../hooks/use-whats-new-flow';
import { useWhatsNewParams } from '../hooks/use-whats-new-params';
import { WhatsNewStep } from './whats-new-step';
const SCREEN_EDGE_INSET = 24;
const DEMO_FRAME_MS = 650;
const SHOW_SELECTION = FadeIn.duration(220).reduceMotion(ReduceMotion.System);
type Release1180Step = (typeof RELEASE_1_18_0_STEPS)[number];
type Release1180StepContexts = Record<Release1180Step, Record<string, never>>;

function getStepPosition(step: Release1180Step): number {
  return RELEASE_1_18_0_STEPS.indexOf(step);
}

function findNextStep(step: Release1180Step): Release1180Step | null {
  return RELEASE_1_18_0_STEPS[getStepPosition(step) + 1] ?? null;
}

export function Release1180Steps() {
  const [{ source }] = useWhatsNewParams();
  const { t } = useTranslation(['whatsNew', 'common']);
  const flow = useWhatsNewFlow({ release: RELEASE_1_18_0, source });
  const stepper = useStepper<Release1180StepContexts>({
    id: 'whats-new-1.18.0',
    initial: { step: 'priority' },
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
        isNew={WhatsNewPolicy.getLatest(RELEASES).id === RELEASE_1_18_0.id}
        version={RELEASE_1_18_0.version}
        onClose={flow.close}
      />

      <Spacing size={8} />

      <GestureDetector gesture={fling}>
        {/* GestureDetector는 네이티브 View 자식 하나에 제스처를 붙인다 */}
        <View className="flex-1">
          <stepper.Render
            priority={() => (
              <WhatsNewStep
                media={<PriorityDemo />}
                title={t('whatsNew:v1_18_0.priority.title')}
                description={t('whatsNew:v1_18_0.priority.description')}
              />
            )}
            reminders={() => (
              <WhatsNewStep
                media={<ReminderDemo />}
                title={t('whatsNew:v1_18_0.reminders.title')}
                description={t('whatsNew:v1_18_0.reminders.description')}
              />
            )}
            finish={() => (
              <WhatsNewStep
                media={<PriorityDemo summary />}
                mediaMinHeight={168}
                title={t('whatsNew:v1_18_0.finish.title')}
                description={t('whatsNew:v1_18_0.finish.description')}
              />
            )}
          />
        </View>
      </GestureDetector>

      <Spacing size={12} />

      {step === 'finish' ? (
        <>
          <WhatsNewStep.FeatureCard
            Icon={FlagFilledIcon}
            title={t('whatsNew:v1_18_0.finish.action')}
            description={t('whatsNew:v1_18_0.finish.card')}
            onPress={() => {
              flow.trackCta({ step, feature: RELEASE_1_18_0.cta.feature });
              flow.leaveTo(RELEASE_1_18_0.cta.href);
            }}
            testID="whats-new-add-todo"
          />

          <Spacing size={12} />

          <Button variant="weak" color="dark" onPress={flow.complete} testID="whats-new-later">
            {t('whatsNew:v1_18_0.finish.later')}
          </Button>
        </>
      ) : (
        <>
          <Box className="items-center">
            <Steps.Dots index={position} count={RELEASE_1_18_0_STEPS.length} />
          </Box>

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

function PriorityDemo({ summary = false }: { summary?: boolean }) {
  const { t } = useTranslation('whatsNew');
  const frame = useDemoScript({ frameCount: 2, frameMs: DEMO_FRAME_MS });
  return (
    <WhatsNewStep.Stage>
      <VStack gap={16} className="flex-1 justify-center" pointerEvents="none">
        <DemoTask label={t('v1_18_0.demo.task')} priority="HIGH" selected={frame >= 1} />
        {summary ? (
          <Text size="b3" shade={6}>
            {t('v1_18_0.demo.preview')}
          </Text>
        ) : (
          <DemoTask label={t('v1_18_0.demo.other')} priority="LOW" selected={frame >= 2} />
        )}
      </VStack>
    </WhatsNewStep.Stage>
  );
}

function DemoReveal({ visible, children }: { visible: boolean; children: ReactNode }) {
  return (
    <Animated.View
      key={visible ? 'shown' : 'hidden'}
      entering={visible ? SHOW_SELECTION : undefined}
      aria-hidden={!visible}
      style={{ opacity: visible ? 1 : 0 }}
    >
      {children}
    </Animated.View>
  );
}

function DemoTask({
  label,
  priority,
  selected,
}: {
  label: string;
  priority: Exclude<TodoPriority, 'NONE'>;
  selected: boolean;
}) {
  return (
    <HStack gap={8} align="center">
      <TodoRow.Checkbox
        priority={selected ? priority : 'NONE'}
        isSelected={false}
        onSelectedChange={noop}
      />
      <DemoReveal visible={selected}>
        <TodoRow.Priority priority={priority} />
      </DemoReveal>
      <Text className="flex-1" numberOfLines={2} size="b3" weight="medium">
        {label}
      </Text>
    </HStack>
  );
}

function ReminderDemo() {
  const { t } = useTranslation('whatsNew');
  const frame = useDemoScript({ frameCount: 2, frameMs: DEMO_FRAME_MS });
  return (
    <WhatsNewStep.Stage>
      <VStack gap={12} className="flex-1 justify-center">
        <HStack gap={8} align="center">
          <ClockIcon width={16} height={16} colorClassName="text-main" />
          <Text size="b2" weight="semibold">
            {t('v1_18_0.demo.time')}
          </Text>
        </HStack>
        <VStack gap={6}>
          {[t('v1_18_0.demo.first'), t('v1_18_0.demo.second')].map((label, index) => (
            <Box
              key={label}
              className={cn('rounded-xl px-3 py-2', frame > index ? 'bg-main/10' : 'bg-gray-1')}
            >
              <Text size="b3" tone={frame > index ? 'brand' : 'neutral'}>
                {label}
              </Text>
            </Box>
          ))}
        </VStack>
        <DemoReveal visible={frame >= 2}>
          <Text size="b3" shade={6}>
            {t('v1_18_0.demo.preview')}
          </Text>
        </DemoReveal>
      </VStack>
    </WhatsNewStep.Stage>
  );
}
