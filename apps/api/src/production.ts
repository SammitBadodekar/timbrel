import { S3Client } from "bun";
import DodoPayments from "dodopayments";
import { createAuth } from "./auth";
import { connectDatabase } from "./db";
import { loadEnv } from "./env";
import { fail } from "./errors";
import type { Dependencies } from "./app-factory";
import { createModalPool } from "./modal-pool";
import { createSpotifyResolver } from "./import/resolve";
import { createYtDlp } from "./import/ytdlp";
import { MAX_SONG_SECONDS, MAX_UPLOAD_BYTES } from "@timbrel/core";
import { createEvents } from "./events";
import { initMonitoring, reportError } from "./monitoring";
export function createProductionDeps() {
  const env = loadEnv(),
    { db, client } = connectDatabase(env.databaseUrl);
  initMonitoring({
    dsn: env.sentryDsn,
    release: env.release,
    production: env.production,
  });
  // Optional integrations may be omitted for local auth/boot smoke tests. Calls fail explicitly.
  const r2 =
    env.r2AccountId && env.r2AccessKey && env.r2SecretKey && env.r2Bucket
      ? new S3Client({
          endpoint: `https://${env.r2AccountId}.r2.cloudflarestorage.com`,
          accessKeyId: env.r2AccessKey,
          secretAccessKey: env.r2SecretKey,
          bucket: env.r2Bucket,
          region: "auto",
        })
      : null;
  const storage = () => r2 ?? fail(503, "storage_not_configured");
  const dodo = env.dodoKey
    ? new DodoPayments({
        bearerToken: env.dodoKey,
        environment: env.dodoEnvironment,
        maxRetries: 1,
        timeout: 15_000,
      })
    : null;
  const modalPool = createModalPool(env.modalBackends);
  const events = createEvents({
    slackWebhookUrl: env.slackWebhookUrl,
    posthogKey: env.posthogKey,
    posthogHost: env.posthogHost,
    environment: env.dodoEnvironment,
  });
  const deps: Dependencies = {
    db,
    publicUrl: env.publicUrl,
    monthlyAllowance: env.monthlyAllowance,
    proProductIds: [env.products.monthly, env.products.yearly].filter(Boolean),
    callbackSecret: env.callbackSecret,
    dodoWebhookSecret: env.dodoWebhookSecret,
    events,
    reportError,
    auth: createAuth(db, env, events),
    storage: {
      presignPut: (key, mime) => ({
        url: storage().presign(key, {
          method: "PUT",
          expiresIn: 900,
          type: mime,
        }),
        headers: { "Content-Type": mime },
      }),
      presignGet: (key) =>
        storage().presign(key, { method: "GET", expiresIn: 3600 }),
      stat: (key) => storage().stat(key),
      read: (key) => storage().file(key).text(),
      put: async (key, body, mime) => {
        await storage().write(key, body, { type: mime });
      },
      deletePrefix: async (prefix) => {
        let continuationToken: string | undefined;
        do {
          const page = await storage().list({
            prefix,
            continuationToken,
            maxKeys: 1000,
          });
          // Await every deletion before advancing the listing cursor.
          for (const item of page.contents ?? [])
            await storage().delete(item.key);
          continuationToken = page.isTruncated
            ? page.nextContinuationToken
            : undefined;
          if (page.isTruncated && !continuationToken)
            throw new Error("R2 listing missing continuation token");
        } while (continuationToken);
      },
    },
    linkImport: {
      enabled: env.linkImport.enabled,
      resolve: createSpotifyResolver({ odesliKey: env.linkImport.odesliKey }),
      downloader: createYtDlp({
        binary: env.linkImport.ytdlpPath,
        cookiesFile: env.linkImport.cookiesFile,
        proxy: env.linkImport.proxy,
        potUrl: env.linkImport.potUrl,
        maxSeconds: MAX_SONG_SECONDS,
        maxBytes: MAX_UPLOAD_BYTES,
      }),
      hourlyLimit: env.linkImport.hourlyLimit,
    },
    modal: {
      start: (input) => {
        if (!env.modalBackends.length) fail(503, "modal_not_configured");
        return modalPool.start(input);
      },
      poll: (id) => modalPool.poll(id),
      cancel: (id) => modalPool.cancel(id),
      requeue: (input, previous) => modalPool.requeue(input, previous),
    },
    payments: {
      checkout: async ({ period, user, customerId, metadata }) => {
        const product = env.products[period];
        if (!dodo || !product) fail(503, "payments_not_configured");
        const result = await dodo.checkoutSessions.create({
          product_cart: [{ product_id: product, quantity: 1 }],
          // Magic-link users have no name yet. Dodo locks a provided name, so an
          // empty one would make the checkout reject whatever the buyer types.
          customer: customerId
            ? { customer_id: customerId }
            : user.name?.trim()
              ? { email: user.email, name: user.name }
              : { email: user.email },
          // Dodo appends ?subscription_id=…&status=… (documented example:
          // status=active) to this URL after the payment completes or fails.
          return_url: `${env.publicUrl}/billing/return`,
          // The checkout's back/cancel button; without it Dodo hides the button.
          cancel_url: `${env.publicUrl}/billing/return?status=cancelled`,
          metadata,
        });
        if (!result.checkout_url) fail(502, "checkout_unavailable");
        return result.checkout_url;
      },
      portal: async ({ customerId }) => {
        if (!dodo) fail(503, "payments_not_configured");
        const session = await dodo.customers.customerPortal.create(customerId, {
          return_url: `${env.publicUrl}/`,
        });
        if (!session.link) fail(502, "portal_unavailable");
        return session.link;
      },
    },
  };
  return { deps, env, client };
}
