import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { mapValues, omit } from 'es-toolkit';

import { WIDGET_ON_HERO_COLORS, WIDGET_PALETTES } from '../constants/widget.constants';

const APP_ROOT = join(__dirname, '../../../../..');
const globalCss = readFileSync(join(APP_ROOT, 'global.css'), 'utf8');
const iosWidget = readFileSync(join(__dirname, 'widgets.ios.tsx'), 'utf8');

/** 한 해 달력의 점은 앱에서도 토큰이 아니라 그림의 색이다 */
const DOT_COLORS = ['dotPast', 'dotUpcoming', 'dotComplete', 'dotToday'] as const;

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
  [Theme in keyof typeof WIDGET_PALETTES]: Record<
    Exclude<keyof (typeof WIDGET_PALETTES)[Theme], (typeof DOT_COLORS)[number]>,
    string
  >;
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
    expect(omit(WIDGET_PALETTES[theme], DOT_COLORS)).toEqual(tokenColors);
  });

  it('격리된 iOS 위젯에 적은 색도 같은 값이다', () => {
    // When
    // 두 화면에서 같은 색은 한 번만 적는다
    const writtenColors = Array.from(
      iosWidget.matchAll(/(\w+): (?:isDark \? '(#[\dA-F]{6})' : )?'(#[\dA-F]{6})'/g),
      ([, name = '', dark, light]) => [name, { dark: dark ?? light, light }] as const,
    );
    // 색을 입힌 화면의 값이 뒤에 또 있어 먼저 적은 것을 본다
    const colors = new Map(writtenColors.toReversed());
    const [onHeroButton] = Array.from(
      iosWidget.matchAll(/onHeroButton: '(#[\dA-F]{6})'/g),
      ([, hex]) => hex,
    );

    // Then
    expect(mapValues(WIDGET_PALETTES.light, (_, name) => colors.get(name))).toEqual(
      mapValues(WIDGET_PALETTES.light, (light, name) => ({
        light,
        dark: WIDGET_PALETTES.dark[name],
      })),
    );
    expect(onHeroButton).toBe(WIDGET_ON_HERO_COLORS.buttonIcon);
  });
});
