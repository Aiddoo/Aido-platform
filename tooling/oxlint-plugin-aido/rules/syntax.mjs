import { getCalleeName, getImportedName, getMemberNames, isFunction, unwrap } from '../ast.mjs';

const STRICT_EQUALITY = new Set(['===', '!==']);

function isNullish(node) {
  return (
    (node.type === 'Literal' && node.value === null && node.raw === 'null') ||
    (node.type === 'Identifier' && node.name === 'undefined')
  );
}

// "없음" 판단은 == null로 한다. null과 undefined의 뜻이 달라 엄격하게 비교하면 그 줄에서 이유와 함께 끈다
const noStrictNullish = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    return {
      BinaryExpression(node) {
        if (STRICT_EQUALITY.has(node.operator) && (isNullish(node.left) || isNullish(node.right))) {
          context.report({
            node,
            message:
              '"없음" 판단은 == null / != null로 쓰세요. null과 undefined의 뜻이 달라 엄격하게 비교해야 하면 그 줄 위에 // oxlint-disable-next-line aido/no-strict-nullish -- <이유>를 남기세요. (docs/conventions/nullish.md)',
          });
        }
      },
    };
  },
};

const ORDER_OPERATORS = new Set(['<', '<=', '>', '>=']);

function isOrderComparison(node) {
  return node.type === 'BinaryExpression' && ORDER_OPERATORS.has(node.operator);
}

function getAndOperands(node) {
  if (node.type === 'LogicalExpression' && node.operator === '&&') {
    return [...getAndOperands(node.left), ...getAndOperands(node.right)];
  }
  return [node];
}

function isBoundOnRight(comparison) {
  return comparison.operator === '<' || comparison.operator === '<=';
}

function isNumberLiteral(node) {
  return node.type === 'Literal' && typeof node.value === 'number';
}

// 수직선 순서로 읽히게 범위 비교는 `min <= x && x <= max`로 쓴다
const rangeComparisonOrder = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    function isRangeInWrongOrder(first, second) {
      if (isBoundOnRight(first) === isBoundOnRight(second)) {
        return false;
      }
      const text = (node) => context.sourceCode.getText(node);
      if (text(first.left) === text(second.left)) {
        return !isNumberLiteral(first.left);
      }
      return text(first.right) === text(second.right) && !isNumberLiteral(first.right);
    }

    return {
      LogicalExpression(node) {
        const isChainRoot =
          node.operator === '&&' &&
          !(node.parent.type === 'LogicalExpression' && node.parent.operator === '&&');
        if (!isChainRoot) {
          return;
        }
        const operands = getAndOperands(node);
        for (const [index, operand] of operands.entries()) {
          const next = operands[index + 1];
          if (
            next != null &&
            isOrderComparison(operand) &&
            isOrderComparison(next) &&
            isRangeInWrongOrder(operand, next)
          ) {
            context.report({
              node: operand,
              message: '범위 비교는 왼쪽에서 오른쪽으로 읽히게 `min <= x && x <= max`로 쓰세요.',
            });
          }
        }
      },
    };
  },
};

const COMPONENT_WRAPPERS = new Set(['memo', 'forwardRef']);

function isModuleArrowValue(value) {
  if (isFunction(value)) {
    return true;
  }
  if (value.type !== 'CallExpression' || !COMPONENT_WRAPPERS.has(getCalleeName(value.callee))) {
    return false;
  }
  const [render] = value.arguments;
  return render != null && unwrap(render).type === 'ArrowFunctionExpression';
}

function isInsideFunction(node) {
  let current = node.parent;
  while (current != null) {
    if (isFunction(current) || current.type === 'FunctionDeclaration') {
      return true;
    }
    current = current.parent;
  }
  return false;
}

/** 화살표로 쓸 수 없거나(generator·overload) 화살표면 좁히기가 흐려지는(타입 가드) 함수 */
function needsFunctionDeclaration(node) {
  return (
    node.generator ||
    node.returnType?.typeAnnotation.type === 'TSTypePredicate' ||
    (node.parent.body ?? []).some(
      (sibling) => sibling.type === 'TSDeclareFunction' && sibling.id?.name === node.id?.name,
    )
  );
}

