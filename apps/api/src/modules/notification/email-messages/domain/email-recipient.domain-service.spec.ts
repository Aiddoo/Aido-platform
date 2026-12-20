import { isReservedEmailRecipient } from "./email-recipient.domain-service.js";

describe("isReservedEmailRecipient", () => {
  it.each([
    ["test@EXAMPLE.com", true],
    ["user@mail.example.net", true],
    ["user@shop.test", true],
    ["user@gmail.com", false],
    ["user@example.co.kr", false],
    ["user@myexample.com", false],
  ])("%s → %s", (address, expected) => {
    // When
    const isReserved = isReservedEmailRecipient(address);

    // Then
    expect(isReserved).toBe(expected);
  });
});
