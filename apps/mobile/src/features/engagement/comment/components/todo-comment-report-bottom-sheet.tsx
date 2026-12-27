import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { ReportReasonBottomSheet } from '@src/features/social/moderation/components/report-reason-bottom-sheet';
import { createCommentReportTarget } from '@src/features/social/moderation/domains/user-report.model';
import { commentReportParamsSchema } from '@src/features/social/moderation/schemas/moderation-params.schema';
import { useRouteParams } from '@src/shared/hooks/use-route-params';
import { useQueryClient } from '@tanstack/react-query';
import { Redirect } from 'expo-router';

import { findCachedTodoComment } from '../queries/todo-comment-cache';

/** 캐시에 없으면(오래된 링크) 신고할 작성자를 알 수 없어 피드로 돌아간다 */
export function TodoCommentReportBottomSheet() {
  const formatUserName = useFormatUserName();
  const queryClient = useQueryClient();
  const [{ todoId, commentId }] = useRouteParams(commentReportParamsSchema);
  const comment = findCachedTodoComment(queryClient, { todoId, commentId });

  if (comment?.author == null) {
    return <Redirect href="/feed" />;
  }

  const { author } = comment;
  return (
    <ReportReasonBottomSheet
      target={createCommentReportTarget({ commentId, authorId: author.id })}
      targetDisplayName={formatUserName(author.name, 'stranger')}
      targetContent={comment.content ?? undefined}
    />
  );
}
