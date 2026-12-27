const { CodeGenerator, withMainActivity } = require('expo/config-plugins');

/**
 * Android는 뒤에서 정리한 앱을 아이콘으로 다시 열 때 처음 앱을 연 링크·알림을 다시 넘긴다.
 * 그대로 두면 이미 수락한 초대 카드처럼 끝난 화면이 또 뜬다. 되살아난 Activity에서는 주소와 알림 값을 비운다.
 * 이때 새로 누른 링크는 onNewIntent로 따로 온다. Expo 모듈이 super.onCreate에서 intent를 읽으므로 그 앞에 둔다
 */
function resetRestoredIntent(contents) {
  return CodeGenerator.mergeContents({
    src: contents,
    tag: 'aido-restored-intent',
    anchor: /super\.onCreate\(null\)/,
    offset: 0,
    comment: '//',
    newSrc: [
      '    if (savedInstanceState != null) {',
      '      intent = android.content.Intent(intent).setData(null).replaceExtras(Bundle())',
      '    }',
    ].join('\n'),
  }).contents;
}

const withAndroidRestoredIntentReset = (config) =>
  withMainActivity(config, (config) => {
    config.modResults.contents = resetRestoredIntent(config.modResults.contents);
    return config;
  });

module.exports = withAndroidRestoredIntentReset;
module.exports.resetRestoredIntent = resetRestoredIntent;
