import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { useCopyToClipboardWithFeedback } from '@src/shared/hooks/use-copy-to-clipboard-with-feedback';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useTranslation } from '@src/shared/i18n';
import type { NamedAccessibilityAction } from '@src/shared/utils/accessibility-actions';
import { useRouter } from 'expo-router';
import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';

import { toEditFormValues } from '../apis/todo-comment.mapper';
import { TODO_COMMENT_LOG_EVENT } from '../constants/todo-comment-log-events';
import { type TodoComment, TodoCommentPolicy } from '../domains/todo-comment.model';
import { useConfirmTodoCommentDelete } from './use-confirm-todo-comment-delete';
import { useTodoCommentForm } from './use-todo-comment-form';
import { useTodoCommentReveal } from './use-todo-comment-reveal';

/** 이 댓글에 할 수 있는 일. 할 수 없는 일은 null이다 */
export interface TodoCommentActions {
  edit: NamedAccessibilityAction | null;
  copy: NamedAccessibilityAction | null;
  remove: NamedAccessibilityAction | null;
  report: NamedAccessibilityAction | null;
  block: NamedAccessibilityAction | null;
}

interface UseTodoCommentActionsOptions {
  /** 고치기 시작하면 작성 바 위로 올릴 줄 */
  rowRef: RefObject<ComponentRef<typeof View> | null>;
}

/** 메뉴 시트와 본문의 스크린리더 동작이 같은 이름으로 같은 일을 한다 */
export function useTodoCommentActions(
  comment: TodoComment,
  { rowRef }: UseTodoCommentActionsOptions,
): TodoCommentActions {
  const { t } = useTranslation(['todoComment', 'moderation', 'common']);
  const formatUserName = useFormatUserName();
  const router = useRouter();
  const push = useNavigationTap(router.push);
  const copy = useCopyToClipboardWithFeedback();
  const confirmDelete = useConfirmTodoCommentDelete();
  const { reset } = useTodoCommentForm();
  const { reveal } = useTodoCommentReveal();
  const { author } = comment;
  const authorName = formatUserName(author?.name, 'stranger');
  const copyableContent = TodoCommentPolicy.findCopyableContent(comment);

  return {
    edit: TodoCommentPolicy.canEditComment(comment)
      ? {
          name: 'edit',
          label: t('common:actions.edit'),
          onAction: () => {
            reset(toEditFormValues(comment));
            reveal(rowRef);
          },
        }
      : null,
    copy:
      copyableContent == null
        ? null
        : {
            name: 'copy',
            label: t('actions.copy'),
            onAction: () =>
              copy(copyableContent, {
                successMessage: t('toasts.copied'),
                failureMessage: t('toasts.copyFailed'),
                failureLogEvent: TODO_COMMENT_LOG_EVENT.COPY_FAILED,
              }),
          },
    remove: TodoCommentPolicy.canDeleteComment(comment)
      ? {
          name: 'delete',
          label: t('common:actions.delete'),
          onAction: () => confirmDelete(comment),
        }
      : null,
    report: TodoCommentPolicy.canReportComment(comment)
      ? {
          name: 'report',
          label: t('moderation:menu.report'),
          onAction: () =>
            push({
              pathname: '/todo/[todoId]/comments/[commentId]/report',
              params: { todoId: comment.todoId, commentId: comment.id },
            }),
        }
      : null,
    block:
      author != null && TodoCommentPolicy.canBlockCommentAuthor(comment)
        ? {
            name: 'block',
            label: t('moderation:block.action'),
            onAction: () =>
              push({
                pathname: '/users/[userId]/block',
                params: { userId: author.id, name: authorName },
              }),
          }
        : null,
  };
}
