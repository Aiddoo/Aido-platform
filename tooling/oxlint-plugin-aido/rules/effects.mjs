import { childNodes, getCalleeName, getImportedName, isFunction, unwrap } from '../ast.mjs';

const EFFECT_HOOKS = new Set([
  'useEffect',
  'useLayoutEffect',
  'useInsertionEffect',
  'useFocusEffect',
]);
const TIMER_FUNCTIONS = new Set(['setTimeout', 'setInterval', 'requestAnimationFrame']);
const SUBSCRIBE_METHODS = new Set(['addListener', 'addEventListener', 'subscribe']);

/** 이펙트에 넘긴 함수. useFocusEffect(useCallback(…))는 안쪽 함수다 */
function getEffectCallback(call) {
  const argument = unwrap(call.arguments[0]);
  if (isFunction(argument)) {
    return argument;
  }
  const inner = argument?.type === 'CallExpression' ? unwrap(argument.arguments[0]) : null;
  return isFunction(inner) ? inner : null;
}

function getStartedResource(node) {
  if (node.type !== 'CallExpression') {
    return null;
  }
  const name = getCalleeName(node.callee);
  const names = node.callee.type === 'Identifier' ? TIMER_FUNCTIONS : SUBSCRIBE_METHODS;
  return names.has(name) ? name : null;
}

function findStartedResource(node) {
  const resource = getStartedResource(node);
  if (resource != null) {
    return resource;
  }
  for (const child of childNodes(node)) {
    const found = findStartedResource(child);
    if (found != null) {
      return found;
    }
  }
  return null;
}

/** 정리 함수를 돌려주는가. 안쪽 함수의 return은 이펙트의 것이 아니다 */
function returnsCleanup(node) {
  if (node.type === 'ReturnStatement') {
    return node.argument != null;
  }
  return !isFunction(node) && [...childNodes(node)].some(returnsCleanup);
}

function isEndlessCount(node) {
  return (
    node?.type === 'UnaryExpression' && node.operator === '-' && unwrap(node.argument).value === 1
  );
}

// 화면을 떠난 뒤에도 도는 타이머·구독·반복 모션을 막는다. exhaustive-deps는 정리를 보지 않는다
const effectCleanup = {
  meta: { type: 'problem' },
  create(context) {
    const repeatNames = new Set();
    const endlessRepeats = [];
    let cancelsAnimation = false;
    return {
      ImportDeclaration(node) {
        if (node.source.value !== 'react-native-reanimated') {
          return;
        }
        for (const specifier of node.specifiers) {
          if (specifier.type === 'ImportSpecifier' && getImportedName(specifier) === 'withRepeat') {
            repeatNames.add(specifier.local.name);
          }
        }
      },
      CallExpression(node) {
        const name = getCalleeName(node.callee);
        if (name === 'cancelAnimation') {
          cancelsAnimation = true;
        }
        if (
          node.callee.type === 'Identifier' &&
          repeatNames.has(name) &&
          isEndlessCount(unwrap(node.arguments[1]))
        ) {
          endlessRepeats.push(node);
        }
        if (!EFFECT_HOOKS.has(name)) {
          return;
        }
        const callback = getEffectCallback(node);
        // 식 본문(`() => store.subscribe(listener)`)은 그 값이 정리 함수다
        if (callback?.body.type !== 'BlockStatement' || returnsCleanup(callback.body)) {
          return;
        }
        const resource = findStartedResource(callback.body);
        if (resource != null) {
          context.report({
            node,
            message: `이펙트가 ${resource}을(를) 시작하고 정리하지 않습니다. 화면을 떠난 뒤에도 돌지 않게 return () => { … }에서 멈추세요(docs/architecture/data.md#메모리와-수명).`,
          });
        }
      },
      'Program:exit'() {
        if (cancelsAnimation) {
          return;
        }
        for (const node of endlessRepeats) {
          context.report({
            node,
            message:
              '끝없이 도는 withRepeat(…, -1)은 cancelAnimation으로 멈춥니다. useIsAnimationActive()가 거짓이면 시작하지 말고 이펙트 정리에서 cancelAnimation(값)을 부르세요(docs/architecture/ui.md#모션과-skia).',
          });
        }
      },
    };
  },
};

export default {
  'effect-cleanup': effectCleanup,
};
