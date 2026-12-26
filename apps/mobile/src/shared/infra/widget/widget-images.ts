import seatedCatImage from '@assets/images/mascot/mascot-seated.webp';
import { DAY_MS, DAYS_PER_WEEK } from '@src/shared/constants/time-units';
import { getNowInstant } from '@src/shared/date/clock';
import { toEpochMs } from '@src/shared/date/instant';
import { Asset } from 'expo-asset';
import { Directory, File } from 'expo-file-system';
import { widgetsDirectory } from 'expo-widgets';
import { PaintStyle, Skia } from 'react-native-skia';

/** 그림을 바꾸면 이름도 바꾼다. 같은 이름이 있으면 다시 옮기지 않는다 */
const CAT_FILE_NAME = 'aido-widget-cat-1.webp';
const DOTS_FILE_PREFIX = 'aido-widget-dots-1-';

/** 한 달은 많아야 여섯 줄이다 */
const DOT_ROW_COUNT = 6;
const DOT_CELL_SIZE = 10;
const DOT_RADIUS = 3;
const RING_RADIUS = 3.5;
const RING_WIDTH = 2;
/** 가장 큰 위젯에서도 한 칸이 30px을 넘지 않는다 */
const DOT_IMAGE_SCALE = 3;

interface DotsDrawing {
  /** 첫 줄 첫 칸부터 센 자리. 한 줄은 일곱 칸이다 */
  cells: readonly number[];
  shape: 'dot' | 'ring';
}

/** 위젯은 앱 번들의 그림을 읽지 못해 위젯 폴더로 옮긴 파일을 준다. 그림은 꾸밈이라 옮기지 못하면 null이다 */
async function getCatUri(): Promise<string | null> {
  if (!widgetsDirectory) {
    return null;
  }
  try {
    const target = new File(widgetsDirectory, CAT_FILE_NAME);
    if (target.exists) {
      return target.uri;
    }
    const { localUri } = await Asset.fromModule(seatedCatImage).downloadAsync();
    if (localUri == null) {
      return null;
    }
    await new File(localUri).copy(target);
    return target.uri;
  } catch {
    return null;
  }
}

/** 색은 위젯이 입히도록 자리만 흰색으로 그린다. 이름이 그린 칸을 뜻해 같은 달은 다시 그리지 않는다 */
function getDotsUri({ cells, shape }: DotsDrawing): string | null {
  if (!widgetsDirectory) {
    return null;
  }
  try {
    const cellBits = cells.reduce((bits, cell) => bits + 2 ** cell, 0);
    const file = new File(
      widgetsDirectory,
      `${DOTS_FILE_PREFIX}${shape}-${cellBits.toString(36)}.png`,
    );
    if (file.exists) {
      return file.uri;
    }
    const png = drawDots({ cells, shape });
    if (png == null) {
      return null;
    }
    file.writeSync(png);
    return file.uri;
  } catch {
    return null;
  }
}

function drawDots({ cells, shape }: DotsDrawing): Uint8Array | null {
  const surface = Skia.Surface.Make(
    DAYS_PER_WEEK * DOT_CELL_SIZE * DOT_IMAGE_SCALE,
    DOT_ROW_COUNT * DOT_CELL_SIZE * DOT_IMAGE_SCALE,
  );
  if (surface == null) {
    return null;
  }
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color('white'));
  if (shape === 'ring') {
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeWidth(RING_WIDTH);
  }

  const canvas = surface.getCanvas();
  canvas.scale(DOT_IMAGE_SCALE, DOT_IMAGE_SCALE);
  for (const cell of cells) {
    canvas.drawCircle(
      ((cell % DAYS_PER_WEEK) + 0.5) * DOT_CELL_SIZE,
      (Math.floor(cell / DAYS_PER_WEEK) + 0.5) * DOT_CELL_SIZE,
      shape === 'ring' ? RING_RADIUS : DOT_RADIUS,
      paint,
    );
  }
  return surface.makeImageSnapshot().encodeToBytes();
}

/** 위젯이 앞서 받은 타임라인을 마저 그릴 수 있게 하루가 지난 것만 지운다 */
function removeUnusedDots(usedUris: readonly string[]): void {
  if (!widgetsDirectory) {
    return;
  }
  const keepUntil = toEpochMs(getNowInstant()) - DAY_MS;
  try {
    for (const entry of new Directory(widgetsDirectory).list()) {
      const isUnusedDots =
        entry instanceof File &&
        entry.name.startsWith(DOTS_FILE_PREFIX) &&
        !usedUris.includes(entry.uri);
      if (isUnusedDots && (entry.modificationTime ?? keepUntil) < keepUntil) {
        entry.delete();
      }
    }
  } catch {
    // 남은 그림은 다음 쓰기에서 다시 지운다
  }
}

export const widgetImages = { getCatUri, getDotsUri, removeUnusedDots };
