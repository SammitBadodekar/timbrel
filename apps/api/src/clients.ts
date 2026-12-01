import type { BillingPeriod, StemKind } from "@timbrel/core";
export interface SessionUser {
  id: string;
  email: string;
  name: string;
  image?: string | null;
}
export interface AuthClient {
  handler(request: Request): Promise<Response>;
  api: {
    getSession(options: {
      headers: Headers;
    }): Promise<{ user: SessionUser } | null>;
  };
}
export interface StorageClient {
  presignPut(
    key: string,
    mime: string,
  ): { url: string; headers: Record<string, string> };
  presignGet(key: string): string;
  stat(key: string): Promise<{ size: number; type: string }>;
  /** Reads a small object as text (peaks.json for stem energy). */
  read(key: string): Promise<string>;
  /** Server-side upload (link imports). */
  put(key: string, body: Blob, mime: string): Promise<void>;
  deletePrefix(prefix: string): Promise<void>;
}
export interface ModalClient {
  start(input: {
    separationId: string;
    inputKey: string;
    stems: StemKind[];
    outputPrefix: string;
    callbackUrl: string;
  }): Promise<{ callId: string }>;
  poll(
    callId: string,
  ): Promise<{ status: "running" | "done" | "error" | "unknown" }>;
  /**
   * Moves a job that is still waiting for a GPU to another backend: cancels
   * `previousCallId` and resubmits elsewhere. Resolves to null when there is
   * nowhere else to go or the old call could not be cancelled (so it might
   * still run, and a second submission would pay twice).
   */
  /**
   * Best-effort cancel of a submitted call on the workspace that owns it.
   * Resolves to false when it couldn't be confirmed (the job may still run;
   * its results are ignored because the separation is no longer active).
   */
  cancel?(callId: string): Promise<boolean>;
  requeue?(
    input: Parameters<ModalClient["start"]>[0],
    previousCallId: string,
  ): Promise<{ callId: string } | null>;
}
export interface PaymentClient {
  /** Creates a Dodo subscription checkout session; resolves to its URL. */
  checkout(input: {
    period: BillingPeriod;
    user: SessionUser;
    /** Known Dodo customer (returning subscriber), so Dodo doesn't make a new one. */
    customerId: string | null;
    /** Copied onto the subscription; webhooks find the user by `userId`. */
    metadata: Record<string, string>;
  }): Promise<string>;
  /** Dodo customer portal session (cancel, update card); resolves to its URL. */
  portal(input: { customerId: string }): Promise<string>;
}
