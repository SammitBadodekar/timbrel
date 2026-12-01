import type { AllowanceError } from "@core/web";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details: Record<string, unknown> = {},
  ) {
    super(message);
  }
  /** Machine-readable error (`{ error: "plan_required" }`). */
  get code(): string | undefined {
    return typeof this.details.error === "string"
      ? this.details.error
      : undefined;
  }
}

/** The 402 a separation returns when the plan doesn't cover it. */
export function allowanceError(error: unknown): AllowanceError | null {
  if (!(error instanceof ApiError) || error.status !== 402) return null;
  return error.code === "allowance_exhausted"
    ? "allowance_exhausted"
    : "plan_required";
}
