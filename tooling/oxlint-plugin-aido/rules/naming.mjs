import {
  collectImportedNames,
  getKeyName,
  isComponentName,
  isFunction,
  splitIdentifierWords,
  topLevelDeclarations,
} from '../ast.mjs';

const DEFAULT_FORBIDDEN_SUFFIXES = [
  'Body',
  'Bodies',
  'Frame',
  'Frames',
  'Section',
  'Sections',
  'Block',
  'Blocks',
  'Wrapper',
  'Wrappers',
];

function getMemberPropertyName(node) {
  return node?.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier'
    ? node.property.name
    : null;
}

// id를 좁혀 받는 조각의 정해진 이름(`X.Contents`, namespace-part-name이 `Content`를 이 이름으로 바꾸라고 한다).
// 네임스페이스 조각으로 단 이름이 정확히 이것일 때만 접미사 금지에서 뺀다
const NARROWED_PART_NAME = 'Contents';

/** `X.Contents = XContents;`로 단 함수의 이름 */
function collectNarrowedPartFunctionNames(program) {
  const names = new Set();
  for (const { type, expression } of program.body) {
    if (
      type === 'ExpressionStatement' &&
      expression.type === 'AssignmentExpression' &&
      expression.right.type === 'Identifier' &&
      getMemberPropertyName(expression.left) === NARROWED_PART_NAME
    ) {
      names.add(expression.right.name);
    }
  }
  return names;
}

function isExportedDeclaration(node) {
  const statement = node.type === 'VariableDeclarator' ? node.parent.parent : node.parent;
  return ['ExportNamedDeclaration', 'ExportDefaultDeclaration'].includes(statement.type);
}

const BARE_SHEET_NAME = /(?<!Bottom)Sheet$/u;
const LIST_ITEM_NAME = /[a-z0-9]Item$/u;

/** 원본 부품과 다른 말로 끝나는 이름이면 고칠 방향 */
function findPartNameProblem(name, node) {
  if (BARE_SHEET_NAME.test(name)) {
    return '바닥 시트는 원본 이름대로 *BottomSheet로 끝냅니다(NudgeMessageBottomSheet).';
  }
  if (LIST_ITEM_NAME.test(name) && isExportedDeclaration(node)) {
    return '밖에서 쓰는 목록의 줄은 *Row입니다(TodoCommentRow). Item은 부모의 조각 X.Item에만 씁니다.';
  }
  return null;
}

