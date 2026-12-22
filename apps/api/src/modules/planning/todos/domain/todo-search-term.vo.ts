import { TODO_SEARCH_LIMITS } from "@aido/api/vocabulary";

import { ValueObject } from "#api/shared/domain/model/value-object";

import { invalidTodoSearchTerm } from "./todos.errors.js";

/** 본인 할 일 제목에서 찾는 글. 와일드카드 문자도 글자 그대로 찾는다 */
export class TodoSearchTerm extends ValueObject<string> {
  static create(input: string): TodoSearchTerm {
    const term = input.trim();
    // PostgreSQL text에는 NUL을 담을 수 없어 질의가 오류로 끝난다
    const searchable =
      1 <= term.length && term.length <= TODO_SEARCH_LIMITS.TERM_MAX_LENGTH && !term.includes("\0");
    if (!searchable) {
      throw invalidTodoSearchTerm(term.length);
    }
    return new TodoSearchTerm(term);
  }
}
