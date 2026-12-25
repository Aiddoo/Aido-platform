import type { LogLevel } from "../constants/logger.constant.js";

export interface LoggerModuleOptions {
  level?: LogLevel;
  prettyPrint?: boolean;
  redactPaths?: string[];
  autoLogging?: boolean;
}
