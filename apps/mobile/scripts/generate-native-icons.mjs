import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import sharp from 'sharp';

import { NATIVE_ICON_IMAGES } from './native-icon-images.mjs';

const root = resolve(import.meta.dirname, '..');

/** 네이티브 바는 이미지를 한 색으로 칠한다. 옅은 면이 남으면 선과 같은 색으로 메워진다 */
function removeFace(svg) {
  return svg.replace('fill="#FF6B43"', 'fill="none"');
}

for (const { sourcePath, outputPath, size, density } of NATIVE_ICON_IMAGES) {
  const source = removeFace(await readFile(resolve(root, sourcePath), 'utf8'));
  const png = await sharp(Buffer.from(source), { density }).resize(size, size).png().toBuffer();
  await mkdir(dirname(resolve(root, outputPath)), { recursive: true });
  await writeFile(resolve(root, outputPath), png);
}
console.log(`공용 SVG에서 네이티브 아이콘 ${NATIVE_ICON_IMAGES.length}개를 생성했습니다.`);
