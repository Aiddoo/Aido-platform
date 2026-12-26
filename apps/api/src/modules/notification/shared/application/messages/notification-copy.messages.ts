import { type Localized, NOTIFICATION_LIMITS, type SupportedLocale } from "@aido/api/vocabulary";
import { capitalize } from "es-toolkit";
import type { z } from "zod";

import { deterministicIndex } from "#api/shared/domain/services/deterministic-variant";

import {
  notificationCopyNotRenderable,
  notificationCopyTooLong,
} from "../notification-copy.errors.js";
import { EN_NOTIFICATION_GRAMMAR } from "./locales/en/notification-grammar.messages.js";
import { KO_NOTIFICATION_GRAMMAR } from "./locales/ko/notification-grammar.messages.js";
import {
  NOTIFICATION_COPY_CATALOG,
  type NotificationCopy,
  type NotificationCopyValues,
  type NotificationCopyCatalog,
  type NotificationCopyFacts,
  type NotificationCopyText,
  type NotificationLocaleGrammar,
  type NotificationMessage,
  type NotificationVariantContext,
} from "./notification-copy-catalog.messages.js";
import { formatNotificationCopyText } from "./notification-copy-format.messages.js";

const NOTIFICATION_LABEL_MAX_GRAPHEMES: Localized<number> = { ko: 24, en: 16 };
/** 할 일 이름이 제목 전부일 때의 한도 */
const NOTIFICATION_TITLE_LABEL_MAX_GRAPHEMES: Localized<number> = { ko: 25, en: 45 };
/** 결합 emoji는 한 글자가 열 코드 단위를 넘는다. 글자 수만 세면 앱 계약의 제목 한도를 넘어 발송 묶음이 실패한다 */
const NOTIFICATION_LABEL_MAX_LENGTH = 120;
const ELLIPSIS = "…";

const NOTIFICATION_GRAMMAR = {
  ko: KO_NOTIFICATION_GRAMMAR,
  en: EN_NOTIFICATION_GRAMMAR,
} satisfies Localized<NotificationLocaleGrammar>;

interface NotificationLabelPreviewInput {
  readonly label: string;
  readonly locale: SupportedLocale;
}

function truncateLabel(
  { label, locale }: NotificationLabelPreviewInput,
  maxGraphemes: number,
): string {
  const normalizedLabel = label.trim();
  const graphemes = Array.from(
    new Intl.Segmenter(locale, { granularity: "grapheme" }).segment(normalizedLabel),
    ({ segment }) => segment,
  );
  if (graphemes.length <= maxGraphemes && normalizedLabel.length <= NOTIFICATION_LABEL_MAX_LENGTH) {
    return normalizedLabel;
  }

  let preview = "";
  for (const grapheme of graphemes.slice(0, maxGraphemes - 1)) {
    if (preview.length + grapheme.length + ELLIPSIS.length > NOTIFICATION_LABEL_MAX_LENGTH) {
      break;
    }
    preview += grapheme;
  }
  return `${preview}${ELLIPSIS}`;
}

/**
 * 잠금 화면에서 읽을 수 있는 동적 라벨 미리보기를 만든다.
 * 결합 문자와 emoji sequence를 쪼개지 않으며 말줄임표까지
 * 한국어 24 grapheme, 영어 16 grapheme으로 제한한다.
 */
export function createNotificationLabelPreview(input: NotificationLabelPreviewInput): string {
  return truncateLabel(input, NOTIFICATION_LABEL_MAX_GRAPHEMES[input.locale]);
}

// 앱 계약(notificationContentSchema)과 같은 한도다. 넘으면 저장·발송하지 않는다
function toNotificationContent(copy: NotificationCopy): NotificationCopy | null {
  if (
    copy.title.length > NOTIFICATION_LIMITS.MAX_TITLE_LENGTH ||
    copy.body.length > NOTIFICATION_LIMITS.MAX_BODY_LENGTH
  ) {
    return null;
  }
  return { title: copy.title, body: copy.body };
}

/** 이름을 모를 때 쓰는 그 언어의 대체 이름(ko `친구`, en `A friend`). */
export function notificationFriendFallback(locale: SupportedLocale): string {
  return NOTIFICATION_COPY_CATALOG[locale].parts.name.unknownActor;
}

