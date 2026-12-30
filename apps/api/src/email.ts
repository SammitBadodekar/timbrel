import { AwsClient } from "aws4fetch";
import type { Env } from "./env";

/** Sends one plain-text email through Amazon SES, or Resend when SES is not set. */
export async function sendEmail(
  env: Pick<Env, "ses" | "resendKey" | "mailFrom">,
  to: string,
  subject: string,
  text: string,
) {
  const signal = AbortSignal.timeout(15_000);
  if (env.ses) {
    const { region, ...credentials } = env.ses;
    // No automatic retries: a timed-out send may still have been delivered.
    const aws = new AwsClient({
      ...credentials,
      region,
      service: "ses",
      retries: 0,
    });
    const response = await aws.fetch(
      `https://email.${region}.amazonaws.com/v2/email/outbound-emails`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          FromEmailAddress: env.mailFrom,
          Destination: { ToAddresses: [to] },
          Content: {
            Simple: {
              Subject: { Data: subject, Charset: "UTF-8" },
              Body: { Text: { Data: text, Charset: "UTF-8" } },
            },
          },
        }),
        signal,
      },
    );
    if (!response.ok) throw new Error(`SES failed (${response.status})`);
    return;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.resendKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from: env.mailFrom, to: [to], subject, text }),
    signal,
  });
  if (!response.ok) throw new Error(`Resend failed (${response.status})`);
}
