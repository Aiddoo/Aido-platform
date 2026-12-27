import { useLogger, useSessionEpoch } from '@src/bootstrap/providers/di-context';
import { subscribeTodoCompletionChanged } from '@src/core/events/todo-completion-changed';
import {
  ensureConsent,
  getCachedConsent,
} from '@src/features/identity/consent/queries/consent-cache';
import { useUpdateMarketingPushConsentMutationOptions } from '@src/features/identity/consent/queries/consent.mutations';
import { useGetConsentQueryOptions } from '@src/features/identity/consent/queries/consent.queries';
import { ensurePreference } from '@src/features/identity/preference/queries/preference-cache';
import { useGetPreferenceQueryOptions } from '@src/features/identity/preference/queries/preference.queries';
import { getCachedMe } from '@src/features/identity/user/queries/user-cache';
import { useTrack } from '@src/shared/analytics';
import { getNowInstant, readLocalDateState } from '@src/shared/date/clock';
import { toDateKey } from '@src/shared/date/zoned';
import { getErrorMessage } from '@src/shared/errors';
import { useTranslation } from '@src/shared/i18n';
import { readWithoutBlocking } from '@src/shared/query/read-without-blocking';
import { readStoredValue, writeStoredValue } from '@src/shared/storage/define-stored-value';
import { useStoredValueStorage } from '@src/shared/storage/use-stored-value';
import {
  BottomSheet,
  Button,
  ButtonGroup,
  ModalBottomSheet,
  Text,
  useOverlay,
  VStack,
} from '@src/shared/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import { type ComponentProps, useEffect, useEffectEvent, useRef } from 'react';
import { match } from 'ts-pattern';

import { NOTIFICATION_LOG_EVENT } from '../constants/notification-log-events';
import { MarketingPushPromptPolicy } from '../domains/marketing-push-prompt.model';
import { PushPermissionPolicy } from '../domains/push-permission.model';
import { ensurePushPermission } from '../queries/push-permission-cache';
import { useGetPushPermissionQueryOptions } from '../queries/push-permission.queries';
import { marketingPushPromptStoredValue } from '../schemas/marketing-push-prompt-storage.schema';

/** null은 답 없이 사라졌을 때(로그아웃 등)라 거절로 남기지 않는다 */
type MarketingPushOfferChoice = 'agree' | 'dismiss' | null;

/** 완료 체크가 끝나는 모습을 보고 난 뒤에 시트를 올린다 */
const OFFER_DELAY_MS = 700;

/** 가입한 다음 날부터 할 일을 끝낸 순간에 혜택·소식 알림을 한 번 제안한다. 로그인한 화면 묶음에 한 번만 둔다 */
export function useOfferMarketingPushAfterCompletion() {
  const sessionEpoch = useSessionEpoch();
  const findOfferAccountId = useFindMarketingPushOfferAccountId();
  const openOffer = useOpenMarketingPushOffer();
  const hasOfferedRef = useRef(false);

  useAfterTodoCompleted(async (signal) => {
    if (hasOfferedRef.current) {
      return;
    }
    const epoch = sessionEpoch.current();
    // 읽는 사이 로그아웃했거나 화면 묶음이 내려갔으면 로그인 화면에 시트를 띄우거나 기록을 남기지 않는다
    const isCurrent = () => !signal.aborted && sessionEpoch.current() === epoch;
    const accountId = await findOfferAccountId();
    if (accountId == null || hasOfferedRef.current || !isCurrent()) {
      return;
    }
    hasOfferedRef.current = true;
    await openOffer(accountId, { isCurrent });
  });
}

/** 할 일을 끝내면 체크가 끝나는 모습을 본 뒤에 부른다. 훅이 내려가면 signal이 끊긴다 */
function useAfterTodoCompleted(onCompleted: (signal: AbortSignal) => Promise<void>) {
  const logger = useLogger();
  const handleCompleted = useEffectEvent(onCompleted);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribeTodoCompletionChanged(({ isCompleted }) => {
      if (!isCompleted || timer != null) {
        return;
      }
      timer = setTimeout(() => {
        timer = null;
        handleCompleted(controller.signal).catch((error: unknown) =>
          logger.warn(NOTIFICATION_LOG_EVENT.MARKETING_PUSH_OFFER_SKIPPED, {
            error: getErrorMessage(error),
          }),
        );
      }, OFFER_DELAY_MS);
    });
    return () => {
      controller.abort();
      unsubscribe();
      if (timer != null) {
        clearTimeout(timer);
      }
    };
  }, [logger]);
}