/** 빈 이름(공백뿐 포함)과 호출자가 넘긴 대체 이름은 "이름 모름"으로 저장해 다른 언어에서 그 언어의 대체 이름으로 렌더링한다. */
export function toNameFact(name: string | null, locale: SupportedLocale): string | null {
  if (name == null || name.trim() === "" || name === notificationFriendFallback(locale)) {
    return null;
  }
  return name;
}

/** 푸시를 만드는 순간에만 쓰는 표시 함수. 저장한 사실로 다시 렌더링할 때는 사실 값으로 직접 만든다. */
interface NotificationCopyOverrides {
  readonly formatTime?: (instant: Date) => string;
}

export interface NotificationCopyContext {
  readonly locale: SupportedLocale;
  readonly parts: NotificationCopyCatalog["parts"];
  readonly overrides: NotificationCopyOverrides;
  text(message: NotificationCopyText, values?: NotificationCopyValues): string;
  copy(
    variant: { readonly title: NotificationCopyText; readonly body: NotificationCopyText },
    values?: NotificationCopyValues,
  ): NotificationCopy;
  /** 문장 안에 넣는 할 일. 공백뿐이면 그 언어의 "할 일"이다 */
  preview(label: string): string;
  /** 제목 전부가 되는 할 일 이름 */
  titlePreview(label: string): string;
  /** `{sender}`·`{senderSubject}`… 이름 자리 인자. null이면 그 언어의 대체 이름이다. */
  names(role: string, name: string | null): NotificationCopyValues;
}

function createCopyContext(
  locale: SupportedLocale,
  overrides: NotificationCopyOverrides,
): NotificationCopyContext {
  const catalog = NOTIFICATION_COPY_CATALOG[locale];
  const text = (message: NotificationCopyText, values: NotificationCopyValues = {}) =>
    formatNotificationCopyText(message, values, locale);
  return {
    locale,
    parts: catalog.parts,
    overrides,
    text,
    copy: (variant, values) => ({
      title: text(variant.title, values),
      body: text(variant.body, values),
    }),
    preview: (label) =>
      createNotificationLabelPreview({ label, locale }) || catalog.parts.untitledTodo,
    titlePreview: (label) =>
      truncateLabel({ label, locale }, NOTIFICATION_TITLE_LABEL_MAX_GRAPHEMES[locale]) ||
      catalog.parts.untitledTodo,
    names: (role, name) => {
      const forms = NOTIFICATION_GRAMMAR[locale].nameForms(
        name ?? catalog.parts.name.unknownActor,
        catalog.parts.name,
      );
      return Object.fromEntries(
        Object.entries(forms).map(([form, value]) => [
          form === "name" ? role : `${role}${capitalize(form)}`,
          value,
        ]),
      );
    },
  };
}

/** 저장한 copyKey로 다시 렌더링하는 쪽이 아는 템플릿 모양(사실 타입과 무관). */
export interface StoredNotificationCopyTemplate {
  /** `<그룹>.<템플릿>`. 카탈로그 경로와 같다 */
  readonly key: string;
  /** 기준 언어의 variant 이름(`default` 또는 `v1`…`vN`) 순서 */
  readonly variantNames: readonly string[];
  /** 저장한 사실을 검증해 렌더링한다. 없는 variant·맞지 않는 사실이면 null */
  renderStored(
    variantName: string,
    facts: unknown,
    locale: SupportedLocale,
  ): NotificationCopy | null;
}

interface NotificationCopyRendering {
  readonly locale: SupportedLocale;
  readonly overrides?: NotificationCopyOverrides;
}

export interface NotificationCopyTemplate<
  TFacts extends NotificationCopyFacts,
> extends StoredNotificationCopyTemplate {
  /** 사실로 문구를 다시 만들 수 없으면(예: 시간대를 모르는 옛 사실) null */
  render(
    variantName: string,
    facts: TFacts,
    rendering: NotificationCopyRendering,
  ): NotificationCopy | null;
}

