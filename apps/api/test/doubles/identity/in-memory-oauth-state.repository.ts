import { OAuthStateRepositoryPort } from "#api/modules/identity/oauth-states/application/ports/oauth-state.repository.port";
import { OAuthStateId } from "#api/modules/identity/oauth-states/domain/oauth-state-id.vo";
import {
  OAuthState,
  type OAuthStatePrimitives,
  type OAuthStateProgress,
} from "#api/modules/identity/oauth-states/domain/oauth-state.aggregate";

function isAfter(left: Temporal.Instant, right: Temporal.Instant): boolean {
  return Temporal.Instant.compare(left, right) > 0;
}

function isWaitingForExchange(
  progress: OAuthStateProgress,
): progress is Extract<OAuthStateProgress, { kind: "loginReady" | "linkReady" }> {
  return progress.kind === "loginReady" || progress.kind === "linkReady";
}

export class InMemoryOAuthStateRepository extends OAuthStateRepositoryPort {
  readonly #states = new Map<number, OAuthStatePrimitives>();
  #sequence: number;
  #exchangeSequence = 0;

  constructor(states: readonly OAuthState[] = []) {
    super();
    for (const state of states) {
      this.#states.set(state.id.value, state.toPrimitives());
    }
    this.#sequence = Math.max(0, ...this.#states.keys());
  }

  get all(): readonly OAuthStatePrimitives[] {
    return [...this.#states.values()];
  }

  async nextId(): Promise<OAuthStateId> {
    this.#sequence += 1;
    return OAuthStateId.reconstitute(this.#sequence);
  }

  seed(state: OAuthState): void {
    this.#states.set(state.id.value, state.toPrimitives());
    this.#sequence = Math.max(this.#sequence, state.id.value);
  }

  async findByState(state: string, now: Temporal.Instant): Promise<OAuthState | null> {
    const found = this.all.find(
      (candidate) => candidate.state === state && isAfter(candidate.expiresAt, now),
    );
    return found == null ? null : OAuthState.reconstitute(found);
  }

  async findByExchangeCode(
    exchangeCode: string,
    now: Temporal.Instant,
  ): Promise<OAuthState | null> {
    const found = this.all.find(
      (candidate) =>
        isWaitingForExchange(candidate.progress) &&
        candidate.progress.exchangeCode === exchangeCode &&
        isAfter(candidate.expiresAt, now),
    );
    return found == null ? null : OAuthState.reconstitute(found);
  }

  async save(entity: OAuthState): Promise<boolean> {
    if (!entity.isPersisted()) {
      this.#states.set(entity.id.value, entity.toPrimitives());
      entity.markPersisted();
      return true;
    }
    const { progress } = entity.toPrimitives();
    const stored = this.#states.get(entity.id.value);
    if (stored == null || stored.progress.kind === "exchanged" || progress.kind === "pending") {
      return false;
    }
    if (
      progress.kind === "exchanged" &&
      (!isWaitingForExchange(stored.progress) ||
        stored.progress.exchangeCode !== progress.exchangeCode ||
        !isAfter(stored.expiresAt, progress.exchangedAt))
    ) {
      return false;
    }
    this.#states.set(entity.id.value, { ...stored, progress });
    return true;
  }

  generateExchangeCode(): string {
    this.#exchangeSequence += 1;
    return `exchange-code-${this.#exchangeSequence}`;
  }

  async deleteExpiredBefore(cutoff: Temporal.Instant, limit: number): Promise<number> {
    const expired = this.all.filter((state) => isAfter(cutoff, state.expiresAt)).slice(0, limit);
    for (const state of expired) {
      this.#states.delete(state.id);
    }
    return expired.length;
  }
}
