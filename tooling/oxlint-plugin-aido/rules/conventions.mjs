import { getCalleeName, getPolicyNameOfObject, isFunction, unwrap } from '../ast.mjs';

const REACT_BASE_CLASS = /^(?:React\.)?(?:Pure)?Component$/u;
const ERROR_BASE_CLASS = /Error$/u;

function getSuperClassName(classNode) {
  const target = classNode.superClass;
  if (target == null) {
    return null;
  }
  if (target.type === 'Identifier') {
    return target.name;
  }
  if (target.type === 'MemberExpression' && !target.computed) {
    return `${target.object.name ?? ''}.${target.property.name ?? ''}`;
  }
  return null;
}

// 클래스 메서드는 prototype 메서드라 `this`가 떨어져 나가는 사고가 난다. 화살표 필드로 쓴다.
// React Component·Error 하위 클래스가 재정의하는 메서드와 getter·setter·생성자·override는 둔다
const noClassMethod = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    return {
      MethodDefinition(node) {
        if (node.kind !== 'method' || node.override === true) {
          return;
        }
        const classNode = node.parent?.parent;
        const superName = classNode == null ? null : getSuperClassName(classNode);
        if (
          superName != null &&
          (REACT_BASE_CLASS.test(superName) || ERROR_BASE_CLASS.test(superName))
        ) {
          return;
        }
        context.report({
          node: node.key,
          message:
            '클래스 메서드를 쓰지 않는다. 화살표 필드(`name = () => {}`)로 쓴다. React Component·Error 하위 클래스가 재정의하는 메서드만 예외다.',
        });
      },
    };
  },
};

// Nest 데코레이터는 prototype 메서드에 붙고, Entity는 행마다 만들어져 필드 함수가 그만큼 메모리를 쓴다
const noClassArrowField = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    return {
      PropertyDefinition(node) {
        if (isFunction(unwrap(node.value))) {
          context.report({
            node: node.key,
            message:
              '서버 클래스에 함수 필드(`name = () => {}`)를 쓰지 않는다. 메서드(`name() {}`)로, 비공개면 `#name() {}`으로 쓴다. (docs/conventions/functions.md)',
          });
        }
      },
    };
  },
};

// `{ run() {} }` 축약 메서드 대신 `{ run: () => {} }`로 쓴다. this로 서로를 부르는 Policy 객체(`const XPolicy = { … }`)만 메서드다
const noObjectMethodShorthand = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    return {
      Property(node) {
        if (
          node.method === true &&
          node.kind === 'init' &&
          node.parent?.type === 'ObjectExpression' &&
          getPolicyNameOfObject(node.parent) == null
        ) {
          context.report({
            node: node.key,
            message:
              '객체 메서드 축약을 쓰지 않는다. 화살표 프로퍼티(`name: () => {}`)로 쓴다. Policy 객체(`const XPolicy = { method(model) {} }`)만 예외다.',
          });
        }
      },
    };
  },
};

const DTO_ALIAS_SUFFIX = /(?:Dto|Schema)$/u;

// @aido/api 타입을 다른 이름으로 가져오면 계약 모양인 줄 알 수 있게 Dto·Schema로 끝낸다
const dtoAlias = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    return {
      ImportDeclaration(node) {
        if (
          typeof node.source.value !== 'string' ||
          !/^@aido\/api(?:\/|$)/u.test(node.source.value)
        ) {
          return;
        }
        for (const specifier of node.specifiers) {
          if (specifier.type !== 'ImportSpecifier') {
            continue;
          }
          const isType = node.importKind === 'type' || specifier.importKind === 'type';
          const imported =
            specifier.imported.type === 'Identifier'
              ? specifier.imported.name
              : specifier.imported.value;
          if (
            isType &&
            imported !== specifier.local.name &&
            !DTO_ALIAS_SUFFIX.test(specifier.local.name)
          ) {
            context.report({
              node: specifier.local,
              message: `${specifier.local.name}: @aido/api 타입을 별칭으로 가져오면 \`Dto\`나 \`Schema\`로 끝낸다(\`${imported} as ${imported}Dto\`).`,
            });
          }
        }
      },
    };
  },
};

const TIME_NAME_TOKEN = /(?:^|_)(?:DURATION|DELAY|TIMEOUT|INTERVAL|TTL)S?(?:_|$)/u;
const TIME_UNIT_SUFFIX = /_(?:MS|SECONDS|MINUTES|HOURS|DAYS)$/u;
const UPPER_SNAKE = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/u;

