import type { PremiumGrantRepositoryPort } from "#api/modules/billing/premium-grants/application/ports/premium-grant.repository.port";
import { PremiumGrantId } from "#api/modules/billing/premium-grants/domain/premium-grant-id.vo";
import {
  PremiumGrant,
  type PremiumGrantPrimitives,
} from "#api/modules/billing/premium-grants/domain/premium-grant.aggregate";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import {
  createBankedPremiumGrantFixture,
  createPremiumGrantFixture,
  PREMIUM_GRANT_FIXTURE_NOW,
} from "#test/fixtures/billing/premium-grant.fixture";
import {
  SUBSCRIPTION_FIXTURE_OTHER_USER_ID,
  SUBSCRIPTION_FIXTURE_USER_ID,
} from "#test/fixtures/billing/subscription.fixture";

const USER_ID = UserId.reconstitute(SUBSCRIPTION_FIXTURE_USER_ID);
const OTHER_USER_ID = UserId.reconstitute(SUBSCRIPTION_FIXTURE_OTHER_USER_ID);
const NOW = PREMIUM_GRANT_FIXTURE_NOW;

async function saveGrant(
  repository: PremiumGrantRepositoryPort,
  overrides: Partial<PremiumGrantPrimitives> & { readonly banked?: boolean } = {},
): Promise<PremiumGrant> {
  const { banked = false, ...rest } = overrides;
  const id = PremiumGrantId.generate().value;
  const create = banked ? createBankedPremiumGrantFixture : createPremiumGrantFixture;
  const grant = create({ id, sourceKey: `invite:${id}`, ...rest });
  await repository.save(grant);
  return grant;
}

export function describePremiumGrantRepositoryContract(
  createRepository: () => Promise<PremiumGrantRepositoryPort>,
): void {
  describe("보상 기간 저장소 계약", () => {
    it("이미 지급한 출처는 그대로 두고 새 출처만 한 번 저장한다", async () => {
      // Given
      const repository = await createRepository();
      const original = await saveGrant(repository, { sourceKey: "invite:same" });
      const duplicate = createBankedPremiumGrantFixture({
        id: PremiumGrantId.generate().value,
        sourceKey: original.sourceKey,
      });
      const other = createBankedPremiumGrantFixture({
        id: PremiumGrantId.generate().value,
        sourceKey: "invite:other",
      });

      // When
      const inserted = await repository.insertNew([duplicate, other]);
      const retried = await repository.insertNew([duplicate, other]);

      // Then
      expect({ inserted, retried }).toEqual({ inserted: 1, retried: 0 });
      expect((await repository.findBySourceKey(original.sourceKey))?.id.value).toBe(
        original.id.value,
      );
      expect((await repository.findBySourceKey(other.sourceKey))?.id.value).toBe(other.id.value);
    });

    it("save는 있는 기간의 상태·시작·끝·갱신 시각을 바꾸고 출처·길이는 둔다", async () => {
      // Given
      const repository = await createRepository();
      const banked = await saveGrant(repository, { banked: true, durationDays: 3 });
      const activated = PremiumGrant.reconstitute(banked.toPrimitives());
      activated.activate(NOW, NOW.add({ minutes: 1 }));

      // When
      await repository.save(activated);
      const found = await repository.findBySourceKey(banked.sourceKey);

      // Then
      expect(found?.toPrimitives()).toEqual(activated.toPrimitives());
    });

    it("끝나지 않은 BANKED·ACTIVE만 그 사용자 것으로 받은 순서대로 읽는다", async () => {
      // Given
      const repository = await createRepository();
      const later = await saveGrant(repository, { createdAt: NOW.add({ minutes: 2 }) });
      const earlier = await saveGrant(repository, {
        banked: true,
        createdAt: NOW.add({ minutes: 1 }),
      });
      await saveGrant(repository, { status: "ENDED" });
      await saveGrant(repository, { status: "REVOKED" });
      await saveGrant(repository, { userId: SUBSCRIPTION_FIXTURE_OTHER_USER_ID });

      // When
      const open = await repository.listOpenByUserId(USER_ID);

      // Then
      expect(open.map((grant) => grant.id.value)).toEqual([earlier.id.value, later.id.value]);
    });

    it("마지막으로 정리된 기간의 끝 시각을 준다", async () => {
      // Given
      const repository = await createRepository();
      await saveGrant(repository, { status: "ENDED", endsAt: NOW.add({ hours: 1 }) });
      await saveGrant(repository, { status: "ENDED", endsAt: NOW.add({ hours: 5 }) });
      await saveGrant(repository, { status: "ACTIVE", endsAt: NOW.add({ hours: 9 }) });

      // When
      const lastEndedAt = await repository.findLastEndedAt(USER_ID);
      const none = await repository.findLastEndedAt(OTHER_USER_ID);

      // Then
      expect({ lastEndedAt: lastEndedAt?.toString(), none }).toEqual({
        lastEndedAt: NOW.add({ hours: 5 }).toString(),
        none: null,
      });
    });

    it("saveAll은 상태·시작·끝·갱신 시각만 바꾸고 종료 안내 시각은 둔다", async () => {
      // Given
      const repository = await createRepository();
      const saved = await saveGrant(repository, {
        banked: true,
        endingNotifiedAt: NOW.add({ minutes: 1 }),
      });
      const activated = createBankedPremiumGrantFixture({
        ...saved.toPrimitives(),
        endingNotifiedAt: null,
        durationDays: 99,
      });
      activated.activate(NOW.add({ hours: 1 }), NOW.add({ hours: 2 }));

      // When
      await repository.saveAll([activated]);
      const found = await repository.findBySourceKey(saved.sourceKey);

      // Then
      expect(found?.toPrimitives()).toEqual({
        ...saved.toPrimitives(),
        status: "ACTIVE",
        startsAt: NOW.add({ hours: 1 }),
        endsAt: NOW.add({ hours: 1 + 24 * 99 }),
        updatedAt: NOW.add({ hours: 2 }),
      });
    });

    it("정리할 사용자는 userId 순서로 keyset 페이지를 준다", async () => {
      // Given
      const repository = await createRepository();
      await saveGrant(repository, { endsAt: NOW.subtract({ hours: 1 }) });
      await saveGrant(repository, {
        userId: SUBSCRIPTION_FIXTURE_OTHER_USER_ID,
        endsAt: NOW.subtract({ hours: 1 }),
      });
      await saveGrant(repository, { userId: SUBSCRIPTION_FIXTURE_OTHER_USER_ID });

      // When
      const first = await repository.listUserIdsToReconcile({ now: NOW, limit: 1 });
      const second = await repository.listUserIdsToReconcile({
        now: NOW,
        afterUserId: first.at(-1),
        limit: 10,
      });

      // Then
      expect([first, second].map((page) => page.map((userId) => userId.value))).toEqual([
        [SUBSCRIPTION_FIXTURE_USER_ID],
        [SUBSCRIPTION_FIXTURE_OTHER_USER_ID],
      ]);
    });
  });
}
