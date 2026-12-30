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
    ['31', 'Østfold', 11.3, 59.3],
    ['32', 'Akershus', 11.2, 59.9],
    ['33', 'Buskerud', 9.1, 60.3],
    ['34', 'Innlandet', 10.3, 61.4],
    ['39', 'Vestfold', 10.2, 59.3],
    ['40', 'Telemark', 8.6, 59.4],
    ['42', 'Agder', 7.8, 58.6],
    ['46', 'Vestland', 6.1, 60.9],
    ['50', 'Trøndelag', 11.0, 63.6],
    ['55', 'Troms', 19.0, 69.0],
    ['56', 'Finnmark', 25.0, 70.0]
  ],
  CZ: [
    ['10', 'Prague', 14.44, 50.08],
    ['20', 'Central Bohemia', 14.6, 49.9],
    ['31', 'South Bohemia', 14.4, 49.1],
    ['32', 'Plzeň', 13.3, 49.6],
    ['41', 'Karlovy Vary', 12.8, 50.2],
    ['42', 'Ústí nad Labem', 13.9, 50.5],
    ['51', 'Liberec', 15.0, 50.7],
    ['52', 'Hradec Králové', 15.9, 50.4],
    ['53', 'Pardubice', 16.1, 49.9],
    ['63', 'Vysočina', 15.6, 49.4],
    ['64', 'South Moravia', 16.6, 49.1],
    ['71', 'Olomouc', 17.2, 49.7],
    ['72', 'Zlín', 17.8, 49.2],
    ['80', 'Moravia-Silesia', 18.0, 49.8]
  ],
  TW: [['NWT', 'New Taipei', 121.45, 24.9]],
  PH: [
    ['00', 'Metro Manila', 121.0, 14.6],
    ['01', 'Ilocos Region', 120.5, 17.0],
    ['02', 'Cagayan Valley', 121.8, 17.2],
    ['03', 'Central Luzon', 120.8, 15.4],
    ['05', 'Bicol Region', 123.4, 13.4],
    ['06', 'Western Visayas', 122.6, 11.1],
    ['07', 'Central Visayas', 123.8, 10.2],
    ['08', 'Eastern Visayas', 125.0, 11.7],
    ['09', 'Zamboanga Peninsula', 122.9, 8.1],
    ['10', 'Northern Mindanao', 124.7, 8.2],
    ['11', 'Davao Region', 125.7, 7.2],
    ['12', 'Soccsksargen', 124.8, 6.4],
    ['13', 'Caraga', 125.8, 9.0],
    ['14', 'Bangsamoro', 124.4, 7.5],
    ['15', 'Cordillera', 121.1, 17.3],
    ['40', 'Calabarzon', 121.3, 14.1],
    ['41', 'Mimaropa', 121.0, 13.0]
  ],
  CO: [
    ['DC', 'Bogotá', -74.08, 4.65],
    ['CUN', 'Cundinamarca', -74.1, 5.0]
  ],
  GR: [['I', 'Attica', 23.7, 38.0]],
  LK: [
    ['1', 'Western Province', 80.0, 6.9],
    ['2', 'Central Province', 80.7, 7.3],
    ['3', 'Southern Province', 80.5, 6.2],
    ['4', 'Northern Province', 80.5, 9.1],
    ['5', 'Eastern Province', 81.4, 7.8],
    ['6', 'North Western Province', 80.1, 7.7],
    ['7', 'North Central Province', 80.6, 8.2],
    ['8', 'Uva Province', 81.2, 6.9],
    ['9', 'Sabaragamuwa Province', 80.4, 6.8]
  ],
  SG: [
    ['01', 'Central Singapore', 103.83, 1.29],
    ['02', 'North East', 103.88, 1.38],
    ['03', 'North West', 103.79, 1.42],
    ['04', 'South East', 103.93, 1.33],
    ['05', 'South West', 103.71, 1.34]
  ],
  BH: [
    ['13', 'Capital', 50.58, 26.22],
    ['14', 'Southern', 50.55, 25.95],
    ['15', 'Muharraq', 50.63, 26.26],
    ['17', 'Northern', 50.48, 26.17]
  ],
  MA: [
    ['01', 'Tanger-Tétouan-Al Hoceïma', -5.3, 35.2],
    ['02', 'L’Oriental', -2.6, 33.6],
    ['03', 'Fès-Meknès', -4.6, 33.7],
    ['04', 'Rabat-Salé-Kénitra', -6.2, 34.1],
    ['05', 'Béni Mellal-Khénifra', -6.2, 32.5],
    ['06', 'Casablanca-Settat', -7.8, 33.0],
    ['07', 'Marrakech-Safi', -8.4, 31.7],
    ['08', 'Drâa-Tafilalet', -5.5, 31.2],
    ['09', 'Souss-Massa', -8.8, 30.0],
    ['10', 'Guelmim-Oued Noun', -10.0, 28.8],
    ['11', 'Laâyoune-Sakia El Hamra', -12.2, 26.8],
    ['12', 'Dakhla-Oued Ed-Dahab', -14.5, 22.9]
  ],
  KZ: [
    ['10', 'Abai', 80.0, 49.0],
    ['11', 'Aqmola', 69.8, 51.9],
    ['15', 'Aqtöbe', 58.0, 48.8],
    ['19', 'Almaty Region', 77.0, 43.9],
    ['23', 'Atyrau', 52.7, 47.6],
    ['27', 'West Kazakhstan', 50.6, 49.7],
    ['31', 'Jambyl', 71.7, 44.4],
    ['33', 'Jetisu', 79.0, 45.3],
    ['35', 'Qaraghandy', 74.0, 48.6],
    ['39', 'Qostanai', 64.0, 51.5],
    ['43', 'Qyzylorda', 63.6, 45.4],
    ['47', 'Mangghystau', 53.5, 43.8],
    ['55', 'Pavlodar', 76.0, 52.1],
    ['59', 'North Kazakhstan', 69.2, 54.1],
    ['61', 'Turkistan', 68.3, 43.2],
    ['62', 'Ulytau', 67.2, 47.8],
    ['63', 'East Kazakhstan', 84.0, 49.0],
    ['71', 'Astana', 71.45, 51.16],
    ['75', 'Almaty', 76.93, 43.24],
    ['79', 'Shymkent', 69.6, 42.32]
  ],
  HR: [
    ['11', 'Požega-Slavonia', 17.7, 45.35],
    ['12', 'Brod-Posavina', 17.9, 45.2]
  ]
};

export const PLACE_OVERRIDES: ReadonlyMap<string, Place> = new Map(
  Object.entries(ROWS).flatMap(([country, rows]) =>
    rows.map(([code, name, longitude, latitude]) => [
      `${country}-${code}`,
      { name, coordinates: [longitude, latitude] as [number, number] }
    ])
  )
);
