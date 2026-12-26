import {
  ListRow,
  type ListRowProps,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  ScreenCenter,
} from '@src/shared/ui';
import { range } from 'es-toolkit';
import { Skeleton } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';
import { ScrollView, type ScrollViewProps } from 'react-native';

import { formatUserHashtag } from '../utils/user-tag.view-model';
import { UserAvatar } from './user-avatar';

export const USER_LIST_CONTENT_STYLE = { flexGrow: 1 };

export function UserList({ children, ...props }: ScrollViewProps) {
  return (
    <ScrollView className="flex-1" contentContainerStyle={USER_LIST_CONTENT_STYLE} {...props}>
      {children}
    </ScrollView>
  );
}

interface UserListItemProps extends Omit<ListRowProps, 'left' | 'contents'> {
  displayName: string;
  subtitle?: string;
  /** 이름 아래 줄을 사용자 태그로 채운다. 해시태그 모양은 이 행이 맞춘다 */
  userTag?: string;
  profileImage: string | null;
}

function UserListItem({
  displayName,
  subtitle: subtitleText,
  userTag,
  profileImage,
  ...props
}: UserListItemProps) {
  const subtitle = userTag == null ? subtitleText : formatUserHashtag(userTag);

  return (
    <ListRow
      left={<UserAvatar alt={displayName} className="size-10" profileImage={profileImage} />}
      contents={
        subtitle == null ? (
          <ListRow.Texts type="1RowTypeA" top={displayName} topProps={{ numberOfLines: 1 }} />
        ) : (
          <ListRow.Texts
            type="2RowTypeA"
            top={displayName}
            topProps={{ numberOfLines: 1 }}
            bottom={subtitle}
            bottomProps={{ numberOfLines: 1 }}
          />
        )
      }
      {...props}
    />
  );
}
UserList.Item = UserListItem;

interface UserListLoadingProps {
  rows?: number;
  hasSubtitle?: boolean;
  right?: ReactNode;
  ListHeaderComponent?: ReactNode;
  /** 헤더 inset·키보드 inset처럼 화면이 스크롤 부모에 요구하는 값 */
  scrollProps?: ScrollViewProps;
}

function UserListLoading({
  rows = 3,
  hasSubtitle = false,
  right,
  ListHeaderComponent,
  scrollProps,
}: UserListLoadingProps) {
  return (
    <UserList {...scrollProps}>
      {ListHeaderComponent}
      {range(rows).map((index) => (
        <ListRow
          key={index}
          left={<Skeleton className="size-10 rounded-full" />}
          contents={<ListRow.Texts.Loading type={hasSubtitle ? '2RowTypeA' : '1RowTypeA'} />}
          right={right}
        />
      ))}
    </UserList>
  );
}
UserList.Loading = UserListLoading;

function UserListError({ reset }: QueryErrorFallbackProps) {
  return (
    <ScreenCenter>
      <QueryErrorFallback reset={reset} />
    </ScreenCenter>
  );
}
UserList.Error = UserListError;

function UserListEmpty(props: ComponentProps<typeof Result>) {
  return (
    <ScreenCenter>
      <Result {...props} />
    </ScreenCenter>
  );
}
UserList.Empty = UserListEmpty;
