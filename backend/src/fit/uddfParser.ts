import { type TelemetrySample, calculateAscentRates } from '../services/metrics';
import { type GasType, type ParsedFitDive } from './parser';

const utf8Decoder = new TextDecoder('utf-8');

async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const hashBuf = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
  return [...new Uint8Array(hashBuf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function getTagText(xml: string, tag: string): string | null {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = xml.match(re);
  return m ? m[1].trim() : null;
}

function getAllTagBlocks(xml: string, tag: string): string[] {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'gi');
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    out.push(m[0]);
  }
  return out;
}

function toNum(v: string | null | undefined): number | null {
  if (!v) return null;
  const n = Number(v.trim());
  return Number.isFinite(n) ? n : null;
}

function normalizeTempC(raw: number | null): number | null {
  if (raw == null) return null;
  // UDDF & SML often store temperature in Kelvin (e.g. 293.15 K = 20 °C)
  const c = raw > 150 ? raw - 273.15 : raw;
  return Math.round(c * 10) / 10;
}

function normalizePressureBar(raw: number | null): number | null {
  if (raw == null || raw <= 0) return null;
  // UDDF & SML store pressure in Pascals (e.g. 20000000 Pa = 200 bar)
  const bar = raw > 1000 ? raw / 100000 : raw;
  return Math.round(bar * 10) / 10;
}

