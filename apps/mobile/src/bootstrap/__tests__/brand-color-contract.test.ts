import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { WIDGET_BRAND_COLOR } from '@src/features/device/widget/constants/widget.constants';
import { DEFAULT_CATEGORY_COLOR } from '@src/features/planning/category/constants/todo-category.constants';

const APP_ROOT = join(__dirname, '../../..');

function readAppFile(path: string) {
  return readFileSync(join(APP_ROOT, path), 'utf8');
}

function readHexColors(source: string, pattern: RegExp) {
  return Array.from(source.matchAll(pattern), ([, hex = '']) => hex.toUpperCase());
}

/** 서로 import할 수 없는 자리(Expo 설정·격리된 iOS 위젯)에 같은 브랜드 주황을 따로 적는다. 앱 안 주황(`--accent`)은 다른 값이다 */
describe('브랜드 주황', () => {
  it('앱 아이콘과 위젯·기본 카테고리 색이 한 값이다', () => {
    // Given
    const [appConfig] = readHexColors(
      readAppFile('app.config.ts'),
      /const BRAND_COLOR = '(#[\dA-Fa-f]{6})'/g,
    );
    const [iosWidget] = readHexColors(
      readAppFile('src/features/device/widget/components/widgets.ios.tsx'),
      /brand: '(#[\dA-Fa-f]{6})'/g,
    );

    // When
    const brandColors = {
      appConfig,
      iosWidget,
      androidWidget: WIDGET_BRAND_COLOR,
    };

    // Then
    expect(brandColors).toEqual({
      appConfig: DEFAULT_CATEGORY_COLOR,
      iosWidget: DEFAULT_CATEGORY_COLOR,
      androidWidget: DEFAULT_CATEGORY_COLOR,
    });
  });
});

describe('스플래시 바탕', () => {
  it('이어지는 로그인 첫 화면의 바탕과 라이트·다크 모두 같은 색이다', () => {
    // Given
    const heroColors = readHexColors(
      readAppFile('global.css'),
      /--accent-hero: (#[\dA-Fa-f]{6});/g,
    );

    // When
    const splashColors = readHexColors(
      /const SPLASH_COLORS = .+;/.exec(readAppFile('app.config.ts'))?.[0] ?? '',
      /'(#[\dA-Fa-f]{6})'/g,
    );

    // Then
    expect(splashColors).toHaveLength(2);
    expect(splashColors).toEqual(heroColors);
  });
});
