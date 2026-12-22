import {
  aiReportListResponseSchema,
  aiReportResponseSchema,
  reportStatusResponseSchema,
} from '@aido/api/contracts/ai/v1';
import type { HttpClient } from '@src/core/ports/http-client';
import { parseApiResponse } from '@src/shared/errors/parse-api-response';

import type { GetAiReportsQuery } from '../schemas/report-list-request.schema';
import { toAiReport, toAiReportPage, toReportStatus } from './report.mapper';

/** 서버를 1.19.0 전으로 되돌리면 pagination이 없다. 목록이 막히지 않게 마지막 쪽으로 받는다 */
const reportPageResponseSchema = aiReportListResponseSchema.partial({ pagination: true });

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
      reportPageResponseSchema,
      toAiReportPage,
      '[ReportApi] Invalid getReports response',
    );

  getReportById = async (id: number, signal?: AbortSignal) =>
    parseApiResponse(
      await this.#httpClient.get(`v1/ai/reports/${id}`, { signal }),
      aiReportResponseSchema,
      (dto) => toAiReport(dto.report),
      '[ReportApi] Invalid getReportById response',
    );
}