function normalizeIsoDate(raw: string | null): string {
  if (!raw) return new Date().toISOString();
  const d = new Date(raw.trim());
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function classifyGas(o2Pct: number, hePct: number): GasType {
  if (hePct > 0) return 'trimix';
  if (o2Pct > 22) return 'nitrox';
  return 'air';
}

function parseUddfGasMixes(xml: string): Map<string, { o2Pct: number; hePct: number }> {
  const mixes = new Map<string, { o2Pct: number; hePct: number }>();
  const mixBlocks = getAllTagBlocks(xml, 'mix');
  for (const block of mixBlocks) {
    const idMatch = block.match(/id\s*=\s*["']([^"']+)["']/i);
    if (!idMatch) continue;
    const rawO2 = toNum(getTagText(block, 'o2'));
    const rawHe = toNum(getTagText(block, 'he'));
    // UDDF uses fractions (0.21, 0.32) or percentages (21, 32)
    const o2Pct =
      rawO2 != null ? Math.round((rawO2 <= 1 ? rawO2 * 100 : rawO2) * 10) / 10 : 21;
    const hePct =
      rawHe != null ? Math.round((rawHe <= 1 ? rawHe * 100 : rawHe) * 10) / 10 : 0;
    mixes.set(idMatch[1], { o2Pct, hePct });
  }
  return mixes;
}

async function parseUddfXml(
  xml: string,
  defaultComputerName?: string | null,
): Promise<ParsedFitDive[]> {
  const mixes = parseUddfGasMixes(xml);
  const diveBlocks = getAllTagBlocks(xml, 'dive');
  if (diveBlocks.length === 0) {
    throw new Error('No <dive> entries found in UDDF/XML file');
  }

  const globalComputer =
    getTagText(xml, 'manufacturer') && getTagText(xml, 'model')
      ? `${getTagText(xml, 'manufacturer')} ${getTagText(xml, 'model')}`.trim()
      : getTagText(xml, 'divecomputer') && getTagText(getTagText(xml, 'divecomputer')!, 'name')
        ? getTagText(getTagText(xml, 'divecomputer')!, 'name')
        : defaultComputerName ?? null;

  const parsed: ParsedFitDive[] = [];

  for (const block of diveBlocks) {
    const startedAt = normalizeIsoDate(getTagText(block, 'datetime'));
    const rawWaypoints = getAllTagBlocks(block, 'waypoint');

    const rawSamples: TelemetrySample[] = [];
    let firstMixRef: string | null = null;
    for (const wp of rawWaypoints) {
      const elapsedS = toNum(getTagText(wp, 'divetime'));
      const depthM = toNum(getTagText(wp, 'depth'));
      const tempC = normalizeTempC(toNum(getTagText(wp, 'temperature')));
      const pressureBar = normalizePressureBar(toNum(getTagText(wp, 'tankpressure')));
      if (!firstMixRef) {
        const sw = wp.match(/<switchmix[^>]*ref\s*=\s*["']([^"']+)["']/i);
        if (sw) firstMixRef = sw[1];
      }
      if (elapsedS != null) {
        rawSamples.push({
          elapsedS: Math.round(elapsedS),
          depthM: depthM != null ? Math.round(depthM * 100) / 100 : null,
          tempC,
          pressureBar,
          ascentRateMMin: null,
        });
      }
    }

    const samples = calculateAscentRates(rawSamples);
    const depths = samples.map((s) => s.depthM).filter((d): d is number => d != null);
    const temps = samples.map((s) => s.tempC).filter((t): t is number => t != null);
    const pressures = samples.map((s) => s.pressureBar).filter((p): p is number => p != null);

    const durationS = Math.round(
      toNum(getTagText(block, 'diveduration')) ??
        (samples.length > 0 ? samples[samples.length - 1].elapsedS : 0),
    );
    const maxDepthM =
      Math.round(
        (toNum(getTagText(block, 'greatestdepth')) ??
          (depths.length > 0 ? Math.max(...depths) : 0)) * 100,
      ) / 100;
    const avgDepthM =
      depths.length > 0
        ? Math.round((depths.reduce((a, b) => a + b, 0) / depths.length) * 100) / 100
        : null;

    const minTempC =
      normalizeTempC(toNum(getTagText(block, 'lowesttemperature'))) ??
      (temps.length > 0 ? Math.min(...temps) : null);
    const avgTempC =
      temps.length > 0
        ? Math.round((temps.reduce((a, b) => a + b, 0) / temps.length) * 10) / 10
        : minTempC;

    const tankBlock = getAllTagBlocks(block, 'tankdata')[0] ?? '';
    const startPressureBar =
      normalizePressureBar(toNum(getTagText(tankBlock, 'tankpressurebegin'))) ??
      (pressures.length > 0 ? pressures[0] : null);
    const endPressureBar =
      normalizePressureBar(toNum(getTagText(tankBlock, 'tankpressureend'))) ??
      (pressures.length > 1 ? pressures[pressures.length - 1] : null);

    const mix = (firstMixRef ? mixes.get(firstMixRef) : undefined) ?? mixes.values().next().value;
    const o2Pct = mix?.o2Pct ?? 21;
    const hePct = mix?.hePct ?? 0;

    const endedAt =
      durationS > 0 ? new Date(new Date(startedAt).getTime() + durationS * 1000).toISOString() : null;

    const fitHash = await sha256Hex(
      `uddf:${startedAt}:${durationS}:${maxDepthM}:${samples.length}`,
    );

    parsed.push({
      fitHash,
      computerName: globalComputer,
      siteDescription: null,
      startedAt,
      endedAt,
      durationS,
      diveNumberInSeries: null,
      surfaceTimeS: null,
      maxDepthM,
      avgDepthM,
      minTempC,
      avgTempC,
      gasType: classifyGas(o2Pct, hePct),
      o2Pct,
      hePct,
      gfLow: null,
      gfHigh: null,
      startPressureBar,
      endPressureBar,
      samples,
    });
  }

  return parsed;
}

async function parseSuuntoSml(
  xml: string,
  defaultComputerName?: string | null,
): Promise<ParsedFitDive[]> {
  const header = getAllTagBlocks(xml, 'Header')[0] ?? xml;
  const startedAt = normalizeIsoDate(getTagText(header, 'DateTime'));
  const deviceBlock = getAllTagBlocks(xml, 'Device')[0] ?? '';
  const computerName = getTagText(deviceBlock, 'Name') || defaultComputerName || 'Suunto';

  const sampleBlocks = getAllTagBlocks(xml, 'Sample');
  const rawSamples: TelemetrySample[] = [];
  for (const sb of sampleBlocks) {
    const elapsedS = toNum(getTagText(sb, 'Time'));
    const depthM = toNum(getTagText(sb, 'Depth'));
    const tempC = normalizeTempC(toNum(getTagText(sb, 'Temperature')));
    const pressureBar = normalizePressureBar(toNum(getTagText(sb, 'TankPressure')));
    if (elapsedS != null && (depthM != null || tempC != null || pressureBar != null)) {
      rawSamples.push({
        elapsedS: Math.round(elapsedS),
        depthM: depthM != null ? Math.round(depthM * 100) / 100 : null,
        tempC,
        pressureBar,
        ascentRateMMin: null,
      });
    }
  }

  const samples = calculateAscentRates(rawSamples);
  const depths = samples.map((s) => s.depthM).filter((d): d is number => d != null);
  const temps = samples.map((s) => s.tempC).filter((t): t is number => t != null);
  const pressures = samples.map((s) => s.pressureBar).filter((p): p is number => p != null);

  const durationS = Math.round(
    toNum(getTagText(header, 'Duration')) ??
      (samples.length > 0 ? samples[samples.length - 1].elapsedS : 0),
  );
  const depthHeader = getAllTagBlocks(header, 'Depth')[0] ?? '';
  const maxDepthM =
    Math.round(
      (toNum(getTagText(depthHeader, 'Max')) ?? (depths.length > 0 ? Math.max(...depths) : 0)) * 100,
    ) / 100;
  const avgDepthM =
    toNum(getTagText(depthHeader, 'Avg')) ??
    (depths.length > 0
      ? Math.round((depths.reduce((a, b) => a + b, 0) / depths.length) * 100) / 100
      : null);

  const minTempC = temps.length > 0 ? Math.min(...temps) : null;
  const avgTempC =
    temps.length > 0
      ? Math.round((temps.reduce((a, b) => a + b, 0) / temps.length) * 10) / 10
      : null;

  const rawO2 = toNum(getTagText(header, 'Oxygen'));
  const rawHe = toNum(getTagText(header, 'Helium'));
  const o2Pct = rawO2 != null ? Math.round((rawO2 <= 1 ? rawO2 * 100 : rawO2) * 10) / 10 : 21;
  const hePct = rawHe != null ? Math.round((rawHe <= 1 ? rawHe * 100 : rawHe) * 10) / 10 : 0;

  const endedAt =
    durationS > 0 ? new Date(new Date(startedAt).getTime() + durationS * 1000).toISOString() : null;
  const fitHash = await sha256Hex(`sml:${startedAt}:${durationS}:${maxDepthM}:${samples.length}`);

  return [
    {
      fitHash,
      computerName,
      siteDescription: null,
      startedAt,
      endedAt,
      durationS,
      diveNumberInSeries: null,
      surfaceTimeS: null,
      maxDepthM,
      avgDepthM,
      minTempC,
      avgTempC,
      gasType: classifyGas(o2Pct, hePct),
      o2Pct,
      hePct,
      gfLow: null,
      gfHigh: null,
      startPressureBar: pressures.length > 0 ? pressures[0] : null,
      endPressureBar: pressures.length > 1 ? pressures[pressures.length - 1] : null,
      samples,
    },
  ];
}

function getAttr(tagHtml: string, attr: string): string | null {
  const re = new RegExp(`\\b${attr}\\s*=\\s*["']([^"']*)["']`, 'i');
  const m = tagHtml.match(re);
  return m ? m[1].trim() : null;
}

function parseUnitNumber(raw: string | null | undefined): { value: number; unit: string } | null {
  if (!raw) return null;
  const m = raw.trim().match(/^(-?\d+(?:\.\d+)?)\s*([a-zA-Z%°]*)/);
  if (!m) return null;
  const value = Number(m[1]);
  if (!Number.isFinite(value)) return null;
  return { value, unit: m[2].toLowerCase() };
}

function parseSubsurfaceTimeSec(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/\s*min$/i, '').trim();
  const parts = cleaned.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
  if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  if (parts.length === 1) return Math.round(parts[0]);
  return null;
}

