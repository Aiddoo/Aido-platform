import { createInvite } from '../__tests__/invite.fixtures';
import {
  calculatePawPrintGrid,
  createPawPrintBoard,
  PAW_PRINT_BOARD_SIZE,
} from './invite-paw-print-board.geometry';

describe('calculatePawPrintGrid', () => {
  it.each([
    { name: '좁은 폰(폭 320)', availableWidth: 248, columns: 4, cellSize: 48 },
    { name: '여섯 칸이 40보다 작아지는 폭', availableWidth: 279, columns: 4, cellSize: 48 },
    { name: '여섯 칸이 꼭 40이 되는 폭', availableWidth: 280, columns: 6, cellSize: 40 },
    { name: '넓은 창', availableWidth: 408, columns: 6, cellSize: 48 },
  ])('$name이면 한 줄에 $columns칸, 칸은 $cellSize다', ({ availableWidth, ...expected }) => {
    // When
    const grid = calculatePawPrintGrid(availableWidth);

    // Then
    expect(grid).toEqual({ columns: expected.columns, cellSize: expected.cellSize });
  });
});

describe('createPawPrintBoard', () => {
  it('발자국이 없으면 열두 칸이 빈 첫 판을 반환한다', () => {
    // Given
    const myInvite = createInvite({ qualifiedCount: 0, waitingCount: 0 });

    // When
    const board = createPawPrintBoard(myInvite, { celebratedCount: 0 });

    // Then
    expect(board).toMatchObject({ boardNumber: 1, totalPawPrints: 0, isComplete: false });
    expect(board.cells).toHaveLength(PAW_PRINT_BOARD_SIZE);
    expect(board.cells.some((cell) => cell.state === 'stamped')).toBe(false);
  });

  it('예전 8칸 판을 채워 축하까지 본 기록(8개)이 있으면 12칸 첫 판을 다시 축하하지 않는다', () => {
    // Given
    // 기기에는 판 번호가 아니라 축하를 본 발자국 수만 남아 있다
    const myInvite = createInvite({ qualifiedCount: 8, waitingCount: 0 });

    // When
    const board = createPawPrintBoard(myInvite, { celebratedCount: 8 });

    // Then
    // 같은 첫 판에 8개가 찍혀 있고 새로 찍히는 발자국은 없다
    expect(board).toMatchObject({ boardNumber: 1, totalPawPrints: 8, isComplete: false });
    expect(board.cells.every((cell) => cell.newOrder == null)).toBe(true);
  });

  it('기다리는 친구가 남은 칸보다 많으면 판은 대기 칸으로 채우고 넘친 수를 따로 반환한다', () => {
    // Given
    // 찍힘 3 + 대기 12 = 15 > 12칸
    const myInvite = createInvite({ qualifiedCount: 3, waitingCount: 12 });

    // When
    const board = createPawPrintBoard(myInvite, { celebratedCount: 3 });

    // Then
    // 판은 찍힌 발자국으로만 다 채워진다
    expect(board).toMatchObject({ isComplete: false, waitingOverflowCount: 3 });
    expect(board.cells.filter((cell) => cell.state === 'waiting')).toHaveLength(9);
  });

  it('아직 축하하지 않은 발자국에만 찍히는 차례를 매긴 판을 반환한다', () => {
    // Given
    const myInvite = createInvite({ qualifiedCount: 3 });

    // When
    const board = createPawPrintBoard(myInvite, { celebratedCount: 1 });

    // Then
    expect(board.cells.slice(0, 4).map((cell) => cell.newOrder)).toEqual([null, 0, 1, null]);
  });

  it('지난 판에서 못 본 발자국이 있어도 지금 판의 첫 새 발자국부터 바로 찍힌다', () => {
    // Given
    const myInvite = createInvite({ qualifiedCount: 14, waitingCount: 0 });

    // When
    const board = createPawPrintBoard(myInvite, { celebratedCount: 5 });

    // Then
    expect(board.boardNumber).toBe(2);
    expect(board.cells.slice(0, 3).map((cell) => cell.newOrder)).toEqual([0, 1, null]);
  });
});