interface NotificationCopyDefinition<TFacts extends NotificationCopyFacts, TVariant> {
  readonly key: string;
  readonly variants: (catalog: NotificationCopyCatalog) => Readonly<Record<string, TVariant>>;
  readonly facts: z.ZodType<TFacts>;
  readonly render: (
    variant: TVariant,
    facts: TFacts,
    context: NotificationCopyContext,
  ) => NotificationCopy | null;
}

export function defineNotificationCopy<TFacts extends NotificationCopyFacts, TVariant>(
  definition: NotificationCopyDefinition<TFacts, TVariant>,
): NotificationCopyTemplate<TFacts> {
  const render: NotificationCopyTemplate<TFacts>["render"] = (
    variantName,
    facts,
    { locale, overrides = {} },
  ) => {
    const variants = definition.variants(NOTIFICATION_COPY_CATALOG[locale]);
    const variant = Object.hasOwn(variants, variantName) ? variants[variantName] : undefined;
    return variant == null
      ? null
      : definition.render(variant, facts, createCopyContext(locale, overrides));
  };
  return {
    key: definition.key,
    variantNames: Object.keys(definition.variants(NOTIFICATION_COPY_CATALOG.ko)),
    render,
    renderStored: (variantName, facts, locale) => {
      const parsedFacts = definition.facts.safeParse(facts);
      if (!parsedFacts.success) {
        return null;
      }
      const copy = render(variantName, parsedFacts.data, { locale });
      return copy == null ? null : toNotificationContent(copy);
    },
  };
}

interface NotificationVariantRendering<TFacts> extends NotificationCopyRendering {
  readonly index: number;
  readonly facts: TFacts;
}

/** 기준 언어 variant 순서의 index번째 variant를 렌더링한다. 어느 variant를 고를지는 호출자가 정한다. */
export function renderNotificationVariant<TFacts extends NotificationCopyFacts>(
  template: NotificationCopyTemplate<TFacts>,
  { index, facts, locale, overrides }: NotificationVariantRendering<TFacts>,
): Omit<NotificationMessage, "variantId"> {
  const variantName = template.variantNames[index] ?? template.variantNames[0] ?? "default";
  const copy = template.render(variantName, facts, { locale, overrides });
  if (copy == null) {
    throw notificationCopyNotRenderable(template.key, variantName);
  }
  const content = toNotificationContent(copy);
  if (content == null) {
    throw notificationCopyTooLong(template.key, variantName);
  }
  return {
    ...content,
    copyKey: `${template.key}.${variantName}`,
    copyFacts: facts,
  };
}

function variantNamespaceOf(
  variantContext: NotificationVariantContext | undefined,
  templateKey: string | undefined,
): string | undefined {
  if (!variantContext) {
    return undefined;
  }
  if (!templateKey) {
    return variantContext.campaignKey;
  }
  return `${variantContext.campaignKey}.${templateKey}`;
}

interface RenderNotificationTemplateInput<TFacts> {
  readonly facts: TFacts;
  readonly locale: SupportedLocale;
  readonly variantContext?: NotificationVariantContext;
  readonly templateKey?: string;
  readonly overrides?: NotificationCopyOverrides;
}

/** 동일한 seed에서 동일한 카피와 분석용 variant ID를 반환한다. 선택은 언어와 무관하다. */
export function renderNotificationTemplate<TFacts extends NotificationCopyFacts>(
  template: NotificationCopyTemplate<TFacts>,
  {
    facts,
    locale,
    variantContext,
    templateKey,
    overrides,
  }: RenderNotificationTemplateInput<TFacts>,
): NotificationMessage {
  const variantNamespace = variantNamespaceOf(variantContext, templateKey);

  if (template.variantNames[0] === "default") {
    return {
      ...renderNotificationVariant(template, { index: 0, facts, locale, overrides }),
      variantId: variantNamespace ? `${variantNamespace}.default` : "default",
    };
  }

  const index = variantContext
    ? deterministicIndex(
        `${variantNamespace}\u0000${variantContext.recipientId}\u0000${variantContext.occurrenceKey}`,
        template.variantNames.length,
      )
    : 0;
  return {
    ...renderNotificationVariant(template, { index, facts, locale, overrides }),
    variantId: variantNamespace ? `${variantNamespace}.v${index + 1}` : `v${index + 1}`,
  };
}
