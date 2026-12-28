import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { PlopTypes } from '@turbo/gen';
import { Project, SyntaxKind } from 'ts-morph';

const KEBAB_CASE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const ID_TYPES = ['serial', 'cuid'] as const;
const TEMPLATE_ROOT = 'templates/api-slice';

function validateKebabCase(input: string): true | string {
  return KEBAB_CASE.test(input) ? true : 'kebab-case로 입력하세요 (예: memos)';
}

// [생성 경로, 템플릿 경로]. 경로의 {{…}}는 plop이 답으로 채운다
const SLICE_FILES: ReadonlyArray<readonly [string, string]> = [
  ['domain/{{aggregate}}.aggregate.ts', 'domain/aggregate.ts.hbs'],
  ['domain/{{aggregate}}-id.vo.ts', 'domain/id.vo.ts.hbs'],
  ['domain/{{aggregate}}-name.vo.ts', 'domain/name.vo.ts.hbs'],
  ['domain/{{slice}}.errors.ts', 'domain/errors.ts.hbs'],
  ['application/ports/{{aggregate}}.repository.port.ts', 'application/repository.port.ts.hbs'],
  [
    'application/ports/{{aggregate}}.repository.port.spec.ts',
    'application/repository.port.spec.ts.hbs',
  ],
  ['application/{{slice}}.lock-keys.ts', 'application/lock-keys.ts.hbs'],
  ['application/{{slice}}.log-events.ts', 'application/log-events.ts.hbs'],
  ['application/use-cases/create-{{aggregate}}.use-case.ts', 'application/create.use-case.ts.hbs'],
  [
    'application/use-cases/create-{{aggregate}}.use-case.spec.ts',
    'application/create.use-case.spec.ts.hbs',
  ],
  ['application/use-cases/list-{{slice}}.use-case.ts', 'application/list.use-case.ts.hbs'],
  [
    'application/use-cases/list-{{slice}}.use-case.spec.ts',
    'application/list.use-case.spec.ts.hbs',
  ],
  [
    'infrastructure/persistence/drizzle-{{aggregate}}.repository.ts',
    'infrastructure/drizzle.repository.ts.hbs',
  ],
  ['infrastructure/persistence/{{aggregate}}-row.mapper.ts', 'infrastructure/row.mapper.ts.hbs'],
  ['presentation/http/v1/{{aggregate}}.controller.ts', 'presentation/controller.ts.hbs'],
  ['presentation/http/v1/{{aggregate}}.dto.ts', 'presentation/dto.ts.hbs'],
  ['presentation/http/v1/{{aggregate}}-response.mapper.ts', 'presentation/response.mapper.ts.hbs'],
  ['{{context}}-{{slice}}.module.ts', 'module.ts.hbs'],
  ['{{context}}-{{slice}}.providers.ts', 'providers.ts.hbs'],
  ['{{context}}-{{slice}}.public.ts', 'public.ts.hbs'],
];

const TEST_FILES: ReadonlyArray<readonly [string, string]> = [
  ['fixtures/{{context}}/{{aggregate}}.fixture.ts', 'test/fixture.ts.hbs'],
  ['doubles/{{context}}/in-memory-{{aggregate}}.repository.ts', 'test/in-memory.repository.ts.hbs'],
  ['contracts/{{context}}/{{aggregate}}-repository.contract.ts', 'test/repository.contract.ts.hbs'],
  [
    'integration/{{context}}/{{slice}}/drizzle-{{aggregate}}.repository.integration-spec.ts',
    'test/repository.integration-spec.ts.hbs',
  ],
];

const CONTRACT_FILES: ReadonlyArray<readonly [string, string]> = [
  ['contracts/{{aggregate}}/v1/index.ts', 'contracts/index.ts.hbs'],
  ['contracts/{{aggregate}}/v1/{{aggregate}}.request.ts', 'contracts/request.ts.hbs'],
  ['contracts/{{aggregate}}/v1/{{aggregate}}.response.ts', 'contracts/response.ts.hbs'],
  ['vocabulary/{{aggregate}}.constants.ts', 'contracts/constants.ts.hbs'],
];

interface IdTemplateData {
  readonly isSerial: boolean;
  readonly idTsType: 'number' | 'string';
}

function addFiles(
  baseDirectory: string,
  files: ReadonlyArray<readonly [string, string]>,
  data: IdTemplateData,
): PlopTypes.AddActionConfig[] {
  return files.map(([path, templateFile]) => ({
    type: 'add',
    path: `${baseDirectory}/${path}`,
    templateFile: `${TEMPLATE_ROOT}/${templateFile}`,
    data,
    abortOnFail: true,
  }));
}

function registerSlice(path: string, moduleName: string, moduleSpecifier: string): string {
  const source = new Project({ skipLoadingLibFiles: true }).addSourceFileAtPath(path);
  const decorator = source
    .getClasses()
    .flatMap((declaration) => declaration.getDecorators())
    .find((item) => item.getName() === 'Module');
  const metadata = decorator?.getArguments()[0]?.asKind(SyntaxKind.ObjectLiteralExpression);
  if (metadata == null) {
    throw new Error(`${path}에서 @Module 설정을 찾지 못했습니다.`);
  }

  if (source.getImportDeclaration(moduleSpecifier) == null) {
    source.addImportDeclaration({ namedImports: [moduleName], moduleSpecifier });
  }
  for (const name of ['imports', 'exports']) {
    const property = metadata.getProperty(name);
    if (property == null) {
      metadata.addPropertyAssignment({ name, initializer: `[${moduleName}]` });
      continue;
    }
    const modules = property
      .asKindOrThrow(SyntaxKind.PropertyAssignment)
      .getInitializerIfKindOrThrow(SyntaxKind.ArrayLiteralExpression);
    if (!modules.getElements().some((element) => element.getText() === moduleName)) {
      modules.addElement(moduleName);
    }
  }
  source.saveSync();
  return `${path}에 ${moduleName}을 등록했습니다.`;
}

