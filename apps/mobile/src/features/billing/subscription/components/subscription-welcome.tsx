import { useTrack } from '@src/shared/analytics';
import type { DateKey } from '@src/shared/date/date-key';
import { formatYearAwareDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { H3, HStack, Mascot, SettingsListGroup, Text, VStack } from '@src/shared/ui';
import type { Href } from 'expo-router';

import type { PremiumQuickstartAction } from '../constants/subscription.events';
import type { EntitlementFeature } from '../domains/feature-quota.model';
import type { SubscriptionPlan } from '../domains/subscription-plan.model';
import { useCheckoutRoute } from '../hooks/use-checkout-route';
import { getPlanPriceLabelKey } from '../utils/subscription-label.view-model';
import { findTrialSchedule } from '../utils/trial-schedule.view-model';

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
        <SummaryRow label={t('welcome.rows.plan')} value={price} />
        {reminderDateKey != null && (
          <>
            <SettingsListGroup.Separator />
            <SummaryRow label={t('welcome.rows.reminder')} value={formatDate(reminderDateKey)} />
          </>
        )}
        {chargeDateKey != null && (
          <>
            <SettingsListGroup.Separator />
            <SummaryRow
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

interface SubscriptionWelcomeQuickstartProps {
  /** 아래 버튼이 이어 줄 기능. 같은 일을 또 두지 않는다 */
  resumableFeature: EntitlementFeature | null;
}

/** 산 뒤 바로 해 볼 만한 일 */
function SubscriptionWelcomeQuickstart({ resumableFeature }: SubscriptionWelcomeQuickstartProps) {
  const { t } = useTranslation('subscription');
  const { trackEvent } = useTrack();
  const [, leaveTo] = useCheckoutRoute();
  const open = (action: PremiumQuickstartAction, href: Href) => {
    trackEvent('premium_quickstart_tapped', { action });
    leaveTo(href);
  };

  return (
    <SettingsListGroup label={t('welcome.quickstart.title')}>
      {resumableFeature !== 'VOICE_NOTE' && (
        <SettingsListGroup.Item
          label={t('welcome.quickstart.voiceNote.title')}
          description={t('welcome.quickstart.voiceNote.description')}
          onPress={() => open('voice_note', '/voice-notes/record')}
        />
      )}
      {resumableFeature !== 'AI_REPORT' && (
        <SettingsListGroup.Item
          label={t('welcome.quickstart.aiReport.title')}
          description={t('welcome.quickstart.aiReport.description')}
          onPress={() => open('ai_report', '/reports')}
        />
      )}
      {resumableFeature !== 'APP_ICON' && (
        <SettingsListGroup.Item
          label={t('welcome.quickstart.appIcon.title')}
          description={t('welcome.quickstart.appIcon.description')}
          onPress={() => open('app_icon', '/settings/app-icon')}
        />
      )}
    </SettingsListGroup>
  );
}
SubscriptionWelcome.Quickstart = SubscriptionWelcomeQuickstart;

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <HStack justify="between" align="center" className="min-h-12 flex-wrap gap-x-4 px-4 py-2">
      <Text size="b3" color="muted">
        {label}
      </Text>
      <Text size="b3" weight="bold" className="tabular-nums">
        {value}
      </Text>
    </HStack>
  );
}
