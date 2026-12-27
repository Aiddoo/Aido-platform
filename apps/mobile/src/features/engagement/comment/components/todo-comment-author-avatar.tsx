import { UserAvatar } from '@src/features/identity/user/components/user-avatar';
import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { cn } from '@src/shared/utils/cn';
import type { ComponentProps } from 'react';

import type { TodoCommentAuthor } from '../domains/todo-comment.model';

/** 실이 맞추는 `TODO_COMMENT_AVATAR_PT`와 같은 크기다. md는 댓글, sm은 답글이다 */
const AVATAR_CLASS_NAME = { sm: 'size-7', md: 'size-9' } as const;

interface TodoCommentAuthorAvatarProps extends Omit<
  ComponentProps<typeof UserAvatar>,
  'alt' | 'profileImage' | 'size'
> {
  author: Pick<TodoCommentAuthor, 'name' | 'profileImage'> | null;
  size: keyof typeof AVATAR_CLASS_NAME;
}

export function TodoCommentAuthorAvatar({
  author,
  size,
  className,
  ...avatarProps
}: TodoCommentAuthorAvatarProps) {
  const formatUserName = useFormatUserName();

  return (
    <UserAvatar
      {...avatarProps}
      alt={formatUserName(author?.name, 'stranger')}
      className={cn(AVATAR_CLASS_NAME[size], className)}
      profileImage={author?.profileImage ?? null}
    />
  );
}
