import { stat } from "node:fs/promises";
import { app, importer, runtime } from "./app";
import { migrateDatabase } from "./db";
import { startSweeper, StudioService, submissionsIdle } from "./service";
import { flushMonitoring, reportError } from "./monitoring";
await migrateDatabase(runtime.env.databaseUrl);
// Imports run in-process: whatever was importing before this boot is lost.
const orphaned = await importer?.failOrphaned();
if (orphaned)
  console.warn(`[import] marked ${orphaned} interrupted import(s) failed`);
if (runtime.env.linkImport.enabled) {
  const { cookiesFile, proxy, potUrl } = runtime.env.linkImport;
  const jar = cookiesFile ? await stat(cookiesFile).catch(() => null) : null;
  const cookies = !cookiesFile
    ? "none"
    : !jar
      ? "MISSING (imports will fail)"
      : jar.isFile() && jar.size > 0
        ? "yes"
        : "empty (not used)";
  console.log(
    `[import] link import on · cookies: ${cookies} · proxy: ${proxy ? "yes" : "no"} · PO-token provider: ${potUrl ? "yes" : "no"}`,
  );
}
app.listen(runtime.env.port);
const stopSweeper = startSweeper(new StudioService(runtime.deps));
console.log(`Timbrel API listening on http://localhost:${runtime.env.port}`);
let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  stopSweeper();
  await app.stop();
  // Let jobs being handed to Modal save their call id; Docker allows 10 s.
  await Promise.race([submissionsIdle(), Bun.sleep(7_000)]);
  await runtime.client.end();
  await flushMonitoring();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
// Background work (sweeper, imports, Modal polling) runs outside a request.
process.on("unhandledRejection", (reason) => {
  console.error("[api] unhandled rejection", reason);
  reportError(reason, { source: "unhandledRejection" });
});
