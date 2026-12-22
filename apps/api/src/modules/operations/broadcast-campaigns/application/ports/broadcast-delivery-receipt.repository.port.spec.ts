import { describeBroadcastDeliveryReceiptRepositoryContract } from "#test/contracts/operations/broadcast-delivery-receipt-repository.contract";
import { InMemoryBroadcastDeliveryReceiptRepository } from "#test/doubles/operations/in-memory-broadcast-delivery-receipt.repository";

// 같은 계약을 integration에서는 Drizzle 저장소로 돌려 테스트 대역이 실제와 같게 움직이는지 지킨다
describeBroadcastDeliveryReceiptRepositoryContract(
  async () => new InMemoryBroadcastDeliveryReceiptRepository(),
);
