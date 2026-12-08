import { describe, expect, it } from 'vitest';
import { parseUddfOrSmlDives } from '../src/fit/uddfParser';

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
});