// 역할이 드러나지 않는 조각 이름(Body, Frame, Section, Blocks, Wrapper)과 원본 부품과 다른 끝말을 막는다.
// standaloneNames는 네임스페이스 조각(`X.Header`)이 아닌 선언에만 건다. allowNames는 공용 카탈로그가 정한 이름이라 예외다
const componentName = {
  meta: {
    type: 'suggestion',
    schema: [
      {
        type: 'object',
        properties: {
          suffixes: { type: 'array', items: { type: 'string' } },
          standaloneNames: { type: 'array', items: { type: 'string' } },
          allowNames: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const allowNames = new Set(context.options[0]?.allowNames ?? []);
    const suffixes = context.options[0]?.suffixes ?? DEFAULT_FORBIDDEN_SUFFIXES;
    const standaloneNames = new Set(context.options[0]?.standaloneNames ?? []);
    let narrowedPartFunctionNames = new Set();
    function check(node, name, isStandalone) {
      if (!isComponentName(name) || allowNames.has(name) || narrowedPartFunctionNames.has(name)) {
        return;
      }
      if (!isStandalone && name === NARROWED_PART_NAME) {
        return;
      }
      const suffix = suffixes.find((candidate) => name.endsWith(candidate));
      if (suffix != null || (isStandalone && standaloneNames.has(name))) {
        context.report({
          node,
          message: `${name}: 위치·틀을 말하는 컴포넌트 이름(${[...suffixes, ...standaloneNames].join(', ')})을 쓰지 않습니다. 역할이 드러나는 이름을 짓거나 스크린에 펼치세요.`,
        });
      }
    }
    function checkPartName(node, name) {
      if (!isComponentName(name) || allowNames.has(name)) {
        return;
      }
      const problem = findPartNameProblem(name, node);
      if (problem != null) {
        context.report({ node, message: `${name}: ${problem}` });
      }
    }
    return {
      Program(program) {
        narrowedPartFunctionNames = collectNarrowedPartFunctionNames(program);
      },
      FunctionDeclaration(node) {
        check(node, node.id?.name ?? null, true);
        checkPartName(node, node.id?.name ?? null);
      },
      VariableDeclarator(node) {
        if (
          node.id.type === 'Identifier' &&
          (isFunction(node.init) || node.init?.type === 'CallExpression')
        ) {
          check(node, node.id.name, true);
          checkPartName(node, node.id.name);
        }
      },
      AssignmentExpression(node) {
        if (node.operator === '=' && isFunction(node.right)) {
          check(node, getMemberPropertyName(node.left), false);
        }
      },
    };
  },
};

const XXX_OF_NAME = /^[a-z][A-Za-z0-9]*[a-z0-9]Of$/u;
// `getLimitFromError`·`toPlanFromDraft`처럼 값을 만드는 동사 뒤에 출처를 붙이는 꼴. `removeTodoFromList`·`openFromReentry`처럼
// 동작이 일어나는 곳을 말하는 이름은 뜻이 달라 둔다
const XXX_FROM_NAME =
  /^(?:get|to|create|find|with|calculate|parse|format|resolve|use)[A-Z][A-Za-z0-9]*From[A-Z][A-Za-z0-9]*$/u;
const TRY_NAME = /^try[A-Z]/u;

const functionName = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    function check(node, id) {
      if (id?.type !== 'Identifier') {
        return;
      }
      if (XXX_OF_NAME.test(id.name)) {
        context.report({
          node,
          message: `${id.name}: xxxOf 대신 동사로 시작하는 이름을 씁니다.`,
        });
      }
      if (XXX_FROM_NAME.test(id.name) || TRY_NAME.test(id.name)) {
        context.report({
          node,
          message: `${id.name}: xxxFrom·tryX 대신 동사로 시작하고 결과를 말하는 이름을 씁니다(없으면 null은 find*, 변환은 to*).`,
        });
      }
    }
    return {
      FunctionDeclaration(node) {
        check(node, node.id);
      },
      VariableDeclarator(node) {
        check(node, node.id);
      },
    };
  },
};

// 판별 이름은 긍정으로 짓고 허용을 묻는 판별은 can*으로 쓴다(apps/mobile/docs/architecture/model.md#모델과-policy).
// 가져온 이름과 구조 분해는 라이브러리와 서버 계약이 정한 이름이라 선언만 검사한다.
const FORBIDDEN_PREDICATE_NAME = /^(?:isNot[A-Z]|hasNo[A-Z]|is(?:[A-Z]\w*)?(?:Allowed|Eligible)$)/u;
// OS 권한 상태의 이름 그대로다
const OS_STATE_PREDICATE_NAMES = new Set(['isNotDetermined']);
const SIGNATURE_TYPES = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
  'TSDeclareFunction',
  'TSEmptyBodyFunctionExpression',
  'TSFunctionType',
  'TSConstructorType',
  'TSCallSignatureDeclaration',
  'TSConstructSignatureDeclaration',
  'TSMethodSignature',
]);

function getParameterName(parameter) {
  switch (parameter.type) {
    case 'Identifier':
      return parameter;
    case 'AssignmentPattern':
    case 'RestElement':
      return getParameterName(
        parameter.type === 'RestElement' ? parameter.argument : parameter.left,
      );
    case 'TSParameterProperty':
      return getParameterName(parameter.parameter);
    default:
      return null;
  }
}

