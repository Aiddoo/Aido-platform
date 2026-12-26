import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { getConfig } = require('expo/config');

const projectRoot = path.resolve(import.meta.dirname, '../..');
const { exp } = getConfig(projectRoot, { skipSDKVersionRequirement: true });

// app.config는 홈 화면 이름을 환경별로 더하려고 locales를 파일 경로 대신 객체로 넘긴다
const readLocale = (language) => {
  const source = exp.locales[language];
  return typeof source === 'string'
    ? JSON.parse(readFileSync(path.join(projectRoot, source), 'utf8'))
    : source;
};
const ko = readLocale('ko');
const en = readLocale('en');
const HANGUL = /[가-힣]/;

const [, widgetsPlugin] =
  exp.plugins.find((entry) => Array.isArray(entry) && entry[0] === 'expo-widgets') ?? [];
assert.ok(widgetsPlugin, 'expo-widgets plugin');

const koStrings = ko.ios['Localizable.strings'];
const enStrings = en.ios['Localizable.strings'];

test('iOS 위젯 이름·설명은 영어 문구가 키이고 ko에 번역이 있다', () => {
  assert.deepEqual(Object.keys(enStrings).toSorted(), Object.keys(koStrings).toSorted());

  for (const { displayName, description } of widgetsPlugin.widgets) {
    for (const key of [displayName, description]) {
      assert.equal(enStrings[key], key);
      assert.match(koStrings[key] ?? '', HANGUL, `ko: ${key}`);
    }
  }
});

test('iOS 첫 동기화 전 안내는 영어 문구를 키로 번역한다', () => {
  const readLoggedOutTitle = (language) =>
    JSON.parse(
      readFileSync(
        path.join(projectRoot, `src/shared/i18n/locales/${language}/widget.json`),
        'utf8',
      ),
    ).state.loggedOut.title;

  assert.equal(koStrings[readLoggedOutTitle('en')], readLoggedOutTitle('ko'));
  assert.equal(koStrings['Open Aido'], '앱 열기');
});

test('Android 위젯 이름·설명은 기본 문구가 영어이고 ko 문자열 리소스가 iOS와 같다', () => {
  for (const { name, displayName, description } of widgetsPlugin.widgets) {
    const prefix = name.replaceAll(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
    assert.doesNotMatch(displayName + description, HANGUL);
    assert.equal(ko.android[`${prefix}_display_name`], koStrings[displayName]);
    assert.equal(ko.android[`${prefix}_description`], koStrings[description]);
  }
});
