// app.config.ts와 Node 스크립트가 번들러 없이 읽으므로 아무것도 import하지 않는다
export const APP_ENVIRONMENTS = ['development', 'preview', 'production'] as const;
export type AppEnvironment = (typeof APP_ENVIRONMENTS)[number];
