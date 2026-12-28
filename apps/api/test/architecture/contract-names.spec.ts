import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import ts from "typescript";

const sourceRoot = resolve(import.meta.dirname, "../../src");
const QUEUE_NAME = /^[a-z]+(?:-[a-z]+)*\.[a-z]+(?:-[a-z]+)*\.v\d+$/;

const RELEASED_QUEUE_NAMES = [
  "account-purge.v1",
  "admin-notification.v1",
  "ai-report-generation.v1",
  "ai-suggestion-analysis.v1",
  "email-delivery.v1",
  "invite-maintenance.v1",
  "invite-reward.v1",
  "notification-dead-letter.v1",
  "notification.v1",
  "outbound-usage-retention.v1",
  "premium-grant-sweep.v1",
  "push-delivery-dead-letter.v1",
  "push-delivery.v1",
  "quota-abandoned-refund.v1",
  "retention.v1",
  "schedule-watchdog.v1",
  "store-subscription-reconcile.v1",
  "timezone-reminder.v1",
  "todo-reminder.v1",
  "todo-series-materialization.v1",
  "todo-timezone-rebase.v1",
  "voice-plan-application-cleanup.v1",
];

function readSourceFiles(directory: string): ts.SourceFile[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true }).flatMap((entry) => {
    if (!entry.isFile() || !entry.name.endsWith(".ts") || entry.name.endsWith(".spec.ts")) {
      return [];
    }
    const path = join(entry.parentPath, entry.name);
    const text = readFileSync(path, "utf8");
    return text.includes("defineQueue(")
      ? [ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)]
      : [];
  });
}

function findConstantText(source: ts.SourceFile, name: string): string | null {
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) {
      continue;
    }
    for (const { name: constant, initializer } of statement.declarationList.declarations) {
      if (constant.getText(source) === name && initializer != null) {
        return ts.isStringLiteral(initializer) ? initializer.text : null;
      }
    }
  }
  return null;
}

function findNameExpression(source: ts.SourceFile, definition: ts.Expression) {
  if (!ts.isObjectLiteralExpression(definition)) {
    return null;
  }
  for (const property of definition.properties) {
    if (ts.isPropertyAssignment(property) && property.name.getText(source) === "name") {
      return property.initializer;
    }
  }
  return null;
}

// 다른 큐의 정의를 펼치거나 `<큐>.name`을 쓰는 정의는 같은 큐의 worker·스케줄이라 이름을 새로 짓지 않는다
function readQueueNames(source: ts.SourceFile): string[] {
  const names: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && node.expression.getText(source) === "defineQueue") {
      const [definition] = node.arguments;
      const name = definition == null ? null : findNameExpression(source, definition);
      if (name != null && !ts.isPropertyAccessExpression(name)) {
        names.push(
          ts.isStringLiteral(name)
            ? name.text
            : (findConstantText(source, name.getText(source)) ?? name.getText(source)),
        );
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return names;
}

describe("큐 이름", () => {
  it("큐 이름은 <context>.<목적>.v<n>이다", () => {
    // When
    const names = readSourceFiles(sourceRoot).flatMap(readQueueNames);
    const violations = names.filter((name) => !QUEUE_NAME.test(name));

    // Then
    expect(violations.toSorted()).toEqual(RELEASED_QUEUE_NAMES);
  });
});
