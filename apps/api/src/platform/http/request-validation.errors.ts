import { BadRequestException, HttpStatus } from "@nestjs/common";

export class RequestValidationException extends BadRequestException {
  constructor(errors: readonly unknown[]) {
    super({ statusCode: HttpStatus.BAD_REQUEST, message: "Validation failed", errors });
  }
}
