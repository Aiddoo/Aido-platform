import { AI_DATA_SHARING_DECISION } from '@aido/api/vocabulary';
import { formatDateLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTranslation } from '@src/shared/i18n';
import {
  HStack,
  SettingsListGroup,
  Text,
  TextButton,
  TextSkeleton,
  useConfirmBottomSheet,
} from '@src/shared/ui';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import type { ComponentProps } from 'react';
import { match, P } from 'ts-pattern';

import { ConsentPolicy } from '../domains/consent.model';
import { useUpdateAiDataSharingConsentMutationOptions } from '../queries/consent.mutations';
import { useGetConsentQueryOptions } from '../queries/consent.queries';

type SettingsSectionProps = Omit<ComponentProps<typeof SettingsListGroup>, 'children'>;

/** 아직 답하지 않은 사용자는 꺼진 채로 두어 묻기 전에 미리 "사용 안 함"을 고를 수 있다 */
export function AiDataSharingSetting(props: SettingsSectionProps) {
  const { t } = useTranslation(['settings', 'common']);
  const { data: consent } = useSuspenseQuery(useGetConsentQueryOptions());
  const updateConsent = useMutation(useUpdateAiDataSharingConsentMutationOptions());
  const confirmBottomSheet = useConfirmBottomSheet();
  const dateFormatContext = useDateFormatContext();
  const isAgreed = ConsentPolicy.hasAgreedToAiDataSharing(consent);

  const handleSelectedChange = async (agreed: boolean) => {
    if (agreed) {
      updateConsent.mutate({ agreed });
      return;
    }
    await confirmBottomSheet.openAsync({
      title: t('settings:terms.aiDataSharing.withdrawTitle'),
      description: t('settings:terms.aiDataSharing.withdrawDescription'),
      confirmLabel: t('settings:terms.aiDataSharing.withdrawConfirm'),
      confirmVariant: 'danger',
      cancelLabel: t('common:actions.cancel'),
      confirmTestID: 'ai-data-sharing-withdraw-confirm',
      onConfirm: () => updateConsent.mutateAsync({ agreed }),
    });
  };

  const statusRow = match(consent)
    .with(
      {
        aiDataSharingDecision: AI_DATA_SHARING_DECISION.AGREED,
        aiDataSharingAgreedAt: P.nonNullable,
      },
      ({ aiDataSharingAgreedAt }) => (
        <Text size="b4" color="muted">
          {t('settings:terms.agreedAt', {
            date: formatDateLabel(aiDataSharingAgreedAt, 'monthDayYear', dateFormatContext),
          })}
        </Text>
      ),
    )
    .with({ aiDataSharingDecision: AI_DATA_SHARING_DECISION.AGREED }, () => null)
    .with({ aiDataSharingDecision: AI_DATA_SHARING_DECISION.DECLINED }, () => (
      <Text size="b4" color="muted">
        {t('settings:terms.aiDataSharing.declinedStatus')}
      </Text>
    ))
    .with({ aiDataSharingDecision: AI_DATA_SHARING_DECISION.UNDECIDED }, () => (
      <HStack gap={12} align="center">
        <Text size="b4" color="muted" className="flex-1">
          {t('settings:terms.aiDataSharing.undecidedStatus')}
        </Text>
        <TextButton
          size="sm"
          variant="underline"
          isDisabled={updateConsent.isPending}
          onPress={() => updateConsent.mutate({ agreed: false })}
          testID="ai-data-sharing-decline"
        >
          {t('settings:terms.aiDataSharing.decline')}
        </TextButton>
      </HStack>
    ))
    .exhaustive();

  return (
    <SettingsListGroup {...props}>
      <SettingsListGroup.Toggle
        label={t('settings:terms.aiDataSharing.label')}
        description={
          // 이전 안내에 동의한 사람의 글자는 서버가 그 안내의 처리 업체(Google)로만 보낸다
          ConsentPolicy.isAiDataSharingConsentOutdated(consent)
            ? t('settings:terms.aiDataSharing.descriptionGoogleOnly')
            : t('settings:terms.aiDataSharing.description')
        }
        isSelected={isAgreed}
        onSelectedChange={handleSelectedChange}
        isDisabled={updateConsent.isPending}
        testID="ai-data-sharing-toggle"
      />
      {statusRow != null && (
        <SettingsListGroup.Custom className="pt-0">{statusRow}</SettingsListGroup.Custom>
      )}
    </SettingsListGroup>
  );
}

function AiDataSharingSettingLoading(props: SettingsSectionProps) {
  return (
    <SettingsListGroup {...props}>
      <SettingsListGroup.Toggle.Loading hasDescription />
      <SettingsListGroup.Custom className="pt-0">
        <TextSkeleton size="b4" className="w-40" />
      </SettingsListGroup.Custom>
    </SettingsListGroup>
  );
}
AiDataSharingSetting.Loading = AiDataSharingSettingLoading;

AiDataSharingSetting.Error = SettingsListGroup.Error;
