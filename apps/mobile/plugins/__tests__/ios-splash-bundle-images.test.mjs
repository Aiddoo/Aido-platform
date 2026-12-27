import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { listSplashBundleImages } = require('../withIosSplashBundleImages.js');

const LIGHT_IMAGES = [
  { idiom: 'universal', filename: 'image.png', scale: '1x' },
  { idiom: 'universal', filename: 'image@2x.png', scale: '2x' },
  { idiom: 'universal', filename: 'image@3x.png', scale: '3x' },
];
const BUNDLE_IMAGES = [
  { source: 'image@2x.png', bundled: 'SplashScreenLogo@2x.png' },
  { source: 'image@3x.png', bundled: 'SplashScreenLogo@3x.png' },
];

test('두 배율 그림을 시작 화면이 찾는 이름으로 번들에 둔다', () => {
  assert.deepEqual(listSplashBundleImages(JSON.stringify({ images: LIGHT_IMAGES })), BUNDLE_IMAGES);
});

test('다크 모드와 아이패드 그림이 섞여도 기본 그림을 고른다', () => {
  const images = [
    {
      idiom: 'universal',
      appearances: [{ appearance: 'luminosity', value: 'dark' }],
      filename: 'dark_image@2x.png',
      scale: '2x',
    },
    { idiom: 'ipad', filename: 'tablet_image@2x.png', scale: '2x' },
    ...LIGHT_IMAGES,
  ];

  assert.deepEqual(listSplashBundleImages(JSON.stringify({ images })), BUNDLE_IMAGES);
});

test('한 배율이라도 없으면 prebuild를 멈춘다', () => {
  const images = LIGHT_IMAGES.filter(({ scale }) => scale !== '3x');

  assert.throws(() => listSplashBundleImages(JSON.stringify({ images })), /3x 그림이 없습니다/);
});