/** 제안할 계정. 기기 알림이나 앱 푸시가 꺼져 있으면 동의를 받아도 알림이 닿지 않아 제안하지 않는다 */
function useFindMarketingPushOfferAccountId() {
  const queryClient = useQueryClient();
  const storage = useStoredValueStorage(marketingPushPromptStoredValue);
  const logger = useLogger();
  const consentQueryOptions = useGetConsentQueryOptions();
  const preferenceQueryOptions = useGetPreferenceQueryOptions();
  const permissionQueryOptions = useGetPushPermissionQueryOptions();

  return async (): Promise<string | null> => {
    const me = getCachedMe(queryClient);
    if (me == null) {
      return null;
    }
    const logSkipped = (error: unknown) =>
      logger.warn(NOTIFICATION_LOG_EVENT.MARKETING_PUSH_OFFER_SKIPPED, {
        error: getErrorMessage(error),
      });
    // 설정 화면을 열지 않았어도 제안할 수 있게 캐시가 없으면 받아 온다
    const [preference, consent, permission] = await Promise.all([
      ensurePreference(queryClient, preferenceQueryOptions).catch((error: unknown) => {
        logSkipped(error);
        return null;
      }),
      readWithoutBlocking(
        getCachedConsent(queryClient),
        () => ensureConsent(queryClient, consentQueryOptions),
        logSkipped,
      ),
      ensurePushPermission(queryClient, permissionQueryOptions),
    ]);
    const now = getNowInstant();
    const { currentLocalDateKey: today, currentTimezone } = readLocalDateState({ now });
    if (
      preference == null ||
      consent == null ||
      !PushPermissionPolicy.canReceivePush(permission, preference) ||
      !MarketingPushPromptPolicy.shouldPrompt(
        readStoredValue(storage, marketingPushPromptStoredValue, me.id),
        {
          consent,
          signedUpDate: toDateKey(me.createdAt, currentTimezone),
          today,
          now,
        },
      )
    ) {
      return null;
    }
    return me.id;
  };
}

/** 시트를 띄우고 고른 답을 남긴다. 동의 뒤 닫히는 애니메이션도 닫힘을 알리므로 처음 고른 답 하나만 남긴다 */
function useOpenMarketingPushOffer() {
  const overlay = useOverlay();
  const storage = useStoredValueStorage(marketingPushPromptStoredValue);
  const { trackEvent } = useTrack();

  return async (accountId: string, { isCurrent }: { isCurrent: () => boolean }) => {
    trackEvent('marketing_push_prompt_shown', { source: 'completion_sheet' });
    // 동의 기록 중에는 끌어 내림·뒤로 가기를 막아야 한다. useOpenSheet는 열 때의 옵션이 굳어 overlay로 띄운다
    const choice = await overlay.openAsync<MarketingPushOfferChoice>(
      ({ isOpen, close, unmount }) => (
        <MarketingPushOptInBottomSheet
          isOpen={isOpen}
          onOpenChange={unmount}
          onAgree={() => close('agree')}
          onDecline={() => close('dismiss')}
        />
      ),
      { dismissedValue: null },
    );
    match(choice)
      .with('dismiss', () => {
        // 시트가 떠 있는 사이 세션이 끝났으면 끝난 계정에 거절 시각을 남기지 않는다
        if (!isCurrent()) {
          return;
        }
        writeStoredValue(
          storage,
          marketingPushPromptStoredValue,
          { dismissedAt: getNowInstant() },
          accountId,
        );
        trackEvent('marketing_push_prompt_dismissed', { source: 'completion_sheet' });
      })
      // 동의는 서버가 기록한 뒤 동의 mutation이 센다
      .with('agree', null, noop)
      .exhaustive();
  };
}

interface MarketingPushOptInBottomSheetProps extends Pick<
  ComponentProps<typeof ModalBottomSheet>,
  'isOpen' | 'onOpenChange'
> {
  /** 서버가 동의를 기록한 뒤 불린다 */
  onAgree: () => void;
  /** "나중에"를 누르거나 답하지 않고 시트를 닫기 시작할 때 불린다 */
  onDecline: () => void;
}

// 정보통신망법 opt-in이라 서버 동의 기록이 성공한 뒤에만 닫는다. 실패하면 토스트로 알리고 시트를 둔다
function MarketingPushOptInBottomSheet({
  onAgree,
  onDecline,
  ...sheetProps
}: MarketingPushOptInBottomSheetProps) {
  const { t } = useTranslation('notification');
  const agree = useMutation(useUpdateMarketingPushConsentMutationOptions());

  return (
    <ModalBottomSheet
      {...sheetProps}
      onCloseStart={onDecline}
      // 동의를 기록하는 동안 닫으면 결과를 알 수 없어 막는다
      isDismissible={!agree.isPending}
      footer={
        <ButtonGroup
          secondary={
            <Button variant="tertiary" isDisabled={agree.isPending} onPress={onDecline}>
              {t('marketingOptIn.later')}
            </Button>
          }
          primary={
            <Button
              isLoading={agree.isPending}
              onPress={() =>
                agree.mutate(
                  { agreed: true, source: 'completion_sheet' },
                  { onSuccess: () => onAgree() },
                )
              }
            >
              {t('marketingOptIn.agree')}
            </Button>
          }
        />
      }
    >
      <VStack gap={12}>
        <BottomSheet.Decoration />
        <VStack gap={6}>
          <BottomSheet.Title>{t('marketingOptIn.title')}</BottomSheet.Title>
          <BottomSheet.Description>{t('marketingOptIn.description')}</BottomSheet.Description>
        </VStack>
        <Text size="e1" color="muted" align="center">
          {t('marketingOptIn.notice')}
        </Text>
      </VStack>
    </ModalBottomSheet>
  );
}
