import { afterEach, describe, expect, test } from "bun:test";
import { createEvents } from "../src/events";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
function captureFetch(fail = false) {
  const calls: { url: string; body: any }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init.body)) });
    if (fail) throw new Error("network down");
    return new Response("ok");
  }) as typeof fetch;
  return calls;
}
const settle = () => new Promise((r) => setTimeout(r, 10));
const checkout = {
  userId: "u1",
  email: "fan@example.test",
  period: "yearly" as const,
  pendingSong: true,
  returning: false,
};

describe("business events", () => {
  test("a checkout pings Slack and records checkout_created in PostHog", async () => {
    const calls = captureFetch();
    createEvents({
      slackWebhookUrl: "https://hooks.slack.test/x",
      posthogKey: "phc_test",
      environment: "live_mode",
    }).checkoutCreated(checkout);
    await settle();
    const slack = calls.find((c) =>
      c.url.startsWith("https://hooks.slack.test"),
    )!;
    expect(slack.body.text).toBe(":shopping_trolley: Timbrel checkout started");
    const fields = JSON.stringify(slack.body.blocks);
    expect(fields).toContain("fan@example.test");
    expect(fields).toContain("$24.99 / year");
    const ph = calls.find((c) => c.url === "https://us.i.posthog.com/i/v0/e/")!;
    expect(ph.body).toMatchObject({
      api_key: "phc_test",
      event: "checkout_created",
      distinct_id: "u1",
      properties: { period: "yearly", price_usd: 24.99, pending_song: true },
    });
  });
  test("a signup pings Slack, never labelled as a test payment", async () => {
    const calls = captureFetch();
    createEvents({
      slackWebhookUrl: "https://hooks.slack.test/x",
      environment: "test_mode",
    }).userSignedUp({ userId: "u1", email: "fan@example.test", method: "Google", source: "producthunt" });
    await settle();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.body.text).toBe(":wave: New Timbrel signup");
    const fields = JSON.stringify(calls[0]!.body.blocks);
    expect(fields).toContain("fan@example.test");
    expect(fields).toContain("Google");
    expect(fields).toContain("producthunt");
  });
  test("a signup records its source on the PostHog person", async () => {
    const calls = captureFetch();
    createEvents({ posthogKey: "phc_test" }).userSignedUp({
      userId: "u1",
      email: "fan@example.test",
      method: "Google",
      source: "producthunt",
    });
    await settle();
    expect(calls[0]!.body).toMatchObject({
      event: "signed_up",
      distinct_id: "u1",
      properties: {
        ref: "producthunt",
        $set_once: { signup_source: "producthunt" },
      },
    });
    expect(JSON.stringify(calls[0]!.body)).not.toContain("fan@example.test");
  });
  test("test-mode checkouts are labelled; unset sinks send nothing", async () => {
    const calls = captureFetch();
    createEvents({
      slackWebhookUrl: "https://hooks.slack.test/x",
      environment: "test_mode",
    }).checkoutCreated(checkout);
    createEvents({}).checkoutCreated(checkout);
    await settle();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.body.text).toEndWith("[TEST]");
  });
  test("only notable subscription events reach Slack", async () => {
    const calls = captureFetch();
    const events = createEvents({
      slackWebhookUrl: "https://hooks.slack.test/x",
      environment: "live_mode",
    });
    const base = {
      status: "active",
      userId: "u1",
      email: "fan@example.test",
      period: "monthly" as const,
      subscriptionId: "sub_1",
    };
    events.subscriptionChanged({ ...base, type: "subscription.active" });
    events.subscriptionChanged({ ...base, type: "subscription.updated" });
    await settle();
    expect(calls.map((c) => c.body.text)).toEqual([
      ":tada: New Timbrel Pro subscriber",
    ]);
  });
  test("a Slack outage never throws into the request", async () => {
    captureFetch(true);
    const warn = console.warn;
    console.warn = () => {};
    try {
      expect(() =>
        createEvents({
          slackWebhookUrl: "https://hooks.slack.test/x",
        }).checkoutCreated(checkout),
      ).not.toThrow();
      await settle();
    } finally {
      console.warn = warn;
    }
  });
});
