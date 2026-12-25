import type { SessionId } from "../../domain/session-id.vo.js";
import type { SessionAuthenticationReadModel } from "../read-models/session-authentication.read-model.js";

/** 인증이 필요한 요청이 세션 캐시를 놓칠 때마다 지난다. 세션과 사용자 상태를 한 번에 읽는다 */
export abstract class SessionAuthenticationReaderPort {
  abstract findById(sessionId: SessionId): Promise<SessionAuthenticationReadModel | null>;
}
