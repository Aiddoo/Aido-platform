import { useTranslation } from '@src/shared/i18n';
import { HStack, Text, TextButton } from '@src/shared/ui';
import { match } from 'ts-pattern';

import { useWeatherLocation } from '../hooks/use-weather-location';
import { useWeatherLocationRecovery } from '../hooks/use-weather-location-recovery';
import { getLocationRecoveryCopy } from '../utils/weather-location-recovery.view-model';

/** 저장된 위치나 마지막 위치로 보여 주는 동안은 화면을 막지 않고 한 줄로 알린다 */
export function WeatherLocationNotice() {
  const { t } = useTranslation('weather');
  const location = useWeatherLocation();

  return match(location)
    .with({ status: 'unavailable' }, () => <SavedLocationNotice />)
    .with({ status: 'ready', isLastKnown: true }, ({ request }) => (
      <Notice
        message={t('locationPrompt.lastLocationNotice')}
        actionLabel={t('locationPrompt.continue')}
        onAction={request}
      />
    ))
    .otherwise(() => null);
}

function SavedLocationNotice() {
  const { t } = useTranslation('weather');
  const recovery = useWeatherLocationRecovery();
  const copy = getLocationRecoveryCopy(recovery);

  return (
    <Notice
      message={t(copy.savedLocationNotice)}
      actionLabel={t(copy.action)}
      isActionDisabled={recovery.isFinding}
      onAction={recovery.recover}
    />
  );
}

interface NoticeProps {
  message: string;
  actionLabel: string;
  isActionDisabled?: boolean;
  onAction: () => void;
}

function Notice({ message, actionLabel, isActionDisabled = false, onAction }: NoticeProps) {
  return (
    <HStack gap={8} align="center" justify="center" className="flex-wrap px-4">
      <Text size="b4" align="center" className="shrink text-on-sky/85">
        {message}
      </Text>
      <TextButton size="sm" tone="onSky" isDisabled={isActionDisabled} onPress={onAction}>
        {actionLabel}
      </TextButton>
    </HStack>
  );
}
