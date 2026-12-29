import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';

import { createRuleTester } from '../rule-tester.mjs';
import rules from './observability.mjs';

const tester = createRuleTester();

const FROZEN = { frozenNames: ['ai_parse_used'] };
const VOCABULARY = {
  vocabularyParams: { source: ['analyticsSourceSchema'], surface: ['analyticsSurfaceSchema'] },
};

tester.run('analytics-event-catalog', rules['analytics-event-catalog'], {
  valid: [
    'export const analyticsEventSchemas = { offline_banner_shown: z.tuple([]), todo_completed: z.tuple([z.strictObject({ todo_id: z.int() })]) } satisfies Catalog;',
    {
      code: 'const analyticsEventSchemas = { ai_parse_used: z.tuple([countSchema]) };',
      options: [FROZEN],
    },
    {
      code: "const entry = analyticsSourceSchema.extract(['settings']); const payload = z.strictObject({ source: entry, surface: analyticsSurfaceSchema }).extend({ campaign_id: z.string().regex(/^[a-z]+$/u) });",
      options: [VOCABULARY],
    },
    'const otherMap = { todoCompleted: { title: 1 } };',
  ],
  invalid: [
    { code: 'const analyticsEventSchemas = { ai_parse_used: z.tuple([]) };', errors: 1 },
    { code: 'const analyticsEventSchemas = { todoCompleted: z.tuple([]) };', errors: 1 },
    { code: 'const payload = z.strictObject({ todoId: z.int() });', errors: 1 },
    { code: 'const payload = todoSchema.extend({ subTitle: z.boolean() });', errors: 1 },
    {
      code: 'const freeText = z.string().min(1); const payload = z.strictObject({ title: freeText });',
      errors: 1,
    },
    { code: 'const payload = z.looseObject({ todo_id: z.int() });', errors: 1 },
    { code: 'const payload = z.object({ todo_id: z.int() });', errors: 1 },
    {
      code: "const payload = z.strictObject({ source: z.enum(['settings']) });",
      options: [VOCABULARY],
      errors: 1,
    },
    {
      code: "const bad = z.literal('paywall'); const payload = z.strictObject({ surface: bad });",
      options: [VOCABULARY],
      errors: 1,
    },
  ],
});

const packageRoot = mkdtempSync(join(tmpdir(), 'aido-log-event-key-'));
after(() => rmSync(packageRoot, { recursive: true, force: true }));
writeFileSync(join(packageRoot, 'package.json'), '{}');
mkdirSync(join(packageRoot, 'src/memo'), { recursive: true });
mkdirSync(join(packageRoot, 'src/voice'), { recursive: true });
writeFileSync(
  join(packageRoot, 'src/memo/memo-log-events.ts'),
  "export const MEMO_LOG_EVENT = { SAVE_FAILED: 'memo.save.failed' } as const;\n",
);
const voiceFile = join(packageRoot, 'src/voice/voice-log-events.ts');

tester.run('log-event-key', rules['log-event-key'], {
  valid: [
    {
      code: "export const VOICE_LOG_EVENT = { START_FAILED: 'voice.recording.start-failed', STOPPED: 'voice.recording.stopped' } as const;",
      filename: voiceFile,
    },
  ],
  invalid: [
    {
      code: "export const VOICE_LOG_EVENT = { START_FAILED: 'voice.recordingStartFailed' } as const;",
      filename: voiceFile,
      errors: 1,
    },
    {
      code: "export const VOICE_LOG_EVENT = { A: 'voice.recording.failed', B: 'voice.recording.failed' } as const;",
      filename: voiceFile,
      errors: 1,
    },
    {
      code: "export const VOICE_LOG_EVENT = { SAVE_FAILED: 'memo.save.failed' } as const;",
      filename: voiceFile,
      errors: 1,
    },
    {
      code: "export const VOICE_EVENTS = { STOPPED: 'voice.recording.stopped' } as const;",
      filename: voiceFile,
      errors: 1,
    },
    {
      code: "export const VOICE_LOG_EVENT = { STOPPED: 'voice.recording.stopped' } as const;\nexport const VOICE_RETRY_LIMIT = 3;",
      filename: voiceFile,
      errors: 1,
    },
  ],
});

tester.run('logger-event-constant', rules['logger-event-constant'], {
  valid: [
    'logger.warn(VOICE_LOG_EVENT.START_FAILED, { error });',
    'this.logger.info(MEMO_LOG_EVENT.SAVED);',
    "appLogger.info('memo.save.failed');",
    "console.warn('plain');",
    "logger.child('voice');",
  ],
  invalid: [
    { code: "logger.warn('voice.recording.failed');", errors: 1 },
    { code: 'logger.error(`voice.${step}.failed`, { error });', errors: 1 },
    { code: "this.logger.debug('memo.list.loaded');", errors: 1 },
    { code: "class A { #logger; run() { this.#logger.info('memo.list.loaded'); } }", errors: 1 },
  ],
});

