import { type InviteMilestone, InviteMilestonePolicy } from '../domains/invite-milestone.model';
import { type Invite, InvitePolicy } from '../domains/invite.model';

export type PawPrintCellState = 'stamped' | 'waiting' | 'empty' | 'milestone';

/** 지금 보여 줄 발자국 판(0부터). 막 채우고 아직 축하하지 않았으면 그 판을 한 번 더 보여 주고 다음에 새 판으로 넘어간다 */
export function getPawPrintBoardIndex(
  invite: Invite,
  { celebratedCount, boardSize }: { celebratedCount: number; boardSize: number },
): number {
  const pawPrintedCount = invite.qualifiedCount;
  const isJustFilled =
    pawPrintedCount > 0 &&
    pawPrintedCount % boardSize === 0 &&
    InvitePolicy.hasNewPawPrints(invite, celebratedCount);
  return isJustFilled ? pawPrintedCount / boardSize - 1 : Math.floor(pawPrintedCount / boardSize);
}

/** 첫 판부터 0으로 센 칸의 상태. 찍힌 발자국 뒤로 기다리는 친구가 잇고, 빈 칸 중 한 번만 주는 단계는 생선 칸이다 */
export function getPawPrintCellState(
  invite: Invite,
  { index, milestones }: { index: number; milestones: readonly InviteMilestone[] },
): PawPrintCellState {
  if (index < invite.qualifiedCount) {
    return 'stamped';
  }
  if (index < invite.qualifiedCount + invite.waitingCount) {
    return 'waiting';
  }

  return milestones.some(
    (milestone) =>
      InviteMilestonePolicy.isOneTime(milestone) && milestone.qualifiedCount === index + 1,
  )
    ? 'milestone'
    : 'empty';
}
