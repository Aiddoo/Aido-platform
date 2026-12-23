import { useTranslation } from '@src/shared/i18n';
import { LabelChip } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { useSuspenseQuery } from '@tanstack/react-query';

import { type AccessTier } from '../domains/entitlement.model';
import { useGetEntitlementsQueryOptions } from '../queries/entitlement.queries';

const ACCESS_TIER_CHIP_CONFIG = {
  ADMIN: {
    labelKey: 'tier.admin',
    color: 'warning',
    colorClassName: undefined,
  },
  PREMIUM: {
    labelKey: 'tier.premium',
    color: 'accent',
    colorClassName: undefined,
  },
  FREE: {
    labelKey: 'upsell.free',
    color: 'default',
    colorClassName: 'bg-gray-3',
  },
} as const satisfies Record<AccessTier, unknown>;

interface AccessTierChipProps {
  className?: string;
}

export function AccessTierChip({ className }: AccessTierChipProps) {
  const { t } = useTranslation('subscription');
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());
  const { labelKey, color, colorClassName } = ACCESS_TIER_CHIP_CONFIG[entitlements.tier];

  // 프로필 줄 안에 놓이는 표시용이라 Pressable인 Chip이 줄 탭을 가로채지 않게 한다
  return (
    <LabelChip
      color={color}
      label={t(labelKey)}
      className={cn(colorClassName, className)}
      pointerEvents="none"
    />
  );
}
