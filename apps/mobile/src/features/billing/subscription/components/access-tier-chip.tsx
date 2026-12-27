import { useTranslation } from '@src/shared/i18n';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Chip } from 'heroui-native';

import { type AccessTier } from '../domains/entitlement.model';
import { useGetEntitlementsQueryOptions } from '../queries/entitlement.queries';

const ACCESS_TIER_CHIP_CONFIG = {
  ADMIN: {
    labelKey: 'tier.admin',
    color: 'warning',
  },
  PREMIUM: {
    labelKey: 'tier.premium',
    color: 'accent',
  },
  FREE: {
    labelKey: 'upsell.free',
    color: 'default',
  },
} as const satisfies Record<AccessTier, unknown>;

interface AccessTierChipProps {
  className?: string;
}

export function AccessTierChip({ className }: AccessTierChipProps) {
  const { t } = useTranslation('subscription');
  const { data: entitlements } = useSuspenseQuery(useGetEntitlementsQueryOptions());
  const { labelKey, color } = ACCESS_TIER_CHIP_CONFIG[entitlements.tier];

  // 프로필 줄 안에 놓이는 표시용이라 Pressable인 Chip이 줄 탭을 가로채지 않게 한다
  return (
    <Chip size="sm" variant="soft" color={color} pointerEvents="none" className={className}>
      <Chip.Label>{t(labelKey)}</Chip.Label>
    </Chip>
  );
}
