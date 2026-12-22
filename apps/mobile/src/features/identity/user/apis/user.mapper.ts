import type { UpdateProfileResponse } from '@aido/api/contracts/auth/v1';
import { toInstant, toNullableInstant } from '@src/shared/date/instant';
import { toPlanType } from '@src/shared/domains/plan-type.model';

import { type UpdateProfileResult, type User } from '../domains/user.model';
import { type CurrentUserResponse } from '../schemas/user-response.schema';

export function toUser(dto: CurrentUserResponse): User {
  return {
    id: dto.userId,
    email: dto.email,
    name: dto.name,
    profileImage: dto.profileImage,
    userTag: dto.userTag,
    role: dto.role,
    subscriptionStatus: dto.subscriptionStatus,
    subscriptionExpiresAt: toNullableInstant(dto.subscriptionExpiresAt),
    providers: dto.providers,
    premiumAccess: {
      source: dto.premiumSource,
      endsAt: toNullableInstant(dto.premiumEndsAt),
      periodEndsAt: toNullableInstant(dto.premiumPeriodEndsAt),
      // 이 칸을 보내지 않는 서버면 유예를 모르는 것이라 안내하지 않는다
      billingGraceEndsAt: toNullableInstant(dto.premiumBillingGraceEndsAt ?? null),
      willRenew: dto.willRenew,
      isTrial: dto.premiumIsTrial,
      bankedDays: dto.bankedPremiumDays,
      grantEndedAt: toNullableInstant(dto.premiumGrantEndedAt),
      // 모르는 상품은 요금제 없이 "구독"으로 보인다
      planType: dto.premiumPlanType == null ? null : toPlanType(dto.premiumPlanType),
    },
    isPremium: dto.isPremium,
    createdAt: toInstant(dto.createdAt),
  };
}

export function toUpdateProfileResult(dto: UpdateProfileResponse): UpdateProfileResult {
  return { name: dto.name, profileImage: dto.profileImage };
}
