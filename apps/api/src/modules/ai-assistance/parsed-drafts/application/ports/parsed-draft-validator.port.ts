import type { ParsedMemoTodo } from "../../domain/parsed-drafts.constants.js";
import type { ParsedDraftContentReadModel } from "../read-models/parsed-draft.read-model.js";

export abstract class ParsedDraftValidatorPort {
  abstract validateTodo(output: ParsedDraftContentReadModel): void;
  abstract validateMemo(output: ParsedDraftContentReadModel<ParsedMemoTodo>): void;
}
