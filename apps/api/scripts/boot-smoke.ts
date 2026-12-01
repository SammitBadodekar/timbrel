import { startPostgres } from "./temp-postgres";
// This smoke test deliberately overrides every integration so .env secrets are unused.
const pg = await startPostgres();
const server = Bun.serve({ port: 0, fetch: () => new Response() });
const port = server.port!;
server.stop(true);
const child = Bun.spawn(["bun", "src/index.ts"], {
  cwd: new URL("..", import.meta.url).pathname,
  env: {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NODE_ENV: "development",
    PORT: String(port),
    DATABASE_URL: pg.url,
    BETTER_AUTH_SECRET: "local-smoke-secret-at-least-32-characters",
    PUBLIC_URL: `http://localhost:${port}`,
    BETTER_AUTH_URL: `http://localhost:${port}`,
    CALLBACK_SECRET: "local-callback-secret",
    GOOGLE_CLIENT_ID: "",
    GOOGLE_CLIENT_SECRET: "",
    RESEND_API_KEY: "",
    DODO_API_KEY: "",
    DODO_WEBHOOK_SECRET: "",
    DODO_PRODUCT_STARTER: "",
    DODO_PRODUCT_MUSICIAN: "",
    DODO_PRODUCT_BAND: "",
    R2_ACCOUNT_ID: "",
    R2_ACCESS_KEY_ID: "",
    R2_SECRET_ACCESS_KEY: "",
    R2_BUCKET: "",
    MODAL_WEB_URL: "",
    MODAL_KEY: "",
    MODAL_SECRET: "",
  },
  stdout: "pipe",
  stderr: "pipe",
});
try {
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const response = await fetch(`http://localhost:${port}/api/me`);
      if (response.status === 401) {
        ready = true;
        break;
      }
    } catch {
      /* booting */
    }
    if (child.exitCode !== null) throw new Error("API exited during boot");
    await Bun.sleep(100);
  }
  if (!ready) throw new Error("API did not become ready");
  const curl = Bun.spawnSync([
    "curl",
    "--silent",
    "--show-error",
    "--include",
    `http://localhost:${port}/api/me`,
  ]);
  if (curl.exitCode) throw new Error("curl failed");
  const output = curl.stdout.toString();
  if (!output.includes("401") || !output.includes('"error":"unauthorized"'))
    throw new Error("Unexpected /api/me response");
  console.log(
    "Boot smoke: bun src/index.ts migrated a throwaway database and started successfully.",
  );
  console.log(output.trim());
} finally {
  child.kill("SIGTERM");
  await child.exited;
  pg.stop();
}
