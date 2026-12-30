import type { Place } from './regions.js';

/**
 * Subdivision codes that the bundled map data lacks or names differently from ISO 3166-2.
 * Positions are approximate marker points, as [longitude, latitude].
 */
const ROWS: Record<string, ReadonlyArray<readonly [string, string, number, number]>> = {
  GB: [['ENG', 'England', -1.5, 52.6]],
  AU: [['NSW', 'New South Wales', 146.9, -32.2]],
  IT: [
    ['21', 'Piedmont', 7.9, 45.1],
    ['23', 'Aosta Valley', 7.4, 45.7],
    ['25', 'Lombardy', 9.8, 45.6],
    ['32', 'Trentino-South Tyrol', 11.3, 46.4],
    ['34', 'Veneto', 11.9, 45.7],
    ['36', 'Friuli-Venezia Giulia', 13.1, 46.1],
    ['42', 'Liguria', 8.7, 44.45],
    ['45', 'Emilia-Romagna', 11.0, 44.5],
    ['52', 'Tuscany', 11.1, 43.4],
    ['55', 'Umbria', 12.5, 42.9],
    ['57', 'Marche', 13.1, 43.4],
    ['62', 'Lazio', 12.8, 41.9],
    ['65', 'Abruzzo', 13.9, 42.2],
    ['67', 'Molise', 14.6, 41.7],
    ['72', 'Campania', 14.9, 40.9],
    ['75', 'Apulia', 16.6, 41.0],
    ['77', 'Basilicata', 16.1, 40.5],
    ['78', 'Calabria', 16.5, 39.1],
    ['82', 'Sicily', 14.2, 37.6],
    ['88', 'Sardinia', 9.0, 40.1]
  ],
  BE: [
    ['VLG', 'Flanders', 4.5, 51.0],
    ['WAL', 'Wallonia', 4.9, 50.3]
  ],
  MX: [['CMX', 'Mexico City', -99.13, 19.35]],
  ZA: [
    ['GP', 'Gauteng', 28.1, -26.1],
    ['KZN', 'KwaZulu-Natal', 30.6, -29.0]
  ],
  FR: [['20R', 'Corsica', 9.1, 42.1]],
  RU: [
    ['MOW', 'Moscow', 37.62, 55.75],
    ['MOS', 'Moscow Oblast', 38.5, 55.4]
  ],
  PL: [
    ['02', 'Lower Silesia', 16.4, 51.1],
    ['04', 'Kuyavia-Pomerania', 18.5, 53.1],
    ['06', 'Lublin', 22.9, 51.2],
    ['08', 'Lubusz', 15.3, 52.2],
    ['10', 'Łódź', 19.4, 51.6],
    ['12', 'Lesser Poland', 20.3, 49.9],
    ['14', 'Masovia', 21.1, 52.3],
    ['16', 'Opole', 17.9, 50.6],
    ['18', 'Subcarpathia', 22.2, 49.9],
    ['20', 'Podlaskie', 22.9, 53.3],
    ['22', 'Pomerania', 18.0, 54.2],
    ['24', 'Silesia', 19.0, 50.3],
    ['26', 'Holy Cross', 20.8, 50.8],
    ['28', 'Warmia-Masuria', 20.8, 53.9],
    ['30', 'Greater Poland', 17.2, 52.3],
    ['32', 'West Pomerania', 15.5, 53.6]
  ],
  IE: [
    ['D', 'Dublin', -6.26, 53.35],
    ['G', 'Galway', -8.9, 53.35],
    ['C', 'Connacht', -9.0, 53.8],
    ['L', 'Leinster', -7.0, 53.0],
    ['M', 'Munster', -8.6, 52.4],
    ['U', 'Ulster', -7.9, 54.9]
  ],
  NO: [
    ['46', 'Vestland', 6.1, 60.9],
    ['50', 'Trøndelag', 11.0, 63.6]
  ],
  CZ: [
    ['10', 'Prague', 14.44, 50.08],
    ['20', 'Central Bohemia', 14.6, 49.9],
    ['64', 'South Moravia', 16.6, 49.1]
  ],
  TW: [['NWT', 'New Taipei', 121.45, 24.9]],
  PH: [
    ['00', 'Metro Manila', 121.0, 14.6],
    ['40', 'Calabarzon', 121.3, 14.1],
    ['07', 'Central Visayas', 123.8, 10.2]
  ],
  CO: [
    ['DC', 'Bogotá', -74.08, 4.65],
    ['CUN', 'Cundinamarca', -74.1, 5.0]
  ],
  GR: [['I', 'Attica', 23.7, 38.0]]
};

export const PLACE_OVERRIDES: ReadonlyMap<string, Place> = new Map(
  Object.entries(ROWS).flatMap(([country, rows]) =>
    rows.map(([code, name, longitude, latitude]) => [
      `${country}-${code}`,
      { name, coordinates: [longitude, latitude] as [number, number] }
    ])
  )
);
