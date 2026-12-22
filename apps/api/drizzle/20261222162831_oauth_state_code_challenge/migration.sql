-- 기본값 없는 칸 추가라 행을 다시 쓰지 않지만 소셜 로그인이 쓰는 OAuthState를 잠깐 AccessExclusive로 잠근다.
-- 0.5초 안에 못 잡으면 물러나 앱 요청이 밀리지 않는다.
SET LOCAL lock_timeout = '500ms';--> statement-breakpoint
ALTER TABLE "OAuthState" ADD COLUMN "codeChallenge" varchar(43);