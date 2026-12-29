import { TODO_IMPORT_LIMITS } from '@aido/api/vocabulary';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEntitlementGate } from '@src/features/billing/subscription/hooks/use-entitlement-gate';
import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { toTodoImportSelection } from '@src/features/planning/todo-import/apis/todo-import.mapper';
import { CalendarPermissionPrompt } from '@src/features/planning/todo-import/components/calendar-permission-prompt';
import { ImportReviewSummary } from '@src/features/planning/todo-import/components/import-review-summary';
import { TodoImportCalendarsStep } from '@src/features/planning/todo-import/components/todo-import-calendars-step';
import { TodoImportCategoriesStep } from '@src/features/planning/todo-import/components/todo-import-categories-step';
import type { TodoImportStep } from '@src/features/planning/todo-import/constants/todo-import.events';
import {
  type TodoImportCollection,
  TodoImportCollectionPolicy,
} from '@src/features/planning/todo-import/domains/todo-import-collection.model';
import {
  type TodoImportPlan,
  TodoImportPlanPolicy,
} from '@src/features/planning/todo-import/domains/todo-import-plan.model';
import { createDefaultTodoImportRange } from '@src/features/planning/todo-import/domains/todo-import-range.model';
import {
  createDefaultTarget,
  type TodoImportTarget,
} from '@src/features/planning/todo-import/domains/todo-import-target.model';
import {
  getTodoImportStartFailure,
  toRejectedTargetErrors,
} from '@src/features/planning/todo-import/domains/todo-import.error';
import { useFormatTargetRejection } from '@src/features/planning/todo-import/hooks/use-format-target-rejection';
import { useNewCategoryDefaults } from '@src/features/planning/todo-import/hooks/use-new-category-defaults';
import { useSelectedImportCollections } from '@src/features/planning/todo-import/hooks/use-selected-import-collections';
import { findCachedActiveTodoImport } from '@src/features/planning/todo-import/queries/todo-import-cache';
import { useGetCalendarPermissionQueryOptions } from '@src/features/planning/todo-import/queries/todo-import-source.queries';
import {
  START_TODO_IMPORT_ERROR_FEEDBACK,
  useRequestCalendarPermissionMutationOptions,
  useStartTodoImportMutationOptions,
} from '@src/features/planning/todo-import/queries/todo-import.mutations';
import {
  todoImportFormSchema,
  type TodoImportFormValues,
} from '@src/features/planning/todo-import/schemas/todo-import-form.schema';
import { getCalendarPermissionView } from '@src/features/planning/todo-import/utils/todo-import.view-model';
import { useTrack } from '@src/shared/analytics';
import { useOpenAppSettings } from '@src/shared/hooks/use-open-app-settings';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { type Stepper, useStepper } from '@src/shared/hooks/use-stepper';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { useMutationErrorFeedback } from '@src/shared/query/use-mutation-error-feedback';
import {
  ActionBar,
  Box,
  Button,
  FormStepLayout,
  InlineAlert,
  QueryErrorBoundary,
  SettingsListGroup,
  Spacing,
  STACK_BACK_ICON,
  StepDots,
  Text,
  useAppToast,
  usePaneSizeClass,
  VStack,
  WordWrapText,
} from '@src/shared/ui';
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import {
  type NavigationAction,
  Redirect,
  Stack,
  useNavigation,
  usePreventRemove,
  useRouter,
} from 'expo-router';
import { Suspense, useState } from 'react';
import {
  Controller,
  type FieldErrors,
  type FieldPathValue,
  FormState,
  type UseFormReturn,
  useForm,
  useFormState,
  useWatch,
  Watch,
} from 'react-hook-form';
import { isMatching, match, P } from 'ts-pattern';

type TodoImportStepContexts = Record<TodoImportStep, Record<string, never>>;
type TodoImportForm = UseFormReturn<TodoImportFormValues>;

const TODO_IMPORT_STEPS = [
  'permission',
  'calendars',
  'categories',
  'options',
] as const satisfies readonly TodoImportStep[];

const SELECTION_FIELDS = ['range', 'collectionKeys'] as const;
// TodoImportPlan을 이루는 폼 칸
const PLAN_FIELDS = ['collections', 'categoryMode', 'singleTarget', 'targets'] as const;
const REVIEW_FIELDS = [...PLAN_FIELDS, 'range'] as const;