// 모듈 수준 함수는 function 선언, 함수 안의 함수는 const 화살표다
const functionDeclaration = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    function check(statement) {
      if (statement?.type !== 'VariableDeclaration') {
        return;
      }
      for (const declarator of statement.declarations) {
        const value = unwrap(declarator.init);
        if (value != null && isModuleArrowValue(value)) {
          context.report({
            node: declarator,
            message: '모듈 수준 함수는 function 선언으로 씁니다.',
          });
        }
      }
    }
    return {
      Program(program) {
        for (const statement of program.body) {
          check(statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement);
        }
      },
      FunctionDeclaration(node) {
        if (isInsideFunction(node) && !needsFunctionDeclaration(node)) {
          context.report({ node, message: '함수 안의 함수는 const 화살표로 씁니다.' });
        }
      },
    };
  },
};

function hasDefaultValue(pattern) {
  switch (pattern?.type) {
    case 'AssignmentPattern':
      return true;
    case 'TSParameterProperty':
      return hasDefaultValue(pattern.parameter);
    case 'RestElement':
      return hasDefaultValue(pattern.argument);
    case 'ObjectPattern':
      return pattern.properties.some((property) =>
        hasDefaultValue(property.type === 'Property' ? property.value : property),
      );
    case 'ArrayPattern':
      return pattern.elements.some(hasDefaultValue);
    default:
      return false;
  }
}

function isWorkletDirective(statement) {
  return (
    statement.type === 'ExpressionStatement' &&
    statement.expression.type === 'Literal' &&
    statement.expression.value === 'worklet'
  );
}

// Reanimated가 모듈 값을 잡아 주지 않아 worklet의 매개변수 기본값은 UI 스레드에서 죽는다
const workletParamDefault = {
  meta: { type: 'problem' },
  createOnce(context) {
    function check(node) {
      if (
        node.body?.type === 'BlockStatement' &&
        node.body.body.some(isWorkletDirective) &&
        node.params.some(hasDefaultValue)
      ) {
        context.report({
          node,
          message:
            'worklet 함수의 매개변수 기본값은 Reanimated가 모듈 값을 잡아 주지 않아 UI 스레드에서 오류가 납니다. 호출부가 값을 넘기세요.',
        });
      }
    }
    return {
      FunctionDeclaration: check,
      FunctionExpression: check,
      ArrowFunctionExpression: check,
    };
  },
};

const ROLE_CONSTANTS = new Set(['USER_ROLE', 'PREMIUM_SOURCE']);

const COMPARISON = new Set(['===', '!==', '<', '<=', '>', '>=']);
// kind는 판별 유니온의 갈래를 좁히고, value는 폼 칸이 고른 값(`field.value === 'TIME'`)이라 업무 규칙이 아니다
const UI_STATE_FIELDS = new Set(['kind', 'value']);
const VOCABULARY_VALUE = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/u;
const LIMIT_CONSTANT = /_(?:LIMITS|RULES)$/u;

function isVocabularyLiteral(node) {
  const target = unwrap(node);
  return (
    target?.type === 'Literal' &&
    typeof target.value === 'string' &&
    VOCABULARY_VALUE.test(target.value)
  );
}

function isModelField(node) {
  const target = unwrap(node);
  return (
    target?.type === 'MemberExpression' &&
    !target.computed &&
    !UI_STATE_FIELDS.has(target.property.name)
  );
}

