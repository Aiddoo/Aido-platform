import {
  childNodes,
  classNameTexts,
  getAttributeName,
  getRootElementName,
  isComponentName,
  isFunction,
  unwrap,
} from '../ast.mjs';

// 간격을 `gap` prop으로 받는 레이아웃 부품
const LAYOUT_ELEMENT_NAMES = new Set([
  'Box',
  'Flex',
  'HStack',
  'VStack',
  'Grid',
  'ReadableContent',
]);

// apps/mobile/docs/design.md의 간격 규격(px). Tailwind의 이름 붙은 간격 단계(0~96)와 같다
const DEFAULT_SPACING_SCALE = [
  0, 1, 2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32, 36, 40, 44, 48, 56, 64, 80, 96,
];

// Tailwind 여백 유틸리티. auto·safe(안전 영역)는 여백 단계가 아니라 보지 않는다
const SPACING_CLASS =
  /^-?(?:p[xytblrse]?|m[xytblrse]?|gap(?:-[xy])?|space-[xy])-(\d+(?:\.\d+)?|px|\[[^\]]+\])$/u;
const ARBITRARY_PX = /^\[(\d+(?:\.\d+)?)px\]$/u;
// Tailwind v4 여백 한 단계(--spacing)는 4px이고 0.25단계 값을 만든다
const SPACING_STEP_PX = 4;
const SPACING_STEP_FRACTION = 0.25;

/** `dark:-mt-2!`처럼 변형 접두사·중요도 표시를 뗀 여백 유틸리티면 [토큰, 값] */
function* spacingClassTokens(text) {
  for (const token of text.split(/\s+/u)) {
    const utility = token.slice(token.lastIndexOf(':') + 1).replaceAll(/^!|!$/gu, '');
    const match = SPACING_CLASS.exec(utility);
    if (match != null) {
      yield [token, match[1]];
    }
  }
}

// `gap` prop과 <Spacing size>의 숫자는 간격 규격 안이다. 같은 파일 const는 따라가고 다른 파일 상수는 리뷰한다
const spacingScale = {
  meta: {
    type: 'suggestion',
    schema: [
      {
        type: 'object',
        properties: { allowed: { type: 'array', items: { type: 'number' } } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const allowed = context.options[0]?.allowed ?? DEFAULT_SPACING_SCALE;
    const allowedValues = new Set(allowed);
    const constantInits = new Map();
    const attributes = [];

    function* numbersOf(expression, constantName, visited) {
      const node = unwrap(expression);
      if (node?.type === 'Literal' && typeof node.value === 'number') {
        yield { value: node.value, constantName };
      } else if (
        node?.type === 'UnaryExpression' &&
        node.operator === '-' &&
        node.argument.type === 'Literal' &&
        typeof node.argument.value === 'number'
      ) {
        yield { value: -node.argument.value, constantName };
      } else if (node?.type === 'ConditionalExpression') {
        yield* numbersOf(node.consequent, constantName, visited);
        yield* numbersOf(node.alternate, constantName, visited);
      } else if (node?.type === 'LogicalExpression') {
        yield* numbersOf(node.left, constantName, visited);
        yield* numbersOf(node.right, constantName, visited);
      } else if (
        node?.type === 'Identifier' &&
        constantInits.has(node.name) &&
        !visited.has(node.name)
      ) {
        yield* numbersOf(
          constantInits.get(node.name),
          constantName ?? node.name,
          new Set([...visited, node.name]),
        );
      }
    }

    return {
      VariableDeclarator(node) {
        if (node.parent.kind === 'const' && node.id.type === 'Identifier' && node.init != null) {
          constantInits.set(node.id.name, node.init);
        }
      },
      JSXAttribute(node) {
        const name = getAttributeName(node);
        const isSpacingSize = name === 'size' && getRootElementName(node.parent.name) === 'Spacing';
        if ((isSpacingSize || name === 'gap') && node.value?.type === 'JSXExpressionContainer') {
          attributes.push({ node, name });
        }
      },
      'Program:exit'() {
        for (const { node, name } of attributes) {
          for (const { value, constantName } of numbersOf(node.value.expression, null, new Set())) {
            if (allowedValues.has(Math.abs(value))) {
              continue;
            }
            const written = constantName == null ? `${value}` : `${constantName}(${value})`;
            context.report({
              node,
              message: `${name}={${written}}: 간격 규격(${allowed.join('·')}) 밖의 값입니다. 규격 값으로 맞추고, 의도한 값이면 design.md 간격 예외에 올린 뒤 그 줄 위에 // oxlint-disable-next-line aido/spacing-scale -- <이유>를 남기세요.`,
            });
          }
        }
      },
    };
  },
};

function describeEqualToken(token, pixels) {
  const steps = pixels / SPACING_STEP_PX;
  if (steps % SPACING_STEP_FRACTION !== 0) {
    return `${pixels}px와 같은 토큰이 없습니다(토큰은 1px 단위). 값을 간격 규격으로 맞추거나 배치를 바꾸세요.`;
  }
  return `같은 값 토큰으로 바꾸세요: ${token.replace(/\[[^\]]+\]/u, `${steps}`)}`;
}

// 여백 클래스는 토큰 단계로 쓴다(18px → 4.5). 임의 픽셀은 규격을 우회해 화면마다 값이 흩어진다
const noArbitrarySpacingClass = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    function check(node, text) {
      for (const [token, value] of spacingClassTokens(text)) {
        const pixels = ARBITRARY_PX.exec(value);
        if (pixels != null) {
          context.report({
            node,
            message: `${token}: 임의 픽셀 여백 클래스를 쓰지 않습니다. ${describeEqualToken(token, Number(pixels[1]))}`,
          });
        }
      }
    }
    return {
      Literal(node) {
        if (typeof node.value === 'string') {
          check(node, node.value);
        }
      },
      TemplateElement(node) {
        check(node, node.value.cooked ?? node.value.raw);
      },
    };
  },
};

// gap-x·gap-y와 `md:gap-4`처럼 접두사가 붙은 것은 prop으로 적을 수 없어 보지 않는다
const GAP_CLASS = /(?<=^|\s)gap-(\d+(?:\.\d+)?)(?=\s|$)/u;

// 레이아웃 부품의 사이 간격은 `gap` prop, 안쪽 여백은 className 하나로 쓴다. 같은 값을 적는 곳이 둘이면 서로 덮는다
const oneSpacingNotation = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    return {
      JSXAttribute(node) {
        if (
          getAttributeName(node) !== 'className' ||
          node.parent.name.type !== 'JSXIdentifier' ||
          !LAYOUT_ELEMENT_NAMES.has(node.parent.name.name)
        ) {
          return;
        }
        for (const text of classNameTexts(node.value)) {
          const match = GAP_CLASS.exec(text);
          if (match != null) {
            context.report({
              node,
              message: `${match[0]}: ${node.parent.name.name}의 사이 간격은 className이 아니라 gap={${Number(match[1]) * SPACING_STEP_PX}}로 씁니다.`,
            });
          }
        }
      },
    };
  },
};