export default function TodoImportSetupScreen() {
  const { t } = useTranslation('todoImport');
  const queryClient = useQueryClient();
  // 들어올 때 이미 아는 진행 중인 가져오기가 있으면 그 화면을 보인다. 모르면 시작할 때 서버가 알려 준다
  const [activeImport] = useState(() => findCachedActiveTodoImport(queryClient));

  if (activeImport != null) {
    return (
      <Redirect
        href={{ pathname: '/todo-import/[importId]', params: { importId: activeImport.id } }}
      />
    );
  }

  return (
    <Box className="flex-1 bg-background">
      <Stack.Screen options={{ title: t('titles.setup') }} />

      <QueryErrorBoundary fallback={CalendarPermissionPrompt.Error}>
        {/* 첫 단계를 고르는 권한은 기기 안에서 바로 읽혀, 권한 안내 모양의 자리를 모든 사용자에게 번쩍이지 않는다 */}
        <Suspense fallback={null}>
          <TodoImportSetup />
        </Suspense>
      </QueryErrorBoundary>
    </Box>
  );
}

function TodoImportSetup() {
  const { t } = useTranslation(['todoImport', 'common']);
  const { trackEvent } = useTrack();
  const todayKey = useTodayKey();
  const appSettings = useOpenAppSettings();

  const { data: permission } = useSuspenseQuery(useGetCalendarPermissionQueryOptions());

  const permissionRequest = useMutation(useRequestCalendarPermissionMutationOptions());

  // 이미 허용한 기기는 안내를 건너뛴다. 단계는 URL로 복원하지 않는다
  const [firstStep] = useState<TodoImportStep>(() =>
    permission.status === 'granted' ? 'calendars' : 'permission',
  );
  const stepper = useStepper<TodoImportStepContexts>({
    id: 'todo-import',
    initial: { step: firstStep },
    onStepChange: ({ step }) => trackEvent('todo_import_step_viewed', { step }),
  });
  // 칸은 Watch와 아래 버튼이 구독해, 값이 바뀌어도 단계 조립은 다시 그려지지 않는다
  const form = useForm({
    resolver: zodResolver(todoImportFormSchema),
    defaultValues: {
      range: createDefaultTodoImportRange(todayKey),
      collectionKeys: null,
      collections: [],
      categoryMode: 'single',
      singleTarget: null,
      targets: {},
      timeMode: 'TIME',
      visibility: 'PRIVATE',
    },
    mode: 'onChange',
  });
  const { isPastFirstStep, isSwipeBackEnabled, leaveToImport } = useStepBackNavigation(stepper);
  const handleStepBackPress = useSingleTap(() => stepper.history.back());

  const permissionView = getCalendarPermissionView(permission, permissionRequest.data ?? null);

  // 열 때는 상태만 읽고 "계속"을 눌러야 시스템 창을 띄운다
  const requestPermission = async () => {
    const answeredPermission = await permissionRequest.mutateAsync();
    if (answeredPermission.status === 'granted') {
      stepper.history.replace('calendars');
    }
  };

  const changeCollectionTarget = (collectionKey: string, target: TodoImportTarget) => {
    const { targets } = TodoImportPlanPolicy.withTarget(form.getValues(), {
      collectionKey,
      target,
    });
    setPlanField(form, 'targets', targets);
  };

  return (
    <VStack flex={1}>
      {/* 숨긴 항목도 iOS 기본 뒤로 가기를 가려, 첫 단계에서는 툴바를 그리지 않는다 */}
      {isPastFirstStep && (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button
            icon={STACK_BACK_ICON}
            accessibilityLabel={t('common:actions.back')}
            onPress={handleStepBackPress}
          />
        </Stack.Toolbar>
      )}
      {/* Stack.Screen은 내려갈 때 옵션을 되돌리지 않아, 첫 단계로 돌아오면 다시 켜도록 늘 그린다 */}
      <Stack.Screen options={{ gestureEnabled: isSwipeBackEnabled }} />

      <stepper.Render
        permission={({ step }) => (
          <FormStepLayout
            testID="todo-import-step-permission"
            title={permissionView === 'ask' ? t('permission.title') : t('permission.deniedTitle')}
            progress={<TodoImportProgress step={step} firstStep={firstStep} />}
            footer={match({ view: permissionView, canOpenSettings: appSettings.canOpen })
              .with({ view: 'ask' }, () => (
                <ActionBar>
                  <Button
                    isLoading={permissionRequest.isPending}
                    // 실패 안내는 mutation의 meta.errorFeedback이 맡는다
                    onPress={() => requestPermission().catch(noop)}
                  >
                    {t('permission.continue')}
                  </Button>
                </ActionBar>
              ))
              // 거절한 뒤에는 다시 조르지 않고 설정 열기만 둔다
              .with({ view: P.union('denied', 'blocked'), canOpenSettings: true }, () => (
                <ActionBar>
                  <Button onPress={appSettings.open}>{t('permission.openSettings')}</Button>
                </ActionBar>
              ))
              // 설정 화면이 없는 기기는 글로 가는 길만 보인다
              .with({ view: P.union('denied', 'blocked'), canOpenSettings: false }, () => null)
              .exhaustive()}
          >
            <CalendarPermissionPrompt view={permissionView} />
          </FormStepLayout>
        )}
        calendars={({ step, history }) => (
          <FormStepLayout
            testID="todo-import-step-calendars"
            title={t('calendars.title')}
            progress={<TodoImportProgress step={step} firstStep={firstStep} />}
            footer={<CalendarsActionBar form={form} onNext={() => history.push('categories')} />}
          >
            <Watch
              control={form.control}
              name={SELECTION_FIELDS}
              render={([range, collectionKeys]) => (
                <TodoImportCalendarsStep
                  range={range}
                  onRangeChange={(next) => form.setValue('range', next, { shouldDirty: true })}
                  collectionKeys={collectionKeys}
                  onCollectionKeysChange={(next) =>
                    form.setValue('collectionKeys', next, { shouldDirty: true })
                  }
                />
              )}
            />
          </FormStepLayout>
        )}
        categories={({ step, history }) => (
          <FormStepLayout
            testID="todo-import-step-categories"
            title={t('categories.title')}
            progress={<TodoImportProgress step={step} firstStep={firstStep} />}
            footer={<CategoriesActionBar form={form} onNext={() => history.push('options')} />}
          >
            <Watch
              control={form.control}
              name={PLAN_FIELDS}
              render={([collections, categoryMode, singleTarget, targets]) => (
                <FormState
                  control={form.control}
                  name="targets"
                  render={({ errors }) => (
                    <TodoImportCategoriesStep
                      plan={{ collections, categoryMode, singleTarget, targets }}
                      errorMessages={getTargetErrorMessages(errors, collections)}
                      onCategoryModeChange={(next) => setPlanField(form, 'categoryMode', next)}
                      onSingleTargetChange={(next) => setPlanField(form, 'singleTarget', next)}
                      onCollectionTargetChange={changeCollectionTarget}
                    />
                  )}
                />
              )}
            />
          </FormStepLayout>
        )}
        options={({ step, history }) => (
          <FormStepLayout
            testID="todo-import-step-options"
            title={t('options.title')}
            progress={<TodoImportProgress step={step} firstStep={firstStep} />}
            footer={
              <OptionsActionBar
                form={form}
                onStarted={(importId) => {
                  // 시작을 기다리는 사이 떠났으면 돌아와 다시 누를 수 있게 고른 값은 두고 제출 상태만 푼다
                  if (!leaveToImport(importId)) {
                    form.reset(form.getValues(), { keepDefaultValues: true });
                  }
                }}
                onTargetsRejected={() => history.backTo('categories')}
              />
            }
          >
            <Watch
              control={form.control}
              name={REVIEW_FIELDS}
              render={([collections, categoryMode, singleTarget, targets, range]) => (
                <QueryErrorBoundary fallback={ImportReviewSummary.Error}>
                  <Suspense fallback={<ImportReviewSummary.Loading />}>
                    <ImportReviewSummary
                      plan={{ collections, categoryMode, singleTarget, targets }}
                      range={range}
                      onRangePress={() => history.backTo('calendars')}
                      onCalendarsPress={() => history.backTo('calendars')}
                      onDestinationPress={() => history.backTo('categories')}
                    />
                  </Suspense>
                </QueryErrorBoundary>
              )}
            />

            <Spacing size={12} />

            <SettingsListGroup>
              <Controller
                control={form.control}
                name="timeMode"
                render={({ field }) => (
                  <SettingsListGroup.Toggle
                    label={t('options.includeTime')}
                    description={t('options.includeTimeDescription')}
                    isSelected={field.value === 'TIME'}
                    onSelectedChange={(isSelected) =>
                      field.onChange(isSelected ? 'TIME' : 'DATE_ONLY')
                    }
                  />
                )}
              />
              <SettingsListGroup.Separator />
              <Controller
                control={form.control}
                name="visibility"
                render={({ field }) => (
                  <SettingsListGroup.Toggle
                    label={t('options.shareWithFriends')}
                    isSelected={field.value === 'PUBLIC'}
                    onSelectedChange={(isSelected) =>
                      field.onChange(isSelected ? 'PUBLIC' : 'PRIVATE')
                    }
                  />
                )}
              />
            </SettingsListGroup>

            <Spacing size={12} />

            <WordWrapText size="b4" color="muted">
              {t('options.disclosure')}
            </WordWrapText>
          </FormStepLayout>
        )}
      />
    </VStack>
  );
}

