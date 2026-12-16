import { deflateRawSync, gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseDl7Dives } from '../src/fit/dl7Parser';
import { parseUddfOrSmlDives } from '../src/fit/uddfParser';
import { extractDiveFilesFromZip } from '../src/fit/zipExtractor';

const SAMPLE_UDDF = `<?xml version="1.0" encoding="UTF-8"?>
<uddf version="3.2.0">
  <gasdefinitions>
    <mix id="ean32">
      <o2>0.32</o2>
      <he>0.0</he>
    </mix>
  </gasdefinitions>
  <profiledata>
    <repetitiongroup>
      <dive id="d1">
        <informationbeforedive>
          <datetime>2026-07-10T09:30:00Z</datetime>
        </informationbeforedive>
        <tankdata>
          <tankpressurebegin>20000000</tankpressurebegin>
          <tankpressureend>7500000</tankpressureend>
        </tankdata>
        <samples>
          <waypoint><divetime>0</divetime><depth>0</depth><temperature>295.15</temperature><switchmix ref="ean32"/></waypoint>
          <waypoint><divetime>600</divetime><depth>22.4</depth><temperature>292.15</temperature></waypoint>
          <waypoint><divetime>2400</divetime><depth>0</depth><temperature>294.15</temperature></waypoint>
        </samples>
        <informationafterdive>
          <greatestdepth>22.4</greatestdepth>
          <diveduration>2400</diveduration>
          <lowesttemperature>292.15</lowesttemperature>
        </informationafterdive>
      </dive>
    </repetitiongroup>
  </profiledata>
</uddf>`;

const SAMPLE_SML = `<?xml version="1.0" encoding="UTF-8"?>
<sml>
  <DeviceLog>
    <Header>
      <DateTime>2025-08-12T10:00:00Z</DateTime>
      <Duration>1800</Duration>
      <Depth><Max>18.5</Max><Avg>11.2</Avg></Depth>
      <Oxygen>0.21</Oxygen>
    </Header>
    <Device><Name>Suunto Zoop Novo</Name></Device>
    <Samples>
      <Sample><Time>0</Time><Depth>0</Depth><Temperature>293.15</Temperature></Sample>
      <Sample><Time>900</Time><Depth>18.5</Depth><Temperature>290.15</Temperature></Sample>
      <Sample><Time>1800</Time><Depth>0</Depth><Temperature>293.15</Temperature></Sample>
    </Samples>
  </DeviceLog>
</sml>`;

