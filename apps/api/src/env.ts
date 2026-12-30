import { parseModalBackends } from "./modal-pool";
function positiveInt(
  value: string | undefined,
  fallback: number,
  key = "LINK_IMPORT_HOURLY_LIMIT",
) {
  if (!value?.trim()) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new Error(`Invalid ${key}`);
  return n;
}
export function loadEnv(
  source: Record<string, string | undefined> = process.env,
) {
  const required = (key: string) => {
    const value = source[key]?.trim();
    if (!value) throw new Error(`Missing environment variable: ${key}`);
    return value;
  };
  const url = (value: string, key: string) => {
    const parsed = new URL(value);
    if (!["http:", "https:"].includes(parsed.protocol))
      throw new Error(`Invalid ${key}`);
    return value.replace(/\/$/, "");
  };
  const publicUrl = url(required("PUBLIC_URL"), "PUBLIC_URL");
  const secret = required("BETTER_AUTH_SECRET");
  if (secret.length < 32)
    throw new Error("BETTER_AUTH_SECRET must contain at least 32 characters");
  const port = Number(source.PORT ?? 4100);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid PORT");
  const environment = source.DODO_ENVIRONMENT ?? "test_mode";
  if (environment !== "test_mode" && environment !== "live_mode")
    throw new Error("Invalid DODO_ENVIRONMENT");
  const databaseUrl = required("DATABASE_URL");
  if (!["postgres:", "postgresql:"].includes(new URL(databaseUrl).protocol))
    throw new Error("Invalid DATABASE_URL");
  const googleId = source.GOOGLE_CLIENT_ID?.trim(),
    googleSecret = source.GOOGLE_CLIENT_SECRET?.trim();
  if (!!googleId !== !!googleSecret)
    throw new Error("Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET");
  const production = source.NODE_ENV === "production";
  const integration = (key: string) =>
    production ? required(key) : source[key]?.trim() || "";
  const sesKeyId = source.SES_ACCESS_KEY_ID?.trim(),
    sesSecret = source.SES_SECRET_ACCESS_KEY?.trim();
  if (!!sesKeyId !== !!sesSecret)
    throw new Error("Set both SES_ACCESS_KEY_ID and SES_SECRET_ACCESS_KEY");
  const ses =
    sesKeyId && sesSecret
      ? {
          accessKeyId: sesKeyId,
          secretAccessKey: sesSecret,
          region: source.SES_REGION?.trim() || "ap-south-1",
        }
      : null;
  return {
    port,
    production,
    databaseUrl,
    publicUrl,
    betterAuthUrl: url(source.BETTER_AUTH_URL || publicUrl, "BETTER_AUTH_URL"),
    betterAuthSecret: secret,
    googleId,
    googleSecret,
    /** Amazon SES sends the sign-in emails when set; otherwise Resend does. */
    ses,
    resendKey: ses ? "" : integration("RESEND_API_KEY"),
    mailFrom: source.MAIL_FROM || "Timbrel <login@timbrel.de>",
    dodoKey: integration("DODO_API_KEY"),
    dodoWebhookSecret: integration("DODO_WEBHOOK_SECRET"),
    dodoEnvironment: environment as "test_mode" | "live_mode",
    /** Dodo subscription products for Timbrel Pro, one per billing period. */
    products: {
      monthly: integration("DODO_PRODUCT_MONTHLY"),
      yearly: integration("DODO_PRODUCT_YEARLY"),
    },
    /** Pro songs per allowance month (never shown in the UI). */
    monthlyAllowance: positiveInt(
      source.MONTHLY_SONG_ALLOWANCE,
      150,
      "MONTHLY_SONG_ALLOWANCE",
    ),
    r2AccountId: integration("R2_ACCOUNT_ID"),
    r2AccessKey: integration("R2_ACCESS_KEY_ID"),
    r2SecretKey: integration("R2_SECRET_ACCESS_KEY"),
    r2Bucket: integration("R2_BUCKET"),
    // One Modal workspace (MODAL_WEB_URL/KEY/SECRET), or several in
    // MODAL_BACKENDS as JSON: [{"name","url","key","secret"}, ...].
    modalBackends: parseModalBackends(source.MODAL_BACKENDS, {
      url: source.MODAL_WEB_URL
        ? url(source.MODAL_WEB_URL, "MODAL_WEB_URL")
        : production && !source.MODAL_BACKENDS?.trim()
          ? url(required("MODAL_WEB_URL"), "MODAL_WEB_URL")
          : "",
      key: source.MODAL_BACKENDS?.trim() ? "" : integration("MODAL_KEY"),
      secret: source.MODAL_BACKENDS?.trim() ? "" : integration("MODAL_SECRET"),
    }),
    callbackSecret: required("CALLBACK_SECRET"),
    // Monitoring and notifications: optional everywhere (unset → off).
    sentryDsn: source.SENTRY_DSN_API?.trim() || undefined,
    release: source.RELEASE?.trim() || undefined,
    slackWebhookUrl: source.SLACK_WEBHOOK_URL?.trim() || undefined,
    posthogKey: source.POSTHOG_KEY?.trim() || undefined,
    posthogHost: source.POSTHOG_HOST?.trim() || undefined,
    linkImport: {
      // Feature flag: off unless LINK_IMPORT=1.
      enabled: source.LINK_IMPORT?.trim() === "1",
      ytdlpPath: source.YTDLP_PATH?.trim() || "yt-dlp",
      cookiesFile: source.YTDLP_COOKIES_FILE?.trim() || undefined,
      proxy: source.YTDLP_PROXY?.trim() || undefined,
      potUrl: source.YTDLP_POT_URL?.trim()
        ? url(source.YTDLP_POT_URL.trim(), "YTDLP_POT_URL")
        : undefined,
      odesliKey: source.ODESLI_API_KEY?.trim() || undefined,
      hourlyLimit: positiveInt(source.LINK_IMPORT_HOURLY_LIMIT, 10),
    },
  };
}
export type Env = ReturnType<typeof loadEnv>;
