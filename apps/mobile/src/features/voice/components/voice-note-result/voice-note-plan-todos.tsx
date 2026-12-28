import { zodResolver } from '@hookform/resolvers/zod';
import { useVoiceNoteDraftRepository } from '@src/bootstrap/providers/di-context';
import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import {
  type TodoCategory,
  TodoCategoryPolicy,
} from '@src/features/planning/category/domains/todo-category.model';
import { useGetTodoCategoriesQueryOptions } from '@src/features/planning/category/queries/todo-category.queries';
import { getNowInstant } from '@src/shared/date/clock';
import { useFormDraftAutosave } from '@src/shared/draft/use-form-draft-autosave';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useGoBack } from '@src/shared/hooks/use-go-back';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useReportUnexpectedError } from '@src/shared/hooks/use-report-unexpected-error';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { dismissToTab } from '@src/shared/navigation/open-entry-href';
import {
  Button,
  ButtonGroup,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  ScrollFade,
  VStack,
  ErrorIllustration,
  TodoIllustration,
} from '@src/shared/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import { Controller, FormState, useForm } from 'react-hook-form';
import { ScrollView } from 'react-native';
import { match } from 'ts-pattern';

import { createDraftVoicePlan, type PlanReviewDraft } from '../../domains/plan-review-draft.model';
import { type VoiceNote, VoiceNotePolicy } from '../../domains/voice-note.model';
import { voicePlanIdSchema } from '../../domains/voice-plan.model';
import { useCurrentVoiceNote } from '../../hooks/use-current-voice-note';
import { usePlanApply } from '../../hooks/use-plan-apply';
import { type AddedPlan, useUndoAddedPlan } from '../../hooks/use-undo-added-plan';
import { useVoiceNoteDraftId } from '../../hooks/use-voice-note-params';
import { planReviewFormSchema } from '../../schemas/plan-review-form.schema';
import { PlanReview } from '../plan-review';

interface VoiceNotePlanTodosProps {
  /** 이 화면에서 방금 추가한 것. 있는 동안만 되돌릴 수 있다 */
  added: AddedPlan | null;
  onAdd: (added: AddedPlan) => void;
}

export function VoiceNotePlanTodos({ added, onAdd }: VoiceNotePlanTodosProps) {
  const { t } = useTranslation('voiceNote');
  const accountId = useSuspenseMyAccountId();
  const note = useCurrentVoiceNote(accountId);
  const { timezone } = useDateFormatContext();
  const now = useMinuteNow();

  return match(VoiceNotePolicy.getPlanStatus(note, timezone))
    .with({ status: 'applied' }, () => <VoiceNotePlanTodos.Applied added={added} note={note} />)
    .with({ status: 'no-todos' }, () => <VoiceNotePlanTodos.Empty />)
    .with({ status: 'lost' }, () => (
      <Result
        icon={<ErrorIllustration size="block" />}
        placement="inline"
        title={t('result.planLost')}
        description={t('result.planLostDescription')}
        testID="voice-note-plan-lost"
      />
    ))
    .when(
      () => VoiceNotePolicy.getApplyRecovery(note, now).type === 'may-have-applied',
      () => <VoiceNotePlanTodos.MayHaveApplied note={note} accountId={accountId} />,
    )
    .with({ status: 'reviewable' }, ({ planDraft }) => (
      <VoiceNotePlanTodos.Review planDraft={planDraft} accountId={accountId} onAdd={onAdd} />
    ))
    .exhaustive();
}

/** 저장할 할 일이 없으면 직접 적는 자리로 보낸다 */
function VoiceNotePlanTodosEmpty() {
  const { t } = useTranslation('voiceNote');
  const leave = useSingleTap(() =>
    dismissToTab({ pathname: '/feed', params: { action: 'add-todo' } }),
  );

  return (
    <Result
      icon={<TodoIllustration size="block" />}
      placement="inline"
      title={t('result.noTodos')}
      button={<Result.Button onPress={leave}>{t('result.writeTodo')}</Result.Button>}
      testID="voice-note-no-todos"
    />
  );
}
VoiceNotePlanTodos.Empty = VoiceNotePlanTodosEmpty;