function isNumericValue(node) {
  const target = unwrap(node);
  switch (target?.type) {
    case 'Literal':
      return typeof target.value === 'number';
    case 'UnaryExpression':
      return isNumericValue(target.argument);
    case 'BinaryExpression':
      return isNumericValue(target.left) && isNumericValue(target.right);
    case 'ArrayExpression':
      return (
        target.elements.length > 0 &&
        target.elements.every((element) => element != null && isNumericValue(element))
      );
    default:
      return false;
  }
}

// 시간을 뜻하는 숫자 상수는 이름 끝에 단위를 붙인다(`SHEET_DELAY_MS`)
const timeConstantUnit = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    return {
      VariableDeclarator(node) {
        if (node.id.type !== 'Identifier' || node.init == null) {
          return;
        }
        const { name } = node.id;
        if (
          UPPER_SNAKE.test(name) &&
          TIME_NAME_TOKEN.test(name) &&
          !TIME_UNIT_SUFFIX.test(name) &&
          isNumericValue(node.init)
        ) {
          context.report({
            node: node.id,
            message: `${name}: 시간 상수는 이름 끝에 단위(_MS, _SECONDS, _MINUTES, _HOURS, _DAYS)를 붙인다.`,
          });
        }
      },
    };
  },
};

const QUERY_HOOKS = new Set([
  'useQuery',
  'useSuspenseQuery',
  'useInfiniteQuery',
  'useSuspenseInfiniteQuery',
]);

// 한 컴포넌트에 query가 둘 이상일 수 있어 `data`를 그대로 받지 않고 이름을 붙인다
const queryDataAlias = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    return {
      VariableDeclarator(node) {
        if (node.id.type !== 'ObjectPattern' || node.init == null) {
          return;
        }
        const init = unwrap(node.init);
        if (init?.type !== 'CallExpression' || !QUERY_HOOKS.has(getCalleeName(init.callee))) {
          return;
        }
        for (const property of node.id.properties) {
          if (
            property.type === 'Property' &&
            property.key.type === 'Identifier' &&
            property.key.name === 'data' &&
            property.value.type === 'Identifier' &&
            property.value.name === 'data'
          ) {
            context.report({
              node: property,
              message:
                '`{ data }`를 별칭 없이 받지 않는다. `{ data: todos }`처럼 무엇인지 드러나는 이름을 붙인다.',
            });
          }
        }
      },
    };
  },
};

// `ReturnType<typeof useX>` 대신 훅이 돌려주는 모양을 이름 있는 타입으로 선언한다
const noReturnTypeOfHook = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    return {
      TSTypeReference(node) {
        if (node.typeName.type !== 'Identifier' || node.typeName.name !== 'ReturnType') {
          return;
        }
        const argument = (node.typeArguments ?? node.typeParameters)?.params?.[0];
        if (
          argument?.type === 'TSTypeQuery' &&
          argument.exprName.type === 'Identifier' &&
          /^use[A-Z]/u.test(argument.exprName.name)
        ) {
          context.report({
            node,
            message: `ReturnType<typeof ${argument.exprName.name}>을 쓰지 않는다. 훅이 돌려주는 모양을 이름 있는 타입으로 선언해 훅과 쓰는 곳이 함께 쓴다.`,
          });
        }
      },
    };
  },
};

