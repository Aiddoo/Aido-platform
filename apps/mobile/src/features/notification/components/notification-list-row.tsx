import { UserAvatar } from '@src/features/identity/user/components/user-avatar';
import { formatRelativeTimeLabel } from '@src/shared/date/format/date-labels';
import { type Instant } from '@src/shared/date/instant';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useMinuteNow } from '@src/shared/hooks/use-minute-now';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  HStack,
  type StyledIcon,
  Text,
  TextSkeleton,
  VStack,
  WordWrapText,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { compact } from 'es-toolkit';
import { type Href, Link } from 'expo-router';
import { PressableFeedback, Skeleton } from 'heroui-native';
import type { ComponentProps, ReactElement, ReactNode } from 'react';

const LEFT_SIZE_CLASS = 'size-11';
const ICON_SIZE = 24;

interface NotificationListRowProps extends Omit<
  ComponentProps<typeof PressableFeedback>,
  'children' | 'accessibilityLabel'
> {
  /** `NotificationListRow.Avatar`나 `NotificationListRow.Icon` */
  left: ReactNode;
  /** 그림으로만 보이는 알림 종류. 화면 읽기가 제목보다 먼저 읽는다 */
  kindLabel?: string;
  title: string;
  body: string;
  createdAt: Instant;
  isUnread?: boolean;
}

interface NotificationListRowLinkProps {
  /** 없으면 행만 그린다 */
  href: Href | null;
  children: ReactElement;
}

/** 안 읽은 알림은 점과 굵은 제목으로 함께 알린다 */
export function NotificationListRow({
  left,
  kindLabel,
  title,
  body,
  createdAt,
  isUnread = false,
  ...props
}: NotificationListRowProps) {
  const { t } = useTranslation('notification');
  const dateFormatContext = useDateFormatContext();
  const now = useMinuteNow();
  const timeLabel = formatRelativeTimeLabel(createdAt, now, dateFormatContext);

  return (
    <PressableFeedback
      accessibilityRole="button"
      accessibilityLabel={compact([
        isUnread && t('list.unread'),
        kindLabel,
        title,
        body,
        timeLabel,
      ]).join(', ')}
      {...props}
    >
      <HStack gap={14} align="start" className="px-4 py-2.5">
        <Box className={LEFT_SIZE_CLASS}>
          {left}
          {isUnread && (
            <Box className="absolute -top-0.5 -right-0.5 size-3.5 rounded-full border-2 border-background bg-accent" />
          )}
        </Box>
        <VStack flex={1} gap={2}>
          <HStack align="baseline" gap={10}>
            <WordWrapText size="b2" weight={isUnread ? 'bold' : 'medium'} className="flex-1">
              {title}
            </WordWrapText>
            <Text size="b4" color="muted">
              {timeLabel}
            </Text>
          </HStack>
          <Text size="b4" color="muted" numberOfLines={2}>
            {body}
          </Text>
        </VStack>
      </HStack>
    </PressableFeedback>
  );
}

/** 알림을 만든 사람의 얼굴 */
function NotificationListRowAvatar(props: Omit<ComponentProps<typeof UserAvatar>, 'className'>) {
  return <UserAvatar {...props} className={LEFT_SIZE_CLASS} />;
}
NotificationListRow.Avatar = NotificationListRowAvatar;

/** 사람이 만들지 않은 알림의 그림 */
function NotificationListRowIcon({ Icon }: { Icon: StyledIcon }) {
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(ICON_SIZE);

  return (
    <Box className={cn(LEFT_SIZE_CLASS, 'items-center justify-center rounded-full bg-default')}>
      <Icon width={iconSize} height={iconSize} colorClassName="text-foreground" />
    </Box>
  );
}
NotificationListRow.Icon = NotificationListRowIcon;

/** 길게 누르면 목적지를 미리본다(iOS). 탭은 행의 onPress(연타 막기·읽음·추적)가, Link는 미리보기를 눌러 가는 이동만 맡는다 */
function NotificationListRowLink({ href, children }: NotificationListRowLinkProps) {
  if (href == null) {
    return children;
  }

  return (
    <Link href={href} asChild onPress={(event) => event.preventDefault()}>
      <Link.Trigger>{children}</Link.Trigger>
      <Link.Preview />
    </Link>
  );
}
NotificationListRow.Link = NotificationListRowLink;

/** 받은 뒤의 행과 같은 여백·글자 줄로 그려 목록이 채워질 때 행 높이가 바뀌지 않는다 */
function NotificationListRowLoading() {
  return (
    <HStack gap={14} align="start" className="px-4 py-2.5">
      <Skeleton className={cn(LEFT_SIZE_CLASS, 'rounded-full')} />
      <VStack flex={1} gap={2}>
        <TextSkeleton size="b2" className="w-3/5" />
        <TextSkeleton size="b4" className="w-4/5" />
      </VStack>
    </HStack>
  );
}
NotificationListRow.Loading = NotificationListRowLoading;
