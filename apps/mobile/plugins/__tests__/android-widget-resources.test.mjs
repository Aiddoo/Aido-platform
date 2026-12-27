import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { completeWidgetInfo } = require('../withAndroidWidgetResources.js');

test('앱을 열지 않아도 날이 넘어가게 30분마다 새로 그리고 고르는 화면에 그림을 보인다', () => {
  const widgetInfo = completeWidgetInfo(
    '<appwidget-provider android:minWidth="110dp" android:updatePeriodMillis="0" />',
    'aido_year_preview',
  );

  assert.match(widgetInfo, /android:updatePeriodMillis="1800000"/);
  assert.match(widgetInfo, /android:previewImage="@drawable\/aido_year_preview"/);
  assert.match(widgetInfo, /android:minWidth="110dp"/);
});

test('expo-widgets가 만드는 모양이 바뀌면 prebuild를 멈춘다', () => {
  assert.throws(
    () =>
      completeWidgetInfo(
        '<appwidget-provider android:updatePeriodMillis="60000" />',
        'aido_year_preview',
      ),
    /updatePeriodMillis/,
  );
});
