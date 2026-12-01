export class ApiError extends Error {
  constructor(
    public status: number,
    public body: {
      error: string;
      needed?: number;
      balance?: number;
      /** Sentence the SPA can show as is. */
      message?: string;
    },
  ) {
    super(body.error);
  }
}
export function fail(status: number, error: string): never {
  throw new ApiError(status, { error });
}