describe('Multi-format UDDF & SML dive file parser', () => {
  it('parses UDDF files with Kelvin->C, Pa->bar, Nitrox gas mix, and waypoints', async () => {
    const bytes = new TextEncoder().encode(SAMPLE_UDDF);
    const dives = await parseUddfOrSmlDives(bytes, 'shearwater_export.uddf', 'Shearwater');
    expect(dives).toHaveLength(1);
    const d = dives[0];
    expect(d.computerName).toBe('Shearwater');
    expect(d.startedAt).toBe('2026-07-10T09:30:00.000Z');
    expect(d.durationS).toBe(2400);
    expect(d.maxDepthM).toBe(22.4);
    expect(d.minTempC).toBe(19);
    expect(d.gasType).toBe('nitrox');
    expect(d.o2Pct).toBe(32);
    expect(d.startPressureBar).toBe(200);
    expect(d.endPressureBar).toBe(75);
    expect(d.samples).toHaveLength(3);
  });

  it('parses legacy Suunto SML files with device name and samples', async () => {
    const bytes = new TextEncoder().encode(SAMPLE_SML);
    const dives = await parseUddfOrSmlDives(bytes, 'dive.sml', 'Suunto');
    expect(dives).toHaveLength(1);
    const d = dives[0];
    expect(d.computerName).toBe('Suunto Zoop Novo');
    expect(d.durationS).toBe(1800);
    expect(d.maxDepthM).toBe(18.5);
    expect(d.avgDepthM).toBe(11.2);
    expect(d.minTempC).toBe(17);
    expect(d.gasType).toBe('air');
    expect(d.samples).toHaveLength(3);
  });

  it('parses Subsurface .ssrf (plain and gzipped) with site name, cylinder, and samples', async () => {
    const ssrf = `<?xml version="1.0" encoding="UTF-8"?>
<divelog program='subsurface' version='3'>
  <divesites>
    <site uuid='site-42' name='Cap Caveaux' />
  </divesites>
  <dives>
    <dive number='12' date='2026-06-14' time='10:15:00' duration='42:30 min' divesiteid='site-42'>
      <cylinder o2='32.0%' he='0.0%' start='210.0 bar' end='65.0 bar' />
      <divecomputer model='Mares Quad'>
        <depth max='24.6 m' mean='14.2 m' />
        <temperature water='18.5 C' />
        <sample time='0:00 min' depth='0.0 m' temp='20.0 C' pressure='210.0 bar' />
        <sample time='20:00 min' depth='24.6 m' temp='18.5 C' pressure='130.0 bar' />
        <sample time='42:30 min' depth='0.0 m' temp='19.5 C' pressure='65.0 bar' />
      </divecomputer>
    </dive>
  </dives>
</divelog>`;

    const plainBytes = new TextEncoder().encode(ssrf);
    const dives = await parseUddfOrSmlDives(plainBytes, 'logbook.ssrf', 'Mares');
    expect(dives).toHaveLength(1);
    expect(dives[0].computerName).toBe('Mares Quad');
    expect(dives[0].siteDescription).toBe('Cap Caveaux');
    expect(dives[0].durationS).toBe(2550);
    expect(dives[0].maxDepthM).toBe(24.6);
    expect(dives[0].avgDepthM).toBe(14.2);
    expect(dives[0].minTempC).toBe(18.5);
    expect(dives[0].gasType).toBe('nitrox');
    expect(dives[0].o2Pct).toBe(32);
    expect(dives[0].startPressureBar).toBe(210);
    expect(dives[0].endPressureBar).toBe(65);
    expect(dives[0].samples).toHaveLength(3);

    // Gzipped .ssrf should decode identically
    const gzBytes = new Uint8Array(gzipSync(plainBytes));
    const gzDives = await parseUddfOrSmlDives(gzBytes, 'logbook.ssrf', 'Mares');
    expect(gzDives).toHaveLength(1);
    expect(gzDives[0].fitHash).toBe(dives[0].fitHash);
  });

  it('parses Shearwater XML in metric and imperial units', async () => {
    const shearwaterImperial = `<?xml version="1.0" encoding="UTF-8"?>
<diveLog>
  <computerModel>Shearwater Peregrine</computerModel>
  <startDate>2026-08-01T08:00:00Z</startDate>
  <imperialUnits>true</imperialUnits>
  <gfLow>40</gfLow>
  <gfHigh>85</gfHigh>
  <maxDepth>100</maxDepth>
  <maxTime>2100</maxTime>
  <diveLogRecords>
    <diveLogRecord><currentTime>0</currentTime><currentDepth>0</currentDepth><waterTemp>77</waterTemp><fractionO2>0.32</fractionO2></diveLogRecord>
    <diveLogRecord><currentTime>1050</currentTime><currentDepth>100</currentDepth><waterTemp>68</waterTemp></diveLogRecord>
    <diveLogRecord><currentTime>2100</currentTime><currentDepth>0</currentDepth><waterTemp>77</waterTemp></diveLogRecord>
  </diveLogRecords>
</diveLog>`;

    const dives = await parseUddfOrSmlDives(
      new TextEncoder().encode(shearwaterImperial),
      'peregrine.xml',
      'Shearwater',
    );
    expect(dives).toHaveLength(1);
    const d = dives[0];
    expect(d.computerName).toBe('Shearwater Peregrine');
    expect(d.maxDepthM).toBe(30.48);
    expect(d.minTempC).toBe(20);
    expect(d.gfLow).toBe(40);
    expect(d.gfHigh).toBe(85);
    expect(d.gasType).toBe('nitrox');
    expect(d.o2Pct).toBe(32);
    expect(d.samples).toHaveLength(3);
  });

  it('parses DAN DL7 / ZXU pipe-delimited dive files', async () => {
    const dl7 = [
      'FSH|1|M|DiverLog+|',
      'ZDH|1|42|I|Aqualung i330R|20260403102900|21.5|24.0||||',
      'ZDP{',
      '|0.000|0.00|||||||200.0|||||',
      '|15.000|19.40|||||||135.0|||||',
      '|40.000|0.00|||||||70.0|||||',
      'ZDP}',
    ].join('\n');

    const dives = await parseDl7Dives(new TextEncoder().encode(dl7), 'Aqualung / Apeks');
    expect(dives).toHaveLength(1);
    const d = dives[0];
    expect(d.computerName).toBe('Aqualung i330R');
    expect(d.startedAt).toBe('2026-04-03T10:29:00.000Z');
    expect(d.durationS).toBe(2400);
    expect(d.maxDepthM).toBe(19.4);
    expect(d.minTempC).toBe(21.5);
    expect(d.startPressureBar).toBe(200);
    expect(d.endPressureBar).toBe(70);
    expect(d.samples).toHaveLength(3);
  });

  it('extracts stored and deflated dive files from ZIP archives while skipping metadata', async () => {
    function buildMinimalZip(entries: Array<{ name: string; data: Uint8Array; deflate: boolean }>): Uint8Array {
      const localParts: Uint8Array[] = [];
      const cdParts: Uint8Array[] = [];
      let offset = 0;

      for (const entry of entries) {
        const nameBytes = new TextEncoder().encode(entry.name);
        const payload = entry.deflate ? new Uint8Array(deflateRawSync(entry.data)) : entry.data;
        const method = entry.deflate ? 8 : 0;

        const localHeader = new Uint8Array(30 + nameBytes.length);
        const lv = new DataView(localHeader.buffer);
        lv.setUint32(0, 0x04034b50, true);
        lv.setUint16(4, 20, true);
        lv.setUint16(8, method, true);
        lv.setUint32(18, payload.length, true);
        lv.setUint32(22, entry.data.length, true);
        lv.setUint16(26, nameBytes.length, true);
        localHeader.set(nameBytes, 30);

        const cdHeader = new Uint8Array(46 + nameBytes.length);
        const cv = new DataView(cdHeader.buffer);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint16(10, method, true);
        cv.setUint32(20, payload.length, true);
        cv.setUint32(24, entry.data.length, true);
        cv.setUint16(28, nameBytes.length, true);
        cv.setUint32(42, offset, true);
        cdHeader.set(nameBytes, 46);

        localParts.push(localHeader, payload);
        cdParts.push(cdHeader);
        offset += localHeader.length + payload.length;
      }

      const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
      const eocd = new Uint8Array(22);
      const ev = new DataView(eocd.buffer);
      ev.setUint32(0, 0x06054b50, true);
      ev.setUint16(8, entries.length, true);
      ev.setUint16(10, entries.length, true);
      ev.setUint32(12, cdSize, true);
      ev.setUint32(16, offset, true);

      const total = offset + cdSize + eocd.length;
      const out = new Uint8Array(total);
      let cursor = 0;
      for (const p of [...localParts, ...cdParts, eocd]) {
        out.set(p, cursor);
        cursor += p.length;
      }
      return out;
    }

    const zipBytes = buildMinimalZip([
      { name: '__MACOSX/._dive.uddf', data: new TextEncoder().encode('junk'), deflate: false },
      { name: 'README.txt', data: new TextEncoder().encode('ignore me'), deflate: false },
      { name: 'garmin/12345.fit', data: new Uint8Array([14, 16, 0, 0]), deflate: false },
      { name: 'exports/shearwater.uddf', data: new TextEncoder().encode(SAMPLE_UDDF), deflate: true },
    ]);

    const extracted = await extractDiveFilesFromZip(zipBytes);
    expect(extracted).toHaveLength(2);
    expect(extracted[0].name).toBe('12345.fit');
    expect(extracted[0].bytes).toEqual(new Uint8Array([14, 16, 0, 0]));
    expect(extracted[1].name).toBe('shearwater.uddf');
    expect(new TextDecoder().decode(extracted[1].bytes)).toContain('<uddf');
  });
});
