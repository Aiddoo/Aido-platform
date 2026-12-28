import { createPreparedPlanRequest } from './plan-request.model';

describe('createPreparedPlanRequest', () => {
  it('같은 내용을 다시 보내면 처음 키를 다시 쓴다', () => {
    // Given
    let count = 0;
    const createIdempotencyKey = () => `key-${++count}`;
    const first = createPreparedPlanRequest({
      previous: null,
      input: { text: '장보기' },
      createIdempotencyKey,
    });

    // When
    const retry = createPreparedPlanRequest({
      previous: first,
      input: { text: '장보기' },
      createIdempotencyKey,
    });

    // Then
    expect(retry.idempotencyKey).toBe('key-1');
  });

  it('내용을 고쳐 보내면 새 키를 만든다', () => {
    // Given
    let count = 0;
    const createIdempotencyKey = () => `key-${++count}`;
    const first = createPreparedPlanRequest({
      previous: null,
      input: { text: '장보기' },
      createIdempotencyKey,
    });

    // When
    const edited = createPreparedPlanRequest({
      previous: first,
      input: { text: '장보기 우유' },
      createIdempotencyKey,
    });

    // Then
    expect(edited.idempotencyKey).toBe('key-2');
  });
});
