import { Injectable } from "@nestjs/common";

@Injectable()
export class FakeLogger {
  setContext(_context: string): void {}

  trace(_message: string, ..._details: unknown[]): void {}

  debug(_message: string, ..._details: unknown[]): void {}

  info(_message: string, ..._details: unknown[]): void {}

  warn(_message: string, ..._details: unknown[]): void {}

  error(_message: string, ..._details: unknown[]): void {
    if (process.env.AIDO_TEST_LOG_ERRORS === "1") {
      console.error(_message, ..._details);
    }
  }

  fatal(_message: string, ..._details: unknown[]): void {}

  log(_message: string, ..._details: unknown[]): void {}

  assign(_bindings: Record<string, unknown>): void {}
}