function parseDepthMeters(raw: string | null | undefined, defaultImperial = false): number | null {
  const parsed = parseUnitNumber(raw);
  if (!parsed) return null;
  const isFeet = parsed.unit === 'ft' || (parsed.unit === '' && defaultImperial);
  const meters = isFeet ? parsed.value * 0.3048 : parsed.value;
  return Math.round(meters * 100) / 100;
}

function parseTempCelsius(raw: string | null | undefined, defaultImperial = false): number | null {
  const parsed = parseUnitNumber(raw);
  if (!parsed) return null;
  if (parsed.unit === 'f' || (parsed.unit === '' && defaultImperial)) {
    return Math.round((((parsed.value - 32) * 5) / 9) * 10) / 10;
  }
  return normalizeTempC(parsed.value);
}

function parsePressureBar(raw: string | null | undefined, defaultImperial = false): number | null {
  const parsed = parseUnitNumber(raw);
  if (!parsed || parsed.value <= 0) return null;
  if (parsed.unit === 'psi' || (parsed.unit === '' && defaultImperial)) {
    return Math.round(parsed.value * 0.0689476 * 10) / 10;
  }
  return normalizePressureBar(parsed.value);
}

async function maybeGunzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    const writePromise = writer.write(bytes as unknown as BufferSource).then(() => writer.close());
    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.byteLength;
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
  return bytes;
}

