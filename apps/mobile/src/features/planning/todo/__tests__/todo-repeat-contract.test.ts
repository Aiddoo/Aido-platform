import { todoRepeatSchema as todoRepeatDtoSchema } from '@aido/api/contracts/todo/v1';
import { createDateKey } from '@src/testing/date-key';
import { z } from 'zod';

import repeatLastOccurrenceCases from '../../../../../../../packages/api/test/fixtures/repeat-last-occurrence-cases.json';
import repeatOccurrenceCases from '../../../../../../../packages/api/test/fixtures/repeat-occurrence-cases.json';
import { toRepeat } from '../apis/todo-repeat.mapper';
import { TodoRepeatPolicy } from '../domains/todo-repeat.model';

/** 서버 RepeatRule도 같은 표를 읽는다. 두 구현이 어긋나면 어느 한쪽 테스트가 깨진다 */
const SHARED_OCCURRENCE_CASES = z
  .array(
    z.object({
      name: z.string(),
      startDate: z.iso.date(),
      repeat: todoRepeatDtoSchema,
      through: z.iso.date(),
      expected: z.array(z.iso.date()),
    }),
  )
  .parse(repeatOccurrenceCases);

/** 서버 RepeatRule이 같은 표로 끝까지 센 회차와 비교한다. 미리보기의 간격 점프 걷기를 지킨다 */
const SHARED_LAST_OCCURRENCE_CASES = z
  .array(
    z.object({
      name: z.string(),
      startDate: z.iso.date(),
      repeat: todoRepeatDtoSchema,
      expectedCount: z.int().positive(),
      expectedLast: z.iso.date(),
    }),
  )
  .parse(repeatLastOccurrenceCases);

describe('서버와 같은 회차 표', () => {
  it.each(SHARED_OCCURRENCE_CASES)('$name', ({ startDate, repeat, through, expected }) => {
    // Given
    const rule = toRepeat(repeat);

    // When
    const { dateKeys } = TodoRepeatPolicy.getPreview(
      rule,
      createDateKey(startDate),
      expected.length + 1,
    );

    // Then
    expect(dateKeys.filter((dateKey) => dateKey <= through)).toEqual(expected);
  });
});

describe('서버와 같은 마지막 회차 표', () => {
  it.each(SHARED_LAST_OCCURRENCE_CASES)(
    '$name',
    ({ startDate, repeat, expectedCount, expectedLast }) => {
      // Given
      const rule = toRepeat(repeat);

      // When
      const { count, lastDateKey } = TodoRepeatPolicy.getPreview(rule, createDateKey(startDate), 1);

      // Then
      expect({ count, lastDateKey }).toEqual({
        count: expectedCount,
        lastDateKey: expectedLast,
      });
    },
  );
});
