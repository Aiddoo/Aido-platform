import { TODO_COMMENT_LIMITS } from '@aido/api/vocabulary';
import { useDraftService, useIdGenerator, useLogger } from '@src/bootstrap/providers/di-context';
import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { useTodoId } from '@src/features/planning/todo/hooks/use-todo-params';
import { useDraftStorage } from '@src/shared/draft/use-draft-storage';
import { useFormDraftAutosave } from '@src/shared/draft/use-form-draft-autosave';
import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useDismissKeyboard } from '@src/shared/hooks/use-dismiss-keyboard';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { resolveValidationMessage } from '@src/shared/i18n/validation-message';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import {
  Box,
  Button,
  CheckIcon,
  CloseIcon,
  getFirstLineInset,
  getTextMetrics,
  HStack,
  ArrowUpIcon,
  Text,
  TextArea,
  TextButton,
  useAppToast,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import { CloseButton } from 'heroui-native';
import { useEffect, useRef, useState } from 'react';
import { Controller, useFieldArray, useFormState, useWatch } from 'react-hook-form';
import { ScrollView } from 'react-native';
import { KeyboardEvents } from 'react-native-keyboard-controller';
import { match } from 'ts-pattern';

import {
  type TodoCommentChainSubmission,
  toEditFormValues,
  toReplyFormValues,
  toTodoCommentChainSubmission,
  toTrimmedContents,
} from '../apis/todo-comment.mapper';
import { TODO_COMMENT_LOG_EVENT } from '../constants/todo-comment-log-events';
import { TODO_COMMENT_INPUT_NATIVE_ID } from '../constants/todo-comment.constants';
import {
  isBlankContent,
  type TodoCommentComposer,
  TodoCommentComposerPolicy,
} from '../domains/todo-comment-composer.model';
import {
  findTodoCommentErrorStatus,
  isTodoCommentRejectedError,
  isTodoCommentUnavailableError,
} from '../domains/todo-comment.error';
import { useIsTodoCommentSubmitting } from '../hooks/use-is-todo-comment-submitting';
import { useExpandThread } from '../hooks/use-todo-comment-expansion';
import { useTodoCommentForm } from '../hooks/use-todo-comment-form';
import {
  useCreateTodoCommentChainMutationOptions,
  useUpdateTodoCommentMutationOptions,
} from '../queries/todo-comment.mutations';
import {
  type TodoCommentFormValues,
  EMPTY_TODO_COMMENT_FORM_VALUES,
} from '../schemas/todo-comment-form.schema';
import {
  createTodoCommentDraftKey,
  getTodoCommentDraftSourceUpdatedAt,
} from '../utils/todo-comment-draft';
import { getCommentFormMaxHeight } from '../utils/todo-comment-form.geometry';
import { getFocusedCommentFieldIndexAfterRemoval } from '../utils/todo-comment-form.view-model';
import { TodoCommentAuthorAvatar } from './todo-comment-author-avatar';

const SEND_ICON_SIZE = 18;
const CLOSE_ICON_SIZE = 16;
/** 보내기 버튼과 같은 높이 */
const FIELD_ROW_HEIGHT_PT = 44;

/** 모드(새 댓글·답글·수정)와 입력값은 화면이 소유한 폼에 있고, 이 컴포넌트는 필요한 필드만 구독한다 */
export function TodoCommentForm() {
  const [todoId] = useTodoId();
  const { data: user } = useSuspenseQuery(useGetMeQueryOptions());
  const { height: viewportHeight } = useAppWindow();
  const { control, setFocus, getValues, reset } = useTodoCommentForm();
  const mode = useWatch({ control, name: 'mode' });
  const { fields, append, remove, replace } = useFieldArray({ control, name: 'items' });
  const [focusedFieldIndex, setFocusedFieldIndex] = useState(0);
  const pendingFocusFrameRef = useRef<number | null>(null);
  const targetId = TodoCommentComposerPolicy.findTarget(mode)?.id;

  const focusFieldAfterLayout = (index: number) => {
    if (pendingFocusFrameRef.current != null) {
      cancelAnimationFrame(pendingFocusFrameRef.current);
    }
    setFocusedFieldIndex(index);
    pendingFocusFrameRef.current = requestAnimationFrame(() => {
      pendingFocusFrameRef.current = null;
      setFocus(`items.${index}.content`);
    });
  };

  // 답글·수정을 고르면 화면 이동 없이 같은 입력창에 바로 쓴다
  useEffect(() => {
    if (targetId == null) {
      return;
    }
    const frame = requestAnimationFrame(() => setFocus('items.0.content'));

    return () => cancelAnimationFrame(frame);
  }, [mode.type, setFocus, targetId]);

  useEffect(() => {
    const subscription = KeyboardEvents.addListener('keyboardDidHide', () => {
      const { mode: currentMode, items } = getValues();
      if (currentMode.type !== 'new' && items.every((item) => isBlankContent(item.content))) {
        reset(EMPTY_TODO_COMMENT_FORM_VALUES);
      }
    });

    return () => subscription.remove();
  }, [getValues, reset]);

  useEffect(
    () => () => {
      if (pendingFocusFrameRef.current != null) {
        cancelAnimationFrame(pendingFocusFrameRef.current);
      }
    },
    [],
  );

  return (
    <>
      <TodoCommentDraftAutosave
        userId={user.id}
        mode={mode}
        restoreItems={replace}
        key={createTodoCommentDraftKey({ userId: user.id, todoId, mode }).id}
      />
      <VStack
        className="rounded-3xl bg-surface"
        style={{ maxHeight: getCommentFormMaxHeight(viewportHeight) }}
      >
        <ReplyTarget />
        <HStack gap={10} align="end" className="min-w-0 shrink py-1.5 ps-3 pe-1.5">
          <Box className="self-start pt-2">
            <TodoCommentAuthorAvatar author={user} size="sm" />
          </Box>
          {/* 글만 스크롤해 긴 글에서도 보내기 버튼이 보인다 */}
          <ScrollView
            className="min-w-0 flex-1 self-stretch"
            keyboardShouldPersistTaps="always"
            nestedScrollEnabled
            showsVerticalScrollIndicator={fields.length > 2}
          >
            {fields.map((field, index) => (
              <HStack key={field.id} gap={4} align="start" className="min-w-0">
                <Box flex={1} className="min-w-0">
                  <CommentField
                    index={index}
                    fieldCount={fields.length}
                    isFocused={focusedFieldIndex === index}
                    onFocus={() => setFocusedFieldIndex(index)}
                  />
                </Box>
                {index > 0 && (
                  <RemoveFieldButton
                    index={index}
                    onPress={() => {
                      remove(index);
                      focusFieldAfterLayout(
                        getFocusedCommentFieldIndexAfterRemoval(focusedFieldIndex, index),
                      );
                    }}
                  />
                )}
              </HStack>
            ))}
            {TodoCommentComposerPolicy.canChain(mode, fields.length) && (
              <AppendButton
                onPress={() => {
                  append({ content: '' });
                  focusFieldAfterLayout(fields.length);
                }}
              />
            )}
          </ScrollView>
          <SubmitButton />
        </HStack>
      </VStack>
    </>
  );
}

function useTodoCommentSubmit() {
  const [todoId] = useTodoId();
  const userId = useSuspenseMyAccountId();
  const logger = useLogger();
  const dismissKeyboard = useDismissKeyboard();
  const draftService = useDraftService();
  const idGenerator = useIdGenerator();
  const expandThread = useExpandThread();
  const { handleSubmit, reset } = useTodoCommentForm();
  const createCommentChain = useMutation(useCreateTodoCommentChainMutationOptions({ todoId }));
  const updateComment = useMutation(useUpdateTodoCommentMutationOptions({ todoId }));
  const submissionRef = useRef<TodoCommentChainSubmission | null>(null);

  const finish = (mode: TodoCommentComposer) => {
    draftService.remove(createTodoCommentDraftKey({ userId, todoId, mode }));
    reset(EMPTY_TODO_COMMENT_FORM_VALUES);
    dismissKeyboard();
  };

  /** 답할 댓글이 그사이 지워져 쓴 글을 새 댓글로 돌린다. 따로 쓰다 둔 새 댓글이 있으면 그 뒤에 잇는다 */
  const keepAsNewComment = ({ mode, items }: TodoCommentFormValues) => {
    const newCommentKey = createTodoCommentDraftKey({ userId, todoId, mode: { type: 'new' } });
    const newCommentDraft = draftService.restore(newCommentKey);
    const draftItems = newCommentDraft.status === 'restored' ? newCommentDraft.value.items : [];
    const keptItems = [
      ...draftItems.slice(0, TODO_COMMENT_LIMITS.CHAIN_MAX_SIZE - items.length),
      ...items,
    ];

    // 새 댓글로 바뀌면 입력칸이 새 댓글의 초안을 읽으므로 먼저 적어 둔다
    draftService.save(newCommentKey, { items: keptItems });
    draftService.remove(createTodoCommentDraftKey({ userId, todoId, mode }));
    reset({ mode: { type: 'new' }, items: keptItems });
  };

  return () =>
    handleSubmit(async ({ mode, items }) => {
      const contents = toTrimmedContents(items);
      if (contents == null) {
        return;
      }

      try {
        await match(mode)
          .with({ type: 'edit' }, async (editMode) => {
            if (!TodoCommentComposerPolicy.isUnchanged(editMode, contents[0])) {
              await updateComment.mutateAsync({
                target: editMode.target,
                input: { content: contents[0] },
              });
            }
          })
          .with({ type: 'new' }, { type: 'reply' }, async (writeMode) => {
            const submission = toTodoCommentChainSubmission({
              previousSubmission: submissionRef.current,
              todoId,
              parentId: TodoCommentComposerPolicy.findReplyParentId(writeMode),
              contents,
              createClientRequestId: () => idGenerator.create(),
            });
            submissionRef.current = submission;
            const chain = await createCommentChain.mutateAsync({
              input: submission.request,
              target: TodoCommentComposerPolicy.findTarget(writeMode),
            });
            submissionRef.current = null;
            const threadCommentId = chain.comments[0]?.threadCommentId;
            if (threadCommentId != null) {
              expandThread(threadCommentId);
            }
          })
          .exhaustive();
        finish(mode);
      } catch (error) {
        if (isTodoCommentRejectedError(error)) {
          submissionRef.current = null;
        }
        if (mode.type === 'reply' && isTodoCommentUnavailableError(error)) {
          keepAsNewComment({ mode, items });
        }
        logger.info(TODO_COMMENT_LOG_EVENT.SUBMIT_FAILED, {
          status: findTodoCommentErrorStatus(error),
        });
      }
    })();
}

function TodoCommentDraftAutosave({
  userId,
  mode,
  restoreItems,
}: {
  userId: string;
  mode: TodoCommentComposer;
  /** 입력칸 목록을 가진 `useFieldArray`의 `replace` */
  restoreItems: (items: TodoCommentFormValues['items']) => void;
}) {
  const [todoId] = useTodoId();
  const { t } = useTranslation('todoComment');
  const toast = useAppToast();
  const { subscribe } = useTodoCommentForm();
  const draftKey = createTodoCommentDraftKey({ userId, todoId, mode });
  const { restoredDraft, saveDraft, clearDraft } = useDraftStorage(draftKey, {
    sourceUpdatedAt: getTodoCommentDraftSourceUpdatedAt(mode),
    onOutdatedDiscard: () => toast.warning(t('toasts.draftOutdated')),
  });
  const [initialValues] = useState(() =>
    match(mode)
      .with({ type: 'new' }, () => EMPTY_TODO_COMMENT_FORM_VALUES)
      .with({ type: 'reply' }, ({ target }) => toReplyFormValues(target))
      .with({ type: 'edit' }, ({ target }) => toEditFormValues(target))
      .exhaustive(),
  );

  // RN의 RHF는 칸 구독을 이 effect보다 늦게 걸어 첫 마운트의 setValue를 놓친다. replace는 칸 목록을 직접 바꾼다
  useEffect(() => {
    if (restoredDraft != null) {
      restoreItems(restoredDraft.items);
    }
  }, [restoredDraft, restoreItems]);

  useFormDraftAutosave(subscribe, {
    initialValues,
    saveDraft: (values) => {
      // 다른 모드로 바뀐 직후의 값은 이 초안이 아니다
      if (createTodoCommentDraftKey({ userId, todoId, mode: values.mode }).id !== draftKey.id) {
        return;
      }
      saveDraft({ items: values.items });
    },
    clearDraft,
  });

  return null;
}

/** 누구에게 답하는지, 또는 고치는 중인지 한 줄. 닫으면 새 댓글로 돌아간다 */
function ReplyTarget() {
  const { t } = useTranslation('todoComment');
  const formatUserName = useFormatUserName();
  const fontScaledSize = useFontScaledSize();
  const dismissKeyboard = useDismissKeyboard();
  const { control, reset } = useTodoCommentForm();
  const mode = useWatch({ control, name: 'mode' });
  const isSubmitting = useIsTodoCommentSubmitting();

  if (mode.type === 'new') {
    return null;
  }

  const label = match(mode)
    .with({ type: 'reply' }, ({ target }) =>
      t('input.replyingTo', { name: formatUserName(target.author?.name, 'stranger') }),
    )
    .with({ type: 'edit' }, () => t('input.editing'))
    .exhaustive();

  return (
    <HStack
      align="center"
      gap={8}
      className="min-w-0 ps-4 pt-1"
      testID="todo-comment-composer-target"
    >
      <Text size="b4" weight="semibold" color="accent" numberOfLines={1} className="flex-1">
        {label}
      </Text>
      <CloseButton
        variant="ghost"
        className="size-11"
        isDisabled={isSubmitting}
        aria-label={t('actions.closeComposer')}
        onPress={() => {
          reset(EMPTY_TODO_COMMENT_FORM_VALUES);
          dismissKeyboard();
        }}
      >
        <CloseIcon
          width={fontScaledSize(CLOSE_ICON_SIZE)}
          height={fontScaledSize(CLOSE_ICON_SIZE)}
          colorClassName="text-muted"
        />
      </CloseButton>
    </HStack>
  );
}

function CommentField({
  index,
  fieldCount,
  isFocused,
  onFocus,
}: {
  index: number;
  fieldCount: number;
  isFocused: boolean;
  onFocus: () => void;
}) {
  const { t } = useTranslation('todoComment');
  const { control } = useTodoCommentForm();
  const mode = useWatch({ control, name: 'mode' });
  const isSubmitting = useIsTodoCommentSubmitting();
  const { fontScale } = useFontScale();
  const lineInset = getFirstLineInset(
    FIELD_ROW_HEIGHT_PT,
    getTextMetrics('b3', fontScale).lineHeight,
  );

  return (
    <Controller
      control={control}
      name={`items.${index}.content`}
      render={({ field: { value, onChange, onBlur, ref }, fieldState: { error } }) => (
        <TextArea
          ref={ref}
          nativeID={isFocused ? TODO_COMMENT_INPUT_NATIVE_ID : undefined}
          testID={`todo-comment-input-${index}`}
          value={value}
          onChange={onChange}
          onBlur={onBlur}
          onFocus={onFocus}
          isDisabled={isSubmitting}
          isInvalid={error != null}
          variant="row"
          shouldPreserveErrorSpace={false}
          errorMessage={resolveValidationMessage(error, {
            default: 'comment.required',
            byType: { too_big: 'comment.tooLong' },
          })}
          placeholder={match({ isChain: index > 0, type: mode.type })
            .with({ isChain: true }, () => t('form.chainPlaceholder'))
            .with({ type: 'edit' }, () => t('input.editPlaceholder'))
            .with({ type: 'reply' }, () => t('input.replyPlaceholder'))
            .otherwise(() => t('input.placeholder'))}
          accessibilityLabel={t('form.inputLabel', { index: index + 1, count: fieldCount })}
          // 여백을 글 칸에 줘야 여백을 눌러도 키보드가 뜬다
          style={{ paddingTop: lineInset, paddingBottom: lineInset }}
        />
      )}
    />
  );
}

function RemoveFieldButton({ index, onPress }: { index: number; onPress: () => void }) {
  const { t } = useTranslation('todoComment');
  const isSubmitting = useIsTodoCommentSubmitting();

  return (
    <TextButton
      size="sm"
      className="min-h-11 min-w-11 shrink-0"
      isDisabled={isSubmitting}
      onPress={onPress}
      accessibilityLabel={t('form.removeFromChain', { index: index + 1 })}
    >
      {t('form.remove')}
    </TextButton>
  );
}

/** 쓴 글이 있을 때만 이어 쓰기를 보여 작성 바가 평소에는 한 줄로 남는다 */
function AppendButton({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation('todoComment');
  const isSubmitting = useIsTodoCommentSubmitting();
  const { control } = useTodoCommentForm();
  const { isValid } = useFormState({ control, name: 'items' });
  const hasContent = useWatch({ control, name: 'items', compute: hasEveryContent });

  if (!hasContent) {
    return null;
  }

  return (
    <TextButton
      size="sm"
      className="min-h-11 max-w-full min-w-11 self-start"
      isDisabled={!isValid || isSubmitting}
      onPress={onPress}
      accessibilityLabel={t('form.addToChain')}
    >
      {t('form.addToChain')}
    </TextButton>
  );
}

function hasEveryContent(items: TodoCommentFormValues['items']) {
  return items.every((item) => !isBlankContent(item.content));
}

function SubmitButton() {
  const { t } = useTranslation(['todoComment', 'common']);
  const fontScaledSize = useFontScaledSize();
  const { control } = useTodoCommentForm();
  const mode = useWatch({ control, name: 'mode' });
  const hasContent = useWatch({
    control,
    name: 'items',
    compute: hasEveryContent,
  });
  const isSubmitting = useIsTodoCommentSubmitting();
  const submit = useTodoCommentSubmit();
  const { isValid } = useFormState({ control });
  const isDisabled = !hasContent || !isValid;
  const Icon = mode.type === 'edit' ? CheckIcon : ArrowUpIcon;

  return (
    <Button
      testID="todo-comment-submit"
      size="md"
      className="size-11 shrink-0 rounded-full px-0"
      isDisabled={isDisabled}
      isLoading={isSubmitting}
      onPress={() => {
        // 실패 안내는 mutation의 meta.errorFeedback이 맡고 쓰던 글은 그대로 둔다
        submit().catch(noop);
      }}
      accessibilityLabel={mode.type === 'edit' ? t('common:actions.save') : t('form.post')}
    >
      <Icon
        width={fontScaledSize(SEND_ICON_SIZE)}
        height={fontScaledSize(SEND_ICON_SIZE)}
        colorClassName={cn(isDisabled ? 'text-muted' : 'text-accent-foreground')}
      />
    </Button>
  );
}
