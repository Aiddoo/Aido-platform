import { getCalleeName, unwrap } from '../ast.mjs';

// Drizzle 연결·트랜잭션을 담는 이름. UseCase와 정책도 execute를 가져 받는 쪽 이름으로 가른다
const DATABASE_RECEIVER_NAMES = new Set(['db', 'baseDb', 'database', 'transaction', 'tx']);

/** `a`·`this.#a`·`this.b.a`의 a */
function getLastName(node) {
  const target = unwrap(node);
  if (target?.type === 'Identifier') {
    return target.name;
  }
  return target?.type === 'MemberExpression' && !target.computed ? target.property.name : null;
}

/** `this.#db`와 그 뒤에 CTE를 붙인 `this.#db.with(rows)` */
function isDatabaseReceiver(node) {
  const target = unwrap(node);
  if (target?.type === 'CallExpression' && getCalleeName(target.callee) === 'with') {
    return isDatabaseReceiver(target.callee.object);
  }
  return DATABASE_RECEIVER_NAMES.has(getLastName(target));
}

function isMethodCall(node, name) {
  return node.callee.type === 'MemberExpression' && getCalleeName(node.callee) === name;
}

function isSqlTemplate(node) {
  const target = unwrap(node);
  return target?.type === 'TaggedTemplateExpression' && getLastName(target.tag) === 'sql';
}

const RAW_SQL_MESSAGE =
  '원시 SQL은 정한 파일에서만 씁니다. Drizzle 빌더로 쓰고, 꼭 필요하면 persistence.md의 raw SQL 표와 oxlint.config.mts의 목록에 이유와 함께 더합니다.';

// 원시 SQL 결과는 칸 코덱을 거치지 않아 시각이 프로세스 시간대로 읽힌다. 쓸 수 있는 파일은 설정이 정한다
const rawSqlLocation = {
  meta: { type: 'problem' },
  createOnce(context) {
    return {
      CallExpression(node) {
        const isRawExecute =
          isMethodCall(node, 'execute') &&
          (isDatabaseReceiver(node.callee.object) || isSqlTemplate(node.arguments[0]));
        const isRawFragment =
          isMethodCall(node, 'raw') && getLastName(node.callee.object) === 'sql';
        if (isRawExecute || isRawFragment) {
          context.report({ node, message: RAW_SQL_MESSAGE });
        }
      },
    };
  },
};

/** `db.delete(t).where(…).returning()`에서 delete 뒤에 이어 부른 메서드 이름 */
function getChainedMethodNames(call) {
  const names = [];
  let current = call;
  while (current.parent?.type === 'MemberExpression' && current.parent.object === current) {
    const member = current.parent;
    if (member.parent?.type !== 'CallExpression' || member.parent.callee !== member) {
      break;
    }
    names.push(getCalleeName(member));
    current = member.parent;
  }
  return names;
}

const WRITE_METHODS = ['delete', 'update'];

// where를 빠뜨리면 표 전체가 지워지거나 바뀐다
const drizzleWriteRequiresWhere = {
  meta: { type: 'problem' },
  createOnce(context) {
    return {
      CallExpression(node) {
        const method = WRITE_METHODS.find((name) => isMethodCall(node, name));
        if (method == null || !isDatabaseReceiver(node.callee.object)) {
          return;
        }
        if (!getChainedMethodNames(node).includes('where')) {
          context.report({
            node,
            message: `${method}(${context.sourceCode.getText(node.arguments[0])})에 .where()가 없어 표 전체에 닿습니다. 조건을 같은 사슬에 붙입니다.`,
          });
        }
      },
    };
  },
};

export default {
  'raw-sql-location': rawSqlLocation,
  'drizzle-write-requires-where': drizzleWriteRequiresWhere,
};
