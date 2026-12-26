import { type AppVersionConfig, AppVersionPolicy } from './app-version.model';

function createConfig(latestVersion: string): AppVersionConfig {
  return { enabled: true, latestByPlatform: { ios: latestVersion, android: latestVersion } };
}

describe('AppVersionPolicy', () => {
  describe('getUpdateStatus', () => {
    it.each([
      ['1.9.0', '1.9.1', 'outdated'],
      ['1.9.9', '1.10.0', 'outdated'],
      ['1.9.1', '1.9.1', 'up-to-date'],
      ['1.10.0', '1.9.9', 'up-to-date'],
    ])('현재 %s, 스토어 최신 %s이면 %s를 반환한다', (currentVersion, latestVersion, expected) => {
      // Given
      const config = createConfig(latestVersion);

      // When
      const result = AppVersionPolicy.getUpdateStatus(config, { platform: 'ios', currentVersion });

      // Then
      expect(result).toBe(expected);
    });

    it('안드로이드는 안드로이드 최신 버전과 비교한다', () => {
      // Given
      const config: AppVersionConfig = {
        enabled: true,
        latestByPlatform: { ios: '1.9.0', android: '1.9.1' },
      };

      // When
      const result = AppVersionPolicy.getUpdateStatus(config, {
        platform: 'android',
        currentVersion: '1.9.0',
      });

      // Then
      expect(result).toBe('outdated');
    });

    it.each([
      ['지원하지 않는 플랫폼이면', { platform: 'web', currentVersion: '1.9.0' }],
      ['현재 버전이 x.y.z 모양이 아니면', { platform: 'ios', currentVersion: '1.9' }],
      ['네이티브가 플랫폼을 주지 않으면', { platform: null, currentVersion: '1.9.0' }],
      ['네이티브가 버전을 주지 않으면', { platform: 'ios', currentVersion: null }],
    ])('%s 알 수 없음이다', (_reason, installation) => {
      // When
      const result = AppVersionPolicy.getUpdateStatus(createConfig('1.9.1'), installation);

      // Then
      expect(result).toBe('unknown');
    });

    it('서버가 점검을 껐으면 기기 버전과 상관없이 꺼짐이다', () => {
      // When
      const result = AppVersionPolicy.getUpdateStatus(
        { enabled: false },
        { platform: 'ios', currentVersion: '1.9.0' },
      );

      // Then
      expect(result).toBe('disabled');
    });
  });
});
