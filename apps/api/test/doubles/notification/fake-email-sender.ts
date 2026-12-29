import type { SupportedLocale } from "@aido/api/vocabulary";

import type {
  InquiryTemplateData,
  UserReportTemplateData,
  VerificationCodeTemplateData,
} from "#api/modules/notification/email-messages/application/ports/email-template-renderer.port";
import type { EmailDispatch } from "#api/modules/notification/email-messages/application/ports/queued-email-sender.port";
import type { CodeEmailKind } from "#api/modules/notification/email-messages/domain/email-delivery.constants";
import type {
  CodeEmailSenderPort,
  InquiryEmailSenderPort,
  UserReportEmailSenderPort,
} from "#api/modules/notification/email-messages/notification-email-messages.public";

interface SentEmail extends VerificationCodeTemplateData {
  type: CodeEmailKind;
  locale: SupportedLocale;
  sentAt: Date;
}

interface SentInquiry {
  to: string;
  data: InquiryTemplateData;
  sentAt: Date;
}

interface SentUserReport {
  to: string;
  data: UserReportTemplateData;
  sentAt: Date;
}

export class FakeEmailSender {
  readonly #sentEmails = new Map<string, SentEmail>();
  #sentInquiries: SentInquiry[] = [];
  #sentUserReports: SentUserReport[] = [];
  #failureCount = 0;
  #maximumFailures = 0;

  readonly code: CodeEmailSenderPort = {
    execute: async ({ to, kind, templateData, locale }) => {
      const failure = this.#failureResult();
      if (failure != null) {
        return failure;
      }
      this.#sentEmails.set(to, { ...templateData, type: kind, locale, sentAt: new Date() });
      return { status: "queued" };
    },
  };

  readonly inquiry: InquiryEmailSenderPort = {
    execute: async ({ to, templateData }) => {
      if (this.#failureResult() != null) {
        return { status: "rejected", reason: "delivery_failed" };
      }
      this.#sentInquiries.push({ to, data: templateData, sentAt: new Date() });
      return { status: "sent" };
    },
  };

  readonly userReport: UserReportEmailSenderPort = {
    execute: async ({ to, templateData }) => {
      const failure = this.#failureResult();
      if (failure != null) {
        return failure;
      }
      this.#sentUserReports.push({ to, data: templateData, sentAt: new Date() });
      return { status: "queued" };
    },
  };

  getLastCode(email: string): string | undefined {
    return this.#sentEmails.get(email)?.code;
  }

  clear(): void {
    this.#sentEmails.clear();
    this.#sentInquiries = [];
    this.#sentUserReports = [];
    this.resetFailureSimulation();
  }

  hasSentTo(email: string): boolean {
    return this.#sentEmails.has(email);
  }

  getSentEmail(email: string): SentEmail | undefined {
    return this.#sentEmails.get(email);
  }

  getSentCount(): number {
    return this.#sentEmails.size;
  }

  getLastInquiry(): SentInquiry | undefined {
    return this.#sentInquiries[this.#sentInquiries.length - 1];
  }

  getSentUserReports(): readonly SentUserReport[] {
    return [...this.#sentUserReports];
  }

  getInquiryCount(): number {
    return this.#sentInquiries.length;
  }

  simulateFailures(count: number): void {
    this.#maximumFailures = count;
    this.#failureCount = 0;
  }

  resetFailureSimulation(): void {
    this.#maximumFailures = 0;
    this.#failureCount = 0;
  }

  getFailureCount(): number {
    return this.#failureCount;
  }

  #failureResult(): EmailDispatch | null {
    if (this.#failureCount >= this.#maximumFailures) {
      return null;
    }
    this.#failureCount += 1;
    return { status: "rejected", reason: "queue_unavailable" };
  }
}
