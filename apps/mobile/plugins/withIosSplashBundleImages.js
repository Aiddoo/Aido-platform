const fs = require('node:fs/promises');
const path = require('node:path');
const { IOSConfig, withXcodeProject } = require('expo/config-plugins');

const SPLASH_IMAGE = 'SplashScreenLogo';
const SCALES = ['2x', '3x'];

/** imageset의 Contents.json에서 배율마다 앱 번들에 둘 파일 이름을 정한다. 배율이 빠지면 prebuild를 실패시킨다 */
function listSplashBundleImages(contentsJson) {
  const { images } = JSON.parse(contentsJson);

  return SCALES.map((scale) => {
    // appearances가 있으면 다크 모드 그림이다
    const image = images.find(
      (entry) =>
        entry.idiom === 'universal' && entry.scale === scale && entry.appearances === undefined,
    );
    if (!image?.filename) {
      throw new Error(`[withIosSplashBundleImages] ${SPLASH_IMAGE} ${scale} 그림이 없습니다.`);
    }
    return { source: image.filename, bundled: `${SPLASH_IMAGE}@${scale}.png` };
  });
}

/**
 * 1.19.0에서 업데이트한 첫 실행은 시작 화면이 asset catalog의 새 그림을 찾지 못해 바탕색만 보인다(시뮬레이터에서 확인).
 * 같은 이름의 PNG를 앱 번들 맨 위에도 두면 보인다. storyboard 이름을 바꾸는 것으로는 고쳐지지 않았다.
 */
const withIosSplashBundleImages = (config) =>
  // expo-splash-screen은 imageset을 dangerous mod에서 만들고, xcodeproj mod는 언제나 그 뒤에 돈다
  withXcodeProject(config, async (config) => {
    const { platformProjectRoot, projectName } = config.modRequest;
    const appRoot = path.join(platformProjectRoot, projectName);
    const imageset = path.join(appRoot, 'Images.xcassets', `${SPLASH_IMAGE}.imageset`);
    const images = listSplashBundleImages(
      await fs.readFile(path.join(imageset, 'Contents.json'), 'utf8'),
    );

    for (const { source, bundled } of images) {
      await fs.copyFile(path.join(imageset, source), path.join(appRoot, bundled));
      // 같은 이름이 그룹에 있으면 더하지 않아 prebuild를 되풀이해도 한 번만 들어간다
      IOSConfig.XcodeUtils.addResourceFileToGroup({
        filepath: path.join(projectName, bundled),
        groupName: projectName,
        isBuildFile: true,
        project: config.modResults,
      });
    }
    return config;
  });

module.exports = withIosSplashBundleImages;
module.exports.listSplashBundleImages = listSplashBundleImages;
