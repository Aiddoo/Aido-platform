import { EntitlementPolicy } from '@src/features/billing/subscription/domains/entitlement.model';
import { useGetEntitlementsQueryOptions } from '@src/features/billing/subscription/queries/entitlement.queries';
import { formatYearAwareDateKeyLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import { getTextMetrics, getTouchTargetInset, WordWrapText } from '@src/shared/ui';
import { useQuery } from '@tanstack/react-query';
import { PressableFeedback } from 'heroui-native';
import type { ComponentProps } from 'react';

import { findLastAllowedDate } from '../domains/todo-import-range.model';
import { formatUnbreakableLabel } from '../utils/todo-import.view-model';

interface ImportFreePlanNoticeProps extends Omit<
  ComponentProps<typeof WordWrapText>,
  'children' | 'size' | 'color'
> {
  /** 주면 프리미엄 안내로 가는 글자에 밑줄을 긋고 문장 전체를 누를 수 있다 */
  onPremiumPress?: () => void;
}

// 무료 플랜이 가져올 수 있는 기간. 요금제를 모르거나 기간 제한이 없으면 그리지 않는다. className은 누르는 영역(없으면 글)에 건다
export function ImportFreePlanNotice({
  onPremiumPress,
  className,
  ...props
}: ImportFreePlanNoticeProps) {
  const { t } = useTranslation('todoImport');
  const { fontScale } = useFontScale();
  const todayKey = useTodayKey();
  const dateFormatContext = useDateFormatContext();
  const { data: snapshot } = useQuery(useGetEntitlementsQueryOptions());

  const horizonDays =
    snapshot == null ? null : EntitlementPolicy.findLimit(snapshot, 'CALENDAR_IMPORT');
  const lastAllowedDate = findLastAllowedDate(todayKey, horizonDays);

  if (
    snapshot == null ||
    !EntitlementPolicy.shouldOfferPremium(snapshot) ||
    horizonDays == null ||
    lastAllowedDate == null
  ) {
    return null;
  }

  const noticeParts = [
    {
      text: `${t('range.freeUntil', {
        count: horizonDays,
        date: formatUnbreakableLabel(
          formatYearAwareDateKeyLabel(lastAllowedDate, todayKey, dateFormatContext),
        ),
      })} `,
    },
    { text: t('range.freeUntilPremium'), isUnderlined: onPremiumPress != null },
  ];

  if (onPremiumPress == null) {
    return (
      <WordWrapText size="b4" color="muted" className={className} {...props}>
        {noticeParts}
      </WordWrapText>
    );
  }

  // 한 줄일 때도 44가 되게 위아래만 넓힌다
  const verticalInset = getTouchTargetInset(getTextMetrics('b4', fontScale).lineHeight);

  return (
    <PressableFeedback
      hitSlop={{ top: verticalInset, bottom: verticalInset }}
      accessibilityRole="button"
      accessibilityHint={t('range.freeUntilHint')}
      onPress={onPremiumPress}
      className={className}
    >
      <WordWrapText size="b4" color="muted" {...props}>
        {noticeParts}
      </WordWrapText>
    </PressableFeedback>
  );
}
