import { parseMemoResponseSchema, parseTodoResponseSchema } from "@aido/api/contracts/ai/v1";
import { Injectable } from "@nestjs/common";

import { ParsedDraftValidatorPort } from "../../application/ports/parsed-draft-validator.port.js";
import type { ParsedDraftContentReadModel } from "../../application/read-models/parsed-draft.read-model.js";
import type { ParsedMemoTodo } from "../../domain/parsed-drafts.constants.js";

const todoOutputSchema = parseTodoResponseSchema.pick({ data: true, meta: true });
const memoOutputSchema = parseMemoResponseSchema.pick({ data: true, meta: true });

@Injectable()
export class ParsedDraftContractValidatorAdapter extends ParsedDraftValidatorPort {
  validateTodo({ draft, meta }: ParsedDraftContentReadModel): void {
    todoOutputSchema.parse({ data: draft.todos[0], meta });
  }

  validateMemo({ draft, meta }: ParsedDraftContentReadModel<ParsedMemoTodo>): void {
    memoOutputSchema.parse({
      data: { todos: draft.todos },
      meta: { ...meta, omittedTodoCount: draft.omittedTodoCount },
    });
  }
}