// 주석은 코드로 알 수 없는 이유만 남긴다(루트 AGENTS 공통 코드 규칙). 이름을 되풀이하는 한글 설명은 기계가 비교할 수 없어 리뷰로 본다
const RESTATING_JSDOC_TAG = /^\s*\*\s*@(?:param|returns?|example)\b/mu;
const MARKDOWN_IN_JSDOC = /^\s*\*\s*(?:\|.*\||#{1,6}\s|```)/mu;
const DIVIDER_COMMENT = /^\s*(?:[=\-─━#*]\s*){3,}/u;
const TITLED_DIVIDER_COMMENT = /^\s*([=\-─━#])\1+\s+\S.*\s\1{2,}\s*$/u;
const LINT_DIRECTIVE = /^\s*oxlint-disable/u;
// `Given`·`null`처럼 짧은 낱말은 우연히 같은 문자열이 있다
const MIN_REPEATED_TEXT_LENGTH = 5;

function isJsDoc(comment) {
  return comment.type === 'Block' && comment.value.startsWith('*');
}

/** 띄어쓰기와 문장부호를 뺀 글자. `서버 오류입니다.`와 `서버 오류입니다`를 같게 본다 */
function normalizeText(text) {
  return text.replaceAll(/[\s\p{P}\p{S}]/gu, '');
}

function getDependenciesInterfaceName(node) {
  const declaration = node.type === 'ExportNamedDeclaration' ? node.declaration : node;
  return declaration?.type === 'TSInterfaceDeclaration' &&
    declaration.id.name.endsWith('Dependencies')
    ? declaration.id.name
    : null;
}

const noRestatingComment = {
  meta: { type: 'suggestion' },
  create(context) {
    const { sourceCode } = context;
    const literalTexts = new Set();

    function collectText(text) {
      const normalized = normalizeText(text);
      if (normalized.length >= MIN_REPEATED_TEXT_LENGTH) {
        literalTexts.add(normalized);
      }
    }

    function describeJsDoc(comment) {
      if (RESTATING_JSDOC_TAG.test(comment.value)) {
        return 'JSDoc의 @param·@returns·@example은 타입과 코드가 이미 말한다. 코드로 알 수 없는 이유만 한 줄로 남긴다.';
      }
      if (MARKDOWN_IN_JSDOC.test(comment.value)) {
        return '주석에 표·제목·코드 블록을 넣지 않는다. 표는 코드의 상수나 docs 문서 한 곳에 둔다.';
      }
      const next = sourceCode.getTokenAfter(comment, { includeComments: true });
      const isComment = next?.type === 'Block' || next?.type === 'Line';
      // 규칙을 끄는 주석은 바로 아래 줄에만 들어 설명이 그 위에 올 수밖에 없다
      if (isComment && !LINT_DIRECTIVE.test(next.value)) {
        return '바로 뒤가 다른 주석이라 어느 선언의 설명도 아니다. 설명할 선언 위로 합치거나 지운다.';
      }
      return null;
    }

    function describeComment(comment) {
      if (DIVIDER_COMMENT.test(comment.value) && comment.type === 'Line') {
        return '구역 구분선 주석을 쓰지 않는다. 구역이 필요하면 파일·함수로 나눈다.';
      }
      if (TITLED_DIVIDER_COMMENT.test(comment.value)) {
        return '구역 구분선 주석을 쓰지 않는다. 구역이 필요하면 파일·함수로 나눈다.';
      }
      if (literalTexts.has(normalizeText(comment.value))) {
        return '같은 파일의 문자열을 되풀이하는 주석이다. 문자열 하나만 남긴다.';
      }
      return isJsDoc(comment) ? describeJsDoc(comment) : null;
    }

    return {
      Literal(node) {
        if (typeof node.value === 'string') {
          collectText(node.value);
        }
      },
      TemplateElement(node) {
        if (node.parent.expressions?.length === 0) {
          collectText(node.value.cooked ?? '');
        }
      },
      TSInterfaceDeclaration(node) {
        const statement = node.parent.type === 'ExportNamedDeclaration' ? node.parent : node;
        const name = getDependenciesInterfaceName(statement);
        const doc = sourceCode.getCommentsBefore(statement).at(-1);
        if (name != null && doc != null && isJsDoc(doc)) {
          context.report({
            node: doc,
            message: `${name}: 하는 일은 class 위에 쓴다. 의존성 묶음에 적으면 class에서 보이지 않는다.`,
          });
        }
      },
      'Program:exit'() {
        for (const comment of sourceCode.getAllComments()) {
          const message = describeComment(comment);
          if (message != null) {
            context.report({ node: comment, message });
          }
        }
      },
    };
  },
};

// `oxlint-disable-next-line 규칙 -- 이유`에서 지시문 뒤
const DISABLE_DIRECTIVE = /^\s*(?:oxlint|eslint)-disable(?:-next-line|-line)?(?=\s|$)(.*)$/su;

// 끄는 곳마다 왜 껐는지 남지 않으면 새 규칙이 늘 때 예외가 먼저 는다. 규칙 이름 없는 지시문은 앞으로 생길 규칙까지 끈다
const disableNeedsReason = {
  meta: { type: 'problem' },
  createOnce(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const directive = DISABLE_DIRECTIVE.exec(comment.value)?.[1];
          if (directive == null) {
            continue;
          }
          const [ruleNames, ...reason] = directive.split(/\s-{2,}(?:\s|$)/u);
          if (ruleNames.trim() === '' || reason.join('').trim() === '') {
            context.report({
              node: comment,
              message:
                '린트를 끄는 주석에는 규칙 이름과 이유를 함께 적는다(`// oxlint-disable-next-line aido/no-strict-nullish -- null은 비우기다`).',
            });
          }
        }
      },
    };
  },
};

export default {
  'disable-needs-reason': disableNeedsReason,
  'no-restating-comment': noRestatingComment,
  'no-class-method': noClassMethod,
  'no-class-arrow-field': noClassArrowField,
  'no-object-method-shorthand': noObjectMethodShorthand,
  'dto-alias': dtoAlias,
  'time-constant-unit': timeConstantUnit,
  'query-data-alias': queryDataAlias,
  'no-return-type-of-hook': noReturnTypeOfHook,
};
