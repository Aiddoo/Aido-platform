import { UserTagGeneratorPort } from "#api/modules/identity/users/application/ports/user-tag-generator.port";

// 넣은 태그를 순서대로 주고, 다 쓰면 겹치지 않는 태그를 만든다
export class StubUserTagGenerator extends UserTagGeneratorPort {
  readonly #userTags: string[];
  #sequence = 0;

  constructor(...userTags: string[]) {
    super();
    this.#userTags = userTags;
  }

  generate(): string {
    const userTag = this.#userTags.shift();
    if (userTag != null) {
      return userTag;
    }
    this.#sequence += 1;
    return `STUB${String(this.#sequence).padStart(4, "0")}`;
  }
}