function setPlanField<Field extends keyof TodoImportPlan>(
  form: TodoImportForm,
  field: Field,
  value: FieldPathValue<TodoImportFormValues, Field>,
) {
  const plan = form.getValues();
  // 서버가 거절한 계획은 제출 전에 기본 넣을 곳까지 singleTarget에 고정돼 있다
  if (plan.singleTarget != null && form.getFieldState('targets').invalid) {
    const changedKeys = TodoImportPlanPolicy.getChangedTargetCollectionKeys(
      plan,
      { ...plan, [field]: value },
      plan.singleTarget,
    );
    for (const key of changedKeys) {
      form.clearErrors(`targets.${key}`);
    }
  }
  form.setValue(field, value, { shouldDirty: true });
}

interface NextActionBarProps {
  form: TodoImportForm;
  onNext: () => void;
}

/** 가져올 수 있는 캘린더를 골라야 넘어간다. 왜 꺼졌는지, 왜 더 고를 수 없는지를 버튼 바로 위에 보인다 */
function CalendarsActionBar({ form, onNext }: NextActionBarProps) {
  const { t } = useTranslation(['todoImport', 'common']);

  const [range, collectionKeys] = useWatch({
    control: form.control,
    name: SELECTION_FIELDS,
  });
  // 기간을 바꿔 다시 읽는 동안에는 null이라 앞 기간의 수로 넘기지 않는다
  const selected = useSelectedImportCollections({ ...range, selectedKeys: collectionKeys });

  if (selected == null) {
    return (
      <ActionBar>
        <Button testID="todo-import-next" isDisabled>
          {t('common:actions.continue')}
        </Button>
      </ActionBar>
    );
  }

  const itemCount = TodoImportCollectionPolicy.calculateItemCount(selected);

  // 고른 캘린더(일정 수 포함)를 고정해 다음 단계와 시작 요청이 화면에 보인 수 그대로 쓴다
  const confirmSelection = async () => {
    setPlanField(form, 'collections', selected);
    if (await form.trigger(['range', 'collectionKeys', 'collections'])) {
      onNext();
    }
  };

  return (
    <ActionBar>
      {itemCount === 0 && (
        <Text size="b4" color="muted" align="center">
          {t('calendars.noneSelected')}
        </Text>
      )}
      {TodoImportCollectionPolicy.isAtCollectionLimit(selected) && (
        <Text size="b4" color="muted" align="center">
          {t('calendars.collectionLimit', { limit: TODO_IMPORT_LIMITS.MAX_COLLECTIONS })}
        </Text>
      )}
      {TodoImportCollectionPolicy.isOverImportLimit(selected) && (
        <InlineAlert
          status="danger"
          title={t('calendars.tooMany', { limit: TODO_IMPORT_LIMITS.MAX_ITEMS_PER_IMPORT })}
        />
      )}
      <Button
        testID="todo-import-next"
        isDisabled={!TodoImportCollectionPolicy.canImport(selected)}
        onPress={confirmSelection}
      >
        {itemCount === 0
          ? t('common:actions.continue')
          : t('calendars.nextWithCount', { count: itemCount })}
      </Button>
    </ActionBar>
  );
}