function registerTable(path: string, rendered: string): string {
  const project = new Project({ skipLoadingLibFiles: true });
  const schema = project.addSourceFileAtPath(path);
  const template = project.createSourceFile('generated-table.ts', rendered);
  for (const declaration of template.getImportDeclarations()) {
    const specifier = declaration.getModuleSpecifierValue();
    if (specifier === `./${schema.getBaseNameWithoutExtension()}.js`) {
      continue;
    }
    const existing = schema.getImportDeclaration(specifier);
    if (existing == null) {
      schema.addImportDeclaration(declaration.getStructure());
      continue;
    }
    const names = new Set(existing.getNamedImports().map((entry) => entry.getName()));
    const missing = declaration
      .getNamedImports()
      .map((entry) => entry.getName())
      .filter((name) => !names.has(name));
    existing.addNamedImports(missing);
  }
  schema.addVariableStatements(
    template.getVariableStatements().map((statement) => statement.getStructure()),
  );
  schema.saveSync();
  return `${path}에 테이블을 등록했습니다.`;
}

export default function generator(plop: PlopTypes.NodePlopAPI): void {
  plop.setGenerator('api-slice', {
    description: '규칙대로 서버 slice(도메인·UseCase·저장소·HTTP·테스트)와 계약 뼈대를 만든다',
    prompts: [
      {
        type: 'input',
        name: 'context',
        message: 'Bounded Context (kebab-case, 예: notes)',
        validate: validateKebabCase,
      },
      {
        type: 'input',
        name: 'slice',
        message: 'slice (kebab-case 복수, 예: memos)',
        validate: validateKebabCase,
      },
      {
        type: 'input',
        name: 'aggregate',
        message: 'Aggregate (kebab-case 단수, 예: memo)',
        validate: validateKebabCase,
      },
      {
        type: 'list',
        name: 'idType',
        message: 'id 종류 (serial: DB 시퀀스, cuid: 앱이 만드는 문자열)',
        choices: [...ID_TYPES],
      },
    ],
    actions: (answers) => {
      const isSerial = answers?.idType === 'serial';
      const data: IdTemplateData = { isSerial, idTsType: isSerial ? 'number' : 'string' };

      const context = String(answers?.context);
      const slice = String(answers?.slice);
      const schemaPath = join(
        plop.getDestBasePath(),
        `apps/api/src/platform/database/schema/${context}.schema.ts`,
      );
      const hasSchema = existsSync(schemaPath);
      const schemaActions: PlopTypes.ActionType[] = hasSchema
        ? [
            () =>
              registerTable(
                schemaPath,
                plop.renderString(
                  readFileSync(
                    join(plop.getPlopfilePath(), TEMPLATE_ROOT, 'schema.ts.hbs'),
                    'utf8',
                  ),
                  { ...answers, ...data },
                ),
              ),
          ]
        : [
            {
              type: 'add',
              path: 'apps/api/src/platform/database/schema/{{context}}.schema.ts',
              templateFile: `${TEMPLATE_ROOT}/schema.ts.hbs`,
              data,
              abortOnFail: true,
            },
            {
              type: 'append',
              path: 'apps/api/src/platform/database/schema/tables.schema.ts',
              template: 'export * from "./{{context}}.schema.js";',
            },
          ];
      const contextModulePath = join(
        plop.getDestBasePath(),
        `apps/api/src/modules/${context}/${context}.module.ts`,
      );
      const contextModuleActions: PlopTypes.ActionType[] = existsSync(contextModulePath)
        ? [
            () =>
              registerSlice(
                contextModulePath,
                plop.renderString('{{pascalCase context}}{{pascalCase slice}}Module', answers),
                `./${slice}/${context}-${slice}.module.js`,
              ),
          ]
        : [
            {
              type: 'add',
              path: 'apps/api/src/modules/{{context}}/{{context}}.module.ts',
              templateFile: `${TEMPLATE_ROOT}/context.module.ts.hbs`,
              abortOnFail: true,
            },
          ];

      const files = [
        ...addFiles('apps/api/src/modules/{{context}}/{{slice}}', SLICE_FILES, data),
        ...addFiles('apps/api/test', TEST_FILES, data),
        ...addFiles('packages/api/src', CONTRACT_FILES, data),
      ];
      const vocabulary = 'packages/api/src/vocabulary/index.ts';
      return [
        ...files,
        ...contextModuleActions,
        ...schemaActions,
        {
          type: 'append',
          path: vocabulary,
          template: 'export * from "./{{aggregate}}.constants.js";',
          unique: true,
        },
        () => {
          const paths = [
            ...files.map((file) => plop.renderString(file.path, answers)),
            contextModulePath,
            schemaPath,
            vocabulary,
          ];
          if (!hasSchema) {
            paths.push('apps/api/src/platform/database/schema/tables.schema.ts');
          }
          execFileSync('pnpm', ['exec', 'oxfmt', '--write', ...paths], {
            cwd: plop.getDestBasePath(),
            stdio: 'inherit',
          });
          return '생성한 파일과 등록한 모듈을 포맷했습니다.';
        },
        () =>
          [
            '다음을 직접 마무리한다:',
            '1. platform/database/schema/<context>.schema.ts에 테이블이 있는지 확인하고 pnpm db:generate',
            '2. app.module.ts에는 <Context>Module(modules/<context>/<context>.module.ts)만 import한다. slice Module을 직접 넣지 않는다',
            '3. pnpm --filter @aido/api build && pnpm check',
          ].join('\n'),
      ];
    },
  });
}
