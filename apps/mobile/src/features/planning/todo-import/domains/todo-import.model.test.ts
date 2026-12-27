import type { TodoImportStatus } from '@aido/api/vocabulary';
import { toInstant } from '@src/shared/date/instant';

import { createTodoImport, IMPORT_ID } from '../__tests__/todo-import.fixtures';
import { calculateLastUndoDate, rememberTodoImportId, TodoImportPolicy } from './todo-import.model';

const PREVIOUS_IMPORT_ID = 'clz7x5p8k0010qz0z8z8z8z8a';
const OLDEST_IMPORT_ID = 'clz7x5p8k0010qz0z8z8z8z8b';
const NEWEST_IMPORT_ID = 'clz7x5p8k0010qz0z8z8z8z8c';

describe('TodoImportPolicy', () => {
  const NOW = toInstant('2026-11-24T03:00:00.000Z');

  describe('getStage', () => {
    it.each([
      { status: 'UPLOADING', failureReason: null, expected: 'processing' },
      { status: 'QUEUED', failureReason: null, expected: 'processing' },
      { status: 'RUNNING', failureReason: null, expected: 'processing' },
      { status: 'COMPLETED', failureReason: null, expected: 'finished' },
      { status: 'UNDOING', failureReason: null, expected: 'finished' },
      { status: 'UNDONE', failureReason: null, expected: 'finished' },
      { status: 'FAILED', failureReason: 'MATERIALIZATION_FAILED', expected: 'failed' },
      { status: 'FAILED', failureReason: 'STALLED', expected: 'failed' },
      { status: 'FAILED', failureReason: null, expected: 'failed' },
      { status: 'FAILED', failureReason: 'UNDO_FAILED', expected: 'undoFailed' },
      { status: 'CANCELED', failureReason: null, expected: 'stopped' },
      { status: 'ABANDONED', failureReason: null, expected: 'stopped' },
    ] as const)(
      '$status(실패 이유 $failureReason)는 $expected 단계다',
      ({ status, failureReason, expected }) => {
        // Given
        const todoImport = createTodoImport({ status, failureReason });

        // When
        const stage = TodoImportPolicy.getStage(todoImport);

        // Then
        expect(stage).toBe(expected);
      },
    );
  });

  describe('isTerminal', () => {
    it.each<[string, TodoImportStatus, boolean]>([
      ['일정을 보내는 중은 아직 끝나지 않았다', 'UPLOADING', false],
      ['차례를 기다리는 중은 아직 끝나지 않았다', 'QUEUED', false],
      ['할 일을 만드는 중은 아직 끝나지 않았다', 'RUNNING', false],
      ['되돌리는 중은 아직 끝나지 않았다', 'UNDOING', false],
      ['다 만들었으면 끝났다', 'COMPLETED', true],
      ['실패했으면 끝났다', 'FAILED', true],
      ['취소했으면 끝났다', 'CANCELED', true],
      ['보내다 버려 뒀으면 끝났다', 'ABANDONED', true],
      ['되돌렸으면 끝났다', 'UNDONE', true],
    ])('%s', (_case, status, expected) => {
      // Given
      const todoImport = createTodoImport({ status });

      // When
      const isTerminal = TodoImportPolicy.isTerminal(todoImport);

      // Then
      expect(isTerminal).toBe(expected);
    });
  });

  describe('canUndo', () => {
    // 되돌릴 수 있는지는 서버가 정해 기한(undoableUntil)으로만 알려 준다. 앱은 상태·수를 다시 보지 않는다
    it.each([
      ['완료이고 기한 전이면 되돌린다', 'COMPLETED', '2026-12-01T00:00:00.000Z', true],
      [
        '만들다 멈춰도 기한 전이면 만든 할 일을 되돌린다',
        'FAILED',
        '2026-12-01T00:00:00.000Z',
        true,
      ],
      ['기한이 지금이면 지났다', 'COMPLETED', '2026-11-24T03:00:00.000Z', false],
      ['기한이 없으면(모두 이미 가져온 일정·되돌리는 중) 되돌릴 수 없다', 'COMPLETED', null, false],
    ] as const)('%s', (_case, status, undoableUntil, expected) => {
      // Given
      const todoImport = createTodoImport({
        status,
        undoableUntil: undoableUntil == null ? null : toInstant(undoableUntil),
      });

      // When
      const canUndo = TodoImportPolicy.canUndo(todoImport, NOW);

      // Then
      expect(canUndo).toBe(expected);
    });
  });

  describe('findLastUndoDate', () => {
    it('서버가 준 기한을 사용자의 시간대 날짜로 알린다', () => {
      // Given
      const todoImport = createTodoImport({
        status: 'COMPLETED',
        undoableUntil: toInstant('2026-12-01T01:00:00.000Z'),
      });

      // When
      const lastUndoDate = TodoImportPolicy.findLastUndoDate(todoImport, 'Asia/Seoul');

      // Then
      expect(lastUndoDate).toBe('2026-12-01');
    });

    it('서버가 기한을 주지 않으면 마지막 날도 없다', () => {
      // Given
      const todoImport = createTodoImport({ status: 'UNDONE', undoableUntil: null });

      // When
      const lastUndoDate = TodoImportPolicy.findLastUndoDate(todoImport, 'Asia/Seoul');

      // Then
      expect(lastUndoDate).toBeNull();
    });
  });

  describe('canCancel', () => {
    it('업로드 중에만 멈출 수 있다', () => {
      // When
      const canCancelUploading = TodoImportPolicy.canCancel(
        createTodoImport({ status: 'UPLOADING' }),
      );
      const canCancelQueued = TodoImportPolicy.canCancel(createTodoImport({ status: 'QUEUED' }));

      // Then
      expect(canCancelUploading).toBe(true);
      expect(canCancelQueued).toBe(false);
    });
  });

  describe('canStop', () => {
    it.each([
      ['이 기기가 보내는 중이면 멈추지 못한다', 'UPLOADING', 'sending', false],
      ['이 기기의 업로드가 멈췄으면 멈출 수 있다', 'UPLOADING', 'paused', true],
      ['서버가 이 기기의 일정을 받지 않았으면 멈출 수 있다', 'UPLOADING', 'failed', true],
      ['다른 기기에서 시작한 업로드는 멈출 수 있다', 'UPLOADING', 'elsewhere', true],
      ['확정된 뒤에는 서버가 끝까지 만들어 멈추지 못한다', 'RUNNING', 'elsewhere', false],
    ] as const)('%s', (_case, status, deviceUpload, expected) => {
      // Given
      const todoImport = createTodoImport({ status });

      // When
      const canStop = TodoImportPolicy.canStop(todoImport, deviceUpload);

      // Then
      expect(canStop).toBe(expected);
    });
  });

  describe('calculateTotalItemCount', () => {
    it.each([
      ['아직 덜 보냈으면 시작할 때 알린 수다', 200, 50, 200],
      ['시작한 뒤 일정이 늘었으면 서버가 받은 수다', 100, 120, 120],
      ['넣을 일정이 없으면 0이다', 0, 0, 0],
    ])('%s', (_case, expectedItemCount, receivedItemCount, expected) => {
      // Given
      const todoImport = createTodoImport({ expectedItemCount, receivedItemCount });

      // When
      const total = TodoImportPolicy.calculateTotalItemCount(todoImport);

      // Then
      expect(total).toBe(expected);
    });
  });

  describe('calculateProcessedRatio', () => {
    it.each([
      {
        scenario: '받은 수가 예상보다 적으면 예상 수로 나눈다',
        counts: { expectedItemCount: 200, receivedItemCount: 180, processedItemCount: 50 },
        expected: 0.25,
      },
      {
        scenario: '받은 수가 예상보다 많으면 받은 수로 나눈다',
        counts: { expectedItemCount: 100, receivedItemCount: 200, processedItemCount: 50 },
        expected: 0.25,
      },
      {
        scenario: '처리 수가 전체를 넘어도 1이다',
        counts: { expectedItemCount: 100, receivedItemCount: 0, processedItemCount: 120 },
        expected: 1,
      },
      {
        scenario: '넣을 일정이 없으면 0이다',
        counts: { expectedItemCount: 0, receivedItemCount: 0, processedItemCount: 0 },
        expected: 0,
      },
    ])('$scenario', ({ counts, expected }) => {
      // When
      const ratio = TodoImportPolicy.calculateProcessedRatio(createTodoImport(counts));

      // Then
      expect(ratio).toBe(expected);
    });
  });
});