/** 넣을 곳을 알고, 고른 카테고리가 그사이 삭제되지 않았을 때만 넘어간다 */
function CategoriesActionBar({ form, onNext }: NextActionBarProps) {
  const { t } = useTranslation('common');
  const newCategoryDefaults = useNewCategoryDefaults();

  const [collections, categoryMode, singleTarget, targets] = useWatch({
    control: form.control,
    name: PLAN_FIELDS,
  });
  // 넣을 곳 칸과 같은 조회를 기다리지 않고 읽는다(오류와 다시 시도는 그 칸의 경계가 보인다)
  const { data: categoriesResult } = useQuery(useGetTodoCategoriesQueryOptions());

  if (categoriesResult == null) {
    return (
      <ActionBar>
        <Button testID="todo-import-next" isDisabled>
          {t('actions.continue')}
        </Button>
      </ActionBar>
    );
  }

  const { categories } = categoriesResult;
  const plan: TodoImportPlan = { collections, categoryMode, singleTarget, targets };
  const defaultTarget = createDefaultTarget(categories, newCategoryDefaults);

  // 처음 넣을 곳을 고른 값으로 고정해 옵션 단계와 시작 요청이 화면에 보인 곳 그대로 보낸다
  const confirmDestination = async () => {
    const destination = TodoImportPlanPolicy.getDestination(plan, defaultTarget);
    setPlanField(form, 'singleTarget', destination);
    // targets까지 검사하면 아직 고치지 않은 캘린더의 서버 거절 표시가 지워진다
    if (await form.trigger(['categoryMode', 'singleTarget'])) {
      onNext();
    }
  };

  return (
    <ActionBar>
      <Button
        testID="todo-import-next"
        isDisabled={TodoImportPlanPolicy.hasMissingCategory(plan, { defaultTarget, categories })}
        onPress={confirmDestination}
      >
        {t('actions.continue')}
      </Button>
    </ActionBar>
  );
}

