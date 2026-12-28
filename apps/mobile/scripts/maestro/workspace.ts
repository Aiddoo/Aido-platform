import { existsSync, globSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { parse, parseAllDocuments } from 'yaml';
import { z } from 'zod';

export const WORKSPACE_DIR = resolve(import.meta.dirname, '../../.maestro');
export const ENV_FILE = join(WORKSPACE_DIR, '.env.maestro');

const workspaceSchema = z.object({
  flows: z.array(z.string()),
  includeTags: z.array(z.string()).default([]),
  excludeTags: z.array(z.string()).default([]),
});
const cliSchema = z.object({
  'include-tags': z.array(z.string()).default([]),
  'exclude-tags': z.array(z.string()).default([]),
  device: z.string().min(1).optional(),
  udid: z.string().min(1).optional(),
  help: z.boolean().default(false),
});
const headerSchema = z.object({ tags: z.array(z.string()).default([]) });

export function loadWorkspaceEnv() {
  if (existsSync(ENV_FILE)) {
    process.loadEnvFile(ENV_FILE);
  }
  process.env.MAESTRO_APP_ID ??= 'com.aido.mobile.dev';
  process.env.MAESTRO_APP_SCHEME ??= 'aido-dev';
  process.env.MAESTRO_API_URL ??= 'http://localhost:8080';
  process.env.MAESTRO_METRO_URL ??= 'http://localhost:8081';
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.MAESTRO_APP_ID !== 'com.aido.mobile.dev' ||
    process.env.MAESTRO_APP_SCHEME !== 'aido-dev'
  ) {
    throw new Error('개발 빌드에서만 Maestro를 실행할 수 있습니다.');
  }
}

function tagsOf(values: readonly string[]): Set<string> {
  return new Set(values.flatMap((value) => value.split(',')));
}

// 실행 목록과 순서는 Maestro가 결정한다. Node는 로컬 도구가 필요한지만 확인한다.
export function resolveSetup(parameters: string[]) {
  const parsed = parseArgs({
    args: parameters,
    strict: false,
    options: {
      'include-tags': { type: 'string', multiple: true },
      'exclude-tags': { type: 'string', multiple: true },
      device: { type: 'string' },
      udid: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const values = cliSchema.parse(parsed.values);
  const { flows, includeTags, excludeTags } = workspaceSchema.parse(
    parse(readFileSync(join(WORKSPACE_DIR, 'config.yaml'), 'utf8')),
  );
  const included = tagsOf([...includeTags, ...values['include-tags']]);
  const excluded = tagsOf([...excludeTags, ...values['exclude-tags']]);
  const required = new Set<string>();
  for (const path of globSync(flows, { cwd: WORKSPACE_DIR })) {
    if (!path.endsWith('.yaml') && !path.endsWith('.yml')) {
      continue;
    }
    const [header] = parseAllDocuments(readFileSync(join(WORKSPACE_DIR, path), 'utf8'));
    if (header == null || header.errors.length > 0) {
      throw new Error(`Maestro 흐름 설정을 읽을 수 없습니다. ${path}`);
    }
    const { tags } = headerSchema.parse(header.toJS());
    if (
      values.help ||
      tags.some((tag) => excluded.has(tag)) ||
      (included.size > 0 && !tags.some((tag) => included.has(tag)))
    ) {
      continue;
    }
    for (const tag of tags) {
      required.add(tag);
    }
  }

  const deviceId = values.device ?? values.udid ?? 'booted';
  if (required.has('push') && deviceId.includes(',')) {
    throw new Error('푸시는 iOS 시뮬레이터 하나를 --device로 지정하세요.');
  }
  return {
    invitation: required.has('needs-invitation'),
    friendRequest: required.has('needs-friend-request'),
    push: required.has('push'),
    deviceId,
  };
}

export type MaestroSetup = ReturnType<typeof resolveSetup>;
