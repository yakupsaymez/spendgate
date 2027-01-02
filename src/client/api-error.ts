import { type ApiErrorCode, apiErrorBodySchema } from "../contracts/errors";

/** Failures the client names itself: a 400 Zod body, no response at all, or an unknown body. */
type ClientErrorCode = "VALIDATION_FAILED" | "NETWORK" | "UNEXPECTED";
export type ErrorCode = ApiErrorCode | ClientErrorCode;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    /** DUPLICATE_FILE (409): the live document already holding the file. */
    readonly documentId?: string,
  ) {
    super(`${status} ${code}`);
  }
}

/** Maps a non-2xx response to its contract code; never shows raw server text to the user. */
export async function failure(res: {
  status: number;
  json(): Promise<unknown>;
}): Promise<ApiError> {
  const body: unknown = await res.json().catch(() => null);
  const parsed = apiErrorBodySchema.safeParse(body);
  if (parsed.success) return new ApiError(res.status, parsed.data.error, parsed.data.documentId);
  return new ApiError(res.status, res.status === 400 ? "VALIDATION_FAILED" : "UNEXPECTED");
}

/** Runs an hc call; a thrown fetch (offline, proxy down) becomes NETWORK. */
export async function call<R>(request: () => Promise<R>): Promise<R> {
  try {
    return await request();
  } catch {
    throw new ApiError(0, "NETWORK");
  }
}

export const errorCodeOf = (err: unknown): ErrorCode =>
  err instanceof ApiError ? err.code : "UNEXPECTED";

/** No answer, or one that is not the server's own: the request may have gone through (AC27.7). */
export const isUnanswered = (code: ErrorCode | null) => code === "NETWORK" || code === "UNEXPECTED";
