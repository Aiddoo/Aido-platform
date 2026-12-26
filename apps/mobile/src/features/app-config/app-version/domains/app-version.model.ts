import {
  APP_PLATFORMS,
  APP_STORE_VERSION_PATTERN,
  compareSemanticVersions,
} from '@aido/api/vocabulary';
import { z } from 'zod';

const appStoreVersionSchema = z.string().regex(new RegExp(APP_STORE_VERSION_PATTERN));

const appVersionPlatformSchema = z.enum(APP_PLATFORMS);

export const appVersionConfigSchema = z.discriminatedUnion('enabled', [
  z.object({ enabled: z.literal(false) }),
  z.object({
    enabled: z.literal(true),
    latestByPlatform: z.object({
      ios: appStoreVersionSchema,
      android: appStoreVersionSchema,
    }),
  }),
]);
export type AppVersionConfig = z.infer<typeof appVersionConfigSchema>;

/** 이 기기에 깔린 앱. 네이티브가 주지 않으면 플랫폼·버전이 null이다 */
interface AppInstallation {
  platform: string | null;
  currentVersion: string | null;
}

type AppVersionUpdateStatus = 'disabled' | 'unknown' | 'outdated' | 'up-to-date';

function isValidVersion(version: string | null): version is string {
  return appStoreVersionSchema.safeParse(version).success;
}

export const AppVersionPolicy = {
  /** 서버가 점검을 껐으면 `disabled`, 이 기기의 플랫폼·버전을 읽을 수 없으면 `unknown`이다 */
  getUpdateStatus(config: AppVersionConfig, installation: AppInstallation): AppVersionUpdateStatus {
    if (!config.enabled) {
      return 'disabled';
    }
    const platform = appVersionPlatformSchema.safeParse(installation.platform);
    const { currentVersion } = installation;
    if (!platform.success || !isValidVersion(currentVersion)) {
      return 'unknown';
    }
    const difference = compareSemanticVersions(
      currentVersion,
      config.latestByPlatform[platform.data],
    );
    if (difference == null) {
      return 'unknown';
    }
    return difference < 0 ? 'outdated' : 'up-to-date';
  },
};
