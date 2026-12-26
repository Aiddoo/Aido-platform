// 문자열 전체가 색인 값(`'#FF6B43'`, `'rgba(0,0,0,0.4)'`)
const COLOR_VALUE =
  /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$|(?:rgb|hsl)a?\(|(?:oklch|oklab|lab|lch)\()/iu;
// 임의 색 클래스(`text-[#BD2850]`, `bg-[rgba(…)]`). 그림자처럼 여러 값을 적는 임의 값은 보지 않는다
const ARBITRARY_COLOR_CLASS = /-\[(?:#[\da-f]{3,8}\]|(?:(?:rgb|hsl)a?|oklch|oklab|lab|lch)\()/iu;
// Tailwind가 주는 색표. 앱의 gray-1~gray-10은 테마를 따라 뒤집히는 토큰이라 여기 걸리지 않는다
const PALETTE_CLASS =
  /^-?(?:accent|bg|border(?:-[bltrxyse])?|caret|decoration|divide|fill|from|outline|placeholder|ring|shadow|stroke|text|to|via)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|[1-9]00|950)(?:\/|$)/u;

function findRawColor(text) {
  if (COLOR_VALUE.test(text.trim())) {
    return text.trim();
  }
  for (const token of text.split(/\s+/u)) {
    if (ARBITRARY_COLOR_CLASS.test(token) || PALETTE_CLASS.test(token.replace(/^.*:/u, ''))) {
      return token;
    }
  }
  return null;
}

// 토큰을 거치지 않은 색은 어두운 화면에서 바뀌지 않는다. bg-white·text-black은 테마를 따르는 토큰이라 통과한다
const noRawColor = {
  meta: { type: 'problem' },
  createOnce(context) {
    function check(node, text) {
      const color = findRawColor(text);
      if (color != null) {
        context.report({
          node,
          message: `${color}: 색 값을 바로 쓰면 테마를 따르지 않아 어두운 화면이 깨집니다. global.css의 토큰 클래스(text-danger)를 쓰고, 새 색이면 토큰을 더하세요. 테마 밖의 색은 docs/design.md의 "색을 직접 쓰는 예외"에 올립니다.`,
        });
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

export default {
  'no-raw-color': noRawColor,
};
