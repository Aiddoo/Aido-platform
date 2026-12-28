import { TodoComposerSubmitButton } from '@src/features/planning/todo/components/todo-composer-submit-button';
import { TodoRow } from '@src/features/planning/todo/components/todo-row';
import { TodoScheduleChips } from '@src/features/planning/todo/components/todo-schedule-chips';
import { TodoSearchList } from '@src/features/planning/todo/components/todo-search-list';
import { useStepper } from '@src/shared/hooks/use-stepper';
import { useTranslation } from '@src/shared/i18n';
import {
  AppToast,
  Box,
  Button,
  EditIcon,
  HStack,
  SearchField,
  Spacing,
  StepButtons,
  StepDots,
  Text,
  TextHighlighter,
  VStack,
} from '@src/shared/ui';
import { noop } from 'es-toolkit';
// oxlint-disable-next-line no-restricted-imports -- GestureDetector는 네이티브 View 자식 하나에 제스처를 붙인다
import { View } from 'react-native';
import {
  Directions,
  GestureDetector,
  useCompetingGestures,
  useFlingGesture,
} from 'react-native-gesture-handler';
import { match } from 'ts-pattern';

import { RELEASE_1_19_0_STEPS } from '../constants/release-1-19-0.constants';
import { RELEASE_1_19_0, RELEASES } from '../constants/releases.constants';
import { WhatsNewPolicy } from '../domains/whats-new.model';
import { useDemoScript } from '../hooks/use-demo-script';
import { useWhatsNewFlow } from '../hooks/use-whats-new-flow';
import { useWhatsNewParams } from '../hooks/use-whats-new-params';
import { WhatsNewStep, type WhatsNewStepContent } from './whats-new-step';

/** 왼쪽 끝은 iOS 스와이프 뒤로 가기 자리라 밀어 넘기기에서 뺀다 */
const SCREEN_EDGE_INSET = 24;
const DEMO_FRAME_MS = 650;
/** 글자 하나를 쓰는 사이. 가장 긴 영어 문장도 1.5초 안에 다 쓴다 */
const DEMO_TYPING_FRAME_MS = 80;
/** 마무리는 고를 카드가 아래에 붙어 있어, 작은 화면·큰 글꼴에서 그림이 먼저 줄고 제목이 보이게 한다 */
const FINISH_MEDIA_MIN_HEIGHT = 168;

type Release1190Step = (typeof RELEASE_1_19_0_STEPS)[number];
type Release1190StepContexts = Record<Release1190Step, Record<string, never>>;

function getStepPosition(step: Release1190Step): number {
  return RELEASE_1_19_0_STEPS.indexOf(step);
}

function findNextStep(step: Release1190Step): Release1190Step | null {
  return RELEASE_1_19_0_STEPS[getStepPosition(step) + 1] ?? null;
}

