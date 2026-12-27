import { memoListResponseSchema } from '@aido/api/contracts/memo/v1';
import type { HttpClient } from '@src/core/ports/http-client';
import { parseApiResponse } from '@src/shared/errors/parse-api-response';

import { toMemoPage } from './memo.mapper';

export class MemoApi {
  readonly #httpClient: HttpClient;

  constructor(httpClient: HttpClient) {
    this.#httpClient = httpClient;
  }

  getMemos = async (
    { cursor, size }: { cursor: number | undefined; size: number },
    signal?: AbortSignal,
  ) =>
    parseApiResponse(
      await this.#httpClient.get('v1/memos', {
        signal,
        params: { cursor, size },
      }),
      memoListResponseSchema,
      toMemoPage,
      '[MemoApi] Invalid getMemos response',
    );
}
