// Run with the repository's Electron binary, after the smoke test. Never logs tokens.
// Reads endpoint + Modal-Key + Modal-Secret from a private JSON file, encrypts the
// token through the OS keychain, and removes that temporary plaintext file.
const { app, safeStorage } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");

app.setName("Timbrel");
app.whenReady().then(async () => {
  try {
    const source = process.argv[2];
    if (!source) throw new Error("Pass the private connection JSON path.");
    const connection = JSON.parse(await fs.readFile(source, "utf8"));
    const endpoint = new URL(connection.endpoint);
    if (
      endpoint.protocol !== "https:" ||
      !endpoint.hostname.endsWith(".modal.run") ||
      endpoint.username ||
      endpoint.password ||
      endpoint.pathname !== "/" ||
      endpoint.search ||
      endpoint.hash
    )
      throw new Error("Expected the Timbrel HTTPS Modal endpoint.");
    const key = connection["Modal-Key"];
    const secret = connection["Modal-Secret"];
    if (!key?.startsWith("wk-") || !secret?.startsWith("ws-"))
      throw new Error("Expected a Modal proxy token.");
    if (
      !safeStorage.isEncryptionAvailable() ||
      (process.platform === "linux" &&
        safeStorage.getSelectedStorageBackend() === "basic_text")
    )
      throw new Error("Unlock the OS keychain before connecting.");
    const credentials = safeStorage
      .encryptString(JSON.stringify({ key, secret }))
      .toString("base64");
    const folder = app.getPath("userData");
    await fs.mkdir(folder, { recursive: true });
    const destination = path.join(folder, "separation-settings.json");
    const settings = {
      provider: "modal",
      endpoint: endpoint.origin,
      stems: [
        "vocals",
        "drums",
        "bass",
        "acoustic-guitar",
        "electric-guitar",
        "piano",
      ],
      credentials,
    };
    await fs.writeFile(destination + ".tmp", JSON.stringify(settings), {
      mode: 0o600,
    });
    await fs.rename(destination + ".tmp", destination);
    await fs.unlink(source);
    console.log(
      "Timbrel connected to Modal. Token encrypted with the OS keychain; temporary token file removed.",
    );
    app.exit(0);
  } catch (error) {
    console.error(error.message);
    app.exit(1);
  }
});
