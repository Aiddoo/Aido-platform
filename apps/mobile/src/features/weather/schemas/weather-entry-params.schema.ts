import { z } from 'zod';

/** 날씨 화면으로 들어온 곳. 화면이 `weather_opened`로 한 번 남긴다 */
const WEATHER_ENTRIES = ['feed_badge', 'notification'] as const;
export type WeatherEntry = (typeof WEATHER_ENTRIES)[number];

/** `?entry=feed_badge&openedAt=…` — 진입점과 연 시각(epoch ms). 없거나 낯선 값(딥 링크·되돌아오기)은 없는 것으로 본다 */
export const weatherEntryParamsSchema = z.object({
  // oxlint-disable-next-line aido/route-param-name -- 이미 나간 주소다
  entry: z.enum(WEATHER_ENTRIES).optional().catch(undefined),
  openedAt: z.coerce.number().int().positive().optional().catch(undefined),
});

/** 날씨는 앱 Stack에 하나만 두어 연 시각을 붙여야 다시 마운트되지 않아도 열 때마다 `weather_opened`를 센다 */
export function toWeatherHref({ entry, openedAt }: { entry: WeatherEntry; openedAt: number }) {
  return { pathname: '/weather', params: { entry, openedAt } } as const;
}