interface OptionsActionBarProps {
  form: TodoImportForm;
  onStarted: (importId: string) => void;
  onTargetsRejected: () => void;
}

/** 계정을 알 때 시작하고, 진행 화면으로 바뀌는 동안에는 다시 시작하지 않는다 */
function OptionsActionBar({ form, onStarted, onTargetsRejected }: OptionsActionBarProps) {
  const { t } = useTranslation('todoImport');
  const toast = useAppToast();
  const accountId = useMyAccountId();
  const calendarImportGate = useEntitlementGate('CALENDAR_IMPORT', { surface: 'todo_import' });
  const formatTargetRejection = useFormatTargetRejection();
  const showMutationError = useMutationErrorFeedback();

  const { isSubmitSuccessful } = useFormState({ control: form.control });

  const startImport = useMutation(useStartTodoImportMutationOptions());

  // 실패는 RHF가 실패로 알아 다시 누를 수 있게 handleSubmit 밖 호출부에서 받는다
  const submitImport = form.handleSubmit(async (values) => {
    if (accountId == null) {
      return;
    }
    const { todoImport, isRangeAdjusted } = await startImport.mutateAsync({
      accountId,
      selection: toTodoImportSelection(values),
      untitledTitle: t('untitledEvent'),
    });
    if (isRangeAdjusted) {
      toast.toast(t('toasts.rangeAdjusted'));
    }
    onStarted(todoImport.id);
  });

  const handleStartError = (error: unknown) => {
    match(getTodoImportStartFailure(error))
      .with({ kind: 'alreadyActive' }, ({ importId }) => onStarted(importId))
      .with({ kind: 'planLimit' }, () => {
        calendarImportGate.promptIfBlockedError(error);
      })
      .with({ kind: 'targetsRejected' }, ({ rejections }) => {
        const rejectedTargets = toRejectedTargetErrors(
          toTodoImportSelection(form.getValues()),
          rejections,
        );
        // 거절된 곳이 고른 캘린더와 하나도 맞지 않으면 보일 칸이 없어 전역 안내로 알린다
        if (rejectedTargets.length === 0) {
          showMutationError(error, START_TODO_IMPORT_ERROR_FEEDBACK);
          return;
        }
        for (const { collectionKey, rejection } of rejectedTargets) {
          form.setError(`targets.${collectionKey}`, {
            type: 'server',
            message: formatTargetRejection(rejection),
          });
        }
        onTargetsRejected();
      })
      // 그 밖의 실패는 mutation이 알린다
      .with({ kind: 'other' }, noop)
      .exhaustive();
  };

  const handleImportPress = useSingleTap(() => {
    submitImport().catch(handleStartError);
  });

  return (
    <ActionBar>
      <Button
        testID="todo-import-start"
        isLoading={startImport.isPending || isSubmitSuccessful}
        isDisabled={accountId == null}
        onPress={handleImportPress}
      >
        {t('options.import')}
      </Button>
    </ActionBar>
  );
}

