import { createHmac, timingSafeEqual } from "node:crypto";
import { Webhook } from "standardwebhooks";
import { ApiError, fail } from "./errors";
export function verifyModal(
  body: string,
  headers: Headers,
  secret: string,
  now = Date.now(),
) {
  const timestamp = headers.get("X-Timbrel-Timestamp") ?? "";
  const signature = headers.get("X-Timbrel-Signature") ?? "";
  if (
    !secret ||
    !/^\d+$/.test(timestamp) ||
    Math.abs(now / 1000 - Number(timestamp)) > 300 ||
    !/^sha256=[a-fA-F0-9]{64}$/.test(signature)
  )
    fail(401, "invalid_signature");
  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest();
  if (!timingSafeEqual(expected, Buffer.from(signature.slice(7), "hex")))
    fail(401, "invalid_signature");
}
export function verifyDodo(
  body: string,
  headers: Headers,
  secret: string,
): unknown {
  if (!secret) fail(503, "payments_not_configured");
  try {
    return new Webhook(secret).verify(body, {
      "webhook-id": headers.get("webhook-id") ?? "",
      "webhook-timestamp": headers.get("webhook-timestamp") ?? "",
      "webhook-signature": headers.get("webhook-signature") ?? "",
    });
  } catch {
    throw new ApiError(401, { error: "invalid_signature" });
  }
}
// Used on raw-body routes before signature verification; protects in-memory app.handle too.
export async function readRawBody(
  request: Request,
  limit = 1024 * 1024,
): Promise<string> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > limit) fail(413, "body_too_large");
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.length;
      if (length > limit) {
        await reader.cancel();
        fail(413, "body_too_large");
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}
