export interface ExtractedZipFile {
  name: string;
  bytes: Uint8Array;
}

const SUPPORTED_EXTENSIONS = ['.fit', '.uddf', '.xml', '.sml', '.ssrf', '.dl7', '.zxu'];
const MAX_ENTRIES = 200;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB guard against zip bombs

const utf8Decoder = new TextDecoder('utf-8');

export function isSupportedDiveExtension(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const writePromise = writer.write(compressed as unknown as BufferSource).then(() => writer.close());
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
      if (total > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new Error('ZIP entry exceeds maximum allowed uncompressed size');
      }
    }
  }
  await writePromise;

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function findEocdOffset(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minOffset = Math.max(0, bytes.byteLength - 65557);
  for (let i = bytes.byteLength - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      return i;
    }
  }
  return -1;
}

/**
 * Extracts all supported dive files (.fit, .uddf, .xml, .sml, .ssrf, .dl7, .zxu)
 * from a standard ZIP archive using the native Web Streams DecompressionStream API.
 */
export async function extractDiveFilesFromZip(zipBytes: Uint8Array): Promise<ExtractedZipFile[]> {
  if (zipBytes.byteLength < 22) {
    throw new Error('Invalid or truncated ZIP archive');
  }
  const eocdOffset = findEocdOffset(zipBytes);
  if (eocdOffset < 0) {
    throw new Error('Invalid ZIP archive: End of Central Directory not found');
  }

  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  const results: ExtractedZipFile[] = [];
  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > zipBytes.byteLength) break;
    if (view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error('Corrupted ZIP Central Directory');
    }

    const compressionMethod = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const fileNameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const rawName = utf8Decoder.decode(
      zipBytes.subarray(cursor + 46, cursor + 46 + fileNameLen),
    );
    cursor += 46 + fileNameLen + extraLen + commentLen;

    const baseName = rawName.split('/').pop() ?? rawName;
    // Skip directories, macOS resource forks, and unsupported file types
    if (
      rawName.endsWith('/') ||
      rawName.startsWith('__MACOSX/') ||
      baseName.startsWith('._') ||
      !isSupportedDiveExtension(baseName)
    ) {
      continue;
    }

    if (results.length >= MAX_ENTRIES) {
      throw new Error(`ZIP archive contains more than ${MAX_ENTRIES} dive files`);
    }
    if (totalUncompressed + uncompressedSize > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error('ZIP archive exceeds maximum allowed uncompressed size');
    }

    if (localHeaderOffset + 30 > zipBytes.byteLength) {
      throw new Error('Corrupted ZIP local file header');
    }
    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error('Invalid ZIP local file signature');
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBytes.byteLength) {
      throw new Error('Truncated ZIP entry data');
    }

    const compressedSlice = zipBytes.subarray(dataStart, dataEnd);
    let extracted: Uint8Array;
    if (compressionMethod === 0) {
      extracted = new Uint8Array(compressedSlice);
    } else if (compressionMethod === 8) {
      extracted = await inflateRaw(compressedSlice);
    } else {
      throw new Error(`Unsupported ZIP compression method (${compressionMethod}) for ${baseName}`);
    }

    totalUncompressed += extracted.byteLength;
    results.push({ name: baseName, bytes: extracted });
  }

  return results;
}
