import {
  type EntitlementSnapshot as EntitlementSnapshotDto,
  entitlementSnapshotSchema as entitlementSnapshotDtoSchema,
  type FeatureQuota as FeatureQuotaDto,
  featureQuotaSchema as featureQuotaDtoSchema,
} from '@aido/api/contracts/entitlement/v1';
import type { ErrorCodeType } from '@aido/api/errors';
import { type AccessTier, PLAN_CATALOG, type Plan, type PlanFeature } from '@aido/api/vocabulary';
import type { ApiError } from '@src/core/errors/api-error';
import { toInstant } from '@src/shared/date/instant';
import { createApiError } from '@src/testing/api-error';
import { defineFixture } from '@src/testing/fixture';
import { mapValues } from 'es-toolkit';
import { match } from 'ts-pattern';

import { type EntitlementSnapshot, entitlementSnapshotSchema } from '../domains/entitlement.model';
import { type FeatureQuota, featureQuotaSchema } from '../domains/feature-quota.model';

/** 아래 초기화 시각이 아직 오지 않은 11월 5일 12:00 KST. 지금 시각으로 한도를 판정하는 화면·훅 테스트는 시계를 여기 맞춘다 */
export const ENTITLEMENT_NOW = new Date('2026-11-05T03:00:00.000Z');
/** 다음 달 1일 00:00 KST */
export const MONTHLY_RESETS_AT = '2026-11-30T15:00:00.000Z';
/** 다음 날 00:00 KST */
export const DAILY_RESETS_AT = '2026-11-05T15:00:00.000Z';

type PlanFeatureLimit = EntitlementSnapshot['plans'][PlanFeature]['free'];

function createPlanFeatureLimit(feature: PlanFeature, plan: Plan): PlanFeatureLimit {
  const definition = PLAN_CATALOG[feature];
  if (definition.kind === 'flag') {
    return { allowed: definition[plan], limit: null, isFairUse: false, perUse: null };
  }
  const fairUseLimit =
    plan === 'premium' && 'fairUse' in definition ? definition.fairUse.premium : null;
  const limit = definition[plan] ?? fairUseLimit;
  return {
    allowed: limit == null || limit > 0,
    limit,
    isFairUse: definition[plan] == null && fairUseLimit != null,
    perUse:
      'perUse' in definition
        ? {
            maxSeconds: definition.perUse.maxSeconds[plan],
            maxCharacters: definition.perUse.maxCharacters[plan],
          }
        : null,
  };
}

const PLAN_LIMITS = mapValues(PLAN_CATALOG, (_, feature) => ({
  free: createPlanFeatureLimit(feature, 'free'),
  premium: createPlanFeatureLimit(feature, 'premium'),
}));

const RESET_TIMES = {
  day: toInstant(DAILY_RESETS_AT),
  month: toInstant(MONTHLY_RESETS_AT),
} satisfies Record<NonNullable<FeatureQuota['period']>, FeatureQuota['resetsAt']>;

interface QuotaOptions {
  tier?: AccessTier;
  used?: number | undefined;
  maxSeconds?: number | undefined;
}

function createQuotaDefaults(
  feature: PlanFeature,
  { tier = 'FREE', used, maxSeconds }: QuotaOptions = {},
): FeatureQuota {
  const plan = match(tier)
    .returnType<Plan>()
    .with('FREE', () => 'free')
    .with('PREMIUM', 'ADMIN', () => 'premium')
    .exhaustive();
  const { allowed, limit, isFairUse, perUse } = PLAN_LIMITS[feature][plan];
  const definition = PLAN_CATALOG[feature];
  const period = definition.kind === 'quota' && limit != null ? definition.period : null;
  const defaultUsed = period == null ? null : 0;
  const count = limit == null ? null : (used ?? defaultUsed);
  return {
    feature,
    allowed,
    limit,
    used: count,
    remaining: limit == null || count == null ? null : Math.max(limit - count, 0),
    period,
    resetsAt: period == null ? null : RESET_TIMES[period],
    isFairUse,
    perUse: perUse == null ? null : { ...perUse, maxSeconds: maxSeconds ?? perUse.maxSeconds },
  };
}

const freeQuotas = mapValues(PLAN_CATALOG, (_, feature) =>
  defineFixture(featureQuotaSchema, createQuotaDefaults(feature)),
);

export function createFeatureQuota(
  feature: PlanFeature,
  overrides: Partial<Omit<FeatureQuota, 'feature'>> = {},
): FeatureQuota {
  return freeQuotas[feature](overrides);
}

export function createFeatureQuotaDto(
  feature: PlanFeature,
  options?: QuotaOptions,
): FeatureQuotaDto {
  return featureQuotaDtoSchema.parse(createQuotaDefaults(feature, options));
}

interface SnapshotOptions {
  tier?: AccessTier;
  used?: Partial<Record<PlanFeature, number>>;
  maxSeconds?: Partial<Record<PlanFeature, number>>;
  plans?: Partial<EntitlementSnapshot['plans']>;
}

function createSnapshotDefaults({ tier = 'FREE', used, maxSeconds, plans }: SnapshotOptions) {
  return {
    tier,
    features: mapValues(PLAN_CATALOG, (_, feature) =>
      createQuotaDefaults(feature, {
        tier,
        used: used?.[feature],
        maxSeconds: maxSeconds?.[feature],
      }),
    ),
    plans: mapValues(PLAN_LIMITS, (defaults, feature) => plans?.[feature] ?? defaults),
  };
}

const snapshot = defineFixture(entitlementSnapshotSchema, createSnapshotDefaults({}));

export function createEntitlementSnapshot(options?: SnapshotOptions): EntitlementSnapshot {
  if (options == null) {
    return snapshot();
  }
  return entitlementSnapshotSchema.parse(createSnapshotDefaults(options));
}

export function createEntitlementSnapshotDto({
  isPremium,
  ...options
}: SnapshotOptions & { isPremium?: boolean } = {}): EntitlementSnapshotDto {
  const defaults = createSnapshotDefaults(options);
  return entitlementSnapshotDtoSchema.parse({
    ...defaults,
    isPremium: isPremium ?? defaults.tier === 'PREMIUM',
  });
}

/** 서버 한도 오류. details는 운영 응답처럼 공개 상세 스키마 모양이다 */
export function createLimitApiError(
  code: ErrorCodeType,
  details?: Record<string, unknown>,
  status = 429,
): ApiError {
  return createApiError(code, { message: '한도 오류', status, details: details ?? null });
}
