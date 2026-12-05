import { t } from "elysia";
import { STEM_KINDS, MAX_UPLOAD_BYTES, MAX_SONG_SECONDS } from "@timbrel/core";
export const stem = t.Union(STEM_KINDS.map((kind) => t.Literal(kind)));
const finite = (
  options: {
    minimum?: number;
    maximum?: number;
    exclusiveMinimum?: number;
  } = {},
) => t.Number(options);
const timedLabel = t.Object({
  startSec: finite({ minimum: 0 }),
  endSec: finite({ minimum: 0 }),
  label: t.String({ maxLength: 128 }),
});
const analysis = t.Object({
  version: t.Literal(1),
  bpm: t.Nullable(finite({ minimum: 0 })),
  key: t.Nullable(t.String({ maxLength: 128 })),
  beatTimes: t.Array(finite({ minimum: 0 }), { maxItems: 10000 }),
  downbeatTimes: t.Array(finite({ minimum: 0 }), { maxItems: 10000 }),
  chords: t.Array(timedLabel, { maxItems: 10000 }),
  sections: t.Array(timedLabel, { maxItems: 10000 }),
});
const result = t.Object({
  version: t.Literal(1),
  model: t.String({ maxLength: 256 }),
  durationSec: finite({ minimum: 0, maximum: MAX_SONG_SECONDS }),
  sampleRate: t.Integer({ minimum: 1 }),
  mixGain: finite({ minimum: 0 }),
  stems: t.Array(stem, { minItems: 1, maxItems: 13, uniqueItems: true }),
  processingSeconds: finite({ minimum: 0 }),
});
export const callbackSchema = t.Union([
  t.Object({
    type: t.Literal("progress"),
    stage: t.Union(
      [
        "queued",
        "downloading",
        "separating",
        "encoding",
        "analysing",
        "uploading",
      ].map((stage) => t.Literal(stage)),
    ),
    progress: finite({ minimum: 0, maximum: 1 }),
    message: t.String({ maxLength: 4096 }),
  }),
  t.Object({
    type: t.Literal("done"),
    result,
    analysis: t.Nullable(analysis),
    /** The full analysis follows in an `analysis` callback. */
    analysisPending: t.Optional(t.Boolean()),
  }),
  t.Object({ type: t.Literal("analysis"), analysis }),
  t.Object({
    type: t.Literal("error"),
    message: t.String({ maxLength: 4096 }),
  }),
]);
/** Legacy credit-pack payment (checkout opened before the switch). */
export const legacyPaymentSchema = t.Object({
  type: t.Literal("payment.succeeded"),
  data: t.Object({
    payment_id: t.String({ minLength: 1, maxLength: 256 }),
    total_amount: t.Integer({ minimum: 0 }),
    metadata: t.Object({
      userId: t.String({ minLength: 1, maxLength: 256 }),
      packId: t.String({ minLength: 1, maxLength: 128 }),
    }),
  }),
});
const isoDate = t.String({ minLength: 1, maxLength: 64 });
/** The fields of Dodo's `subscription.*` webhook payload that billing reads. */
export const subscriptionEventSchema = t.Object({
  type: t.String({ pattern: "^subscription\\." }),
  timestamp: isoDate,
  data: t.Object({
    subscription_id: t.String({ minLength: 1, maxLength: 256 }),
    status: t.String({ minLength: 1, maxLength: 64 }),
    product_id: t.String({ minLength: 1, maxLength: 256 }),
    customer: t.Object({
      customer_id: t.String({ minLength: 1, maxLength: 256 }),
      email: t.String({ maxLength: 512 }),
    }),
    metadata: t.Optional(t.Record(t.String(), t.Unknown())),
    created_at: isoDate,
    next_billing_date: isoDate,
    cancel_at_next_billing_date: t.Boolean(),
    payment_frequency_interval: t.Optional(t.String({ maxLength: 16 })),
    subscription_period_interval: t.Optional(t.String({ maxLength: 16 })),
  }),
});
export const checkoutInput = t.Object(
  {
    period: t.Union([t.Literal("yearly"), t.Literal("monthly")]),
    pendingSongId: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
    pendingStems: t.Optional(t.Array(stem, { minItems: 1, maxItems: 12 })),
  },
  { additionalProperties: false },
);
export const songInput = t.Object(
  {
    title: t.String({ minLength: 1, maxLength: 300 }),
    artist: t.Optional(t.String({ maxLength: 300 })),
    filename: t.String({ minLength: 1, maxLength: 1024 }),
    size: t.Integer({ minimum: 1, maximum: MAX_UPLOAD_BYTES }),
    mime: t.String({ pattern: "^audio/[^\\s]+$", maxLength: 128 }),
    durationSec: finite({ exclusiveMinimum: 0, maximum: MAX_SONG_SECONDS }),
    /** Embedded cover art the SPA extracted; the response adds artworkUploadUrl. */
    artwork: t.Optional(
      t.Object(
        {
          contentType: t.Union([
            t.Literal("image/jpeg"),
            t.Literal("image/png"),
            t.Literal("image/webp"),
          ]),
          bytes: t.Integer({ minimum: 1, maximum: 2 * 1024 * 1024 }),
        },
        { additionalProperties: false },
      ),
    ),
  },
  { additionalProperties: false },
);
export const songPatch = t.Object(
  {
    title: t.Optional(t.String({ minLength: 1, maxLength: 300 })),
    artist: t.Optional(t.String({ maxLength: 300 })),
  },
  { additionalProperties: false },
);
export const projectPatch = t.Object(
  {
    mixer: t.Optional(
      t.Partial(
        t.Record(
          stem,
          t.Object(
            {
              // Faders reach about +5.8 dB: posToGain(1) = (1 / 0.8) ** 3 ≈ 1.95.
              gain: finite({ minimum: 0, maximum: 2 }),
              muted: t.Boolean(),
              soloed: t.Boolean(),
              pan: finite({ minimum: -1, maximum: 1 }),
            },
            { additionalProperties: false },
          ),
          { additionalProperties: false },
        ),
      ),
    ),
    tempoKey: t.Optional(
      t.Object(
        {
          tempoRatio: finite({ minimum: 0.25, maximum: 4 }),
          semitones: t.Integer({ minimum: -24, maximum: 24 }),
        },
        { additionalProperties: false },
      ),
    ),
    loops: t.Optional(
      t.Array(
        t.Object(
          {
            id: t.String({ minLength: 1, maxLength: 256 }),
            startSec: finite({ minimum: 0, maximum: MAX_SONG_SECONDS }),
            endSec: finite({ minimum: 0, maximum: MAX_SONG_SECONDS }),
            enabled: t.Boolean(),
          },
          { additionalProperties: false },
        ),
        { maxItems: 100 },
      ),
    ),
    beatGridOffsetSec: t.Optional(
      finite({ minimum: -MAX_SONG_SECONDS, maximum: MAX_SONG_SECONDS }),
    ),
  },
  { additionalProperties: false },
);

export const lyricsResponse = t.Nullable(
  t.Object({
    lines: t.Array(t.Object({ timeSec: t.Number(), text: t.String() })),
    synced: t.Boolean(),
    source: t.String(),
  }),
);
