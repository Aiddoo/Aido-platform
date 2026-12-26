-- 카테고리에 고른 그림의 key다. 예전 카테고리와 1.19.0까지의 앱이 만든 카테고리는 NULL(그림 없음)로 남는다.
-- 기본값이 없어 행을 다시 쓰지 않는다. ADD COLUMN의 테이블 잠금을 오래 기다리면 앱 요청이 뒤에 밀리므로 먼저 물러난다.
SET LOCAL lock_timeout = '500ms';--> statement-breakpoint
CREATE TYPE "TodoCategoryIcon" AS ENUM('bone', 'cat', 'paw', 'yarn', 'bell', 'bowl', 'can', 'milk', 'box', 'mouse', 'wand', 'comb');--> statement-breakpoint
ALTER TABLE "TodoCategory" ADD COLUMN "icon" "TodoCategoryIcon";