const predicateName = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    function check(identifier) {
      if (
        identifier?.type === 'Identifier' &&
        FORBIDDEN_PREDICATE_NAME.test(identifier.name) &&
        !OS_STATE_PREDICATE_NAMES.has(identifier.name)
      ) {
        context.report({
          node: identifier,
          message: `${identifier.name}: 판별 이름은 긍정으로 짓고(isNot*, hasNo* 금지), 허용을 묻는 판별은 can*으로 쓰세요(is*Allowed, is*Eligible 금지). 값이 뒤집히면 호출부를 하나씩 확인하세요.`,
        });
      }
    }
    function checkKey(node) {
      if (!node.computed) {
        check(node.key);
      }
    }
    const visitor = {
      FunctionDeclaration(node) {
        check(node.id);
      },
      VariableDeclarator(node) {
        check(node.id);
      },
      MethodDefinition(node) {
        if (node.kind === 'method') {
          checkKey(node);
        }
      },
      TSMethodSignature(node) {
        if (node.kind === 'method') {
          checkKey(node);
        }
      },
      TSAbstractMethodDefinition: checkKey,
      TSPropertySignature: checkKey,
      PropertyDefinition: checkKey,
      TSAbstractPropertyDefinition: checkKey,
      Property(node) {
        if (node.parent.type === 'ObjectExpression' && !node.shorthand && node.kind === 'init') {
          checkKey(node);
        }
      },
    };
    for (const type of SIGNATURE_TYPES) {
      const previous = visitor[type];
      visitor[type] = (node) => {
        previous?.(node);
        for (const parameter of node.params ?? []) {
          check(getParameterName(parameter));
        }
      };
    }
    return visitor;
  },
};

