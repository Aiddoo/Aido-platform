/** 오늘 할 일이 하나도 없는 친구에게만 리마인드 콕을 보낸다. 끝낸 할 일도 센다 */
export function needsReminder(todayTodoCount: number): boolean {
  return todayTodoCount === 0;
}
