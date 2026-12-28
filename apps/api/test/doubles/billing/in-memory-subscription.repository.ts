import { SubscriptionRepositoryPort } from "#api/modules/billing/subscriptions/application/ports/subscription.repository.port";
import type { StoreSubscriptionId } from "#api/modules/billing/subscriptions/domain/store-subscription-id.vo";
import { SubscriptionId } from "#api/modules/billing/subscriptions/domain/subscription-id.vo";
import { Subscription } from "#api/modules/billing/subscriptions/domain/subscription.aggregate";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

// 저장 사본을 두어 save 없이 바꾼 Aggregate가 저장소 상태로 새지 않게 한다
function copyOf(subscription: Subscription): Subscription {
  return Subscription.reconstitute(subscription.toPrimitives());
}

// failNextSave로 다음 저장 한 번을 그 오류로 실패시킨다
export class InMemorySubscriptionRepository extends SubscriptionRepositoryPort {
  readonly #subscriptions = new Map<number, Subscription>();
  #sequence: number;
  #nextSaveFailure: Error | null = null;

  constructor(subscriptions: readonly Subscription[] = []) {
    super();
    for (const subscription of subscriptions) {
      this.#subscriptions.set(subscription.id.value, copyOf(subscription));
    }
    this.#sequence = Math.max(0, ...this.#subscriptions.keys());
  }

  get all(): readonly Subscription[] {
    return [...this.#subscriptions.values()].map(copyOf);
  }

  async nextId(): Promise<SubscriptionId> {
    this.#sequence += 1;
    return SubscriptionId.reconstitute(this.#sequence);
  }

  async findOwnerId(storeSubscriptionId: StoreSubscriptionId): Promise<UserId | null> {
    return (await this.findByStoreSubscriptionId(storeSubscriptionId))?.userId ?? null;
  }

  async findByStoreSubscriptionId(
    storeSubscriptionId: StoreSubscriptionId,
  ): Promise<Subscription | null> {
    const found = [...this.#subscriptions.values()].find((subscription) =>
      subscription.storeSubscriptionId.equals(storeSubscriptionId),
    );
    return found == null ? null : copyOf(found);
  }

  async listReconcilableByUserId(userId: UserId): Promise<Subscription[]> {
    return [...this.#subscriptions.values()]
      .filter(
        (subscription) =>
          subscription.userId.equals(userId) &&
          (subscription.status === "ACTIVE" || subscription.status === "CANCELLED"),
      )
      .toSorted((left, right) => left.id.value - right.id.value)
      .map(copyOf);
  }

  async existsByUserId(userId: UserId): Promise<boolean> {
    return [...this.#subscriptions.values()].some((subscription) =>
      subscription.userId.equals(userId),
    );
  }

  async takeOverChains(
    fromUserIds: readonly UserId[],
    toUserId: UserId,
    now: Temporal.Instant,
  ): Promise<number> {
    const ownerIds = new Set(fromUserIds.map((id) => id.value));
    const owned = [...this.#subscriptions.values()].filter((subscription) =>
      ownerIds.has(subscription.userId.value),
    );
    for (const subscription of owned) {
      this.#subscriptions.set(subscription.id.value, this.#withOwner(subscription, toUserId, now));
    }
    return owned.length;
  }

  failNextSave(error: Error): void {
    this.#nextSaveFailure = error;
  }

  async saveAll(subscriptions: readonly Subscription[]): Promise<void> {
    for (const subscription of subscriptions) {
      await this.save(subscription);
    }
  }

  async save(subscription: Subscription): Promise<void> {
    const failure = this.#nextSaveFailure;
    if (failure != null) {
      this.#nextSaveFailure = null;
      throw failure;
    }
    const existing = this.#subscriptions.get(subscription.id.value);
    // 시작 시각·결제 환경은 처음 저장한 값을 둔다
    this.#subscriptions.set(
      subscription.id.value,
      existing == null
        ? copyOf(subscription)
        : Subscription.reconstitute({
            ...subscription.toPrimitives(),
            startedAt: existing.toPrimitives().startedAt,
            environment: existing.toPrimitives().environment,
          }),
    );
  }

  #withOwner(subscription: Subscription, userId: UserId, now: Temporal.Instant): Subscription {
    return Subscription.reconstitute({
      ...subscription.toPrimitives(),
      userId: userId.value,
      updatedAt: now,
    });
  }
}
