const fs = require('node:fs/promises');
const path = require('node:path');
const { withFinalizedMod } = require('expo/config-plugins');

/** Android가 받는 가장 짧은 주기. 앱을 열지 않아도 자정이 지나면 위젯이 다음 날로 넘어간다 */
const UPDATE_PERIOD_MS = 30 * 60 * 1000;

/** `expo-widgets`가 위젯 이름으로 짓는 파일 */
const WIDGET_INFO_FILES = [
  'aido_today_list_info.xml',
  'aido_calendar_info.xml',
  'aido_year_info.xml',
];

const CAT_IMAGE = 'assets/images/mascot/mascot-seated.webp';

/** `expo-widgets`는 새로고침 주기를 0(끔)으로 고정하고 고르는 화면의 그림을 넣지 않는다. 그 값이 없으면 플러그인이 바뀐 것이라 prebuild를 멈춘다 */
function completeWidgetInfo(widgetInfoXml, previewImage) {
  const updated = widgetInfoXml.replace(
    'android:updatePeriodMillis="0"',
    `android:updatePeriodMillis="${UPDATE_PERIOD_MS}"\n  android:previewImage="@drawable/${previewImage}"`,
  );
  if (updated === widgetInfoXml) {
    throw new Error('[withAndroidWidgetResources] 바꿀 updatePeriodMillis="0"이 없습니다.');
  }
  return updated;
}

const withAndroidWidgetResources = (config) =>
  // `expo-widgets`가 dangerous mod에서 파일을 쓴다. 같은 mod는 나중에 등록한 것이 먼저 돌아 마지막 mod에서 고친다
  withFinalizedMod(config, [
    'android',
    async (config) => {
      const { platformProjectRoot, projectRoot } = config.modRequest;
      const resourceRoot = path.join(platformProjectRoot, 'app/src/main/res');

      await fs.cp(path.join(projectRoot, 'assets/android-widgets'), resourceRoot, {
        recursive: true,
      });
      await fs.copyFile(
        path.join(projectRoot, CAT_IMAGE),
        path.join(resourceRoot, 'drawable-nodpi/widget_cat.webp'),
      );
      for (const fileName of WIDGET_INFO_FILES) {
        const filePath = path.join(resourceRoot, 'xml', fileName);
        const previewImage = fileName.replace('_info.xml', '_preview');
        await fs.writeFile(
          filePath,
          completeWidgetInfo(await fs.readFile(filePath, 'utf8'), previewImage),
        );
      }
      return config;
    },
  ]);

module.exports = withAndroidWidgetResources;
module.exports.completeWidgetInfo = completeWidgetInfo;
