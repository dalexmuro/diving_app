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

export async function parseUddfOrSmlDives(
  bytes: Uint8Array,
  fileName: string,
  defaultComputerName?: string | null,
): Promise<ParsedFitDive[]> {
  const xml = utf8Decoder.decode(bytes);
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.sml') || xml.includes('<DeviceLog') || xml.includes('<sml')) {
    return parseSuuntoSml(xml, defaultComputerName);
  }
  return parseUddfXml(xml, defaultComputerName);
}
