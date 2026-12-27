import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { TEXT_METRICS } from '@src/shared/ui/text/text-metrics';
import { difference, mapValues } from 'es-toolkit';

const APP_ROOT = join(__dirname, '../../..');
const HEROUI_COMPONENT_STYLES = join(
  APP_ROOT,
  'node_modules/heroui-native/lib/module/styles/components',
);

const globalCss = readFileSync(join(APP_ROOT, 'global.css'), 'utf8');

function readHeroUIComponentCss() {
  return readdirSync(HEROUI_COMPONENT_STYLES)
    .map((file) => readFileSync(join(HEROUI_COMPONENT_STYLES, file), 'utf8'))
    .join('\n');
}

function readClassNames(css: string) {
  return new Set(
    Array.from(css.matchAll(/^\s*\.([\w-]+) \{/gm), ([, className = '']) => className),
  );
}

function readPixels(name: string) {
  return Number(new RegExp(`${name}: ([\\d.]+)px;`).exec(globalCss)?.[1]);
}

/** 최상위 블록은 줄 맨 앞의 `}`로 끝난다(Oxfmt) */
function readTopLevelBlock(header: string) {
  const start = globalCss.indexOf(`\n${header} {\n`);
  return start === -1 ? '' : globalCss.slice(start, globalCss.indexOf('\n}', start));
}

/** 빌드가 알려 주지 않고 조용히 풀리는 이음매만 본다 */
describe('global.css', () => {
  it('부품 구역이 고치는 클래스는 설치된 heroui-native에 있다', () => {
    // Given
    const overridden = readClassNames(readTopLevelBlock('@layer components'));
    const provided = readClassNames(readHeroUIComponentCss());

    // When
    const missing = difference([...overridden], [...provided]);

    // Then
    expect(overridden.size).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it('heroui가 섞어 만드는 색은 useThemeColor가 읽는 static 구역에서 덮는다', () => {
    // Given
    const mixedColors = [
      '--color-accent-soft',
      '--color-accent-soft-foreground',
      '--color-danger-soft-foreground',
    ];

    // When
    const staticTheme = readTopLevelBlock('@theme inline static');

    // Then
    expect(mixedColors.filter((name) => !staticTheme.includes(`${name}: `))).toEqual([]);
  });

  it('글자 크기와 줄 높이는 칸을 재는 TEXT_METRICS와 같다', () => {
    // Given
    const metrics = TEXT_METRICS;

    // When
    const cssMetrics = mapValues(metrics, (_, size) => ({
      fontSize: readPixels(`--text-${size}`),
      lineHeight: readPixels(`--text-${size}--line-height`),
    }));

    // Then
    expect(cssMetrics).toEqual(metrics);
  });
});
