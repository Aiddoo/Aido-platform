const { AndroidConfig, withAndroidColors, withAndroidStyles } = require('expo/config-plugins');

const COLOR_NAME = 'colorAccent';

/**
 * AppCompat falls back to teal when the theme has no `colorAccent`, and native views that React
 * does not style (the header search field's cursor, date and time dialogs) show it.
 */
const withAndroidAccentColor = (config, { color }) => {
  const withColor = withAndroidColors(config, (config) => {
    config.modResults = AndroidConfig.Colors.assignColorValue(config.modResults, {
      name: COLOR_NAME,
      value: color,
    });
    return config;
  });

  return withAndroidStyles(withColor, (config) => {
    config.modResults = AndroidConfig.Styles.assignStylesValue(config.modResults, {
      add: true,
      name: COLOR_NAME,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      value: `@color/${COLOR_NAME}`,
    });
    return config;
  });
};

module.exports = withAndroidAccentColor;
