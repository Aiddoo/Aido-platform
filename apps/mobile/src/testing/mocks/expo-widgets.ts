// expo-widgets 네이티브 모듈 mock (jest.config.js moduleNameMapper에서 매핑)
export const widgetsDirectory = 'file://widgets';
export const createWidget = jest.fn(() => ({
  updateTimeline: jest.fn(),
  updateSnapshot: jest.fn(),
}));
