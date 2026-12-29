import { UserList } from '@src/features/identity/user/components/user-list';
import { useFormatUserName } from '@src/features/identity/user/hooks/use-format-user-name';
import { useTodoId } from '@src/features/planning/todo/hooks/use-todo-params';
import { getUserFacingMessage } from '@src/shared/errors';
import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { selectPageItems } from '@src/shared/query/cursor-page';
import {
  BottomSheet,
  Box,
  Button,
  HeartFilledIcon,
  HStack,
  InfiniteList,
  ModalBottomSheet,
  QueryErrorBoundary,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  Result,
  Text,
  TextSkeleton,
  useSheetRoute,
  VStack,
  FriendIllustration,
} from '@src/shared/ui';
import { useInfiniteQuery, useMutation, useSuspenseInfiniteQuery } from '@tanstack/react-query';
import type { Href } from 'expo-router';
import { Skeleton } from 'heroui-native';
import { Suspense, type ComponentProps } from 'react';
import { match } from 'ts-pattern';

import {
  NudgeThanksPreviewPolicy,
  type NudgeThanksRecipient,
} from '../domains/nudge-thanks-preview.model';
import { isNudgeUnavailableError } from '../domains/todo-nudge.error';
import { useSendNudgeThanksMutationOptions } from '../queries/todo-nudge.mutations';
import { useGetNudgeThanksPreviewInfiniteQueryOptions } from '../queries/todo-nudge.queries';

/** `UserList.Item` 한 줄 */
const RECIPIENT_ROW_HEIGHT = 60;
const LIST_MAX_HEIGHT_RATIO = 0.3;
const SENT_ICON_SIZE = 28;

type NudgeThanksBottomSheetProps = Omit<
  ComponentProps<typeof ModalBottomSheet>,
  'children' | 'isOpen' | 'onOpenChange' | 'onCloseStart'
>;

export function NudgeThanksBottomSheet(props: NudgeThanksBottomSheetProps) {
  const { t } = useTranslation(['todo', 'common']);
  const [todoId] = useTodoId();
  const sheet = useSheetRoute('/feed');
  // 요청은 받는 사람 목록이 하고 여기서는 버튼을 그릴 결과만 읽는다
  const thanksPreviewQuery = useInfiniteQuery({
    ...useGetNudgeThanksPreviewInfiniteQueryOptions({ todoId }),
    enabled: false,
    throwOnError: false,
  });
  const sendThanks = useMutation(useSendNudgeThanksMutationOptions());
  // isPending은 다음 렌더에야 켜져 같은 프레임의 두 번째 탭이 고마움을 한 번 더 보낸다
  const sendThanksThrough = useSingleTap((throughNudgeId: number) =>
    sendThanks.mutate({ todoId, input: { throughNudgeId } }),
  );
  const preview = thanksPreviewQuery.data?.pages[0];
  const handleClose = () => sheet.close();

  const footer = match({
    isSent: sendThanks.isSuccess,
    isPreviewPending: thanksPreviewQuery.isPending,
    canSend: preview != null && NudgeThanksPreviewPolicy.hasThankableRecipients(preview),
  })
    .with({ isSent: true }, () => <Button onPress={handleClose}>{t('common:actions.done')}</Button>)
    .with({ isPreviewPending: true }, () => <Skeleton className="h-13.5 w-full rounded-field" />)
    .with({ canSend: true }, () => (
      <Button
        isLoading={sendThanks.isPending}
        onPress={() => {
          if (preview?.throughNudgeId != null) {
            sendThanksThrough(preview.throughNudgeId);
          }
        }}
      >
        {t('todo:interaction.thanksSendCount', { count: preview?.totalRecipients ?? 0 })}
      </Button>
    ))
    // 보낼 사람이 없거나 받지 못했으면 본문이 알린다
    .otherwise(() => undefined);

  return (
    <ModalBottomSheet
      {...props}
      isOpen={sheet.isOpen}
      onCloseStart={handleClose}
      onOpenChange={sheet.onOpenChange}
      footer={footer}
    >
      <VStack gap={4}>
        <BottomSheet.Title>{t('todo:interaction.thanksTitle')}</BottomSheet.Title>
        <QueryErrorBoundary
          resetKeys={[todoId]}
          fallback={(fallbackProps) => (
            <NudgeThanksBottomSheet.Error
              {...fallbackProps}
              onClose={handleClose}
              onInquiry={(href) => sheet.close({ type: 'dismiss-to', href })}
            />
          )}
        >
          <Suspense fallback={<NudgeThanksBottomSheet.Loading />}>
            <NudgeThanksBottomSheet.Recipients sentCount={sendThanks.data} />
          </Suspense>
        </QueryErrorBoundary>
      </VStack>
    </ModalBottomSheet>
  );
}

interface NudgeThanksBottomSheetRecipientsProps {
  /** 고마움을 보내고 서버가 알려 준 받은 사람 수. 보내기 전에는 없다 */
  sentCount: number | undefined;
}