async function parseSubsurfaceXml(
  xml: string,
  defaultComputerName?: string | null,
): Promise<ParsedFitDive[]> {
  // Optional site UUID -> name map from <divesites><site uuid='...' name='...' />
  const sites = new Map<string, string>();
  const siteTagRe = /<site\b[^>]*>/gi;
  let siteMatch: RegExpExecArray | null;
  while ((siteMatch = siteTagRe.exec(xml)) !== null) {
    const uuid = getAttr(siteMatch[0], 'uuid');
    const name = getAttr(siteMatch[0], 'name');
    if (uuid && name) sites.set(uuid, name);
  }

  const diveBlocks = getAllTagBlocks(xml, 'dive');
  if (diveBlocks.length === 0) {
    throw new Error('No <dive> entries found in Subsurface (.ssrf) file');
  }

  const parsed: ParsedFitDive[] = [];

  for (const block of diveBlocks) {
    const openTagMatch = block.match(/<dive\b[^>]*>/i);
    const openTag = openTagMatch ? openTagMatch[0] : '';
    const dateAttr = getAttr(openTag, 'date');
    const timeAttr = getAttr(openTag, 'time') ?? '12:00:00';
    const startedAt = dateAttr
      ? normalizeIsoDate(`${dateAttr}T${timeAttr}Z`)
      : normalizeIsoDate(getTagText(block, 'datetime'));
    const durationAttrSec = parseSubsurfaceTimeSec(getAttr(openTag, 'duration'));
    const diveSiteId = getAttr(openTag, 'divesiteid');
    const siteDescription = (diveSiteId ? sites.get(diveSiteId) : null) ?? null;

    const dcOpenMatch = block.match(/<divecomputer\b[^>]*>/i);
    const computerName =
      (dcOpenMatch ? getAttr(dcOpenMatch[0], 'model') : null) ?? defaultComputerName ?? 'Subsurface';

    const depthTagMatch = block.match(/<depth\b[^>]*\/?>/i);
    const headerMaxDepth = depthTagMatch ? parseDepthMeters(getAttr(depthTagMatch[0], 'max')) : null;
    const headerAvgDepth = depthTagMatch ? parseDepthMeters(getAttr(depthTagMatch[0], 'mean')) : null;

    const tempTagMatch = block.match(/<temperature\b[^>]*\/?>/i);
    const headerWaterTemp = tempTagMatch
      ? parseTempCelsius(getAttr(tempTagMatch[0], 'water'))
      : null;

    const cylMatch = block.match(/<cylinder\b[^>]*\/?>/i);
    const cylO2 = cylMatch ? parseUnitNumber(getAttr(cylMatch[0], 'o2'))?.value ?? null : null;
    const cylHe = cylMatch ? parseUnitNumber(getAttr(cylMatch[0], 'he'))?.value ?? null : null;
    const cylStartP = cylMatch ? parsePressureBar(getAttr(cylMatch[0], 'start')) : null;
    const cylEndP = cylMatch ? parsePressureBar(getAttr(cylMatch[0], 'end')) : null;

    const rawSamples: TelemetrySample[] = [];
    const sampleRe = /<sample\b[^>]*\/?>/gi;
    let sm: RegExpExecArray | null;
    while ((sm = sampleRe.exec(block)) !== null) {
      const tag = sm[0];
      const elapsedS = parseSubsurfaceTimeSec(getAttr(tag, 'time'));
      if (elapsedS == null) continue;
      const depthM = parseDepthMeters(getAttr(tag, 'depth'));
      const tempC = parseTempCelsius(getAttr(tag, 'temp'));
      const pressureBar =
        parsePressureBar(getAttr(tag, 'pressure')) ?? parsePressureBar(getAttr(tag, 'pressure0'));
      rawSamples.push({
        elapsedS,
        depthM,
        tempC,
        pressureBar,
        ascentRateMMin: null,
      });
    }

    const samples = calculateAscentRates(rawSamples);
    const depths = samples.map((s) => s.depthM).filter((d): d is number => d != null);
    const temps = samples.map((s) => s.tempC).filter((t): t is number => t != null);
    const pressures = samples.map((s) => s.pressureBar).filter((p): p is number => p != null);

    const durationS =
      durationAttrSec ?? (samples.length > 0 ? samples[samples.length - 1].elapsedS : 0);
    const maxDepthM = headerMaxDepth ?? (depths.length > 0 ? Math.max(...depths) : 0);
    const avgDepthM =
      headerAvgDepth ??
      (depths.length > 0
        ? Math.round((depths.reduce((a, b) => a + b, 0) / depths.length) * 100) / 100
        : null);
    const minTempC = temps.length > 0 ? Math.min(...temps) : headerWaterTemp;
    const avgTempC =
      temps.length > 0
        ? Math.round((temps.reduce((a, b) => a + b, 0) / temps.length) * 10) / 10
        : headerWaterTemp;

    const o2Pct = cylO2 != null ? Math.round(cylO2 * 10) / 10 : 21;
    const hePct = cylHe != null ? Math.round(cylHe * 10) / 10 : 0;

    const endedAt =
      durationS > 0
        ? new Date(new Date(startedAt).getTime() + durationS * 1000).toISOString()
        : null;
    const fitHash = await sha256Hex(
      `ssrf:${startedAt}:${durationS}:${maxDepthM}:${samples.length}`,
    );

    parsed.push({
      fitHash,
      computerName,
      siteDescription,
      startedAt,
      endedAt,
      durationS,
      diveNumberInSeries: toNum(getAttr(openTag, 'number')),
      surfaceTimeS: null,
      maxDepthM,
      avgDepthM,
      minTempC,
      avgTempC,
      gasType: classifyGas(o2Pct, hePct),
      o2Pct,
      hePct,
      gfLow: null,
      gfHigh: null,
      startPressureBar: cylStartP ?? (pressures.length > 0 ? pressures[0] : null),
      endPressureBar: cylEndP ?? (pressures.length > 1 ? pressures[pressures.length - 1] : null),
      samples,
    });
  }

  return parsed;
}

