// Única lista de destinos de rede do aplicativo. O `connect-src` do index.html
// precisa ser igual a ela (conferido em rede.test.ts).

export const ORIGENS = {
  nominatim: 'https://nominatim.openstreetmap.org',
  overpass: 'https://overpass.private.coffee',
  overpassReserva: 'https://ovp.dresel.systems',
  brasilapi: 'https://brasilapi.com.br',
  anthropic: 'https://api.anthropic.com',
  openai: 'https://api.openai.com',
} as const;

export const ORIGENS_DE_REDE: readonly string[] = Object.values(ORIGENS);
