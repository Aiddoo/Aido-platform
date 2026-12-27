import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { resetRestoredIntent } = require('../withAndroidRestoredIntentReset.js');

const TEMPLATE_MAIN_ACTIVITY = `class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    setTheme(R.style.AppTheme);
    super.onCreate(null)
  }
}
`;

test('되살아난 Activity의 intent를 Expo 모듈이 읽기 전에 비우며 prebuild를 반복해도 한 번만 넣는다', () => {
  const result = resetRestoredIntent(TEMPLATE_MAIN_ACTIVITY);

  const guardIndex = result.indexOf('if (savedInstanceState != null)');
  assert.notEqual(guardIndex, -1);
  assert.ok(guardIndex < result.indexOf('super.onCreate(null)'));
  assert.equal(resetRestoredIntent(result), result);
});

test('템플릿에서 onCreate 줄이 사라지면 조용히 넘어가지 않고 prebuild를 멈춘다', () => {
  assert.throws(() => resetRestoredIntent('class MainActivity : ReactActivity()'));
});
