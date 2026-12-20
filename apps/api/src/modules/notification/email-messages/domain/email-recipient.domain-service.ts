// RFC 2606·6761이 문서·테스트용으로 남겨 둔 이름이라 메일을 받는 서버가 없고 공급자는 이 주소를 거절한다
const RESERVED_EMAIL_DOMAINS = ["example.com", "example.net", "example.org"] as const;
const RESERVED_TOP_LEVEL_DOMAINS = ["example", "test", "invalid", "localhost"] as const;

export function isReservedEmailRecipient(address: string): boolean {
  const domain = address
    .slice(address.lastIndexOf("@") + 1)
    .trim()
    .toLowerCase();
  const topLevelDomain = domain.slice(domain.lastIndexOf(".") + 1);

  const isReservedDomain = RESERVED_EMAIL_DOMAINS.some(
    (reserved) => domain === reserved || domain.endsWith(`.${reserved}`),
  );
  const isReservedTopLevelDomain = RESERVED_TOP_LEVEL_DOMAINS.some(
    (reserved) => reserved === topLevelDomain,
  );
  return isReservedDomain || isReservedTopLevelDomain;
}
