import {
  closeSync,
  openAssetsSync,
  readSync,
  statAssetsSync,
  O_RDONLY,
} from '@zos/fs';

const CHUNK_SIZE = 50;
const DATA_PATH = 'raw/pokedex/';

// Generated JSON is ASCII-only (non-ASCII characters are escaped by the build
// script), so byte-to-character conversion is safe and does not need a large
// TextDecoder dependency on the watch.
function readAssetText(path) {
  const stat = statAssetsSync({ path });
  if (!stat || !stat.size) return null;
  const fd = openAssetsSync({ path, flag: O_RDONLY });
  const buffer = new ArrayBuffer(stat.size);
  try {
    const count = readSync({ fd, buffer, options: { offset: 0, length: stat.size } });
    if (count !== stat.size) return null;
    const bytes = new Uint8Array(buffer);
    let text = '';
    for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i]);
    return text;
  } finally {
    closeSync({ fd });
  }
}

export function readSpeciesChunk(nationalDexNumber) {
  const number = Number(nationalDexNumber);
  if (!Number.isInteger(number) || number < 1 || number > 1025) return null;
  const chunkNumber = Math.floor((number - 1) / CHUNK_SIZE) + 1;
  const path = `${DATA_PATH}chunk-${String(chunkNumber).padStart(3, '0')}.json`;
  try {
    const raw = readAssetText(path);
    if (!raw) return null;
    const entries = JSON.parse(raw);
    return entries.find((entry) => entry.id === number) || null;
  } catch (error) {
    console.log(`Pokedex read failed: ${String(error)}`);
    return null;
  }
}
