import type { ParsedMemoTodo, ParsedTodo } from "../../domain/parsed-drafts.constants.js";

export abstract class ParsedDraftValidatorPort {
  abstract validateTodo(todo: ParsedTodo): void;
  abstract validateMemo(todos: readonly ParsedMemoTodo[]): void;
}