// 바깥 여백(margin)과 부모 안 정렬(self-*). auto도 바깥 위치라 함께 본다
const OUTER_LAYOUT_CLASS = /^-?(?:m[xytblrse]?-|self-)/u;

function* outerLayoutTokens(text) {
  for (const token of text.split(/\s+/u)) {
    const utility = token.slice(token.lastIndexOf(':') + 1).replaceAll(/^!|!$/gu, '');
    if (OUTER_LAYOUT_CLASS.test(utility)) {
      yield token;
    }
  }
}

/** 돌려주는 식의 맨 바깥 JSX 요소. 삼항은 두 갈래, &&는 오른쪽을 본다 */
function* rootElements(expression) {
  const node = unwrap(expression);
  switch (node?.type) {
    case 'JSXElement':
      yield node;
      return;
    case 'ConditionalExpression':
      yield* rootElements(node.consequent);
      yield* rootElements(node.alternate);
      return;
    case 'LogicalExpression':
      yield* rootElements(node.right);
      return;
    default:
      return;
  }
}

/** 함수 몸통의 return 식. 안쪽 함수의 return은 보지 않는다 */
function* returnedExpressions(node) {
  for (const child of childNodes(node)) {
    if (child.type === 'ReturnStatement') {
      yield child.argument;
    } else if (!isFunction(child) && child.type !== 'FunctionDeclaration') {
      yield* returnedExpressions(child);
    }
  }
}

function isExportedComponent(node) {
  const exportType = node.parent?.type;
  if (exportType === 'ExportDefaultDeclaration') {
    return true;
  }
  return exportType === 'ExportNamedDeclaration' && isComponentName(node.id?.name ?? null);
}

/** 루트 요소가 스스로 정하는 바깥 배치의 설명들 */
function* outerLayoutOf(element) {
  const elementName = getRootElementName(element.openingElement.name);
  if (elementName === 'SafeAreaView') {
    yield 'SafeAreaView';
  }
  for (const attribute of element.openingElement.attributes) {
    const name = getAttributeName(attribute);
    if (name === 'edges') {
      yield `${name} prop`;
    } else if (name === 'className' && attribute.value != null) {
      for (const text of classNameTexts(attribute.value)) {
        yield* outerLayoutTokens(text);
      }
    }
  }
}

// 기능 컴포넌트는 자기 안만 그린다. 바깥 여백·부모 안 정렬·safe area는 화면이 className·<Spacing>으로 정한다(docs/architecture/ui.md#컴포넌트-계약)
const componentOuterSpacing = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    return {
      FunctionDeclaration(node) {
        if (!isExportedComponent(node)) {
          return;
        }
        const componentName = node.id?.name ?? 'default export';
        for (const expression of returnedExpressions(node.body)) {
          for (const element of rootElements(expression)) {
            const outerLayout = [...outerLayoutOf(element)];
            if (outerLayout.length > 0) {
              context.report({
                node: element.openingElement,
                message: `${componentName}의 루트가 바깥 배치(${outerLayout.join(', ')})를 스스로 정합니다. 바깥 여백·self-*·safe area는 화면이 className이나 <Spacing>으로 넘깁니다.`,
              });
            }
          }
        }
      },
    };
  },
};

export default {
  'component-outer-spacing': componentOuterSpacing,
  'spacing-scale': spacingScale,
  'no-arbitrary-spacing-class': noArbitrarySpacingClass,
  'one-spacing-notation': oneSpacingNotation,
};