// 폼 값은 *FormValues, mutation 인자는 *Variables다. Params는 route 값에만 쓴다
const typeName = {
  meta: {
    type: 'suggestion',
    schema: [
      {
        type: 'object',
        properties: { suffixes: { type: 'array', items: { type: 'string' } } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const suffixes = context.options[0]?.suffixes ?? ['FormInput'];
    function check(node) {
      const { name } = node.id;
      if (suffixes.some((suffix) => name.endsWith(suffix))) {
        context.report({
          node,
          message: `${name}: 폼 값은 *FormValues, mutation 인자는 *Variables로 짓습니다. Params는 route 값에만 씁니다.`,
        });
      }
    }
    return { TSInterfaceDeclaration: check, TSTypeAliasDeclaration: check };
  },
};

function isIconComponentType(type, sourceCode) {
  switch (type?.type) {
    case 'TSUnionType':
      return type.types.some((member) => isIconComponentType(member, sourceCode));
    case 'TSTypeReference':
      return type.typeName.type === 'Identifier' && type.typeName.name === 'StyledIcon';
    case 'TSTypeQuery':
      return sourceCode.getText(type.exprName).endsWith('Icon');
    default:
      return false;
  }
}

// heroui-native가 쓰는 이름. onValueChange는 글자·숫자 입력도 쓰는 이름이라 넣지 않는다
const HEROUI_PROP_NAMES = new Map([
  ['disabled', 'isDisabled'],
  ['selected', 'isSelected'],
  ['checked', 'isSelected'],
  ['open', 'isOpen'],
  ['visible', 'isOpen'],
  ['onToggle', 'onSelectedChange'],
  ['onCheckedChange', 'onSelectedChange'],
]);

// `onPressIn`·`onPressOut`은 React Native가 정한 이름이다
const VERB_FIRST_CALLBACK = /^on(Press|Select)(?!In$|Out$)([A-Z]\w*)$/u;

function isPropsMember(signature) {
  const { parent } = signature;
  if (parent.type === 'TSInterfaceBody') {
    return parent.parent.id.name.endsWith('Props');
  }
  let declaration = parent;
  while (['TSTypeLiteral', 'TSIntersectionType'].includes(declaration.type)) {
    declaration = declaration.parent;
  }
  return declaration.type === 'TSTypeAliasDeclaration' && declaration.id.name.endsWith('Props');
}

// 아이콘 컴포넌트를 받는 prop은 `Icon: StyledIcon`, 그려 둔 요소는 `icon: ReactNode`이고, 상태와 콜백은 heroui-native와 같은 이름이다
const propName = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    return {
      TSPropertySignature(node) {
        const herouiName = HEROUI_PROP_NAMES.get(getKeyName(node));
        if (herouiName != null && isPropsMember(node)) {
          context.report({
            node: node.key,
            message: `${getKeyName(node)}: prop 이름은 heroui-native와 같은 ${herouiName}입니다(docs/architecture/ui.md).`,
          });
        }
        const verbFirst = VERB_FIRST_CALLBACK.exec(getKeyName(node) ?? '');
        if (verbFirst != null && isPropsMember(node)) {
          const [, verb, target] = verbFirst;
          context.report({
            node: node.key,
            message: `${getKeyName(node)}: 콜백은 대상, 동작 순서입니다. on${target}${verb}로 쓰세요(docs/architecture/ui.md).`,
          });
        }
        if (
          !node.computed &&
          node.key.type === 'Identifier' &&
          isIconComponentType(node.typeAnnotation?.typeAnnotation, context.sourceCode) &&
          !/^(?:[A-Z][A-Za-z]*)?Icon$/u.test(node.key.name)
        ) {
          context.report({
            node: node.key,
            message: `${node.key.name}: 아이콘 컴포넌트를 받는 prop은 \`Icon: StyledIcon\`으로 쓰세요. 그려 둔 요소를 받으면 \`icon: ReactNode\`입니다.`,
          });
        }
      },
    };
  },
};

// 같은 뜻의 조각은 한 이름이다(docs/architecture/ui.md#네임스페이스반복-ui추출)
const NAMESPACE_PART_NAMES = new Map([
  ['Row', 'Item'],
  ['Cell', 'Item'],
  ['Entry', 'Item'],
  ['PaneLoading', 'Loading'],
  ['Skeleton', 'Loading'],
  ['PaneError', 'Error'],
  ['Fallback', 'Error'],
  ['Content', 'Contents'],
]);

function getNamespacePartReplacement(property) {
  if (NAMESPACE_PART_NAMES.has(property)) {
    return NAMESPACE_PART_NAMES.get(property);
  }
  return property.endsWith('Skeleton') ? 'Loading' : null;
}

/** `export const X = { Root: XRoot, Item }`: 컴포넌트만 담은 객체 */
function isComponentObject(node) {
  return (
    node?.type === 'ObjectExpression' &&
    node.properties.length > 0 &&
    node.properties.every(
      (property) =>
        property.type === 'Property' &&
        isComponentName(getKeyName(property)) &&
        ((property.value.type === 'Identifier' && isComponentName(property.value.name)) ||
          isFunction(property.value)),
    )
  );
}

// 조각은 `X.Part = XPart`로 달고 이름은 Item·Loading·Error·Empty·Link·Contents다. 객체로 묶은 네임스페이스는 쓰지 않는다
const namespacePartName = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    return {
      AssignmentExpression(node) {
        const property = node.operator === '=' ? getMemberPropertyName(node.left) : null;
        if (!isComponentName(property) || node.left.object.type === 'ThisExpression') {
          return;
        }
        const replacement = getNamespacePartReplacement(property);
        if (replacement != null) {
          context.report({
            node: node.left.property,
            message: `${property}: 네임스페이스 조각은 \`X.${replacement}\`로 거세요. 행마다 다른 로딩은 \`X.Item.Loading\`처럼 그 행에 겁니다.`,
          });
        }
      },
      VariableDeclarator(node) {
        if (
          node.parent.parent?.type === 'ExportNamedDeclaration' &&
          node.id.type === 'Identifier' &&
          /^\p{Lu}[\p{Ll}\d]/u.test(node.id.name) &&
          isComponentObject(node.init)
        ) {
          context.report({
            node: node.id,
            message: `${node.id.name}: 컴포넌트를 객체로 묶지 않습니다. 본체 함수에 \`${node.id.name}.Item = ${node.id.name}Item\`처럼 조각을 답니다.`,
          });
        }
      },
    };
  },
};

/** `X.Item.Loading`이면 `XItemLoading`. 식별자로만 이어진 이름이 아니면 null */
function getPartFunctionName(node) {
  if (node.type === 'Identifier') {
    return node.name;
  }
  const property = getMemberPropertyName(node);
  const parentName = property == null ? null : getPartFunctionName(node.object);
  return parentName == null ? null : `${parentName}${property}`;
}

