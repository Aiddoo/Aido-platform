import {
  createCategoryCompletion,
  createDailyCompletion,
} from '../__tests__/daily-completion.fixtures';
import {
  type CompletionMarkShape,
  getCompletionMarkShape,
  type MarkPoint,
} from './calendar-completion-mark.geometry';
import { getCompletionMark } from './calendar-completion-mark.view-model';

const HALF_MARK_WIDTH = 15;
const ROUNDING_PT = 0.01;

/** `[전체, 끝낸 수]`를 색이 다른 카테고리마다 하나씩 준다 */
function getShape(counts: readonly (readonly [number, number])[], scale = 1): CompletionMarkShape {
  const mark = getCompletionMark(
    createDailyCompletion({
      date: '2026-12-25',
      categoryBreakdown: counts.map(([totalTodos, completedTodos], index) =>
        createCategoryCompletion({
          categoryId: index + 1,
          color: `#00000${index + 1}`,
          totalTodos,
          completedTodos,
        }),
      ),
    }),
  );
  if (mark == null) {
    throw new Error('할 일이 있는 날에 표시가 없다');
  }
  return getCompletionMarkShape(mark, scale);
}

const getLeft = (points: readonly MarkPoint[]) => Math.min(...points.map((point) => point.x));
const getRight = (points: readonly MarkPoint[]) => Math.max(...points.map((point) => point.x));

describe('getCompletionMarkShape', () => {
  it('하나도 끝내지 않은 날은 공 없이 카테고리마다 풀린 실만 있고 앞 가닥의 끝에서 다음 가닥이 시작한다', () => {
    // When
    const { looseStrands, ball } = getShape([
      [2, 0],
      [1, 0],
    ]);

    // Then
    const [first, second] = looseStrands;
    expect(ball).toBeNull();
    expect(looseStrands.map((strand) => strand.color)).toEqual(['#000001', '#000002']);
    expect(first?.points.at(-1)).toEqual(second?.points[0]);
  });

  it('모두 끝낸 날은 풀린 실 없이 가운데에 놓인 공이고, 끝낸 수만큼 폭을 나눈다', () => {
    // When
    const { looseStrands, ball } = getShape([
      [3, 3],
      [1, 1],
    ]);

    // Then
    expect(looseStrands).toEqual([]);
    expect(ball).toMatchObject({
      x: 0,
      portions: [
        { color: '#000001', start: 0, end: 0.75 },
        { color: '#000002', start: 0.75, end: 1 },
      ],
    });
  });

  it('섞인 날은 끝낸 카테고리만 공에, 남은 카테고리만 풀린 실에 있다', () => {
    // When
    const { looseStrands, ball } = getShape([
      [2, 2],
      [3, 1],
      [1, 0],
    ]);

    // Then
    expect(ball?.portions.map((portion) => portion.color)).toEqual(['#000001', '#000002']);
    expect(looseStrands.map((strand) => strand.color)).toEqual(['#000002', '#000003']);
  });

  it('많이 끝낼수록 공이 크다', () => {
    // When
    const radii = [1, 2, 3, 4].map(
      (completedTodos) => getShape([[4, completedTodos]]).ball?.radius ?? 0,
    );

    // Then
    expect(radii).toEqual([...radii].sort((a, b) => a - b));
    expect(new Set(radii).size).toBe(radii.length);
  });

  it.each([
    { name: '한 개', counts: [[1, 0]] as const },
    { name: '1,204개 중 하나만 끝냄', counts: [[1204, 1]] as const },
    { name: '1,204개 중 하나만 남음', counts: [[1204, 1203]] as const },
    {
      name: '네 가지가 섞임',
      counts: [
        [1, 1],
        [50, 0],
        [3, 2],
        [1, 0],
      ] as const,
    },
  ])('$name이어도 표시의 폭을 넘지 않고 좌표가 모두 수다', ({ counts }) => {
    // When
    const { looseStrands, ball } = getShape(counts);

    // Then
    const points = looseStrands.flatMap((strand) => strand.points);
    const left = ball == null ? getLeft(points) : ball.x - ball.radius;
    expect(points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
    expect(-HALF_MARK_WIDTH - ROUNDING_PT).toBeLessThanOrEqual(left);
    expect(getRight(points)).toBeLessThanOrEqual(HALF_MARK_WIDTH + ROUNDING_PT);
  });
});