export function Release1190Steps() {
  const [{ source }] = useWhatsNewParams();
  const { t } = useTranslation(['whatsNew', 'common']);
  const flow = useWhatsNewFlow({ release: RELEASE_1_19_0, source });
  const stepper = useStepper<Release1190StepContexts>({
    id: 'whats-new-1.19.0',
    initial: { step: 'titleSchedule' },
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

  const content = match(step)
    .returnType<WhatsNewStepContent>()
    .with('titleSchedule', () => ({
      media: <TitleScheduleDemo />,
      title: t('whatsNew:v1_19_0.titleSchedule.title'),
      description: t('whatsNew:v1_19_0.titleSchedule.description'),
    }))
    .with('subTodos', () => ({
      media: <SubTodosDemo />,
      title: t('whatsNew:v1_19_0.subTodos.title'),
      description: t('whatsNew:v1_19_0.subTodos.description'),
    }))
    .with('search', () => ({
      media: <SearchDemo />,
      title: t('whatsNew:v1_19_0.search.title'),
      description: t('whatsNew:v1_19_0.search.description'),
    }))
    .with('finish', () => ({
      media: <UndoDemo />,
      mediaMinHeight: FINISH_MEDIA_MIN_HEIGHT,
      title: t('whatsNew:v1_19_0.finish.title'),
      description: t('whatsNew:v1_19_0.finish.description'),
    }))
    .exhaustive();

  return (
    <>
      <WhatsNewStep.Header
        isNew={WhatsNewPolicy.getLatest(RELEASES).id === RELEASE_1_19_0.id}
        version={RELEASE_1_19_0.version}
        onClose={flow.close}
      />

      <Spacing size={8} />

      <GestureDetector gesture={fling}>
        <View className="flex-1">
          <WhatsNewStep
            step={step}
            {...content}
            footer={
              step === 'finish' ? (
                <>
                  <WhatsNewStep.FeatureCard
                    icon={<WhatsNewStep.FeatureIcon Icon={EditIcon} />}
                    title={t('whatsNew:v1_19_0.finish.action')}
                    description={t('whatsNew:v1_19_0.finish.card')}
                    onPress={() => {
                      flow.trackCta({ step, feature: RELEASE_1_19_0.cta.feature });
                      flow.leaveTo(RELEASE_1_19_0.cta.href);
                    }}
                    testID="whats-new-add-todo"
                  />

                  <Spacing size={12} />

                  <Button variant="tertiary" onPress={flow.complete} testID="whats-new-later">
                    {t('whatsNew:v1_19_0.finish.later')}
                  </Button>
                </>
              ) : (
                <>
                  <StepDots
                    index={position}
                    count={RELEASE_1_19_0_STEPS.length}
                    className="self-center"
                  />

                  <Spacing size={16} />

                  <StepButtons
                    index={position}
                    isLast={false}
                    backLabel={t('common:actions.back')}
                    nextLabel={t('common:actions.continue')}
                    onBack={history.back}
                    onNext={goNext}
                  />
                </>
              )
            }
          />
        </View>
      </GestureDetector>
    </>
  );
}

/** 제목을 한 글자씩 쓰면 날짜와 시각을 다 쓴 순간 형광펜이 칠해지고 칩이 채워진다. 쓴 글은 진짜 작성 창이 읽는 문장이고 모양도 작성 창을 따른다 */
function TitleScheduleDemo() {
  const { t } = useTranslation('whatsNew');
  const subject = t('v1_19_0.demo.written.subject');
  const subjectWithDate = `${subject} ${t('v1_19_0.demo.written.date')}`;
  const title = `${subjectWithDate} ${t('v1_19_0.demo.written.time')}`;
  const frame = useDemoScript({
    frameCount: title.length - subject.length,
    frameMs: DEMO_TYPING_FRAME_MS,
  });
  const writtenLength = subject.length + frame;
  const isDateWritten = subjectWithDate.length <= writtenLength;
  const isTimeWritten = writtenLength === title.length;

  return (
    <WhatsNewStep.Stage accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <VStack gap={20} className="flex-1 justify-center" pointerEvents="none">
        <Box>
          <TextHighlighter
            text={title}
            ranges={[
              { start: subject.length + 1, end: isDateWritten ? subjectWithDate.length : 0 },
              { start: subjectWithDate.length + 1, end: isTimeWritten ? title.length : 0 },
            ]}
            className="font-medium text-t3"
          />
          {/* 아직 쓰지 않은 글도 투명하게 그려 자리를 잡는다. 글이 늘어도 줄이 바뀌거나 칩이 밀리지 않는다 */}
          <Text size="t3">
            {title.slice(0, writtenLength)}
            <View className="h-5 w-0.5 rounded-full bg-accent" />
            <Text size="t3" className="text-transparent">
              {title.slice(writtenLength)}
            </Text>
          </Text>
        </Box>

        <HStack gap={6} align="center">
          <WhatsNewStep.Reveal key={isDateWritten ? 'written' : 'chosen'} isVisible>
            <TodoScheduleChips.DateLabel
              label={isDateWritten ? t('v1_19_0.demo.tomorrow') : t('v1_19_0.demo.today')}
            />
          </WhatsNewStep.Reveal>
          <WhatsNewStep.Reveal isVisible={isTimeWritten}>
            <TodoScheduleChips.TimeLabel label={t('v1_19_0.demo.time')} />
          </WhatsNewStep.Reveal>
          <TodoComposerSubmitButton isSubmitting={false} className="ml-auto" />
        </HStack>
      </VStack>
    </WhatsNewStep.Stage>
  );
}

function SubTodosDemo() {
  const { t } = useTranslation('whatsNew');
  const frame = useDemoScript({ frameCount: 2, frameMs: DEMO_FRAME_MS });

  return (
    <WhatsNewStep.Stage accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <VStack className="flex-1 justify-center" pointerEvents="none">
        <TodoRow
          left={<TodoRow.Checkbox isSelected={false} onSelectedChange={noop} />}
          contents={
            <>
              <TodoRow.Label isCompleted={false}>{t('v1_19_0.demo.parent')}</TodoRow.Label>
              <WhatsNewStep.Reveal isVisible={frame >= 1}>
                <TodoRow.Progress value={0} total={Math.max(frame, 1)} />
              </WhatsNewStep.Reveal>
            </>
          }
        />
        <WhatsNewStep.Reveal isVisible={frame >= 1}>
          <VStack className="ml-9 border-l border-thread pl-4">
            <DemoSubTodo label={t('v1_19_0.demo.subFirst')} />
            <WhatsNewStep.Reveal isVisible={frame >= 2}>
              <DemoSubTodo label={t('v1_19_0.demo.subSecond')} />
            </WhatsNewStep.Reveal>
          </VStack>
        </WhatsNewStep.Reveal>
      </VStack>
    </WhatsNewStep.Stage>
  );
}

function DemoSubTodo({ label }: { label: string }) {
  return (
    <TodoRow
      size="sm"
      left={<TodoRow.Checkbox size="sm" isSelected={false} onSelectedChange={noop} />}
      contents={
        <TodoRow.Label size="sm" isCompleted={false}>
          {label}
        </TodoRow.Label>
      }
    />
  );
}

function SearchDemo() {
  const { t } = useTranslation(['whatsNew', 'todoSearch']);
  const frame = useDemoScript({ frameCount: 2, frameMs: DEMO_FRAME_MS });
  const term = t('whatsNew:v1_19_0.demo.term');

  return (
    <WhatsNewStep.Stage accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <VStack gap={4} className="flex-1" pointerEvents="none">
        <SearchField value={term} onChange={noop} placeholder={t('todoSearch:placeholder')} />
        <WhatsNewStep.Reveal isVisible={frame >= 1}>
          <DemoFoundTodo
            title={t('whatsNew:v1_19_0.demo.upcoming')}
            term={term}
            summary={t('whatsNew:v1_19_0.demo.upcomingSummary')}
            isCompleted={false}
          />
        </WhatsNewStep.Reveal>
        <WhatsNewStep.Reveal isVisible={frame >= 2}>
          <DemoFoundTodo
            title={t('whatsNew:v1_19_0.demo.past')}
            term={term}
            summary={t('whatsNew:v1_19_0.demo.pastSummary')}
            isCompleted
          />
        </WhatsNewStep.Reveal>
      </VStack>
    </WhatsNewStep.Stage>
  );
}

interface DemoFoundTodoProps {
  title: string;
  term: string;
  summary: string;
  isCompleted: boolean;
}

function DemoFoundTodo({ title, term, summary, isCompleted }: DemoFoundTodoProps) {
  return (
    <TodoRow
      left={<TodoRow.Checkbox isSelected={isCompleted} onSelectedChange={noop} />}
      contents={
        <>
          <TodoRow.Label isCompleted={isCompleted}>
            <TodoSearchList.Title title={title} term={term} />
          </TodoRow.Label>
          <Text size="e1" color="muted">
            {summary}
          </Text>
        </>
      }
    />
  );
}

/** 지운 할 일 자리에 되돌리기 토스트가 뜬다. 문구는 진짜 토스트의 것이다 */
function UndoDemo() {
  const { t } = useTranslation(['whatsNew', 'todo', 'common']);
  const frame = useDemoScript({ frameCount: 1, frameMs: DEMO_FRAME_MS });

  return (
    <WhatsNewStep.Stage accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <VStack gap={8} className="flex-1 justify-center" pointerEvents="none">
        <Box className="opacity-40">
          <TodoRow
            left={<TodoRow.Checkbox isSelected={false} onSelectedChange={noop} />}
            contents={
              <TodoRow.Label isCompleted={false}>
                {t('whatsNew:v1_19_0.demo.deleted')}
              </TodoRow.Label>
            }
          />
        </Box>
        <WhatsNewStep.Reveal isVisible={frame >= 1}>
          <Box className="max-w-full self-center">
            <AppToast.Surface>
              <Text size="b2" weight="semibold">
                {t('todo:toast.todoDeleted')}
              </Text>
              <Box className="-mr-3 rounded-full bg-accent-soft px-3 py-1.5">
                <Text size="b4" weight="semibold" color="accent">
                  {t('common:actions.undo')}
                </Text>
              </Box>
            </AppToast.Surface>
          </Box>
        </WhatsNewStep.Reveal>
      </VStack>
    </WhatsNewStep.Stage>
  );
}