// 역할과 프리미엄 출처는 어디서든 Policy가 판별한다. modelFields를 켠 컴포넌트와 route에서는
// 모델 칸을 업무 값과, 값을 업무 한도(`TODO_LIMITS.…`)와 견주는 식도 모델에 둔다
const noBusinessComparison = {
  meta: {
    type: 'suggestion',
    schema: [
      {
        type: 'object',
        properties: { modelFields: { type: 'boolean' } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const checksModelFields = context.options[0]?.modelFields ?? false;
    const limitNames = new Set();
    return {
      ImportDeclaration(node) {
        if (node.source.value !== '@aido/api/vocabulary') {
          return;
        }
        for (const specifier of node.specifiers) {
          if (
            specifier.type === 'ImportSpecifier' &&
            LIMIT_CONSTANT.test(getImportedName(specifier))
          ) {
            limitNames.add(specifier.local.name);
          }
        }
      },
      BinaryExpression(node) {
        if (!COMPARISON.has(node.operator)) {
          return;
        }
        const sides = [node.left, node.right];
        if (
          STRICT_EQUALITY.has(node.operator) &&
          sides.some((side) => ROLE_CONSTANTS.has(getMemberNames(side)?.[0]))
        ) {
          context.report({ node, message: '역할과 프리미엄 출처 판별은 Policy에 둡니다.' });
          return;
        }
        if (!checksModelFields) {
          return;
        }
        if (
          STRICT_EQUALITY.has(node.operator) &&
          sides.some(isVocabularyLiteral) &&
          sides.some(isModelField)
        ) {
          context.report({
            node,
            message:
              '컴포넌트에서 모델 칸을 업무 값과 비교하지 않습니다. 모델이 있으면 Policy 메서드로, 폼처럼 값만 있으면 모델 파일의 순수 함수로 옮기세요(hasTodoPriority(value.priority)).',
          });
        }
        if (sides.some((side) => limitNames.has(getMemberNames(side)?.[0]))) {
          context.report({
            node,
            message:
              '컴포넌트에서 업무 한도를 다시 판정하지 않습니다. 모델 파일의 함수나 폼 스키마의 오류를 쓰세요(isTodoTitleTooLong(title)). maxLength와 글자 수 표시로 넘기는 것은 됩니다.',
          });
        }
      },
    };
  },
};

// BCP 47 language[-Script][-REGION] 꼴(`ko`·`zh-Hant`·`ko-KR`)만 언어 태그로 본다
const LANGUAGE_TAG = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-[A-Z]{2})?$/;
// 이름이 언어 값인 것만: locale·language·lang 그대로이거나 …Locale·…Language로 끝난다
const LOCALE_NAME = /^(?:locale|language|lang)$|(?:Locale|Language)$/;

function isLanguageTagLiteral(node) {
  return node.type === 'Literal' && typeof node.value === 'string' && LANGUAGE_TAG.test(node.value);
}

function isLocaleValue(node) {
  const target = unwrap(node);
  const name = getCalleeName(target) ?? (target?.type === 'Identifier' ? target.name : null);
  return target?.type !== 'CallExpression' && name != null && LOCALE_NAME.test(name);
}

const LOCALE_COMPARISON_MESSAGE =
  '언어마다 다른 값은 Localized<T> 표(`{ ko: …, en: … }`)나 ts-pattern .exhaustive()로 고릅니다. 언어를 더하면 컴파일 오류가 나야 합니다. (apps/api/docs/i18n.md)';

// 언어 문자열과 비교하면 새 언어가 조용히 한쪽 분기로 떨어진다
const noLocaleLiteralComparison = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    return {
      BinaryExpression(node) {
        const isEquality =
          STRICT_EQUALITY.has(node.operator) || ['==', '!='].includes(node.operator);
        const [left, right] = [unwrap(node.left), unwrap(node.right)];
        if (
          isEquality &&
          ((isLanguageTagLiteral(left) && isLocaleValue(right)) ||
            (isLanguageTagLiteral(right) && isLocaleValue(left)))
        ) {
          context.report({ node, message: LOCALE_COMPARISON_MESSAGE });
        }
      },
      SwitchCase(node) {
        if (
          node.test != null &&
          isLanguageTagLiteral(node.test) &&
          isLocaleValue(node.parent.discriminant)
        ) {
          context.report({ node, message: LOCALE_COMPARISON_MESSAGE });
        }
      },
    };
  },
};

// Oxlint에는 no-restricted-syntax가 없어 switch 금지를 직접 건다
const noSwitchStatement = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    return {
      SwitchStatement(node) {
        context.report({
          node,
          message:
            'switch 대신 유니온은 ts-pattern match().with().exhaustive(), 그 밖은 if로 나눕니다. (AGENTS.md 공통 코드 규칙)',
        });
      },
    };
  },
};

export default {
  'no-switch-statement': noSwitchStatement,
  'no-locale-literal-comparison': noLocaleLiteralComparison,
  'no-strict-nullish': noStrictNullish,
  'range-comparison-order': rangeComparisonOrder,
  'function-declaration': functionDeclaration,
  'worklet-param-default': workletParamDefault,
  'no-business-comparison': noBusinessComparison,
};