interface VoiceNotePlanTodosReviewProps extends Pick<VoiceNotePlanTodosProps, 'onAdd'> {
  planDraft: PlanReviewDraft;
  accountId: string;
}

function VoiceNotePlanTodosReview(props: VoiceNotePlanTodosReviewProps) {
  const { data: categoriesResult } = useSuspenseQuery(useGetTodoCategoriesQueryOptions());
  const fallbackCategoryId = TodoCategoryPolicy.findInitialCategoryId(
    categoriesResult.categories,
    null,
  );
  if (fallbackCategoryId == null) {
    return <VoiceNotePlanTodos.Empty />;
  }

  return (
    <VoiceNotePlanTodos.Form
      {...props}
      categories={categoriesResult.categories}
      fallbackCategoryId={fallbackCategoryId}
    />
  );
}
VoiceNotePlanTodos.Review = VoiceNotePlanTodosReview;

interface VoiceNotePlanTodosFormProps extends VoiceNotePlanTodosReviewProps {
  categories: readonly TodoCategory[];
  fallbackCategoryId: number;
}

// 고른 값과 저장 요청의 키를 같은 초안에 남긴다. 다시 열 때 마지막 요청을 확인할 수 있어야 한다.
function VoiceNotePlanTodosForm({
  planDraft,
  accountId,
  categories,
  fallbackCategoryId,
  onAdd,
}: VoiceNotePlanTodosFormProps) {
  const reportUnexpectedError = useReportUnexpectedError('voice');
  const [draftId] = useVoiceNoteDraftId();
  const drafts = useVoiceNoteDraftRepository();
  const form = useForm({
    resolver: zodResolver(planReviewFormSchema),
    defaultValues: planDraft.form,
    mode: 'onChange',
  });
  // 답을 기다리는 사이에도 저장한다. 화면이 그려진 때가 아니라 지금 남은 초안을 고친다
  const updateNote = (change: (note: VoiceNote) => VoiceNote) => {
    const latest = drafts.find(accountId, draftId);
    if (latest != null) {
      drafts.save(accountId, change(latest));
    }
  };
  const planApply = usePlanApply({
    plan: createDraftVoicePlan(
      { planId: voicePlanIdSchema.parse(draftId), source: 'voice-note' },
      planDraft,
    ),
    fallbackCategoryId,
    requestStore: {
      find: () => drafts.find(accountId, draftId)?.planApplyRequest ?? null,
      save: (request) =>
        updateNote((note) =>
          VoiceNotePolicy.withPlanApplyRequest(
            note,
            request == null
              ? null
              : {
                  ...request,
                  actions: [...request.actions],
                  sentAt: getNowInstant(),
                  status: 'sent',
                },
          ),
        ),
      markRefused: () => updateNote((note) => VoiceNotePolicy.withPlanApplyRefused(note)),
    },
    onSaved: ({ todos }) => {
      onAdd({
        todos,
        planDraft: { omittedTodoCount: planDraft.omittedTodoCount, form: form.getValues() },
      });
      updateNote((note) => VoiceNotePolicy.withAppliedAt(note, getNowInstant(), todos.length));
    },
  });

  useFormDraftAutosave(form.subscribe, {
    initialValues: { actions: [] },
    saveDraft: (values) => {
      const latest = drafts.find(accountId, draftId);
      if (latest?.planDraft != null) {
        drafts.save(
          accountId,
          VoiceNotePolicy.withPlanDraft(latest, {
            omittedTodoCount: latest.planDraft.omittedTodoCount,
            form: values,
          }),
        );
      }
    },
    clearDraft: noop,
  });

  const submitPlan = form.handleSubmit(({ actions }) => planApply.apply(actions));
  // 저장 중 표시는 다음 렌더에야 켜져 같은 프레임의 두 번째 탭이 같은 계획을 한 번 더 보낸다
  const handleApplyPress = useSingleTap(() => {
    submitPlan().catch(reportUnexpectedError);
  });

  return (
    <Controller
      control={form.control}
      name="actions"
      render={({ field: { value, onChange } }) => (
        <VStack flex={1} gap={12} className="pb-3">
          <ScrollFade surface="screen" className="flex-1">
            <ScrollView contentContainerClassName="pb-6" showsVerticalScrollIndicator={false}>
              <PlanReview
                categories={categories}
                value={value}
                onChange={onChange}
                fallbackCategoryId={fallbackCategoryId}
                omittedTodoCount={planDraft.omittedTodoCount}
              />
            </ScrollView>
          </ScrollFade>
          <FormState
            control={form.control}
            render={({ isValid }) => (
              <PlanReview.ApplyButton
                value={value}
                isDisabled={!isValid}
                isLoading={planApply.isPending || planApply.isApplied}
                onPress={handleApplyPress}
              />
            )}
          />
        </VStack>
      )}
    />
  );
}
VoiceNotePlanTodos.Form = VoiceNotePlanTodosForm;

