import { CACHE_KEY_PREFIX, cacheKey } from "./cache-key.js";

describe("버전이 명시된 Infrastructure keyspace", () => {
  it("bounded context와 resource를 포함한 고정 prefix를 사용한다", () => {
    // When
    const key = cacheKey("auth", "session", "sess-1");

    // Then
    expect(CACHE_KEY_PREFIX).toBe("aido:v1");
    expect(key).toBe("aido:v1:auth:session:sess-1");
  });

  it("식별자의 구분자 문자를 인코딩한다", () => {
    // When
    const key = cacheKey("auth", "session", "tenant:user:1");

    // Then
    expect(key).toBe("aido:v1:auth:session:tenant%3Auser%3A1");
  });

  it.each(["", " "])("빈 segment(%p)를 거부한다", (empty) => {
    // When
    const createKey = () => cacheKey("auth", "session", empty);

    // Then
    expect(createKey).toThrow("must not be blank");
  });

  it("wildcard가 든 segment를 거부한다", () => {
    // When
    const createKey = () => cacheKey("follow", "relation", "user*");

    // Then
    expect(createKey).toThrow("must not contain wildcard");
  });
});
