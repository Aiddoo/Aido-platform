export abstract class RetentionTimezoneReaderPort {
  abstract listAvailableTimezones(): Promise<string[]>;
}
