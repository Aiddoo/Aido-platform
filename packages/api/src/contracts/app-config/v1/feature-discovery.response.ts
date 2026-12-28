import { z } from "zod";

import { semanticVersionPattern } from "../../../vocabulary/semantic-version.js";

export const featureDiscoveryMinAppVersionPattern = semanticVersionPattern;

// 출시 앱은 초를 생략한 UTC도 읽는다. Zod의 날짜·시각 패턴에서 가운데 경계만 걷고 UTC로 한정한다.
const calendarDate = z.regexes.date.source.slice(0, -1);
const wallTime = z.regexes.time({}).source.slice(1, -1);
export const featureDiscoveryUtcDateTimePattern = `${calendarDate}T${wallTime}Z$`;

export const featureDiscoveryMinAppVersionSchema = z
  .string()
  .regex(new RegExp(featureDiscoveryMinAppVersionPattern), "Must be a semantic version");

export const featureDiscoveryLaunchedAtSchema = z
  .string()
  .regex(new RegExp(featureDiscoveryUtcDateTimePattern), "Must be a UTC ISO datetime");

export const featureDiscoveryResponseSchema = z.discriminatedUnion("enabled", [
  z.strictObject({ enabled: z.literal(false) }),
  z.strictObject({
    enabled: z.literal(true),
    campaignId: z.string().min(1),
    minAppVersion: featureDiscoveryMinAppVersionSchema,
    launchedAt: featureDiscoveryLaunchedAtSchema,
    autoOpen: z.boolean(),
  }),
]);

export type FeatureDiscoveryResponse = z.infer<typeof featureDiscoveryResponseSchema>;
