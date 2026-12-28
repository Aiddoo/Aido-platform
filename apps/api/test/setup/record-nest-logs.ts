import { Logger } from "@nestjs/common";
import { onTestFinished } from "vitest";

import { RecordingNestLogger } from "#test/doubles/platform/recording-nest-logger";

import { suppressLogger } from "./suppress-logger.js";

export function recordNestLogs(): RecordingNestLogger {
  onTestFinished(suppressLogger);
  const logs = new RecordingNestLogger();
  Logger.overrideLogger(logs);
  return logs;
}
