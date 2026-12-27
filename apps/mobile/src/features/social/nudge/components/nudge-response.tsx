import type { NudgeReplyKind } from '@aido/api/vocabulary';
import { useGetMeQueryOptions } from '@src/features/identity/user/queries/user.queries';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  CheckIcon,
  QueryErrorBoundary,
  Result,
  SettingsListGroup,
  Text,
  VStack,
  FriendIllustration,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useMutation, useSuspenseQueries } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { ComponentProps } from 'react';
import { Suspense } from 'react';
import { match, P } from 'ts-pattern';

import { NudgeInteractionPolicy } from '../domains/nudge-interaction.model';
import { useNudgeId } from '../hooks/use-nudge-params';
import { useReplyToNudgeMutationOptions } from '../queries/todo-nudge.mutations';
import { useGetNudgeInteractionQueryOptions } from '../queries/todo-nudge.queries';
import { ThanksSummaryRow } from './thanks-summary-row';

const NUDGE_REPLY_LABEL_KEYS = {
  STARTING: 'interaction.starting',
  THANKFUL: 'interaction.thankful',
  LATER: 'interaction.later',
} as const satisfies Record<NudgeReplyKind, string>;

const CHECK_ICON_SIZE = 20;

export function NudgeResponse() {
  const [nudgeId] = useNudgeId();
  const { t } = useTranslation('todo');
  const [{ data: nudge }, { data: me }] = useSuspenseQueries({
    queries: [useGetNudgeInteractionQueryOptions({ nudgeId }), useGetMeQueryOptions()],
  });
  const router = useRouter();
  const openThanksSheet = useNavigationTap(() =>
    router.push({ pathname: '/todo/[todoId]/thanks', params: { todoId: nudge.todoId } }),
  );

  return match(NudgeInteractionPolicy.getResponseStage(nudge, me.id))
    .with('unavailable', () => (
      <Result
        icon={<FriendIllustration size="block" />}
        placement="inline"
        title={t('interaction.unavailable')}
        description={t('interaction.unavailableDescription')}
      />
    ))
    .with('sentUnavailable', () => (
      <Text size="b3" weight="semibold" color="muted" align="center">
        {t('interaction.unavailableDescription')}
      </Text>
    ))
    .with('reply', () => <ReplyActions selectedKind={nudge.replyKind} />)
    .with('thanksPrompt', () => (
      <VStack gap={12}>
        <Text size="b3" weight="semibold" color="muted" align="center">
          {t('interaction.completedThanksHint')}
        </Text>
        <QueryErrorBoundary resetKeys={[nudge.todoId]} fallback={ThanksSummaryRow.Error}>
          {/* 쓸 수 있는지·보낼 대상이 있는지 조회한 뒤에야 보일지 알아, 자리를 잡으면 나타났다 사라져 아래가 움직인다 */}
          <Suspense fallback={null}>
            <ThanksSummaryRow todoId={nudge.todoId} onOpenThanks={openThanksSheet} />
          </Suspense>
        </QueryErrorBoundary>
      </VStack>
    ))
    .with('thanked', () => (
      <Text size="b3" weight="semibold" color="muted" align="center">
        {t('interaction.thanked')}
      </Text>
    ))
    .with('status', () => (
      <Text size="b3" weight="semibold" color="muted" align="center">
        {match({
          status: NudgeInteractionPolicy.getNudgeInteractionStatus(nudge),
          replyKind: nudge.replyKind,
        })
          .with({ status: 'REPLIED', replyKind: P.nonNullable }, ({ replyKind }) =>
            t('interaction.replyStatus', { reply: t(NUDGE_REPLY_LABEL_KEYS[replyKind]) }),
          )
          .with({ status: 'COMPLETED' }, () => t('interaction.completed'))
          .otherwise(() => t('interaction.waiting'))}
      </Text>
    ))
    .exhaustive();
}

/** 한 번 누르면 바로 간다. 고른 뒤에도 다른 답장으로 바꿀 수 있다 */
function ReplyActions({ selectedKind }: { selectedKind: NudgeReplyKind | null }) {
  const [nudgeId] = useNudgeId();
  const { t } = useTranslation('todo');
  const reply = useMutation(useReplyToNudgeMutationOptions());

  // isPending은 다음 렌더에야 켜져 같은 프레임의 두 번째 탭이 답장을 한 번 더 보낸다
  const sendReply = useSingleTap((replyKind: NudgeReplyKind) =>
    reply.mutate({ nudgeId, input: { replyKind } }),
  );

  return (
    <VStack gap={8}>
      <SettingsListGroup label={t('interaction.replyTitle')}>
        <ReplyItem
          value="STARTING"
          isSelected={selectedKind === 'STARTING'}
          isDisabled={reply.isPending}
          onPress={() => sendReply('STARTING')}
        />
        <ReplyItem
          value="THANKFUL"
          isSelected={selectedKind === 'THANKFUL'}
          isDisabled={reply.isPending}
          onPress={() => sendReply('THANKFUL')}
        />
        <ReplyItem
          value="LATER"
          isSelected={selectedKind === 'LATER'}
          isDisabled={reply.isPending}
          onPress={() => sendReply('LATER')}
        />
      </SettingsListGroup>
      {reply.isSuccess ? (
        <Text size="b4" color="accent" className="px-4" accessibilityLiveRegion="polite">
          {t('interaction.replySent')}
        </Text>
      ) : (
        <Text size="b4" color="muted" className="px-4">
          {t(selectedKind == null ? 'interaction.replyHint' : 'interaction.replyChangedHint')}
        </Text>
      )}
    </VStack>
  );
}

interface ReplyItemProps extends Omit<
  ComponentProps<typeof SettingsListGroup.Item>,
  'label' | 'hasArrow' | 'right'
> {
  value: NudgeReplyKind;
}

function ReplyItem({ value, isSelected, ...props }: ReplyItemProps) {
  const { t } = useTranslation('todo');
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(CHECK_ICON_SIZE);

  return (
    <SettingsListGroup.Item
      {...props}
      label={t(NUDGE_REPLY_LABEL_KEYS[value])}
      isSelected={isSelected}
      right={
        <CheckIcon
          width={iconSize}
          height={iconSize}
          colorClassName={cn('text-transparent', isSelected && 'text-accent')}
        />
      }
    />
  );
}
