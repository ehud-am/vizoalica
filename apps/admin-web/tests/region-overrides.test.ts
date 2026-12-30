import { loadRegionCollection } from 'react-svg-worldmap-regions';
import { describe, expect, it } from 'vitest';
import { PLACE_OVERRIDES } from '../src/analytics/geo/place-overrides.js';

describe('subdivision name overrides', () => {
  it('names the large places the map data lacks, and the two Moscow regions correctly', () => {
    expect(PLACE_OVERRIDES.get('GB-ENG')?.name).toBe('England');
    expect(PLACE_OVERRIDES.get('AU-NSW')?.name).toBe('New South Wales');
    expect(PLACE_OVERRIDES.get('IT-25')?.name).toBe('Lombardy');
    expect(PLACE_OVERRIDES.get('RU-MOW')?.name).toBe('Moscow');
    expect(PLACE_OVERRIDES.get('RU-MOS')?.name).toBe('Moscow Oblast');
  });

  it('reads the one-letter Irish codes as provinces', () => {
    expect(PLACE_OVERRIDES.get('IE-L')?.name).toBe('Leinster');
    expect(PLACE_OVERRIDES.get('IE-C')?.name).toBe('Connacht');
  });

  it('uses current ISO codes where the map data has older ones', () => {
    expect(PLACE_OVERRIDES.get('CZ-10')?.name).toBe('Prague');
    expect(PLACE_OVERRIDES.get('MA-06')?.name).toBe('Casablanca-Settat');
    expect(PLACE_OVERRIDES.get('KZ-75')?.name).toBe('Almaty');
  });

  it('keeps every position on the globe', () => {
    for (const { coordinates } of PLACE_OVERRIDES.values()) {
      expect(Math.abs(coordinates[0])).toBeLessThanOrEqual(180);
      expect(Math.abs(coordinates[1])).toBeLessThanOrEqual(90);
    }
  });

  it('is needed for England', async () => {
    const loaded = await loadRegionCollection('GB', { level: 0, tier: 'governing' });
    expect(loaded?.regions.some((region) => region.id === 'GB-ENG')).toBe(false);
  });
});
