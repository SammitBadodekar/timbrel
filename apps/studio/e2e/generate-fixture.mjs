import { mkdir, writeFile } from "node:fs/promises";
const rate = 22050,
  seconds = 24,
  frames = rate * seconds,
  bytes = Buffer.alloc(44 + frames * 2);
bytes.write("RIFF", 0);
bytes.writeUInt32LE(36 + frames * 2, 4);
bytes.write("WAVEfmt ", 8);
bytes.writeUInt32LE(16, 16);
bytes.writeUInt16LE(1, 20);
bytes.writeUInt16LE(1, 22);
bytes.writeUInt32LE(rate, 24);
bytes.writeUInt32LE(rate * 2, 28);
bytes.writeUInt16LE(2, 32);
bytes.writeUInt16LE(16, 34);
bytes.write("data", 36);
bytes.writeUInt32LE(frames * 2, 40);
for (let i = 0; i < frames; i++) {
  const t = i / rate;
  const envelope =
    Math.min(1, t * 10, (seconds - t) * 10) *
    (0.6 + Math.sin(t * Math.PI * 4) * 0.4);
  bytes.writeInt16LE(
    Math.round(Math.sin(t * Math.PI * 2 * 261.63) * 6000 * envelope),
    44 + i * 2,
  );
}
await mkdir(new URL("./fixtures", import.meta.url), { recursive: true });
await writeFile(
  new URL("./fixtures/Guitar practice.wav", import.meta.url),
  bytes,
);
console.log(
  `Generated Guitar practice.wav: ${seconds}s, ${bytes.length} bytes`,
);