async function parseShearwaterXml(
  xml: string,
  defaultComputerName?: string | null,
): Promise<ParsedFitDive[]> {
  const logBlocks = getAllTagBlocks(xml, 'diveLog');
  const blocks = logBlocks.length > 0 ? logBlocks : [xml];
  const parsed: ParsedFitDive[] = [];

  for (const block of blocks) {
    const unitsRaw = (getTagText(block, 'units') ?? '').toLowerCase();
    const imperialFlag = (getTagText(block, 'imperialUnits') ?? '').toLowerCase();
    const isImperial = unitsRaw === 'imperial' || imperialFlag === 'true' || imperialFlag === '1';

    const startedAt = normalizeIsoDate(
      getTagText(block, 'startDate') ??
        getTagText(block, 'diveDate') ??
        getTagText(block, 'startTime'),
    );
    const computerName =
      getTagText(block, 'computerModel') ??
      getTagText(block, 'product') ??
      defaultComputerName ??
      'Shearwater';

    const recordBlocks = getAllTagBlocks(block, 'diveLogRecord');
    const rawSamples: TelemetrySample[] = [];
    let firstO2: number | null = null;
    let firstHe: number | null = null;

    for (const rec of recordBlocks) {
      const elapsedS = toNum(getTagText(rec, 'currentTime'));
      if (elapsedS == null) continue;
      const depthM = parseDepthMeters(getTagText(rec, 'currentDepth'), isImperial);
      const tempC = parseTempCelsius(
        getTagText(rec, 'waterTemp') ?? getTagText(rec, 'temperature'),
        isImperial,
      );
      const pressureBar = parsePressureBar(
        getTagText(rec, 'tank0Pressure') ??
          getTagText(rec, 'tankPressure') ??
          getTagText(rec, 'pressure'),
        isImperial,
      );

      if (firstO2 == null) {
        const o2Raw = toNum(getTagText(rec, 'fractionO2') ?? getTagText(rec, 'o2'));
        if (o2Raw != null && o2Raw > 0) {
          firstO2 = Math.round((o2Raw <= 1 ? o2Raw * 100 : o2Raw) * 10) / 10;
        }
      }
      if (firstHe == null) {
        const heRaw = toNum(getTagText(rec, 'fractionHe') ?? getTagText(rec, 'he'));
        if (heRaw != null && heRaw >= 0) {
          firstHe = Math.round((heRaw <= 1 ? heRaw * 100 : heRaw) * 10) / 10;
        }
      }

      rawSamples.push({
        elapsedS: Math.round(elapsedS),
        depthM,
        tempC,
        pressureBar,
        ascentRateMMin: null,
      });
    }

    const samples = calculateAscentRates(rawSamples);
    const depths = samples.map((s) => s.depthM).filter((d): d is number => d != null);
    const temps = samples.map((s) => s.tempC).filter((t): t is number => t != null);
    const pressures = samples.map((s) => s.pressureBar).filter((p): p is number => p != null);

    const durationS = Math.round(
      toNum(getTagText(block, 'maxTime')) ??
        (samples.length > 0 ? samples[samples.length - 1].elapsedS : 0),
    );
    const maxDepthM =
      parseDepthMeters(getTagText(block, 'maxDepth'), isImperial) ??
      (depths.length > 0 ? Math.max(...depths) : 0);
    const avgDepthM =
      depths.length > 0
        ? Math.round((depths.reduce((a, b) => a + b, 0) / depths.length) * 100) / 100
        : null;
    const minTempC = temps.length > 0 ? Math.min(...temps) : null;
    const avgTempC =
      temps.length > 0
        ? Math.round((temps.reduce((a, b) => a + b, 0) / temps.length) * 10) / 10
        : null;

    const o2Pct = firstO2 ?? 21;
    const hePct = firstHe ?? 0;
    const gfLow = toNum(getTagText(block, 'gfLow'));
    const gfHigh = toNum(getTagText(block, 'gfHigh'));
    const siteDescription = getTagText(block, 'site') ?? getTagText(block, 'location') ?? null;

    const endedAt =
      durationS > 0
        ? new Date(new Date(startedAt).getTime() + durationS * 1000).toISOString()
        : null;
    const fitHash = await sha256Hex(
      `shearwater:${startedAt}:${durationS}:${maxDepthM}:${samples.length}`,
    );

    parsed.push({
      fitHash,
      computerName,
      siteDescription,
      startedAt,
      endedAt,
      durationS,
      diveNumberInSeries: toNum(getTagText(block, 'number')),
      surfaceTimeS: null,
      maxDepthM,
      avgDepthM,
      minTempC,
      avgTempC,
      gasType: classifyGas(o2Pct, hePct),
      o2Pct,
      hePct,
      gfLow: gfLow != null ? Math.round(gfLow) : null,
      gfHigh: gfHigh != null ? Math.round(gfHigh) : null,
      startPressureBar: pressures.length > 0 ? pressures[0] : null,
      endPressureBar: pressures.length > 1 ? pressures[pressures.length - 1] : null,
      samples,
    });
  }

  if (parsed.length === 0 || parsed.every((d) => d.samples.length === 0 && d.durationS === 0)) {
    throw new Error('No Shearwater dive records found in XML file');
  }
  return parsed;
}

export async function parseUddfOrSmlDives(
  bytes: Uint8Array,
  fileName: string,
  defaultComputerName?: string | null,
): Promise<ParsedFitDive[]> {
  const rawBytes = await maybeGunzip(bytes);
  const xml = utf8Decoder.decode(rawBytes);
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.sml') || xml.includes('<DeviceLog') || xml.includes('<sml')) {
    return parseSuuntoSml(xml, defaultComputerName);
  }
  if (/<diveLogRecord\b/i.test(xml) || /<diveLogRecords\b/i.test(xml)) {
    return parseShearwaterXml(xml, defaultComputerName);
  }
  if (
    lower.endsWith('.ssrf') ||
    /<divelog\b[^>]*program\s*=\s*["']subsurface["']/i.test(xml) ||
    (/<dive\b[^>]*\bdate\s*=/i.test(xml) && /<sample\b/i.test(xml))
  ) {
    return parseSubsurfaceXml(xml, defaultComputerName);
  }
  if (/<diveLog\b/i.test(xml)) {
    return parseShearwaterXml(xml, defaultComputerName);
  }
  return parseUddfXml(xml, defaultComputerName);
}