// 조각은 `function XPart() {}` 뒤에 `X.Part = XPart;`로 단다. React Compiler는 대입식 오른쪽의 함수를 컴포넌트로
// 보지 않아 메모를 넣지 않는다. 가져온 이름이 `XPart`를 이미 쓰면 다른 이름을 쓴다
const namespaceFunctionName = {
  meta: { type: 'suggestion' },
  create(context) {
    let importedNames = new Set();
    let declaredFunctionNames = new Set();
    return {
      Program(program) {
        importedNames = collectImportedNames(program);
        declaredFunctionNames = new Set(
          [...topLevelDeclarations(program)]
            .filter((declaration) => declaration.type === 'FunctionDeclaration')
            .map((declaration) => declaration.id?.name),
        );
      },
      AssignmentExpression(node) {
        const property = node.operator === '=' ? getMemberPropertyName(node.left) : null;
        const expectedName = isComponentName(property) ? getPartFunctionName(node.left) : null;
        if (expectedName == null) {
          return;
        }
        if (isFunction(node.right)) {
          context.report({
            node: node.right,
            message: `네임스페이스 조각은 \`function ${expectedName}() {}\`로 선언한 뒤 \`${context.sourceCode.getText(node.left)} = ${expectedName};\`로 다세요. 대입식의 함수는 React Compiler가 건너뜁니다.`,
          });
          return;
        }
        const isMisnamed =
          node.right.type === 'Identifier' &&
          node.right.name !== expectedName &&
          declaredFunctionNames.has(node.right.name) &&
          !importedNames.has(expectedName);
        if (isMisnamed) {
          context.report({
            node: node.right,
            message: `${node.right.name}: 네임스페이스 조각의 함수 이름은 부모와 조각 이름을 이은 \`${expectedName}\`입니다. 가져온 이름과 겹치면 다른 이름을 씁니다.`,
          });
        }
      },
    };
  },
};

// 서버 이름은 풀어 쓴다(apps/api/docs/architecture/conventions.md#변수상수). camelCase·snake_case 토큰마다 금지 목록과 비교한다.
// 외부가 정한 이름(import·객체 리터럴 키·계약 schema 키)은 보지 않고 우리가 선언하는 이름만 본다
const DEFAULT_ABBREVIATIONS = {
  acc: 'accumulator',
  args: 'parameters',
  arr: 'array',
  cb: 'callback',
  cfg: 'config',
  cnt: 'count',
  conf: 'config',
  ctx: 'context',
  e: 'error',
  el: 'element',
  err: 'error',
  evt: 'event',
  fn: '역할 이름',
  idx: 'index',
  msg: 'message',
  msgs: 'messages',
  num: 'number',
  obj: 'object',
  opts: 'options',
  repo: 'repository',
  repos: 'repositories',
  req: 'request',
  res: 'response',
  str: 'string',
  svc: 'service',
  tmp: 'temporary',
  trx: 'transaction',
  tx: 'transaction',
  val: 'value',
  vals: 'values',
};

function collectPatternIdentifiers(pattern) {
  if (pattern == null) {
    return [];
  }
  switch (pattern.type) {
    case 'Identifier':
      return [pattern];
    case 'AssignmentPattern':
      return collectPatternIdentifiers(pattern.left);
    case 'RestElement':
      return collectPatternIdentifiers(pattern.argument);
    case 'ArrayPattern':
      return pattern.elements.flatMap(collectPatternIdentifiers);
    case 'ObjectPattern':
      return pattern.properties.flatMap((property) =>
        collectPatternIdentifiers(property.type === 'RestElement' ? property : property.value),
      );
    case 'TSParameterProperty':
      return collectPatternIdentifiers(pattern.parameter);
    default:
      return [];
  }
}

function keyName(key) {
  if (key?.type === 'Identifier' || key?.type === 'PrivateIdentifier') {
    return key.name;
  }
  return null;
}

