import { partition } from 'es-toolkit';
import { Skia, type SkPicture } from 'react-native-skia';

import {
  BALL_TILT_DEGREES,
  getCompletionMarkShape,
  GROOVE_TILT_DEGREES,
} from '../../utils/calendar-completion-mark.geometry';
import type { CompletionMark } from '../../utils/calendar-completion-mark.view-model';
import type { PlacedMark } from '../../utils/calendar-grid.geometry';
import { type MarkBrush, recordPicture } from './mark-brush';

const GROOVE_OPACITY = 0.62;
/** 날짜 칸의 `opacity-36`과 같다 */
const FADED_OPACITY = 0.36;

export interface CompletionMarkLook {
  scale: number;
  /** 많은 셋에 들지 못한 카테고리를 묶은 가닥의 색 */
  restColor: string;
  /** 공 위 실 결의 색 */
  grooveColor: string;
}

function recordCompletionMark(mark: CompletionMark, look: CompletionMarkLook): SkPicture {
  const { looseStrands, strandWidth, ball } = getCompletionMarkShape(mark, look.scale);
  const toColor = (color: string | null) => Skia.Color(color ?? look.restColor);

  return recordPicture((brush) => {
    for (const { points, color } of looseStrands) {
      brush.stroke(brush.line(points), { color: toColor(color), width: strandWidth });
    }
    if (ball == null) {
      return;
    }
    brush.drawAt({ x: ball.x, degrees: BALL_TILT_DEGREES }, () =>
      brush.fillBandedCircle(
        ball.radius,
        ball.portions.map((portion) => ({ ...portion, color: toColor(portion.color) })),
      ),
    );
    brush.drawAt({ x: ball.x, degrees: GROOVE_TILT_DEGREES }, () =>
      brush.stroke(brush.curves(ball.grooves), {
        color: Skia.Color(look.grooveColor),
        width: ball.grooveWidth,
        opacity: GROOVE_OPACITY,
      }),
    );
  });
}

/** 하루 모양마다 한 번 그려 두는 그림. 모양이 같은 날은 함께 쓴다 */
export class CompletionMarkPictures {
  readonly #look: CompletionMarkLook;
  readonly #pictures = new Map<string, SkPicture>();

  constructor(look: CompletionMarkLook) {
    this.#look = look;
  }

  readonly get = (mark: CompletionMark): SkPicture => {
    const recorded = this.#pictures.get(mark.key);
    if (recorded != null) {
      return recorded;
    }
    const picture = recordCompletionMark(mark, this.#look);
    this.#pictures.set(mark.key, picture);
    return picture;
  };

  /** 지금 보이는 모양만 남긴다. 체크할 때마다 생기는 지난 모양이 쌓이지 않는다 */
  readonly retain = (marks: readonly CompletionMark[]) => {
    const shownKeys = new Set(marks.map((mark) => mark.key));
    for (const [key, picture] of this.#pictures) {
      if (!shownKeys.has(key)) {
        this.#pictures.delete(key);
        picture.dispose();
      }
    }
  };

  readonly dispose = () => this.retain([]);
}

/** 한 쪽의 표시를 그림 하나로 묶는다. 하루가 바뀌면 그날 그림만 새로 만들고 나머지는 있던 것을 다시 쓴다 */
export function recordPlacedMarks(
  placedMarks: readonly PlacedMark[],
  pictures: CompletionMarkPictures,
): SkPicture {
  const [fadedMarks, clearMarks] = partition(placedMarks, (placed) => placed.isFaded);
  const drawMarks = (brush: MarkBrush, marks: readonly PlacedMark[]) => {
    for (const { x, y, mark } of marks) {
      brush.drawAt({ x, y }, () => brush.drawPicture(pictures.get(mark)));
    }
  };

  return recordPicture((brush) => {
    if (0 < fadedMarks.length) {
      brush.drawFaded(FADED_OPACITY, () => drawMarks(brush, fadedMarks));
    }
    drawMarks(brush, clearMarks);
  });
}
