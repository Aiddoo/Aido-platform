import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { mapValues } from 'es-toolkit';

import { WIDGET_ON_HERO_COLORS, WIDGET_PALETTES } from '../constants/widget.constants';

const APP_ROOT = join(__dirname, '../../../../..');
const globalCss = readFileSync(join(APP_ROOT, 'global.css'), 'utf8');
const iosWidget = readFileSync(join(__dirname, 'widgets.ios.tsx'), 'utf8');

/** 위젯 색 이름과 짝인 토큰. 어두운 화면의 종이는 앱에서 떠 있는 면과 같은 색이다 */
const TOKENS = {
  light: {
    paper: 'background',
    ink: 'foreground',
    muted: 'muted',
    hero: 'accent-hero',
    today: 'accent-soft-foreground',
    band: 'accent-soft',
    bandInk: 'accent-soft-foreground',
    fill: 'default',
    line: 'separator',
  },
  dark: {
    paper: 'overlay',
    ink: 'foreground',
    muted: 'muted',
    hero: 'accent-hero',
    today: 'accent-hero',
    band: 'accent-soft',
    bandInk: 'accent-soft-foreground',
    fill: 'default',
    line: 'separator',
  },
} as const satisfies {
  [Theme in keyof typeof WIDGET_PALETTES]: Record<keyof (typeof WIDGET_PALETTES)[Theme], string>;
};

/** 밝은 화면이 먼저, 어두운 화면이 다음에 나온다 */
function readToken(theme: keyof typeof TOKENS, token: string) {
  const values = Array.from(
    globalCss.matchAll(new RegExp(`^ +--${token}: (#[\\da-f]{6});`, 'gim')),
    ([, hex = '']) => hex.toUpperCase(),
  );
  return theme === 'light' ? values.at(0) : values.at(-1);
}

describe('위젯 색', () => {
  it.each(['light', 'dark'] as const)('%s 색은 앱 토큰과 같은 값이다', (theme) => {
    // When
    const tokenColors = mapValues(TOKENS[theme], (token) => readToken(theme, token));

    // Then
    expect(WIDGET_PALETTES[theme]).toEqual(tokenColors);
  });

  it('격리된 iOS 위젯에 적은 색도 같은 값이다', () => {
    // When
    const themedColors = Array.from(
      iosWidget.matchAll(/(\w+): isDark \? '(#[\dA-F]{6})' : '(#[\dA-F]{6})'/g),
      ([, name = '', dark, light]) => [name, { dark, light }] as const,
    );
    const [onHeroButton] = Array.from(
      iosWidget.matchAll(/onHeroButton: '(#[\dA-F]{6})'/g),
      ([, hex]) => hex,
    );

    // Then
    expect(Object.fromEntries(themedColors)).toEqual(
      mapValues(WIDGET_PALETTES.light, (light, name) => ({
        light,
        dark: WIDGET_PALETTES.dark[name],
      })),
    );
    expect(onHeroButton).toBe(WIDGET_ON_HERO_COLORS.buttonIcon);
  });
});
