import { type TelemetrySample, calculateAscentRates } from '../services/metrics';
import { type GasType, type ParsedFitDive } from './parser';

const utf8Decoder = new TextDecoder('utf-8');

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const hashBuf = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
  return [...new Uint8Array(hashBuf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function toNum(v: string | undefined): number | null {
  if (!v) return null;
  const cleaned = v.trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseDl7DateTime(raw: string | undefined): string {
  if (!raw) return new Date().toISOString();
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 12) {
    const yyyy = digits.slice(0, 4);
    const mm = digits.slice(4, 6);
    const dd = digits.slice(6, 8);
    const hh = digits.slice(8, 10);
    const mi = digits.slice(10, 12);
    const ss = digits.length >= 14 ? digits.slice(12, 14) : '00';
    const d = new Date(`${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}Z`);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  const fallback = new Date(raw.trim());
  return Number.isNaN(fallback.getTime()) ? new Date().toISOString() : fallback.toISOString();
}

function ftToM(ft: number): number {
  return Math.round(ft * 0.3048 * 100) / 100;
}

function fToC(f: number): number {
  return Math.round((((f - 32) * 5) / 9) * 10) / 10;
}

function psiToBar(psi: number): number {
  return Math.round(psi * 0.0689476 * 10) / 10;
}

function classifyGas(o2Pct: number, hePct: number): GasType {
  if (hePct > 0) return 'trimix';
  if (o2Pct > 22) return 'nitrox';
  return 'air';
}

interface RawDl7Dive {
  computerName: string | null;
  startedAt: string;
  headerTempC: number | null;
  o2Pct: number;
  hePct: number;
  samples: TelemetrySample[];
}

/**
 * Parses DAN DL7 / ZXU pipe-delimited dive log files (.dl7, .zxu)
 * produced by Aqualung/Apeks DiverLog+, Shearwater Cloud, and DAN tools.
 */
export async function parseDl7Dives(
  bytes: Uint8Array,
  defaultComputerName?: string | null,
): Promise<ParsedFitDive[]> {
  const text = utf8Decoder.decode(bytes);
  const lines = text.split(/\r?\n/);

  let isImperial = false;
  const rawDives: RawDl7Dive[] = [];
  let current: RawDl7Dive | null = null;
  let inProfile = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Header unit detection (FSH / ZSH): |I| indicates Imperial, |M| Metric
    if (line.startsWith('FSH|') || line.startsWith('ZSH|')) {
      const cols = line.split('|');
      if (cols.some((c) => c.trim().toUpperCase() === 'I' || c.trim().toUpperCase() === 'IMPERIAL')) {
        isImperial = true;
      }
      continue;
    }

    // Dive header record: ZDH|<idx>|<diveNo>|<flags>|<computerModel>|<YYYYMMDDHHMMSS>|<waterTemp>|...
    if (line.startsWith('ZDH|')) {
      const cols = line.split('|');
      const model = cols[4]?.trim() || defaultComputerName || null;
      const startedAt = parseDl7DateTime(cols[5]);
      const rawTemp = toNum(cols[6]);
      const headerTempC =
        rawTemp != null
          ? isImperial
            ? fToC(rawTemp)
            : Math.round(rawTemp * 10) / 10
          : null;

      current = {
        computerName: model,
        startedAt,
        headerTempC,
        o2Pct: 21,
        hePct: 0,
        samples: [],
      };
      rawDives.push(current);
      inProfile = false;
      continue;
    }

    // Optional gas mix line (ZDG / ZDM)
    if (current && (line.startsWith('ZDG|') || line.startsWith('ZDM|'))) {
      const cols = line.split('|');
      const o2 = toNum(cols[2]) ?? toNum(cols[3]);
      const he = toNum(cols[4]);
      if (o2 != null && o2 >= 5 && o2 <= 100) current.o2Pct = Math.round(o2 * 10) / 10;
      if (he != null && he >= 0 && he <= 95) current.hePct = Math.round(he * 10) / 10;
      continue;
    }

    if (line.startsWith('ZDP{')) {
      if (!current) {
        current = {
          computerName: defaultComputerName ?? null,
          startedAt: new Date().toISOString(),
          headerTempC: null,
          o2Pct: 21,
          hePct: 0,
          samples: [],
        };
        rawDives.push(current);
      }
      inProfile = true;
      continue;
    }

    if (line.startsWith('ZDP}')) {
      inProfile = false;
      continue;
    }

    if (inProfile && current && line.startsWith('|')) {
      const cols = line.split('|');
      // Standard DAN DL7 ZDP row:
      // |time_min|depth|...|temp|...|pressure|...
      const timeMin = toNum(cols[1]);
      const rawDepth = toNum(cols[2]);
      if (timeMin == null) continue;

      const elapsedS = Math.round(timeMin * 60);
      const depthM =
        rawDepth != null
          ? isImperial
            ? ftToM(rawDepth)
            : Math.round(rawDepth * 100) / 100
          : null;

      // In DL7, column 9 or 10 may hold tank pressure (bar/psi) and column 6/7/8 water temp
      const rawPressure = toNum(cols[9]) ?? toNum(cols[10]);
      const pressureBar =
        rawPressure != null && rawPressure > 0
          ? isImperial || rawPressure > 400
            ? psiToBar(rawPressure)
            : Math.round(rawPressure * 10) / 10
          : null;

      const rawTemp = toNum(cols[6]) ?? toNum(cols[7]);
      const tempC =
        rawTemp != null && rawTemp > -5 && rawTemp < 120
          ? isImperial || rawTemp > 45
            ? fToC(rawTemp)
            : Math.round(rawTemp * 10) / 10
          : null;

      current.samples.push({
        elapsedS,
        depthM,
        tempC,
        pressureBar,
        ascentRateMMin: null,
      });
    }
  }

  if (rawDives.length === 0) {
    throw new Error('No DAN DL7 dive records (ZDH/ZDP) found in file');
  }

  const parsed: ParsedFitDive[] = [];
  for (const dive of rawDives) {
    const samples = calculateAscentRates(dive.samples);
    const depths = samples.map((s) => s.depthM).filter((d): d is number => d != null);
    const temps = samples.map((s) => s.tempC).filter((t): t is number => t != null);
    const pressures = samples.map((s) => s.pressureBar).filter((p): p is number => p != null);

    const durationS = samples.length > 0 ? samples[samples.length - 1].elapsedS : 0;
    const maxDepthM = depths.length > 0 ? Math.max(...depths) : 0;
    const avgDepthM =
      depths.length > 0
        ? Math.round((depths.reduce((a, b) => a + b, 0) / depths.length) * 100) / 100
        : null;
    const minTempC = temps.length > 0 ? Math.min(...temps) : dive.headerTempC;
    const avgTempC =
      temps.length > 0
        ? Math.round((temps.reduce((a, b) => a + b, 0) / temps.length) * 10) / 10
        : dive.headerTempC;

    const endedAt =
      durationS > 0
        ? new Date(new Date(dive.startedAt).getTime() + durationS * 1000).toISOString()
        : null;
    const fitHash = await sha256Hex(
      `dl7:${dive.startedAt}:${durationS}:${maxDepthM}:${samples.length}`,
    );

    parsed.push({
      fitHash,
      computerName: dive.computerName,
      siteDescription: null,
      startedAt: dive.startedAt,
      endedAt,
      durationS,
      diveNumberInSeries: null,
      surfaceTimeS: null,
      maxDepthM,
      avgDepthM,
      minTempC,
      avgTempC,
      gasType: classifyGas(dive.o2Pct, dive.hePct),
      o2Pct: dive.o2Pct,
      hePct: dive.hePct,
      gfLow: null,
      gfHigh: null,
      startPressureBar: pressures.length > 0 ? pressures[0] : null,
      endPressureBar: pressures.length > 1 ? pressures[pressures.length - 1] : null,
      samples,
    });
  }

  return parsed;
}
