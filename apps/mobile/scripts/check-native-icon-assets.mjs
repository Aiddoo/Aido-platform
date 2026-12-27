import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';

import { PROFILE_ICON_KEYS } from '@aido/api/vocabulary';
import sharp from 'sharp';

import { NATIVE_ICON_IMAGES } from './native-icon-images.mjs';

const root = resolve(import.meta.dirname, '..');
const APP_ICON_SIZE = 1024;
const MAX_APP_ICON_BYTES = 400 * 1024;
// Android 적응형 아이콘은 108dp 가운데 지름 66dp 원 안만 어느 모양에서도 잘리지 않는다
const ADAPTIVE_SAFE_RADIUS = (APP_ICON_SIZE * 66) / 108 / 2;
const ANDROID_MAX_DENSITY = 4;
const VISIBLE_ALPHA = 128;

async function readAppIcon(path, { isOpaque }) {
  const file = resolve(root, path);
  const metadata = await sharp(file).metadata();
  const { size } = await stat(file);
  assert.equal(metadata.format, 'png', `${path}는 PNG여야 합니다.`);
  assert.equal(metadata.width, APP_ICON_SIZE, `${path} 너비가 ${APP_ICON_SIZE}px이어야 합니다.`);
  assert.equal(metadata.height, APP_ICON_SIZE, `${path} 높이가 ${APP_ICON_SIZE}px이어야 합니다.`);
  assert.equal(metadata.space, 'srgb', `${path}는 sRGB여야 합니다.`);
  assert.equal(
    metadata.hasAlpha,
    !isOpaque,
    `${path}는 ${isOpaque ? '불투명해야' : '투명 바탕이어야'} 합니다.`,
  );
  assert.ok(size <= MAX_APP_ICON_BYTES, `${path}가 ${MAX_APP_ICON_BYTES}바이트를 넘습니다.`);
  return sharp(file).ensureAlpha().raw().toBuffer();
}

function listPixels(data) {
  return Array.from({ length: APP_ICON_SIZE ** 2 }, (_, index) => {
    const [red, green, blue, alpha] = data.subarray(index * 4, index * 4 + 4);
    return {
      x: index % APP_ICON_SIZE,
      y: Math.floor(index / APP_ICON_SIZE),
      red,
      green,
      blue,
      alpha,
    };
  });
}

async function checkIosIcon({ light, dark, tinted }) {
  await readAppIcon(light, { isOpaque: true });
  await readAppIcon(dark, { isOpaque: false });
  const tintedPixels = listPixels(await readAppIcon(tinted, { isOpaque: true }));
  assert.ok(
    tintedPixels.every(({ red, green, blue }) => red === green && green === blue),
    `${tinted}는 시스템이 색을 입히므로 회색조여야 합니다.`,
  );
}

async function checkAdaptiveLayer(path) {
  const center = APP_ICON_SIZE / 2;
  const visible = listPixels(await readAppIcon(path, { isOpaque: false })).filter(
    ({ alpha }) => alpha >= VISIBLE_ALPHA,
  );
  assert.ok(
    visible.every(({ x, y }) => Math.hypot(x - center, y - center) <= ADAPTIVE_SAFE_RADIUS + 1),
    `${path} 그림이 Android 안전 영역 밖으로 나갑니다.`,
  );
  return visible;
}

const config = JSON.parse(
  execFileSync('pnpm', ['exec', 'expo', 'config', '--type', 'public', '--json'], {
    cwd: root,
    env: { ...process.env, APP_ENV: 'development' },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }),
);
const packageJson = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const splashYarn = JSON.parse(
  await readFile(resolve(root, 'src/shared/constants/splash-yarn.json'), 'utf8'),
);
const iconPlugin = config.plugins.find(
  (plugin) => Array.isArray(plugin) && plugin[0] === 'expo-quick-actions/icon/plugin',
);
assert.ok(iconPlugin, '네이티브 아이콘 플러그인이 필요합니다.');
assert.equal(config.version, packageJson.version, '네이티브 버전은 package.json과 같아야 합니다.');
assert.equal(
  config.ios.infoPlist.UIViewControllerBasedStatusBarAppearance,
  true,
  'Expo Router의 화면별 상태 표시줄을 iOS ViewController가 관리해야 합니다.',
);
assert.equal(
  config.runtimeVersion.policy,
  'fingerprint',
  '네이티브 변경은 새 런타임으로 배포해야 합니다.',
);
assert.deepEqual(
  Object.keys(iconPlugin[1]),
  PROFILE_ICON_KEYS.filter((key) => key !== 'default'),
  '공유 키의 순서와 네이티브 등록이 일치해야 합니다.',
);

for (const icon of [config.ios.icon, ...Object.values(iconPlugin[1]).map(({ image }) => image)]) {
  await checkIosIcon(icon);
}
const { foregroundImage, monochromeImage } = config.android.adaptiveIcon;
await checkAdaptiveLayer(foregroundImage);
const monochrome = await checkAdaptiveLayer(monochromeImage);
assert.ok(
  monochrome.every(({ red, green, blue }) => red === 255 && green === 255 && blue === 255),
  `${monochromeImage}는 흰색 한 가지여야 합니다.`,
);

const splashPath = 'assets/images/splash-icon.png';
const splash = await sharp(resolve(root, splashPath)).metadata();
assert.equal(splash.width, splash.height, `${splashPath}는 정사각이어야 합니다.`);
assert.equal(splash.hasAlpha, true, `${splashPath}는 투명 바탕이어야 합니다.`);
assert.ok(
  splash.width >= splashYarn.diameter * ANDROID_MAX_DENSITY,
  `${splashPath}가 가장 촘촘한 화면에서 늘어나 흐려집니다.`,
);

for (const { outputPath, size } of NATIVE_ICON_IMAGES) {
  const metadata = await sharp(resolve(root, outputPath)).metadata();
  assert.equal(metadata.width, size, `${outputPath} 너비가 ${size}px이어야 합니다.`);
  assert.equal(metadata.height, size, `${outputPath} 높이가 ${size}px이어야 합니다.`);
  assert.equal(metadata.hasAlpha, true, `${outputPath} 아이콘은 투명 배경이어야 합니다.`);
}
console.log(
  `앱 아이콘 ${PROFILE_ICON_KEYS.length}종과 스플래시, 탭·헤더 이미지 ${NATIVE_ICON_IMAGES.length}개의 네이티브 에셋 검증을 통과했습니다.`,
);
