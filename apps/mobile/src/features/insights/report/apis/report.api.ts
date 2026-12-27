import { reportStatusResponseSchema } from '@aido/api/contracts/ai/v1';
import type { HttpClient } from '@src/core/ports/http-client';
import { SECOND_MS } from '@src/shared/constants/time-units';
import { parseApiResponse } from '@src/shared/errors/parse-api-response';

import type { GetAiReportsQuery } from '../schemas/report-list-request.schema';
import { reportEnvelopeSchema, reportPageEnvelopeSchema } from '../schemas/report-response.schema';
import { toAiReport, toAiReportPage, toReportStatus } from './report.mapper';

// 서버 AI 제한(리포트 60초)보다 길어야 앱이 먼저 끊지 않고 실패한 까닭을 받는다
const FIRST_REPORT_TIMEOUT_MS = 70 * SECOND_MS;

export class ReportApi {
  readonly #httpClient: HttpClient;

  constructor(httpClient: HttpClient) {
    this.#httpClient = httpClient;
  }

  getReportStatus = async (signal?: AbortSignal) =>
    parseApiResponse(
      await this.#httpClient.get('v1/ai/reports/status', { signal }),
      reportStatusResponseSchema,
      (dto) => toReportStatus(dto.status),
      '[ReportApi] Invalid getReportStatus response',
    );

  getReports = async ({ type, cursor, limit }: GetAiReportsQuery, signal?: AbortSignal) =>
    parseApiResponse(
      await this.#httpClient.get('v1/ai/reports', {
        signal,
        params: { type, cursor, limit },
      }),
      reportPageEnvelopeSchema,
      toAiReportPage,
      '[ReportApi] Invalid getReports response',
    );

  getReportById = async (id: number, signal?: AbortSignal) =>
    parseApiResponse(
      await this.#httpClient.get(`v1/ai/reports/${id}`, { signal }),
      reportEnvelopeSchema,
      (dto) => toAiReport(dto.report),
      '[ReportApi] Invalid getReportById response',
    );

  /** 지난주 기록으로 그 자리에서 만든다. 이미 있으면 새로 만들지 않고 그 리포트를 준다 */
  createFirstReport = async () =>
    parseApiResponse(
      await this.#httpClient.post('v1/ai/reports/first', undefined, {
        timeout: FIRST_REPORT_TIMEOUT_MS,
      }),
      reportEnvelopeSchema,
      (dto) => toAiReport(dto.report),
      '[ReportApi] Invalid createFirstReport response',
    );
}
