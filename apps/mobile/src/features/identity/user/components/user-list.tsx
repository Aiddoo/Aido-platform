import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useFontScaleRatio } from '@src/shared/hooks/use-font-scale-ratio';
import { ListRow, type ListRowProps, VStack } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { compact, range } from 'es-toolkit';
import { Skeleton, useThemeColor } from 'heroui-native';
import type { ReactNode } from 'react';
import { ScrollView, type ScrollViewProps } from 'react-native';

import { formatUserHashtag } from '../utils/user-tag.view-model';
import { UserAvatar } from './user-avatar';

const CARD_RADIUS = 20;
const CARD_PADDING_Y = 8;
/** 끝까지 내렸을 때 카드 아래에 남는 바탕 */
const CARD_MARGIN_BOTTOM = 16;

/** 목록 스크롤의 내용 모양. 줄이 있으면 카드이고, 비었으면 안내가 바탕 없이 화면을 채운다 */
export function useUserListContentStyle({ isEmpty = false }: { isEmpty?: boolean } = {}) {
  const surface = useThemeColor('surface');

  return isEmpty
    ? { flexGrow: 1 }
    : {
        backgroundColor: surface,
        borderRadius: CARD_RADIUS,
        paddingVertical: CARD_PADDING_Y,
        marginBottom: CARD_MARGIN_BOTTOM,
      };
}

export function UserList({ children, ...props }: ScrollViewProps) {
  const contentStyle = useUserListContentStyle();

  return (
    <ScrollView className="flex-1" contentContainerStyle={contentStyle} {...props}>
      {children}
    </ScrollView>
  );
}

interface UserListItemProps extends Omit<ListRowProps, 'left' | 'contents'> {
  displayName: string;
  /** 이름 아래 줄. 사용자 태그도 있으면 태그 뒤에 이어 쓴다 */
  subtitle?: string | undefined;
  /** 이름 아래 줄에 쓸 사용자 태그. 해시태그 모양은 이 행이 맞춘다 */
  userTag?: string | undefined;
  profileImage: string | null;
  /** 줄 끝의 버튼. 좁거나 글자가 크면 이름이 잘리지 않게 이름 아래로 내려간다. 늘 줄 끝에 둘 작은 표시는 `right`다 */
  actions?: ReactNode;
}

function UserListItem({
  displayName,
  subtitle: subtitleText,
  userTag,
  profileImage,
  actions,
  right,
  className,
  ...props
}: UserListItemProps) {
  const isStacked = useShouldStackActions();
  const hashtag = userTag == null ? null : formatUserHashtag(userTag);
  const subtitle = compact([hashtag, subtitleText]).join(' · ');

  return (
    <ListRow
      left={<UserAvatar alt={displayName} className="size-11" profileImage={profileImage} />}
      contents={
        <VStack gap={6}>
          {subtitle === '' ? (
            <ListRow.Texts
              type="1RowTypeA"
              top={displayName}
              topProps={{ weight: 'semibold', numberOfLines: 1 }}
            />
          ) : (
            <ListRow.Texts
              type="2RowTypeA"
              top={displayName}
              topProps={{ weight: 'semibold', numberOfLines: 1 }}
              bottom={subtitle}
              bottomProps={{ size: 'b4', numberOfLines: isStacked ? undefined : 1 }}
            />
          )}
          {isStacked && actions}
        </VStack>
      }
      right={right ?? (isStacked ? undefined : actions)}
      className={cn(USER_ROW_CLASS_NAME, className)}
      {...props}
    />
  );
}
UserList.Item = UserListItem;

/** 버튼을 이름 옆에 둘 수 있는 가장 좁은 화면과 가장 큰 글자 */
const SIDE_BY_SIDE = { minimumWidth: 350, maximumFontScaleRatio: 1.1 } as const;

function useShouldStackActions(): boolean {
  const { width } = useAppWindow();
  const fontScaleRatio = useFontScaleRatio();

  return width < SIDE_BY_SIDE.minimumWidth || SIDE_BY_SIDE.maximumFontScaleRatio < fontScaleRatio;
}

/** 얼굴 44와 위아래 8로 60이다. 받는 동안의 줄도 같은 높이다 */
const USER_ROW_CLASS_NAME = 'min-h-15 pr-4 pl-4.5';

interface UserListItemLoadingProps extends Pick<
  UserListItemProps,
  'actions' | 'right' | 'className'
> {
  hasSubtitle?: boolean;
}

function UserListItemLoading({
  hasSubtitle = false,
  actions,
  right,
  className,
}: UserListItemLoadingProps) {
  const isStacked = useShouldStackActions();

  return (
    <ListRow
      left={<Skeleton className="size-11 rounded-full" />}
      contents={
        <VStack gap={6}>
          <ListRow.Texts.Loading
            type={hasSubtitle ? '2RowTypeA' : '1RowTypeA'}
            bottomProps={{ size: 'b4' }}
          />
          {isStacked && actions}
        </VStack>
      }
      right={right ?? (isStacked ? undefined : actions)}
      className={cn(USER_ROW_CLASS_NAME, className)}
    />
  );
}
UserListItem.Loading = UserListItemLoading;

interface UserListLoadingProps extends Omit<UserListItemLoadingProps, 'className'> {
  rows?: number;
  ListHeaderComponent?: ReactNode;
  /** 헤더 inset·키보드 inset처럼 화면이 스크롤 부모에 요구하는 값 */
  scrollProps?: ScrollViewProps;
}

function UserListLoading({
  rows = 3,
  ListHeaderComponent,
  scrollProps,
  ...props
}: UserListLoadingProps) {
  return (
    <UserList {...scrollProps}>
      {ListHeaderComponent}
      {range(rows).map((index) => (
        <UserListItemLoading key={index} {...props} />
      ))}
    </UserList>
  );
}
UserList.Loading = UserListLoading;
