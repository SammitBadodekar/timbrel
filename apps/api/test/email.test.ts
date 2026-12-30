import { afterEach, expect, test } from "bun:test";
import { sendEmail } from "../src/email";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
/** Records the request sendEmail makes and answers with `status`. */
function stub(status = 200) {
  const sent: Request[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push(new Request(input, init));
    return new Response("{}", { status });
  }) as typeof fetch;
  return sent;
}
const mailFrom = "Timbrel <login@timbrel.de>";
const ses = {
  accessKeyId: "AKIATEST",
  secretAccessKey: "s",
  region: "ap-south-1",
};

test("SES sends a signed request with the sender, recipient and text", async () => {
  const sent = stub();
  await sendEmail({ ses, resendKey: "", mailFrom }, "a@b.test", "Hi", "Body");
  expect(sent).toHaveLength(1);
  expect(sent[0]!.url).toBe(
    "https://email.ap-south-1.amazonaws.com/v2/email/outbound-emails",
  );
  expect(sent[0]!.headers.get("authorization")).toMatch(
    /^AWS4-HMAC-SHA256 Credential=AKIATEST\/\d{8}\/ap-south-1\/ses\/aws4_request/,
  );
  expect(await sent[0]!.json()).toMatchObject({
    FromEmailAddress: mailFrom,
    Destination: { ToAddresses: ["a@b.test"] },
    Content: {
      Simple: { Subject: { Data: "Hi" }, Body: { Text: { Data: "Body" } } },
    },
  });
});

test("an SES failure is reported once, without a second send", async () => {
  const sent = stub(500);
  await expect(
    sendEmail({ ses, resendKey: "", mailFrom }, "a@b.test", "Hi", "Body"),
  ).rejects.toThrow("SES failed (500)");
  expect(sent).toHaveLength(1);
});

test("without SES, Resend sends it", async () => {
  const sent = stub();
  await sendEmail(
    { ses: null, resendKey: "re_x", mailFrom },
    "a@b.test",
    "Hi",
    "Body",
  );
  expect(sent[0]!.url).toBe("https://api.resend.com/emails");
});
