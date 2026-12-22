import { Logger } from "@nestjs/common";
import { vi } from "vitest";

// restoreMocks가 테스트마다 spy를 되돌리므로 beforeEach에서 부른다
export function suppressLogger(): void {
  vi.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
  vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  vi.spyOn(Logger.prototype, "debug").mockImplementation(() => undefined);
}
