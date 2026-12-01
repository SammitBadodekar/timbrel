import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
const pgBin = process.env.PG_BIN ?? "/opt/homebrew/bin";
function pg(command: string, args: string[]) {
  const result = Bun.spawnSync([join(pgBin, command), ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });
  if (result.exitCode !== 0)
    throw new Error(
      `${command} failed: ${result.stdout.toString()} ${result.stderr.toString()}`,
    );
}
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("No free TCP port");
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}
export async function startPostgres() {
  const directory = mkdtempSync(join(tmpdir(), "timbrel-api-pg-")),
    port = await freePort(),
    data = join(directory, "data");
  try {
    pg("initdb", [
      "-D",
      data,
      "-U",
      "timbrel_test",
      "--auth=trust",
      "--no-locale",
      "-E",
      "UTF8",
    ]);
    pg("pg_ctl", [
      "-D",
      data,
      "-l",
      join(directory, "postgres.log"),
      "-o",
      `-h 127.0.0.1 -p ${port} -k ${directory}`,
      "-w",
      "start",
    ]);
  } catch (error) {
    rmSync(directory, { recursive: true, force: true });
    throw error;
  }
  let stopped = false;
  return {
    url: `postgres://timbrel_test@127.0.0.1:${port}/postgres`,
    stop() {
      if (stopped) return;
      stopped = true;
      try {
        pg("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"]);
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    },
  };
}
