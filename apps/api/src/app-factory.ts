import { Elysia, t } from "elysia";
import { Value } from "@sinclair/typebox/value";
import { validateModalStems, type ModalCallback } from "@timbrel/core";
import { StudioService, type ServiceDeps } from "./service";
import type { AuthClient, PaymentClient } from "./clients";
import { ApiError, fail } from "./errors";
import { readRawBody, verifyDodo, verifyModal } from "./signatures";
import { LinkImporter, type LinkImportDeps } from "./import/service";
import {
  periodOf,
  type LegacyPayment,
  type SubscriptionEvent,
} from "./billing";
import { noEvents, type Events } from "./events";
import {
  callbackSchema,
  checkoutInput,
  legacyPaymentSchema,
  lyricsResponse,
  subscriptionEventSchema,
  projectPatch,
  songInput,
  songPatch,
  stem,
} from "./validation";
export interface Dependencies extends ServiceDeps {
  auth: AuthClient;
  payments: PaymentClient;
  callbackSecret: string;
  dodoWebhookSecret: string;
  /** "Import from a Spotify link"; absent or disabled → 404 and hidden in /me. */
  linkImport?: LinkImportDeps;
  /** Slack + server-side analytics for checkouts and subscriptions. */
  events?: Events;
  /** Unexpected (500) errors go here too, e.g. Sentry. */
  reportError?: (error: unknown, context: Record<string, unknown>) => void;
}
export function createImporter(deps: Dependencies) {
  return deps.linkImport
    ? new LinkImporter(new StudioService(deps), deps.linkImport)
    : null;
}
export function createApp(
  deps: Dependencies,
  importer: LinkImporter | null = createImporter(deps),
) {
  const service = new StudioService(deps);
  const events = deps.events ?? noEvents;
  const delivered = new Set<string>();
  const firstDelivery = (id: string | null) => {
    if (!id) return true;
    if (delivered.has(id)) return false;
    delivered.add(id);
    if (delivered.size > 1000)
      delivered.delete(delivered.values().next().value!);
    return true;
  };
  const imports = () =>
    importer?.enabled ? importer : fail(404, "link_import_disabled");
  return new Elysia({
    normalize: false,
    serve: { maxRequestBodySize: 1024 * 1024 },
  })
    .onError(({ error, code, set, request }) => {
      if (error instanceof ApiError) {
        set.status = error.status;
        return error.body;
      }
      if (code === "VALIDATION" || code === "PARSE") {
        set.status = 400;
        return { error: "invalid_body" };
      }
      if (code === "NOT_FOUND") {
        set.status = 404;
        return { error: "not_found" };
      }
      console.error("[api]", error);
      try {
        const url = new URL(request.url);
        deps.reportError?.(error, {
          method: request.method,
          path: url.pathname,
        });
      } catch {
        // Reporting must never change the response.
      }
      set.status = 500;
      return { error: "internal_error" };
    })
    .onRequest(({ request }) => {
      if (Number(request.headers.get("content-length") ?? 0) > 1024 * 1024)
        fail(413, "body_too_large");
    })
    .all("/api/auth/*", ({ request }) => deps.auth.handler(request), {
      parse: "none",
    })
    .post(
      "/api/internal/modal/:separationId",
      async ({ request, params }) => {
        const raw = await readRawBody(request);
        verifyModal(raw, request.headers, deps.callbackSecret, deps.now?.());
        let body: unknown;
        try {
          body = JSON.parse(raw);
        } catch {
          return fail(400, "invalid_body");
        }
        if (!Value.Check(callbackSchema, body)) fail(400, "invalid_callback");
        return service.callback(params.separationId, body as ModalCallback);
      },
      { parse: "none" },
    )
    .post(
      "/api/webhooks/dodo",
      async ({ request }) => {
        const raw = await readRawBody(request),
          event = verifyDodo(raw, request.headers, deps.dodoWebhookSecret);
        if (
          !event ||
          typeof event !== "object" ||
          !("type" in event) ||
          typeof event.type !== "string"
        )
          fail(400, "invalid_event");
        if (event.type.startsWith("subscription.")) {
          if (!Value.Check(subscriptionEventSchema, event))
            fail(400, "invalid_subscription");
          const sub = event as SubscriptionEvent;
          const applied = await service.billing.applySubscriptionEvent(sub);
          // Another app's subscription: no Slack alert or analytics either.
          if ("ignored" in applied && applied.ignored === "other_product")
            return applied;
          const owner = sub.data.metadata?.userId;
          // Dodo retries a delivery under the same webhook-id: notify once.
          if (firstDelivery(request.headers.get("webhook-id")))
            events.subscriptionChanged({
              type: sub.type,
              status: sub.data.status,
              userId: typeof owner === "string" && owner ? owner : null,
              email: sub.data.customer.email,
              period: periodOf(sub.data),
              subscriptionId: sub.data.subscription_id,
            });
          return applied;
        }
        // Subscription payments also send payment.succeeded; only a one-off
        // credit-pack payment (metadata.packId) still needs handling.
        if (
          event.type === "payment.succeeded" &&
          Value.Check(legacyPaymentSchema, event)
        )
          return service.billing.applyLegacyPackPayment(
            (event as { data: LegacyPayment }).data,
          );
        return { ok: true as const };
      },
      { parse: "none" },
    )
    .group("/api", (app) =>
      app
        .resolve(async ({ request }) => {
          const session = await deps.auth.api.getSession({
            headers: request.headers,
          });
          if (!session) fail(401, "unauthorized");
          return { user: session.user };
        })
        .get("/me", async ({ user }) => ({
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            image: user.image ?? null,
          },
          plan: await service.billing.plan(user.id),
          features: { linkImport: !!importer?.enabled },
        }))
        .get("/songs", ({ user }) => service.listSongs(user.id))
        // Server-Sent Events: `song` (SongSummary) on any change to one of
        // the user's songs/jobs, `analysis` ({songId}) when analysis lands.
        .get("/events", ({ user, request, server }) => {
          // Bun closes connections idle for 10 s; heartbeats come every 15 s.
          server?.timeout(request, 0);
          return service.live.stream(user.id, request.signal);
        })
        .post("/songs", ({ user, body }) => service.createSong(user.id, body), {
          body: songInput,
        })
        .post(
          "/songs/import",
          ({ user, body, set }) => {
            set.status = 202;
            return imports().start(user.id, body.url);
          },
          {
            body: t.Object(
              { url: t.String({ minLength: 1, maxLength: 2048 }) },
              { additionalProperties: false },
            ),
          },
        )
        .post("/songs/:id/import/retry", ({ user, params, set }) => {
          set.status = 202;
          return imports().retry(params.id, user.id);
        })
        .post("/songs/:id/uploaded", ({ user, params }) =>
          service.uploaded(params.id, user.id),
        )
        .post(
          "/songs/:id/separations",
          ({ user, params, body }) =>
            service.startSeparation(params.id, user.id, body.stems),
          {
            body: t.Object(
              { stems: t.Array(stem, { minItems: 1, maxItems: 12 }) },
              { additionalProperties: false },
            ),
          },
        )
        .post("/songs/:id/separations/cancel", ({ user, params }) =>
          service.cancelSeparation(params.id, user.id),
        )
        .get("/songs/:id", ({ user, params }) =>
          service.detail(params.id, user.id),
        )
        .patch(
          "/songs/:id",
          ({ user, params, body }) =>
            service.updateSong(params.id, user.id, body),
          { body: songPatch },
        )
        .patch(
          "/songs/:id/project",
          ({ user, params, body }) => {
            if (body.loops?.some((loop) => loop.endSec <= loop.startSec))
              fail(400, "invalid_loop");
            return service.updateProject(params.id, user.id, body);
          },
          { body: projectPatch },
        )
        .delete("/songs/:id", ({ user, params }) =>
          service.deleteSong(params.id, user.id),
        )
        .get(
          "/songs/:id/lyrics",
          async ({ user, params }) =>
            Response.json(await service.lyrics(params.id, user.id)),
          { response: lyricsResponse },
        )
        .post(
          "/billing/checkout",
          async ({ user, body }) => {
            if (await service.billing.hasLiveSubscription(user.id))
              fail(409, "already_subscribed");
            const metadata: Record<string, string> = {
              userId: user.id,
              period: body.period,
            };
            if (body.pendingSongId) {
              await service.ownedSong(body.pendingSongId, user.id);
              metadata.pendingSongId = body.pendingSongId;
            }
            if (body.pendingStems) {
              try {
                metadata.pendingStems = validateModalStems(
                  body.pendingStems,
                ).join(",");
              } catch {
                fail(400, "invalid_stems");
              }
            }
            const customerId = await service.billing.customerId(user.id);
            const url = await deps.payments.checkout({
              user,
              period: body.period,
              customerId,
              metadata,
            });
            events.checkoutCreated({
              userId: user.id,
              email: user.email,
              period: body.period,
              pendingSong: !!body.pendingSongId,
              returning: !!customerId,
            });
            return { url };
          },
          { body: checkoutInput },
        )
        .post("/billing/portal", async ({ user }) => {
          const customerId = await service.billing.customerId(user.id);
          if (!customerId) fail(404, "no_subscription");
          return { url: await deps.payments.portal({ customerId }) };
        }),
    );
}
