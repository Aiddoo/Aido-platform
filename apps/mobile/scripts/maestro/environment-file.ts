import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

import { z } from 'zod';

export function readEnvFile(path: string): Map<string, string> {
  if (!existsSync(path)) {
    return new Map();
  }
  const entries = z.record(z.string(), z.string()).parse(parseEnv(readFileSync(path, 'utf8')));
  return new Map(Object.entries(entries));
}

export function writeEnvFile(path: string, entries: Map<string, string>): void {
  // 캡처 셸과 Node 양쪽이 읽는다. 작은따옴표 안에서는 셸이 명령과 변수를 확장하지 않는다.
  const quote = (value: string) => {
    if (/[\r\n']/.test(value)) {
      throw new Error('로컬 계정 파일에는 줄바꿈이나 작은따옴표를 쓸 수 없습니다.');
    }
    return /^[A-Za-z0-9_.@+:/-]*$/.test(value) ? value : `'${value}'`;
  };
  const body = [...entries]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${quote(value)}`)
    .join('\n');
  writeFileSync(path, `${body}\n`, { mode: 0o600 });
  chmodSync(path, 0o600);
}