describe('calculateLastUndoDate', () => {
  // 기한 시각 자체는 이미 지난 것이라(canUndo) 그 1밀리초 전이 속한 날이 마지막 날이다
  it.each([
    ['한낮이 기한이면 그날이다', '2026-12-01T03:00:00.000Z', 'Asia/Seoul', '2026-12-01'],
    ['딱 자정이 기한이면 그 전날이다', '2026-11-30T15:00:00.000Z', 'Asia/Seoul', '2026-11-30'],
    ['자정을 1밀리초 넘기면 그날이다', '2026-11-30T15:00:00.001Z', 'Asia/Seoul', '2026-12-01'],
    [
      '가져온 뒤 다른 시간대로 옮기면 지금 있는 곳의 날짜다',
      '2026-12-01T03:00:00.000Z',
      'America/New_York',
      '2026-11-30',
    ],
    [
      '서머타임이 끝나 한 시간이 늘어난 날의 자정이면 그 전날이다',
      '2026-11-02T05:00:00.000Z',
      'America/New_York',
      '2026-11-01',
    ],
    [
      '서머타임이 시작해 한 시간이 줄어든 날의 자정이면 그 전날이다',
      '2027-03-15T04:00:00.000Z',
      'America/New_York',
      '2027-03-14',
    ],
    [
      '해가 바뀌는 자정이면 지난해 마지막 날이다',
      '2026-12-31T15:00:00.000Z',
      'Asia/Seoul',
      '2026-12-31',
    ],
  ])('%s', (_case, undoableUntil, timezone, expected) => {
    // When
    const lastUndoDate = calculateLastUndoDate(toInstant(undoableUntil), timezone);

    // Then
    expect(lastUndoDate).toBe(expected);
  });
});

describe('rememberTodoImportId', () => {
  it.each([
    {
      scenario: '새 가져오기가 앞에 오고 앞의 가져오기는 뒤에 남아 다시 보일 수 있다',
      ids: [IMPORT_ID],
      expected: [PREVIOUS_IMPORT_ID, IMPORT_ID],
    },
    {
      scenario: '이미 있는 가져오기는 앞으로 옮기고 겹쳐 남기지 않는다',
      ids: [IMPORT_ID, PREVIOUS_IMPORT_ID],
      expected: [PREVIOUS_IMPORT_ID, IMPORT_ID],
    },
    {
      scenario: '세 개를 넘으면 가장 오래된 것을 뺀다',
      ids: [IMPORT_ID, OLDEST_IMPORT_ID, NEWEST_IMPORT_ID],
      expected: [PREVIOUS_IMPORT_ID, IMPORT_ID, OLDEST_IMPORT_ID],
    },
  ])('$scenario', ({ ids, expected }) => {
    // When
    const remembered = rememberTodoImportId(ids, PREVIOUS_IMPORT_ID);

    // Then
    expect(remembered).toEqual(expected);
  });
});
