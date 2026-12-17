export interface TodoOccurrenceReadModel {
  readonly todoId: number;
  readonly seriesId: string;
  readonly occurrenceDate: string;
  readonly startDate: string;
  readonly reminderMinutes?: number[] | null;
  readonly scheduledTime?: Temporal.Instant | null;
  readonly completed: boolean;
}
