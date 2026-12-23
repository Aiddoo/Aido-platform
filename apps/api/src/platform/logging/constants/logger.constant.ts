// 로그에 남기지 않는 값의 키다. 진단에 쓰는 코드는 errorCode·networkCode처럼 다른 키라 가려지지 않는다
const SENSITIVE_KEYS = [
  "authorization",
  "cookie",
  "code",
  "email",
  "password",
  "currentPassword",
  "newPassword",
  "confirmPassword",
  "token",
  "accessToken",
  "refreshToken",
  "idToken",
  "codeVerifier",
  // OAuth 공급자 응답을 그대로 넘긴 로그의 이름
  "access_token",
  "refresh_token",
  "id_token",
] as const;

// 업무 로그의 최상위와 한 단계 아래, 요청 객체를 그대로 넘긴 로그의 헤더·본문을 가린다
export const LOGGER_REDACT_PATHS = SENSITIVE_KEYS.flatMap((key) => [
  key,
  `*.${key}`,
  `req.headers.${key}`,
  `req.body.${key}`,
]);

export type LogLevel = "debug" | "info" | "warn" | "error" | "fatal";
