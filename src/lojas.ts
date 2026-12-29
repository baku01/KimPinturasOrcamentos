// Lojas próximas pelo OpenStreetMap (Overpass).
import { ORIGENS } from './rede';
import { ErroRede, pedirJson } from './regiao';
import type { Coordenadas, Loja } from './tipos';

interface Elemento {
  type?: unknown;
  id?: unknown;
  lat?: unknown;
  lon?: unknown;
  center?: { lat?: unknown; lon?: unknown };
  tags?: Record<string, string | undefined>;
}

function consulta(centro: Coordenadas, raioM: number): string {
  const volta = `(around:${Math.round(raioM)},${centro.lat.toFixed(3)},${centro.lon.toFixed(3)})`;
  return [
    '[out:json][timeout:25];',
    `(nwr["shop"~"^(paint|hardware|doityourself|building_materials)$"]${volta};`,
    `nwr["shop"="trade"]["trade"~"^(building_supplies|building_materials|paint)$"]${volta};);`,
    'out center tags;',
  ].join('');
}

/** Distância em linha reta (haversine), em metros. */
function distanciaM(a: Coordenadas, b: Coordenadas): number {
  const rad = (grau: number) => (grau * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(h)));
}

/** Só devolve endereço http(s). "www.exemplo" ganha https://; o resto é descartado. */
function siteValido(valor: string | undefined): string | null {
  const primeiro = valor?.split(';')[0]?.trim();
  if (!primeiro) return null;
  try {
    const url = new URL(/^www\./i.test(primeiro) ? `https://${primeiro}` : primeiro);
    const web = url.protocol === 'http:' || url.protocol === 'https:';
    return web && url.hostname.includes('.') && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function paraLoja(e: Elemento, centro: Coordenadas): Loja | null {
  const lat = e.lat ?? e.center?.lat;
  const lon = e.lon ?? e.center?.lon;
  const tipo = e.type;
  if (tipo !== 'node' && tipo !== 'way' && tipo !== 'relation') return null;
  if (typeof e.id !== 'number' || typeof lat !== 'number' || typeof lon !== 'number') return null;
  const t = e.tags ?? {};
  const rua = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(', ');
  const endereco = t['addr:street']
    ? [rua, t['addr:suburb'], t['addr:city']].filter(Boolean).join(' - ')
    : null;
  return {
    id: `${tipo}/${e.id}`,
    nome: t.name ?? t.brand ?? null,
    categoria: t.shop === 'paint' ? 'tinta' : 'material',
    distanciaM: distanciaM(centro, { lat, lon }),
    site: siteValido(t.website ?? t['contact:website'] ?? t.url),
    telefone: t.phone ?? t['contact:phone'] ?? t['contact:mobile'] ?? t.mobile ?? t['contact:whatsapp'] ?? null,
    ...(t['contact:whatsapp'] || t.whatsapp ? { whatsapp: t['contact:whatsapp'] ?? t.whatsapp } : {}),
    endereco,
    osmUrl: `https://www.openstreetmap.org/${tipo}/${e.id}`,
  };
}

async function pedirElementos(
  url: string,
  corpo: string,
  sinal: AbortSignal | undefined,
  limiteMs: number | undefined,
): Promise<Elemento[]> {
  const dados = (await pedirJson(
    url,
    { method: 'POST', body: new URLSearchParams({ data: corpo }) },
    sinal,
    limiteMs,
  )) as { elements?: unknown; remark?: unknown } | null;
  if (!dados || !Array.isArray(dados.elements)) throw new ErroRede('indisponivel', 200);
  // O Overpass responde 200 com lista vazia quando a consulta estoura o tempo.
  if (dados.elements.length === 0 && String(dados.remark ?? '').includes('runtime error')) {
    throw new ErroRede('indisponivel', 504);
  }
  return dados.elements as Elemento[];
}

/** Vale tentar o servidor reserva em erro de rede, 429 ou 5xx. */
function valeReserva(erro: unknown): boolean {
  return (
    erro instanceof ErroRede &&
    (erro.status === null || erro.status === 429 || erro.status >= 500)
  );
}

// Reutiliza a resposta de um raio maior, sem guardar coordenadas no disco.
let recente: { lat: number; lon: number; raio: number; ate: number; lojas: Loja[] } | undefined;
export function limparCacheDeLojas() {
  recente = undefined;
}

/** `limiteMs` vale por servidor; sem ele, o tempo comum das buscas (30 s). */
export async function buscarLojas(
  centro: Coordenadas,
  raioM: number,
  sinal?: AbortSignal,
  limiteMs?: number,
): Promise<Loja[]> {
  sinal?.throwIfAborted();
  if (recente && recente.ate > Date.now() && recente.lat === centro.lat &&
      recente.lon === centro.lon && recente.raio >= raioM) {
    return recente.lojas.filter(l => l.distanciaM <= raioM).map(l => ({ ...l }));
  }
  const corpo = consulta(centro, raioM);
  let elementos: Elemento[];
  try {
    elementos = await pedirElementos(`${ORIGENS.overpass}/api/interpreter`, corpo, sinal, limiteMs);
  } catch (erro) {
    if (!valeReserva(erro)) throw erro;
    elementos = await pedirElementos(
      `${ORIGENS.overpassReserva}/api-sa/interpreter`,
      corpo,
      sinal,
      limiteMs,
    );
  }
  const lojas = elementos
    .map((e) => paraLoja(e, centro))
    .filter((loja): loja is Loja => loja !== null)
    .filter(l => l.distanciaM <= raioM)
    .sort((a, b) => a.distanciaM - b.distanciaM);
  if (lojas.length) {
    recente = { ...centro, raio: raioM, ate: Date.now() + 10 * 60_000, lojas: lojas.map(l => ({ ...l })) };
  }
  return lojas;
}

/** Busca comum na web; não inventa o endereço de busca de cada loja. */
export function linkBuscaPreco(loja: Loja, termo: string, cidade: string): string {
  const q = loja.site
    ? `site:${new URL(loja.site).hostname.replace(/^www\./, '')} ${termo}`
    : [loja.nome ?? (loja.categoria === 'tinta' ? 'loja de tintas' : 'material de construção'), cidade, termo]
        .filter(Boolean)
        .join(' ');
  return `https://duckduckgo.com/?q=${encodeURIComponent(q)}`;
}