/** 저장했는지 모른 채 서버의 기록도 사라졌다. 같은 키로 보내도 할 일이 또 생길 수 있어 사람이 고른다 */
function VoiceNotePlanTodosMayHaveApplied({
  note,
  accountId,
}: {
  note: VoiceNote;
  accountId: string;
}) {
  const { t } = useTranslation('voiceNote');
  const drafts = useVoiceNoteDraftRepository();
  const leave = useGoBack({ fallbackHref: '/feed' });

  return (
    <Result
      icon={<TodoIllustration size="block" />}
      placement="inline"
      title={t('result.mayHaveAppliedTitle')}
      description={t('result.mayHaveAppliedDescription')}
      button={
        <ButtonGroup
          className="w-full"
          secondary={
            <Button variant="tertiary" onPress={leave}>
              {t('result.close')}
            </Button>
          }
          primary={
            <Button
              onPress={() =>
                drafts.save(accountId, VoiceNotePolicy.withPlanApplyRequest(note, null))
              }
            >
              {t('result.addAgain')}
            </Button>
          }
        />
      }
      testID="voice-note-may-have-applied"
    />
  );
}
VoiceNotePlanTodos.MayHaveApplied = VoiceNotePlanTodosMayHaveApplied;

function VoiceNotePlanTodosLoading() {
  return <PlanReview.Loading />;
}
VoiceNotePlanTodos.Loading = VoiceNotePlanTodosLoading;

function VoiceNotePlanTodosApplied({
  added,
  note,
}: Pick<VoiceNotePlanTodosProps, 'added'> & { note: VoiceNote }) {
  const { t } = useTranslation(['voiceNote', 'voicePlan', 'common']);
  const todoCount = VoiceNotePolicy.findTodoCount(note);
  const leave = useSingleTap(() => dismissToTab('/feed'));
  const { undo, isUndoing } = useUndoAddedPlan();

  return (
    <Result
      icon={<TodoIllustration size="block" />}
      placement="inline"
      // 추가한 바로 뒤의 말풍선과 같은 문구다. 수를 남기기 전에 추가한 녹음은 수 없이 알린다
      title={match(todoCount)
        .with(null, () => t('result.applied'))
        // 메모만 저장했던 1.19.0까지의 녹음이다
        .with(0, () => t('result.noTodos'))
        .otherwise((count) => t('voicePlan:applied.todos', { count }))}
      button={
        <VStack align="center" gap={8}>
          <Result.Button onPress={leave}>{t('result.goToTodos')}</Result.Button>
          {added != null && added.todos.length > 0 && (
            <Result.Button variant="tertiary" isLoading={isUndoing} onPress={() => undo(added)}>
              {t('common:actions.undo')}
            </Result.Button>
          )}
        </VStack>
      }
      testID="voice-note-applied"
    />
  );
}
VoiceNotePlanTodos.Applied = VoiceNotePlanTodosApplied;

function VoiceNotePlanTodosError({ reset }: QueryErrorFallbackProps) {
  return <QueryErrorFallback placement="inline" reset={reset} />;
}
VoiceNotePlanTodos.Error = VoiceNotePlanTodosError;
