import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import sharp from 'sharp';

import { NATIVE_ICON_IMAGES } from './native-icon-images.mjs';

const root = resolve(import.meta.dirname, '..');

const FACE_FILL = 'fill="#FF6B43"';

/** 네이티브 바는 이미지를 한 색으로 칠하고 투명도만 남긴다. 면은 `--accent-face`와 같은 투명도로 옅게 둔다 */
function paintFace(svg, hasFace) {
  return svg.replace(FACE_FILL, hasFace ? `${FACE_FILL} fill-opacity="0.32"` : 'fill="none"');
}

for (const { sourcePath, outputPath, size, density, hasFace } of NATIVE_ICON_IMAGES) {
  const source = paintFace(await readFile(resolve(root, sourcePath), 'utf8'), hasFace);
  const png = await sharp(Buffer.from(source), { density }).resize(size, size).png().toBuffer();
  await mkdir(dirname(resolve(root, outputPath)), { recursive: true });
  await writeFile(resolve(root, outputPath), png);
}
console.log(`공용 SVG에서 네이티브 아이콘 ${NATIVE_ICON_IMAGES.length}개를 생성했습니다.`);
