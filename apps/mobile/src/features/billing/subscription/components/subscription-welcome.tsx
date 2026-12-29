import { useTrack } from '@src/shared/analytics';
import type { PremiumQuickstartAction } from '@src/shared/analytics/schemas/subscription-analytics-payload.schema';
import type { DateKey } from '@src/shared/date/date-key';
import { formatYearAwareDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { H3, Mascot, SettingsListGroup, Text, VStack } from '@src/shared/ui';
import type { Href } from 'expo-router';
import { Fragment } from 'react';

import type { SubscriptionPlan } from '../domains/subscription-plan.model';
import { useCheckoutRoute } from '../hooks/use-checkout-route';
import { useResumableFeature } from '../hooks/use-resumable-feature';
import { getPlanPriceLabelKey } from '../utils/subscription-label.view-model';
import { findTrialSchedule } from '../utils/trial-schedule.view-model';
import { SubscriptionDetailRow } from './subscription-detail-row';

interface SubscriptionWelcomeProps {
  /** 방금 산 요금제. 서버 반영(/me)이 늦거나 실패해도 같은 화면을 그린다 */
  plan: SubscriptionPlan;
  /** 결제한 날. 체험 일정은 이 날부터 센다 */
  purchasedOn: DateKey;
  isUpgradeFromReward: boolean;
}

/** 산 요금제와 앞으로 빠져나갈 날 */
export function SubscriptionWelcome({
  plan,
  purchasedOn,
  isUpgradeFromReward,
}: SubscriptionWelcomeProps) {
  const { t } = useTranslation('subscription');
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  const { reminderDateKey = null, chargeDateKey = null } =
    findTrialSchedule(plan, purchasedOn) ?? {};
  const price = t(getPlanPriceLabelKey(plan.planType), { price: plan.priceString });
  const formatDate = (dateKey: DateKey) =>
    formatYearAwareDateKeyLabel(dateKey, todayKey, dateFormatContext);

  return (
    <VStack gap={20}>
      <VStack gap={12} align="center">
        <Mascot pose="seated" className="h-28" />
        <VStack gap={4} align="center">
          <H3 align="center">{t('welcome.title')}</H3>
          <Text size="b3" color="muted" align="center">
            {chargeDateKey == null
              ? t('welcome.subtitle')
              : t('welcome.subtitleTrial', { date: formatDate(chargeDateKey) })}
          </Text>
        </VStack>
      </VStack>

      <SettingsListGroup>
        <SubscriptionDetailRow className="px-4" label={t('welcome.rows.plan')} value={price} />
        {reminderDateKey != null && (
          <>
            <SettingsListGroup.Separator />
            <SubscriptionDetailRow
              className="px-4"
              label={t('welcome.rows.reminder')}
              value={formatDate(reminderDateKey)}
            />
          </>
        )}
        {chargeDateKey != null && (
          <>
            <SettingsListGroup.Separator />
            <SubscriptionDetailRow
              className="px-4"
              label={t('welcome.rows.firstCharge')}
              value={t('receipt.rows.dateWithPrice', { date: formatDate(chargeDateKey), price })}
            />
          </>
        )}
      </SettingsListGroup>

      {isUpgradeFromReward && (
        <Text size="b4" color="muted" testID="welcome-reward-continues">
          {t('welcome.rewardContinues')}
        </Text>
      )}
    </VStack>
  );
}

/** 산 뒤 바로 해 볼 만한 일 */
function SubscriptionWelcomeQuickstart() {
  const { t } = useTranslation('subscription');
  const { trackEvent } = useTrack();
  const [, leaveTo] = useCheckoutRoute();
  // 아래 버튼이 이어 줄 기능이라 같은 일을 또 두지 않는다
  const resumableFeature = useResumableFeature();
  const open = (action: PremiumQuickstartAction, href: Href) => {
    trackEvent('premium_quickstart_tapped', { action });
    leaveTo(href);
  };
  const quickstarts = (
    [
      {
        feature: 'VOICE_NOTE',
        action: 'voice_note',
        href: '/voice-notes/record',
        labelKey: 'welcome.quickstart.voiceNote.title',
        descriptionKey: 'welcome.quickstart.voiceNote.description',
      },
      {
        feature: 'AI_REPORT',
        action: 'ai_report',
        href: '/reports',
        labelKey: 'welcome.quickstart.aiReport.title',
        descriptionKey: 'welcome.quickstart.aiReport.description',
      },
      {
        feature: 'APP_ICON',
        action: 'app_icon',
        href: '/settings/app-icon',
        labelKey: 'welcome.quickstart.appIcon.title',
        descriptionKey: 'welcome.quickstart.appIcon.description',
      },
    ] as const
  ).filter(({ feature }) => feature !== resumableFeature);

  return (
    <SettingsListGroup label={t('welcome.quickstart.title')}>
      {quickstarts.map(({ feature, action, href, labelKey, descriptionKey }, index) => (
        <Fragment key={feature}>
          {0 < index && <SettingsListGroup.Separator />}
          <SettingsListGroup.Item
            label={t(labelKey)}
            description={t(descriptionKey)}
            onPress={() => open(action, href)}
          />
        </Fragment>
      ))}
    </SettingsListGroup>
  );
}
SubscriptionWelcome.Quickstart = SubscriptionWelcomeQuickstart;
