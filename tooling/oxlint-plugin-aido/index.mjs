// Aido 관례 규칙. Oxlint JS 플러그인(alpha)이라 oxlint 버전을 catalog에 고정한다.
// 어느 파일에 거는지는 oxlint.config.mts의 overrides가 정하고, 규칙은 AST 모양만 본다.
import color from './rules/color.mjs';
import conventions from './rules/conventions.mjs';
import designTokens from './rules/design-tokens.mjs';
import drizzle from './rules/drizzle.mjs';
import effects from './rules/effects.mjs';
import errors from './rules/errors.mjs';
import http from './rules/http.mjs';
import layers from './rules/layers.mjs';
import location from './rules/location.mjs';
import model from './rules/model.mjs';
import modules from './rules/modules.mjs';
import naming from './rules/naming.mjs';
import observability from './rules/observability.mjs';
import platform from './rules/platform.mjs';
import react from './rules/react.mjs';
import routing from './rules/routing.mjs';
import shape from './rules/shape.mjs';
import spacing from './rules/spacing.mjs';
import syntax from './rules/syntax.mjs';
import testing from './rules/testing.mjs';

export default {
  meta: { name: 'aido' },
  rules: {
    ...color,
    ...conventions,
    ...designTokens,
    ...drizzle,
    ...effects,
    ...errors,
    ...http,
    ...layers,
    ...location,
    ...model,
    ...modules,
    ...naming,
    ...observability,
    ...platform,
    ...react,
    ...routing,
    ...shape,
    ...spacing,
    ...syntax,
    ...testing,
  },
};
