import { inspect } from "node:util";

import type { LoggerService } from "@nestjs/common";

type NestLogLevel = "log" | "debug" | "warn" | "error";

interface RecordedNestLog {
  readonly level: NestLogLevel;
  readonly message: unknown;
  readonly details: readonly unknown[];
}

export class RecordingNestLogger implements LoggerService {
  readonly entries: RecordedNestLog[] = [];

  log(message: unknown, ...details: readonly unknown[]): void {
    this.entries.push({ level: "log", message, details });
  }

  debug(message: unknown, ...details: readonly unknown[]): void {
    this.entries.push({ level: "debug", message, details });
  }

  warn(message: unknown, ...details: readonly unknown[]): void {
    this.entries.push({ level: "warn", message, details });
  }

  error(message: unknown, ...details: readonly unknown[]): void {
    this.entries.push({ level: "error", message, details });
  }

  messagesAt(level: NestLogLevel): unknown[] {
    return this.entries.filter((entry) => entry.level === level).map(({ message }) => message);
  }

  // JSON은 Error의 message를 버리고 inspect 기본값은 긴 배열과 글을 잘라 새는 값을 놓친다
  get text(): string {
    return inspect(this.entries, { depth: null, maxArrayLength: null, maxStringLength: null });
  }
}
