import { classNameTexts, getAttributeName } from '../ast.mjs';

// `Text`의 속성을 그대로 받는 글자 부품
const TEXT_ELEMENT_NAMES = new Set(['Text', 'H3', 'H4', 'WordWrapText']);

// 한 번만 쓰는 크기(52, 35, 24/34)나 날씨의 leading-[18px]은 prop으로 적을 수 없어 막지 않는다
const TEXT_STYLE_CLASS =
  /(?:^|[\s:])(?:font-(?:normal|medium|semibold|bold)|line-through|underline|text-(?:left|center|right|start|end|display|h1|t2|t3|b[1-4]|e[12]|foreground|muted|accent-soft-foreground|danger-soft-foreground|info|accent-foreground|on-sky))(?![\w/-])/u;

// 글자 크기·굵기·색·정렬은 prop 하나로 정한다. className에도 적으면 같은 값을 정하는 곳이 둘이 된다
const textStyleByProps = {
  meta: { type: 'suggestion' },
  createOnce(context) {
    return {
      JSXAttribute(node) {
        if (
          getAttributeName(node) !== 'className' ||
          node.parent.name.type !== 'JSXIdentifier' ||
          !TEXT_ELEMENT_NAMES.has(node.parent.name.name)
        ) {
          return;
        }
        for (const text of classNameTexts(node.value)) {
          const found = TEXT_STYLE_CLASS.exec(text)?.[0].trim();
          if (found != null) {
            context.report({
              node,
              message: `${found}: 글자 크기·굵기·색·정렬은 className이 아니라 size·weight·color·align prop으로 씁니다.`,
            });
          }
        }
      },
    };
  },
};

// uniwind는 없는 클래스를 조용히 건너뛰고, text-white·rounded-xl은 지워도 기본값으로 살아 있어 화면으로는 찾기 어렵다
const LEGACY_TOKEN =
  /(?<=^|[\s:])(?:(?:bg|text|border(?:-[trblxyse])?|accent|fill|stroke|outline|from|via|to)-(?:gray-\d+|main|white|error(?:-light)?|highlight|secondary|success|warning(?:-text)?|fish|apple-button-dark)|rounded(?:-[trblse]{1,2})?-(?:sm|md|lg|xl|2xl|4xl)|text-t1|text-input-\w+)(?![\w-])/u;

// 토큰이 라이트·다크 값을 함께 갖는다. 짝을 따로 적으면 한쪽만 고쳐진다
const DARK_VARIANT = /(?<=^|\s)(?:[\w-]+:)*dark:[\w[-]\S*/u;

const noLegacyToken = {
  meta: { type: 'problem' },
  createOnce(context) {
    function check(node, text) {
      const token = LEGACY_TOKEN.exec(text)?.[0];
      if (token != null) {
        context.report({
          node,
          message: `${token}은 2.0.0에서 없앤 이름입니다. apps/mobile/docs/design-tokens.md의 표에서 고르세요.`,
        });
      }
      const darkClass = DARK_VARIANT.exec(text)?.[0];
      if (darkClass != null) {
        context.report({
          node,
          message: `${darkClass}: 다크 색은 global.css의 토큰이 정합니다. dark: 짝을 쓰지 마세요.`,
        });
      }
    }

    return {
      // className 밖(useResolvedColor('text-white'))에서도 읽으므로 모든 문자열을 본다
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

export default {
  'text-style-by-props': textStyleByProps,
  'no-legacy-token': noLegacyToken,
};
