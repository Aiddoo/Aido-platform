import { createRuleTester } from '../rule-tester.mjs';
import rules from './http.mjs';

const tester = createRuleTester();
const FILENAME = 'apps/api/src/modules/notes/memos/presentation/http/v1/memo.controller.ts';

function controller(route, options = '{ path: "memos", version: API_VERSION.V1 }') {
  return `@ApiTags(SWAGGER_TAGS.MEMOS)\n@Controller(${options})\nexport class MemoController {\n${route}\n}`;
}

const DOCS =
  '@Post() @ApiDoc({ operationId: "createMemo" }) @ApiCreatedSuccessResponse({ type: MemoDto })';

tester.run('controller-contract', rules['controller-contract'], {
  valid: [
    {
      filename: FILENAME,
      code: controller(
        `${DOCS} create(@CurrentUser() user: User, @Body({ schema: MemoDto }) dto: MemoDto) {}`,
      ),
    },
    {
      filename: FILENAME,
      code: controller(
        '@Get() @ApiDoc({}) @RedirectResponse() open(@Query({ schema: OpenDto }) query: OpenDto) {}',
      ),
    },
    {
      filename: FILENAME,
      code: '@Controller({ path: "webhooks", version: API_VERSION.V1 })\nclass WebhookController { @Post() @ApiExcludeEndpoint() receive(@Body() body: unknown) {} }',
    },
    { filename: FILENAME, code: 'class Mapper { create(body: unknown) {} }' },
  ],
  invalid: [
    { filename: FILENAME, code: controller(`${DOCS} create(@Body() dto: MemoDto) {}`), errors: 1 },
    {
      filename: FILENAME,
      code: controller(`${DOCS} create(@Param("memoId") memoId: string) {}`),
      errors: 1,
    },
    {
      filename: FILENAME,
      code: controller('@Get() @ApiSuccessResponse({ type: MemoDto }) list() {}'),
      errors: 1,
    },
    { filename: FILENAME, code: controller('@Get() @ApiDoc({}) list() {}'), errors: 1 },
    { filename: FILENAME, code: controller('', '"memos"'), errors: 1 },
    {
      filename: FILENAME,
      code: controller('', '{ path: "memos", version: API_VERSION.V2 }'),
      errors: 1,
    },
    {
      filename: FILENAME,
      code: `@Controller({ path: "memos", version: API_VERSION.V1 })\nclass MemoController { ${DOCS} create() {} }`,
      errors: 1,
    },
  ],
});
