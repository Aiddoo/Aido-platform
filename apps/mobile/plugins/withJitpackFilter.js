const { withProjectBuildGradle } = require('expo/config-plugins');

/**
 * JitPack 타임아웃으로 Android 빌드가 멈추지 않게 JitPack에서는 com.github.* 그룹만 찾습니다.
 */
const withJitpackFilter = (config) =>
  withProjectBuildGradle(config, (config) => {
    config.modResults.contents = config.modResults.contents.replaceAll(
      /maven\s*\{\s*url\s*['"]https:\/\/www\.jitpack\.io['"]\s*\}/g,
      `maven {
            url 'https://www.jitpack.io'
            content {
                includeGroupByRegex("com\\\\.github\\\\..*")
            }
        }`,
    );

    return config;
  });

module.exports = withJitpackFilter;
