export type HttpResponseStep = (
  request: Request,
  signal: AbortSignal | null | undefined,
) => Response | Promise<Response>;

export function jsonResponse(body: unknown, status = 200): HttpResponseStep {
  return () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
}

export function networkFailure(): never {
  throw new TypeError("fetch failed");
}

export function neverResponds(
  _request: Request,
  signal: AbortSignal | null | undefined,
): Promise<Response> {
  return new Promise((_resolve, reject) => {
    signal?.addEventListener("abort", () => reject(signal.reason));
  });
}

// 준비한 순서대로 답하고, 준비하지 않은 요청은 네트워크로 보내지 않고 실패시킨다
export class StubHttpFetch {
  readonly requests: Request[] = [];
  readonly #responses: HttpResponseStep[];

  constructor(responses: readonly HttpResponseStep[]) {
    this.#responses = [...responses];
  }

  // 메서드를 떼어 넘기면 this를 잃으므로 HttpClient에는 getter가 준 함수를 넘긴다
  get fetch(): typeof globalThis.fetch {
    return async (input, init) => {
      const request = new Request(input, init);
      this.requests.push(request);
      const respond = this.#responses.shift();
      if (respond == null) {
        throw new Error(`준비되지 않은 요청입니다: ${request.method} ${request.url}`);
      }
      return respond(request, init?.signal);
    };
  }
}
