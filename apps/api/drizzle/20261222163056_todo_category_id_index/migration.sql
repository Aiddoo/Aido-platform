-- 카테고리를 지울 때 Restrict FK 검사가 categoryId만으로 Todo를 찾는데 이 칸이 앞인 색인이 없어 테이블을 끝까지 읽었다.
-- CREATE INDEX는 만드는 동안 Todo 쓰기를 막는다. 운영 행 수가 크면 배포 전에 같은 문장을 CONCURRENTLY로 손으로 만들고
-- (indisvalid 확인), 여기 IF NOT EXISTS가 건너뛴다. migrator는 한 트랜잭션이라 여기서 CONCURRENTLY를 쓸 수 없다.
CREATE INDEX IF NOT EXISTS "Todo_categoryId_idx" ON "Todo" ("categoryId");
