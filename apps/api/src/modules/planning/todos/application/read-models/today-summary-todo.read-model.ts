/** 홈 위젯 요약용 경량 read model */
export interface TodaySummaryTodoReadModel {
  id: number;
  title: string;
  completed: boolean;
  categoryColor: string;
  /** HH:mm. 종일이면 null이다 */
  scheduledLocalTime: string | null;
}
