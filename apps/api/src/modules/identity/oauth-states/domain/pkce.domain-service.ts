import { createHash } from "node:crypto";

/** RFC 7636 S256. 앱이 시작할 때 보낸 challenge를 교환할 때 받은 verifier로 다시 만든다 */
export function codeChallengeOf(codeVerifier: string): string {
  return createHash("sha256").update(codeVerifier).digest("base64url");
}
