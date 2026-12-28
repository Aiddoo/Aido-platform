import assert from 'node:assert/strict';
import { test } from 'node:test';

import { deleteLocalUsers, resolveLocalTarget } from '../local-database.ts';

test('로컬 주소로 보이는 URL도 외부 호스트 변경 옵션과 운영 DB 이름을 거절한다', () => {
  // Given
  const apiUrl = 'http://localhost:8080';
  const baseUrl = 'postgresql://localhost:5433/';

  // When
  const resolve = (name) => resolveLocalTarget(apiUrl, baseUrl + name);

  // Then
  assert.throws(() => resolve('qa?host=example.test'), /추가 옵션/);
  assert.throws(() => resolve('qa_%70rod'), /prod/);
  assert.throws(() => resolveLocalTarget('https://example.test', baseUrl + 'qa'), /로컬 HTTP/);
  assert.equal(resolve('qa').apiUrl, apiUrl);
});

test('한 계정이라도 테스트용 메일이 아니면 DB에 연결된 상태에서도 삭제 작업을 시작하지 않는다', async () => {
  // Given
  const queries = [];
  const database = { query: (sql) => queries.push(sql) };

  // When
  const deletion = deleteLocalUsers(database, ['tester@demo.aido.kr', 'person@example.test']);

  // Then
  await assert.rejects(deletion);
  assert.deepEqual(queries, []);
});