tester.run('no-tracking-in-effect', rules['no-tracking-in-effect'], {
  valid: [
    "const onPress = () => { trackEvent('memo_share_tapped'); };",
    "const onChanged = useEffectEvent(() => trackEvent('local_day_changed')); useEffect(() => store.subscribe(onChanged), [store]);",
    "const onLoaded = useEffectEvent(() => analytics.trackEvent('x')); useEffect(() => { load().then(onLoaded); }, []);",
    "const emit = useEffectEvent(() => trackEvent('x')); useEffect(() => emit(), []);",
    "useMemo(() => trackEvent('x'), []);",
    'useEffect(() => { logger.info(EVENT); }, []);',
    'useEffect(() => { tracker.trackPage(); }, []);',
  ],
  invalid: [
    { code: "useEffect(() => { trackEvent('ai_report_viewed', { id }); }, [id]);", errors: 1 },
    { code: "useEffect(() => trackEvent('weather_opened'), []);", errors: 1 },
    { code: "React.useEffect(() => { if (isOpen) { trackEvent('x'); } }, [isOpen]);", errors: 1 },
    {
      code: 'useLayoutEffect(function () { analytics.trackScreenView(name); }, [name]);',
      errors: 1,
    },
    { code: "useInsertionEffect(() => { track(analytics, 'x'); });", errors: 1 },
    { code: "useFocusEffect(() => { this.analytics.trackEvent('x'); });", errors: 1 },
    { code: "useFocusEffect(useCallback(() => { trackEvent('x'); }, []));", errors: 1 },
    {
      code: "useEffect(() => store.subscribe(() => trackEvent('local_day_changed')), [store]);",
      errors: 1,
    },
    { code: "useEffect(() => { load().then(() => analytics.trackEvent('x')); }, []);", errors: 1 },
    { code: "useEffect(() => () => { trackEvent('x'); }, []);", errors: 1 },
  ],
});

const serverRoot = mkdtempSync(join(tmpdir(), 'aido-server-log-event-key-'));
after(() => rmSync(serverRoot, { recursive: true, force: true }));
writeFileSync(join(serverRoot, 'package.json'), '{}');
mkdirSync(join(serverRoot, 'src/modules/notes/memos/application'), { recursive: true });
const memoLogFile = join(serverRoot, 'src/modules/notes/memos/application/memos.log-events.ts');
const SERVER = {
  constantPattern: 'LogEvent$',
  minSegments: 3,
  maxSegments: 5,
  singleWordOutcome: true,
  contextFromPath: true,
};

tester.run('log-event-key (서버)', rules['log-event-key'], {
  valid: [
    {
      code: 'export const MemoLogEvent = { CREATED: "notes.memo.created", PIN_CHANGED: "notes.memo.pin.changed" } as const;\nexport function build() { return { errorType: "INVALID_OUTPUT" }; }',
      filename: memoLogFile,
      options: [SERVER],
    },
  ],
  invalid: [
    {
      code: 'export const MemoLogEvent = { CREATE_REPLAYED: "notes.memo.create-replayed" } as const;',
      filename: memoLogFile,
      options: [SERVER],
      errors: 1,
    },
    {
      code: 'export const MemoLogEvent = { CREATED: "memo.created.ok" } as const;',
      filename: memoLogFile,
      options: [SERVER],
      errors: 1,
    },
    {
      code: 'export const MemoLogEvent = { A: "notes.memo.a.b.c.created" } as const;',
      filename: memoLogFile,
      options: [SERVER],
      errors: 1,
    },
    {
      code: 'export const MemoLogEvent = { A: "notes.memo.created" } as const;\nexport const OtherLogEvent = { B: "notes.memo.deleted" } as const;',
      filename: memoLogFile,
      options: [SERVER],
      errors: 1,
    },
  ],
});

tester.run('logger-event-constant (서버)', rules['logger-event-constant'], {
  valid: [
    {
      code: 'class Service { #logger; run() { this.#logger.log({ event: MemoLogEvent.CREATED, memoId }); } }',
      options: [
        { eventProperty: 'event', methods: ['log', 'debug', 'warn', 'error', 'verbose', 'fatal'] },
      ],
    },
    {
      code: 'class Service { #dependencies; run() { this.#dependencies.logger.warn({ event: MemoLogEvent.FAILED }); } }',
      options: [{ eventProperty: 'event', methods: ['log', 'warn'] }],
    },
  ],
  invalid: [
    {
      code: 'class Service { #logger; run() { this.#logger.log({ event: "notes.memo.created" }); } }',
      options: [{ eventProperty: 'event', methods: ['log'] }],
      errors: 1,
    },
    {
      code: 'class Service { #dependencies; run() { this.#dependencies.logger.warn({ event: `notes.memo.${kind}` }); } }',
      options: [{ eventProperty: 'event', methods: ['warn'] }],
      errors: 1,
    },
  ],
});