interface TodoImportProgressProps {
  step: TodoImportStep;
  firstStep: TodoImportStep;
}

// 점은 단계 제목 위 같은 흐름에 둬 넓은 화면·큰 글자에서도 제목과 겹치지 않는다
function TodoImportProgress({ step, firstStep }: TodoImportProgressProps) {
  const firstStepOrder = TODO_IMPORT_STEPS.indexOf(firstStep);

  return (
    <StepDots
      index={TODO_IMPORT_STEPS.indexOf(step) - firstStepOrder}
      count={TODO_IMPORT_STEPS.length - firstStepOrder}
    />
  );
}

interface StepBackNavigation {
  isPastFirstStep: boolean;
  isSwipeBackEnabled: boolean;
  /** 진행 화면으로 바꿨으면 true, 기다리는 사이 떠나 바꾸지 않았으면 false다 */
  leaveToImport: (importId: string) => boolean;
}

function useStepBackNavigation(stepper: Stepper<TodoImportStepContexts>): StepBackNavigation {
  const router = useRouter();
  const navigation = useNavigation();
  const isCompact = usePaneSizeClass() === 'compact';
  const [isLeaving, setIsLeaving] = useState(false);

  const isPastFirstStep = 0 < stepper.index;
  // 휴대폰의 뒤로 가기는 화면을 닫지 않고 앞 단계로 돌아가 고른 값을 지킨다. 넓은 화면은 밀어서 닫기만 끈다
  const allowRemove = usePreventRemove(
    isCompact && isPastFirstStep && !isLeaving,
    ({ data, repeat }) => {
      if (isSingleStepBack(data.action)) {
        stepper.history.back();
        return;
      }
      setIsLeaving(true);
      repeat();
    },
  );

  // 시작을 기다리는 사이 떠났으면 보던 화면 위로 끌고 가지 않는다. 진행 중인 가져오기는 메뉴 행이 알린다
  const leaveToImport = (importId: string) => {
    if (!navigation.isFocused()) {
      return false;
    }
    setIsLeaving(true);
    allowRemove();
    router.replace({ pathname: '/todo-import/[importId]', params: { importId } });
    return true;
  };

  return { isPastFirstStep, isSwipeBackEnabled: isCompact || !isPastFirstStep, leaveToImport };
}

// 서버가 거절한 캘린더마다 보일 사유
function getTargetErrorMessages(
  errors: FieldErrors<TodoImportFormValues>,
  collections: readonly TodoImportCollection[],
): Record<string, string> {
  return Object.fromEntries(
    collections.flatMap(({ collectionKey }) => {
      const message = errors.targets?.[collectionKey]?.message;
      return message == null ? [] : [[collectionKey, message]];
    }),
  );
}

// 헤더 뒤로 가기와 iOS 밀어서 뒤로 가기는 한 칸 pop이다. 탭 다시 누르기·메뉴 이동은 그대로 보낸다
function isSingleStepBack(action: NavigationAction) {
  return (
    isMatching({ type: 'GO_BACK' }, action) ||
    isMatching({ type: 'POP', payload: { count: 1 } }, action)
  );
}