function NudgeThanksBottomSheetRecipients({ sentCount }: NudgeThanksBottomSheetRecipientsProps) {
  const { t } = useTranslation('todo');
  const [todoId] = useTodoId();
  const { height } = useAppWindow();
  const thanksPreviewQuery = useSuspenseInfiniteQuery(
    useGetNudgeThanksPreviewInfiniteQueryOptions({ todoId }),
  );
  const preview = thanksPreviewQuery.data.pages[0];
  const recipients = selectPageItems(thanksPreviewQuery.data);

  if (sentCount != null) {
    return <NudgeThanksBottomSheet.Sent sentCount={sentCount} />;
  }

  if (preview == null || !NudgeThanksPreviewPolicy.hasThankableRecipients(preview)) {
    return <NudgeThanksBottomSheet.Empty />;
  }

  return (
    <VStack gap={16}>
      <BottomSheet.Description>
        {t('interaction.thanksDescription', { count: preview.totalRecipients })}
      </BottomSheet.Description>
      <Box
        style={{
          height: Math.min(
            recipients.length * RECIPIENT_ROW_HEIGHT,
            Math.max(RECIPIENT_ROW_HEIGHT, height * LIST_MAX_HEIGHT_RATIO),
          ),
        }}
      >
        <InfiniteList
          data={recipients}
          keyExtractor={(recipient) => recipient.id}
          renderItem={({ item }) => <NudgeThanksBottomSheet.Recipient recipient={item} />}
          hasNextPage={thanksPreviewQuery.hasNextPage}
          isFetchingNextPage={thanksPreviewQuery.isFetchingNextPage}
          isFetchNextPageError={thanksPreviewQuery.isFetchNextPageError}
          fetchNextPage={thanksPreviewQuery.fetchNextPage}
        />
      </Box>
      <Text size="e1" color="muted" align="center">
        {t('interaction.thanksSelectionHint')}
      </Text>
    </VStack>
  );
}
NudgeThanksBottomSheet.Recipients = NudgeThanksBottomSheetRecipients;

function NudgeThanksBottomSheetRecipient({ recipient }: { recipient: NudgeThanksRecipient }) {
  const formatUserName = useFormatUserName();

  return (
    <UserList.Item
      displayName={formatUserName(recipient.name, 'friend')}
      userTag={recipient.name == null ? recipient.userTag : undefined}
      profileImage={recipient.profileImage}
      className="px-0"
    />
  );
}
NudgeThanksBottomSheet.Recipient = NudgeThanksBottomSheetRecipient;

function NudgeThanksBottomSheetSent({ sentCount }: { sentCount: number }) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(SENT_ICON_SIZE);

  return (
    <HStack align="center" justify="center" gap={12} className="py-4">
      <HeartFilledIcon width={iconSize} height={iconSize} colorClassName="text-accent" />
      <Text size="b3" weight="semibold" className="shrink">
        {t(sentCount > 0 ? 'interaction.thanksSent' : 'interaction.alreadyThanked')}
      </Text>
    </HStack>
  );
}
NudgeThanksBottomSheet.Sent = NudgeThanksBottomSheetSent;

function NudgeThanksBottomSheetEmpty() {
  const { t } = useTranslation('todo');
  return (
    <Result
      icon={<FriendIllustration size="block" />}
      placement="inline"
      title={t('interaction.thanksEmpty')}
      description={t('interaction.thanksEmptyDescription')}
    />
  );
}
NudgeThanksBottomSheet.Empty = NudgeThanksBottomSheetEmpty;

function NudgeThanksBottomSheetError({
  error,
  reset,
  onClose,
  onInquiry,
}: QueryErrorFallbackProps & { onClose: () => void; onInquiry: (href: Href) => void }) {
  const { t } = useTranslation(['todo', 'common']);

  if (isNudgeUnavailableError(error)) {
    return (
      <Result
        icon={<FriendIllustration size="block" />}
        placement="inline"
        title={getUserFacingMessage(error) ?? t('todo:interaction.thanksLoadError')}
        button={<Result.Button onPress={onClose}>{t('common:actions.close')}</Result.Button>}
      />
    );
  }

  return (
    <QueryErrorFallback
      placement="inline"
      title={t('todo:interaction.thanksLoadError')}
      reset={reset}
      onInquiry={onInquiry}
    />
  );
}
NudgeThanksBottomSheet.Error = NudgeThanksBottomSheetError;

function NudgeThanksBottomSheetLoading() {
  return (
    <VStack gap={16}>
      <TextSkeleton size="b3" className="w-3/4 self-center" />
      <UserList.Item.Loading className="px-0" />
      <TextSkeleton size="e1" className="w-3/4 self-center" />
    </VStack>
  );
}
NudgeThanksBottomSheet.Loading = NudgeThanksBottomSheetLoading;
