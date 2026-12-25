import { Logger } from "@nestjs/common";

// Test.createTestingModule().compile()이 logger를 자기 것으로 바꾸므로 compile() 뒤에 부른다
export function suppressLogger(): void {
  Logger.overrideLogger(false);
}
