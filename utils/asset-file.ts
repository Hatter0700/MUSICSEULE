// Determine the extension on the server. Never accept a destination path or
// serve a client-provided Content-Type on the website's own origin.
export function identifyAsset(folder: string, mime: string, data: Buffer) {
  const tag = data.toString("latin1", 0, 12);
  if (folder === "covers") {
    if (mime === "image/jpeg" && tag.startsWith("\xff\xd8\xff")) return "jpg";
    if (mime === "image/png" && tag.startsWith("\x89PNG\r\n\x1a\n")) return "png";
    if (mime === "image/webp" && tag.startsWith("RIFF") && tag.endsWith("WEBP")) return "webp";
  }
  if (folder === "audio") {
    if (["audio/mpeg","audio/mp3"].includes(mime) &&
        (tag.startsWith("ID3") || (data[0] === 255 && (data[1] & 224) === 224))) return "mp3";
    if (["audio/wav","audio/x-wav"].includes(mime) && tag.startsWith("RIFF") && tag.endsWith("WAVE")) return "wav";
    if (["audio/flac","audio/x-flac"].includes(mime) && tag.startsWith("fLaC")) return "flac";
    if (mime === "audio/ogg" && tag.startsWith("OggS")) return "ogg";
  }
  return null;
}
