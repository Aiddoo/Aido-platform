import type {
  PremiumSourceProperty,
  UserPropertyMap,
} from '@src/core/observability/telemetry-keys';

import { type MembershipSource, type User, UserPolicy } from '../domains/user.model';

/** 체험과 결제는 둘 다 스토어 구독이라 store로 센다 */
const PREMIUM_SOURCE_BY_MEMBERSHIP = {
  admin: 'admin',
  reward: 'grant',
  trial: 'store',
  paid: 'store',
} as const satisfies Record<MembershipSource, PremiumSourceProperty>;

function toPremiumSourceProperty(user: User): PremiumSourceProperty {
  const source = UserPolicy.findMembershipSource(user);
  return source == null ? 'none' : PREMIUM_SOURCE_BY_MEMBERSHIP[source];
}

/** `is_premium`은 처음부터 ADMIN을 포함해 대시보드 연속성을 위해 의미를 바꾸지 않는다(유료 전환은 premium_source로 센다) */
export function toUserAnalyticsProperties(user: User): UserPropertyMap {
  return {
    is_premium: UserPolicy.isAdmin(user) || user.isPremium,
    subscription_status: user.subscriptionStatus,
    premium_source: toPremiumSourceProperty(user),
  };
}
