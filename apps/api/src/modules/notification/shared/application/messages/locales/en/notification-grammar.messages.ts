import { mapValues } from "es-toolkit";

import type {
  NotificationLocaleGrammar,
  NotificationNameForm,
} from "../../notification-copy-catalog.messages.js";

const NAME_POSITIONS = ["clauseSubject", "inSentence"] as const;

const NAME_POSITION = {
  name: "inSentence",
  actor: "clauseSubject",
  subject: "clauseSubject",
  author: "inSentence",
  with: "inSentence",
  partner: "clauseSubject",
  topic: "inSentence",
} as const satisfies Record<NotificationNameForm, (typeof NAME_POSITIONS)[number]>;

export const EN_NOTIFICATION_GRAMMAR: NotificationLocaleGrammar = {
  nameForms: (displayName, unknownMention) =>
    mapValues(NAME_POSITION, (position) =>
      position === "inSentence" ? (unknownMention ?? displayName) : displayName,
    ),
};
