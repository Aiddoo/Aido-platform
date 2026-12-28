import { parsedMemoDataSchema, parsedTodoDataSchema } from "@aido/api/contracts/ai/v1";
import { Injectable } from "@nestjs/common";

import { ParsedDraftValidatorPort } from "../../application/ports/parsed-draft-validator.port.js";
import type { ParsedMemoTodo, ParsedTodo } from "../../domain/parsed-drafts.constants.js";

@Injectable()
export class ParsedDraftContractValidatorAdapter extends ParsedDraftValidatorPort {
  validateTodo(todo: ParsedTodo): void {
    parsedTodoDataSchema.parse(todo);
  }

  validateMemo(todos: readonly ParsedMemoTodo[]): void {
    parsedMemoDataSchema.parse({ todos });
  }
}