const noAbbreviation = {
  meta: {
    type: 'suggestion',
    schema: [
      {
        type: 'object',
        properties: {
          abbreviations: { type: 'object', additionalProperties: { type: 'string' } },
          allow: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const options = context.options[0] ?? {};
    const abbreviations = { ...DEFAULT_ABBREVIATIONS, ...options.abbreviations };
    for (const allowed of options.allow ?? []) {
      delete abbreviations[allowed];
    }

    function check(node, name) {
      if (name == null) {
        return;
      }
      const words = splitIdentifierWords(name);
      // 한 글자(e)는 이름 전체일 때만 축약어다. userE처럼 이름의 일부면 다른 뜻이다
      const found = words.find(
        (word) => Object.hasOwn(abbreviations, word) && (word.length > 1 || words.length === 1),
      );
      if (found != null) {
        context.report({
          node,
          message: `${name}: 축약어 "${found}" 대신 "${abbreviations[found]}"처럼 풀어 쓴다(architecture/conventions.md 변수·상수).`,
        });
      }
    }

    function checkParameters(node) {
      for (const identifier of node.params.flatMap(collectPatternIdentifiers)) {
        check(identifier, identifier.name);
      }
    }

    return {
      VariableDeclarator(node) {
        for (const identifier of collectPatternIdentifiers(node.id)) {
          check(identifier, identifier.name);
        }
      },
      FunctionDeclaration(node) {
        check(node.id ?? node, node.id?.name ?? null);
        checkParameters(node);
      },
      FunctionExpression: checkParameters,
      ArrowFunctionExpression: checkParameters,
      CatchClause(node) {
        for (const identifier of collectPatternIdentifiers(node.param)) {
          check(identifier, identifier.name);
        }
      },
      PropertyDefinition(node) {
        check(node.key, keyName(node.key));
      },
      MethodDefinition(node) {
        check(node.key, keyName(node.key));
      },
      TSPropertySignature(node) {
        check(node.key, keyName(node.key));
      },
    };
  },
};

const FORBIDDEN_TYPE_NAME = /^.+(?:Record|Row|View|Snapshot)$/u;
const TYPE_DECLARATIONS = new Set([
  'TSTypeAliasDeclaration',
  'TSInterfaceDeclaration',
  'ClassDeclaration',
]);

// 조회 결과는 Read Model 한 용어다. record·row·view·snapshot이 섞이면 쓰기 모델·DB 행과 구별되지 않는다
const readModelSuffix = {
  meta: {
    type: 'suggestion',
    schema: [
      {
        type: 'object',
        properties: { exportSuffix: { type: 'string' } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const exportSuffix = context.options[0]?.exportSuffix ?? null;
    let reportedNames = new Set();
    function checkDeclaration(node) {
      const name = node.id?.name;
      if (name == null || !FORBIDDEN_TYPE_NAME.test(name)) {
        return;
      }
      reportedNames.add(name);
      context.report({
        node: node.id,
        message: `${name}: application 타입 이름에 Record·Row·View·Snapshot 접미사를 쓰지 않는다. 조회 결과는 <Noun>ReadModel, 쓰기 모델은 Entity·VO다.`,
      });
    }
    return {
      Program() {
        reportedNames = new Set();
      },
      TSTypeAliasDeclaration: checkDeclaration,
      TSInterfaceDeclaration: checkDeclaration,
      ClassDeclaration: checkDeclaration,
      'ExportNamedDeclaration:exit'(node) {
        const { declaration } = node;
        if (
          exportSuffix == null ||
          declaration == null ||
          !TYPE_DECLARATIONS.has(declaration.type)
        ) {
          return;
        }
        const name = declaration.id?.name;
        if (name == null || name.endsWith(exportSuffix) || reportedNames.has(name)) {
          return;
        }
        context.report({
          node: declaration.id,
          message: `${name}: *.read-model.ts가 내보내는 타입은 ${exportSuffix}로 끝낸다(<Noun>${exportSuffix}).`,
        });
      },
    };
  },
};

export default {
  'component-name': componentName,
  'function-name': functionName,
  'predicate-name': predicateName,
  'type-name': typeName,
  'prop-name': propName,
  'namespace-part-name': namespacePartName,
  'namespace-function-name': namespaceFunctionName,
  'no-abbreviation': noAbbreviation,
  'read-model-suffix': readModelSuffix,
};
