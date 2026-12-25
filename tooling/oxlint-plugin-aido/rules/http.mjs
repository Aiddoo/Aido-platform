import { getCalleeName, getKeyName } from '../ast.mjs';

const ROUTE_DECORATORS = new Set(['Get', 'Post', 'Put', 'Patch', 'Delete']);
const INPUT_DECORATORS = new Set(['Body', 'Query', 'Param']);
// redirect는 @RedirectResponse, 앱 봉투를 쓰지 않는 app-config 응답은 @ApiResponse로 적는다
const RESPONSE_DECORATORS = new Set([
  'ApiSuccessResponse',
  'ApiCreatedSuccessResponse',
  'ApiResponse',
  'RedirectResponse',
]);
const VERSION_FOLDER = /\/http\/v(\d+)\//u;

/** `@Get("a")`의 이름과 인자. 호출하지 않은 `@Get`은 인자가 없다 */
function readDecorators(node) {
  return (node.decorators ?? []).map(({ expression }) =>
    expression.type === 'CallExpression'
      ? { name: getCalleeName(expression.callee), arguments: expression.arguments }
      : { name: getCalleeName(expression), arguments: [] },
  );
}

function findProperty(node, name) {
  return node?.type === 'ObjectExpression'
    ? node.properties.find(
        (property) => property.type === 'Property' && getKeyName(property) === name,
      )
    : undefined;
}

function describeController(decorator, filename, sourceCode) {
  const [options] = decorator.arguments;
  const version = findProperty(options, 'version');
  if (findProperty(options, 'path') == null || version == null) {
    return '@Controller에 { path, version }을 함께 적습니다. v1도 명시합니다.';
  }
  const folderVersion = VERSION_FOLDER.exec(filename)?.[1];
  const versionText = sourceCode.getText(version.value);
  return folderVersion == null || versionText === `API_VERSION.V${folderVersion}`
    ? null
    : `http/v${folderVersion} 폴더의 컨트롤러인데 version이 ${versionText}입니다.`;
}

function describeRoute(names) {
  if (!names.includes('ApiDoc')) {
    return '@ApiDoc({ summary, operationId })가 없습니다. 앱과 문서가 이 이름으로 요청을 찾습니다.';
  }
  return names.some((name) => RESPONSE_DECORATORS.has(name))
    ? null
    : '성공 응답 decorator가 없습니다. @ApiSuccessResponse나 @ApiCreatedSuccessResponse를 붙입니다.';
}

// schema 없는 입력은 검증 없이 통과한다. OpenAPI snapshot은 DB가 있어야 돌아 늦게 알려 준다
const controllerContract = {
  meta: { type: 'problem' },
  create(context) {
    function checkInputs(method) {
      for (const parameter of method.value.params) {
        const input = readDecorators(parameter).find(({ name }) => INPUT_DECORATORS.has(name));
        if (input != null && findProperty(input.arguments.at(-1), 'schema') == null) {
          context.report({
            node: parameter,
            message: `@${input.name}()에 { schema }가 없어 검증 없이 들어옵니다. @${input.name}({ schema: XDto })로 씁니다.`,
          });
        }
      }
    }

    return {
      ClassDeclaration(node) {
        const classDecorators = readDecorators(node);
        const controller = classDecorators.find(({ name }) => name === 'Controller');
        if (controller == null) {
          return;
        }
        const controllerMessage = describeController(
          controller,
          context.filename,
          context.sourceCode,
        );
        if (controllerMessage != null) {
          context.report({ node: node.id ?? node, message: controllerMessage });
        }

        const documentedRoutes = node.body.body.filter((member) => {
          const names = readDecorators(member).map(({ name }) => name);
          return (
            names.some((name) => ROUTE_DECORATORS.has(name)) &&
            !names.includes('ApiExcludeEndpoint')
          );
        });
        for (const route of documentedRoutes) {
          const message = describeRoute(readDecorators(route).map(({ name }) => name));
          if (message != null) {
            context.report({ node: route.key, message });
          }
          checkInputs(route);
        }

        const hasTags = classDecorators.some(({ name }) => name === 'ApiTags');
        if (documentedRoutes.length > 0 && !hasTags) {
          context.report({
            node: node.id ?? node,
            message: '@ApiTags(SWAGGER_TAGS.X)가 없습니다.',
          });
        }
      },
    };
  },
};

export default {
  'controller-contract': controllerContract,
};
