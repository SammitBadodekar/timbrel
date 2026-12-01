/** PCM WAV encoding stays in the browser; 24-bit is the default lossless export. */
export function encodeWav(buffer: AudioBuffer, bitDepth: 16 | 24 = 24): Blob {
  const channels = buffer.numberOfChannels,
    bytes = bitDepth / 8;
  const dataLength = buffer.length * channels * bytes;
  const array = new ArrayBuffer(44 + dataLength),
    view = new DataView(array);
  const str = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  view.setUint32(4, 36 + dataLength, true);
  str(8, "WAVE");
  str(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * bytes, true);
  view.setUint16(32, channels * bytes, true);
  view.setUint16(34, bitDepth, true);
  str(36, "data");
  view.setUint32(40, dataLength, true);
  const pcm = Array.from({ length: channels }, (_, ch) =>
    buffer.getChannelData(ch),
  );
  let offset = 44;
  for (let i = 0; i < buffer.length; i++)
    for (let ch = 0; ch < channels; ch++) {
      const sample = Math.max(-1, Math.min(1, pcm[ch]![i]!));
      const n = Math.round(
        sample * (sample < 0 ? 2 ** (bitDepth - 1) : 2 ** (bitDepth - 1) - 1),
      );
      if (bytes === 2) view.setInt16(offset, n, true);
      else {
        view.setUint8(offset, n & 255);
        view.setUint8(offset + 1, (n >> 8) & 255);
        view.setUint8(offset + 2, (n >> 16) & 255);
      }
      offset += bytes;
    }
  return new Blob([array], { type: "audio/wav" });
}
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
