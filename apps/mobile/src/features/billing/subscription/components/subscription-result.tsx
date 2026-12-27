import { useTranslation } from '@src/shared/i18n';
import {
  QueryErrorActions,
  Result,
  type ResultProps,
  ErrorIllustration,
  OfflineIllustration,
} from '@src/shared/ui';
import { useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';

import { useOpenSubscriptionInquiry } from '../hooks/use-open-subscription-inquiry';
import type { SubscriptionSupportFailure } from '../utils/subscription-failure.view-model';

interface SubscriptionResultProps extends ResultProps {
  /** 화면이 실패 안내로 바뀌면 스크린 리더에도 알린다 */
  isAlert?: boolean;
}

export function SubscriptionResult({
  isAlert = false,
  title,
  description,
  ...props
}: SubscriptionResultProps) {
  useEffect(() => {
    if (!isAlert) {
      return;
    }
    AccessibilityInfo.announceForAccessibilityWithOptions(
      description == null ? title : `${title}. ${description}`,
      { queue: true },
    );
  }, [isAlert, title, description]);

  return (
    <Result
      flex={1}
      accessibilityRole={isAlert ? 'alert' : undefined}
      title={title}
      description={description}
      {...props}
    />
  );
}

interface SubscriptionOfflineResultProps {
  target: 'receipt' | 'plans';
}

/** 오프라인은 실패가 아니라 기다리면 풀리는 상태라 다시 시도·문의 대신 자동으로 이어진다고 알린다 */
function SubscriptionResultOffline({ target }: SubscriptionOfflineResultProps) {
  const { t } = useTranslation('subscription');
  const isInline = target === 'plans';

  return (
    <SubscriptionResult
      icon={<OfflineIllustration size={isInline ? 'block' : 'screen'} />}
      placement={isInline ? 'inline' : 'screen'}
      title={t(target === 'receipt' ? 'offline.receiptTitle' : 'offline.plansTitle')}
      description={t('offline.description')}
      testID="subscription-offline"
    />
  );
}
SubscriptionResult.Offline = SubscriptionResultOffline;

interface SubscriptionFailureResultProps extends Pick<ResultProps, 'placement'> {
  failure: SubscriptionSupportFailure;
  /** 아래 결제 버튼이 다시 시도를 맡는 요금제 자리는 넘기지 않아 문의만 남긴다 */
  onRetry?: () => void;
}

/** 구독 실패 안내. 무엇이 실패했는지 → 할 일 → 다시 시도 → 문의하기 순서를 모든 실패에서 지킨다 */
function SubscriptionResultFailure({
  failure,
  placement,
  onRetry,
}: SubscriptionFailureResultProps) {
  const { t } = useTranslation(['subscription']);
  const openInquiry = useOpenSubscriptionInquiry();

  return (
    <SubscriptionResult
      icon={<ErrorIllustration size={placement === 'inline' ? 'block' : 'screen'} />}
      isAlert
      placement={placement}
      title={t(failure.titleKey)}
      description={t(failure.descriptionKey)}
      testID="subscription-load-failure"
      button={
        onRetry == null ? (
          <QueryErrorActions.Inquiry onPress={() => openInquiry(failure)} />
        ) : (
          <QueryErrorActions onRetry={onRetry} onInquiry={() => openInquiry(failure)} />
        )
      }
    />
  );
}
SubscriptionResult.Failure = SubscriptionResultFailure;
