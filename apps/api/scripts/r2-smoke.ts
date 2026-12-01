import { createProductionDeps } from "../src/production";
// Never print credentials, signed URLs, or raw provider errors (which may contain URLs).
const runtime = createProductionDeps(),
  storage = runtime.deps.storage;
const prefix = `smoke/${crypto.randomUUID()}/`,
  key = `${prefix}roundtrip`;
const content = "Timbrel R2 roundtrip\n";
let success = false;
try {
  const upload = storage.presignPut(key, "audio/wav");
  const put = await fetch(upload.url, {
    method: "PUT",
    headers: upload.headers,
    body: content,
    signal: AbortSignal.timeout(15000),
  });
  if (!put.ok) throw new Error("PUT failed");
  const metadata = await storage.stat(key);
  if (
    metadata.size !== Buffer.byteLength(content) ||
    !metadata.type.startsWith("audio/")
  )
    throw new Error("HEAD mismatch");
  const get = await fetch(storage.presignGet(key), {
    signal: AbortSignal.timeout(15000),
  });
  if (!get.ok || (await get.text()) !== content)
    throw new Error("GET mismatch");
  success = true;
} catch {
  console.error("R2 smoke failed; no credentials or signed URLs logged.");
  process.exitCode = 1;
} finally {
  try {
    await storage.deletePrefix(prefix);
  } catch {
    success = false;
    process.exitCode = 1;
    console.error("R2 smoke cleanup failed.");
  }
  await runtime.client.end();
}
if (success)
  console.log(
    "R2 smoke: presigned PUT, HEAD, presigned GET and prefix deletion passed.",
  );
