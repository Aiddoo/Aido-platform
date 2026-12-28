import type { TodoCategoryId } from "#api/modules/planning/todo-categories/planning-todo-categories.public";
import { PlanningContextReaderPort } from "#api/modules/voice/plan-applications/application/ports/planning-context.reader.port";
import type { PlanningContextReadModel } from "#api/modules/voice/plan-applications/application/read-models/planning-context.read-model";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

const STUB_PLANNING_CONTEXT: PlanningContextReadModel = {
  categories: [{ id: 1, name: "업무" }],
  upcomingTodos: [],
};

export class StubPlanningContextReader extends PlanningContextReaderPort {
  readonly #context: PlanningContextReadModel;

  constructor(context: PlanningContextReadModel = STUB_PLANNING_CONTEXT) {
    super();
    this.#context = context;
  }

  async read(): Promise<PlanningContextReadModel> {
    return this.#context;
  }

  async listOwnedCategoryIds(
    _userId: UserId,
    categoryIds: readonly TodoCategoryId[],
  ): Promise<ReadonlySet<number>> {
    const owned = new Set(this.#context.categories.map((category) => category.id));
    return new Set(categoryIds.map((id) => id.value).filter((id) => owned.has(id)));
  }
}
