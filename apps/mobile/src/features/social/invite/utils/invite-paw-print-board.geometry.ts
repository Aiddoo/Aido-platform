import { clamp, range } from 'es-toolkit';

import type { Invite } from '../domains/invite.model';
import {
  getPawPrintBoardIndex,
  getPawPrintCellState,
  type PawPrintCellState,
} from './invite-paw-print-board.view-model';

export interface PawPrintCell {
  /** 첫 판부터 0으로 센 발자국 순서 */
  index: number;
  state: PawPrintCellState;
  /** 처음 보는 발자국이 찍히는 차례(0부터). 이미 본 칸이면 null이라 찍힌 모습으로 그린다 */
  newOrder: number | null;
}

export interface PawPrintBoard {
  /** 1부터 센 판 번호 */
  boardNumber: number;
  totalPawPrints: number;
  /** 이 판을 다 채웠다. 축하를 보여 준 뒤 다음에 열면 새 판이 나온다 */
  isComplete: boolean;
  /** 이 판에 남은 칸보다 많아 판에 그리지 못한 기다리는 친구 수. 판은 찍힌 발자국으로만 채워진다 */
  waitingOverflowCount: number;
  cells: PawPrintCell[];
}

/** 기기 폭과 상관없이 같은 칸 수라 같은 사람은 어느 기기에서나 같은 판 번호·축하 시점을 본다 */
export const PAW_PRINT_BOARD_SIZE = 12;

const MAX_CELL_SIZE = 48;
const MIN_CELL_GAP = 8;
/** 한 줄에 여섯 칸을 두는 가장 작은 칸. 이보다 작아질 폭이면 네 칸으로 줄인다 */
const MIN_REGULAR_CELL_SIZE = 40;
const COMPACT_COLUMNS = 4;
const REGULAR_COLUMNS = 6;
// 화면 좌우 여백(16×2)과 카드 안쪽 여백(20×2)
const BOARD_HORIZONTAL_INSET = 72;

interface PawPrintBoardLayoutInput {
  /** 화면이 그려지는 창 폭(safe area frame) */
  frameWidth: number;
  /** iPhone Duo 레일·가로 노치처럼 좌우 safe area로 빠지는 폭 */
  insetLeft: number;
  insetRight: number;
  /** 넓은 창(regular)에서 내용을 모으는 ReadableContent 최대 폭 */
  maxContentWidth: number;
}

/** 좌우 safe area(Duo 레일)를 뺀 뒤 ReadableContent 최대 폭으로 잘라 넓은 창에서도 그 폭을 넘지 않는다 */
export function calculatePawPrintBoardWidth({
  frameWidth,
  insetLeft,
  insetRight,
  maxContentWidth,
}: PawPrintBoardLayoutInput) {
  const contentWidth = Math.min(frameWidth - insetLeft - insetRight, maxContentWidth);
  return Math.max(contentWidth - BOARD_HORIZONTAL_INSET, 0);
}

function calculateCellSize(width: number, columns: number) {
  return Math.floor((width - (columns - 1) * MIN_CELL_GAP) / columns);
}

interface PawPrintGrid {
  /** 짝수 열만 써서 iPhone Duo·폴더블 접힘선이 두 칸 사이에 오게 한다 */
  columns: number;
  cellSize: number;
}

export function calculatePawPrintGrid(availableWidth: number): PawPrintGrid {
  const width = Math.max(availableWidth, 0);
  const columns =
    MIN_REGULAR_CELL_SIZE <= calculateCellSize(width, REGULAR_COLUMNS)
      ? REGULAR_COLUMNS
      : COMPACT_COLUMNS;

  return { columns, cellSize: clamp(calculateCellSize(width, columns), 0, MAX_CELL_SIZE) };
}

/** 찍힌 발자국 뒤에 이어 그리는 기다리는 칸 중 판 끝(boardEndIndex)을 넘는 수 */
function calculateWaitingOverflow(
  { qualifiedCount, waitingCount }: Pick<Invite, 'qualifiedCount' | 'waitingCount'>,
  boardEndIndex: number,
) {
  const waitingStart = Math.max(qualifiedCount, boardEndIndex);
  return clamp(qualifiedCount + waitingCount - waitingStart, 0, waitingCount);
}

/** 내 초대 요약에서 지금 판을 만든다. celebratedCount는 이 기기에서 이미 찍히는 모습을 본 발자국 수다 */
export function createPawPrintBoard(
  invite: Invite,
  { celebratedCount }: { celebratedCount: number },
): PawPrintBoard {
  const boardIndex = getPawPrintBoardIndex(invite, {
    celebratedCount,
    boardSize: PAW_PRINT_BOARD_SIZE,
  });
  const firstIndex = boardIndex * PAW_PRINT_BOARD_SIZE;
  const endIndex = firstIndex + PAW_PRINT_BOARD_SIZE;
  const firstNewIndex = Math.max(celebratedCount, firstIndex);

  return {
    boardNumber: boardIndex + 1,
    totalPawPrints: invite.qualifiedCount,
    isComplete: endIndex <= invite.qualifiedCount,
    waitingOverflowCount: calculateWaitingOverflow(invite, endIndex),
    cells: range(firstIndex, endIndex).map((index) => ({
      index,
      state: getPawPrintCellState(invite, {
        index,
        milestones: invite.rewardProgram.inviterRewardMilestones,
      }),
      newOrder:
        firstNewIndex <= index && index < invite.qualifiedCount ? index - firstNewIndex : null,
    })),
  };
}
