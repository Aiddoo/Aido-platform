import {
  createPicture,
  PaintStyle,
  type SkCanvas,
  Skia,
  type SkColor,
  type SkPath,
  type SkPicture,
  StrokeCap,
  StrokeJoin,
  TileMode,
} from 'react-native-skia';

import type { MarkCurve, MarkPoint } from '../../utils/calendar-completion-mark.geometry';

/** 색띠 사이를 3배 화면의 반 픽셀만큼 겹쳐 경계가 계단지지 않게 한다 */
const BAND_SEAM_PT = 1 / 6;

interface FillStyle {
  color: SkColor;
  opacity?: number;
}

interface StrokeStyle extends FillStyle {
  width: number;
}

/** 원의 왼쪽 끝 0에서 오른쪽 끝 1까지 가운데 한 구간의 색 */
interface ColorBand {
  color: SkColor;
  start: number;
  end: number;
}

interface Placement extends Partial<MarkPoint> {
  degrees?: number;
  scale?: number;
}

/** 그림 하나를 기록하는 붓. 만든 붓칠·경로·셰이더를 모두 갖고 있다가 기록이 끝나면 놓는다 */
export class MarkBrush {
  readonly #canvas: SkCanvas;
  readonly #builder = Skia.PathBuilder.Make();
  readonly #fill = Skia.Paint();
  readonly #stroke = Skia.Paint();
  readonly #paths: SkPath[] = [];

  constructor(canvas: SkCanvas) {
    this.#canvas = canvas;
    this.#stroke.setStyle(PaintStyle.Stroke);
    this.#stroke.setStrokeCap(StrokeCap.Round);
    this.#stroke.setStrokeJoin(StrokeJoin.Round);
  }

  readonly line = (points: readonly MarkPoint[]): SkPath => {
    this.#builder.addPoly([...points], false);
    return this.#takePath();
  };

  readonly curves = (curves: readonly MarkCurve[]): SkPath => {
    for (const { start, control, end } of curves) {
      this.#builder.moveTo(start.x, start.y).quadTo(control.x, control.y, end.x, end.y);
    }
    return this.#takePath();
  };

  readonly fill = (path: SkPath, style: FillStyle) => {
    this.#setFill(style);
    this.#canvas.drawPath(path, this.#fill);
  };

  /** 가운데가 (0, 0)인 원 */
  readonly fillCircle = (radius: number, style: FillStyle) => {
    this.#setFill(style);
    this.#canvas.drawCircle(0, 0, radius, this.#fill);
  };

  /** 세로로 나눈 색띠로 칠한 원. 조각마다 칠하면 이음새에 바탕이 비치거나 테두리에 앞 색이 번져, 경계가 끊긴 그라데이션으로 한 번에 칠한다 */
  readonly fillBandedCircle = (radius: number, bands: readonly ColorBand[]) => {
    const stops = bands.flatMap(({ color, start, end }) => {
      const seam = Math.min(BAND_SEAM_PT / (radius * 2), (end - start) / 2);
      return [
        { color, position: start + seam },
        { color, position: end - seam },
      ];
    });
    const shader = Skia.Shader.MakeLinearGradient(
      { x: -radius, y: 0 },
      { x: radius, y: 0 },
      stops.map((stop) => stop.color),
      stops.map((stop) => stop.position),
      TileMode.Clamp,
    );
    this.#fill.setAlphaf(1);
    this.#fill.setShader(shader);
    this.#canvas.drawCircle(0, 0, radius, this.#fill);
    this.#fill.setShader(null);
    shader.dispose();
  };

  readonly stroke = (path: SkPath, { color, width, opacity = 1 }: StrokeStyle) => {
    // 색을 넣으면 투명도도 색의 것으로 돌아가 색을 먼저 넣는다
    this.#stroke.setColor(color);
    this.#stroke.setAlphaf(opacity);
    this.#stroke.setStrokeWidth(width);
    this.#canvas.drawPath(path, this.#stroke);
  };

  readonly drawPicture = (picture: SkPicture) => this.#canvas.drawPicture(picture);

  /** 옮기고 돌리고 키운 자리에서 그린 뒤 원래 자리로 돌아온다 */
  readonly drawAt = ({ x = 0, y = 0, degrees = 0, scale = 1 }: Placement, draw: () => void) => {
    this.#canvas.save();
    this.#canvas.translate(x, y);
    this.#canvas.rotate(degrees, 0, 0);
    this.#canvas.scale(scale, scale);
    draw();
    this.#canvas.restore();
  };

  /** 여러 그림을 한 겹에 모아 함께 흐리게 한다 */
  readonly drawFaded = (opacity: number, draw: () => void) => {
    this.#fill.setAlphaf(opacity);
    this.#canvas.saveLayer(this.#fill);
    draw();
    this.#canvas.restore();
  };

  readonly dispose = () => {
    for (const path of this.#paths) {
      path.dispose();
    }
    this.#builder.dispose();
    this.#fill.dispose();
    this.#stroke.dispose();
  };

  readonly #takePath = (): SkPath => {
    const path = this.#builder.detach();
    this.#paths.push(path);
    return path;
  };

  readonly #setFill = ({ color, opacity = 1 }: FillStyle) => {
    this.#fill.setColor(color);
    this.#fill.setAlphaf(opacity);
  };
}

/** 붓을 빌려주고 기록이 끝나면 놓는다. 돌려준 그림은 부른 쪽이 놓는다 */
export function recordPicture(draw: (brush: MarkBrush) => void): SkPicture {
  return createPicture((canvas) => {
    const brush = new MarkBrush(canvas);
    draw(brush);
    brush.dispose();
  });
}
