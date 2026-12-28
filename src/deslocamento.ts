// Custo de deslocamento diário até a obra (R13, decisão 18). Funções puras.
import { dividir, fracao, inteiroMaisProximo, somar, vezes } from './calculo';
import type {
  Centavos,
  Coordenadas,
  Deslocamento,
  Extra,
  Orcamento,
  Resultado,
} from './tipos';

const CATALOGO_ID = 'deslocamento'; // o mesmo de EXTRAS_SUGERIDOS
const HORAS_POR_DIA = 8;
// Aproximação sem fonte do quanto a rota é maior que a linha reta. A tela avisa.
const FATOR_ROTA = 1.3;
// Limites contra entrada absurda.
const MAX_KM = 100_000;
const MAX_KM_POR_L = 1_000;
const MAX_CENTAVOS = 100_000_000_000;

const coordenadaValida = ({ lat, lon }: Coordenadas): boolean =>
  Math.abs(lat) <= 90 && Math.abs(lon) <= 180; // NaN falha nas duas comparações

/** Distância em linha reta (haversine), em km. */
function linhaRetaKm(a: Coordenadas, b: Coordenadas): number {
  const rad = (grau: number) => (grau * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Estimativa de ida e volta, em km inteiros; null se não der para estimar. */
export function estimarKmIdaVolta(base: Coordenadas, obra: Coordenadas): number | null {
  if (!coordenadaValida(base) || !coordenadaValida(obra)) return null;
  const km = Math.round(linhaRetaKm(base, obra) * FATOR_ROTA * 2);
  return km > 0 ? km : null;
}

const positivo = (x: number, maximo: number): boolean =>
  Number.isFinite(x) && x > 0 && x <= maximo;

const centavosValidos = (x: number): boolean => Number.isInteger(x) && x >= 0 && x <= MAX_CENTAVOS;

/**
 * km ÷ consumo × preço do litro + outros gastos do dia. Km, consumo e preço precisam ser
 * maiores que zero; "outros" pode ser zero.
 */
export function custoDiario(d: Deslocamento): Centavos | null {
  if (!positivo(d.kmIdaVolta, MAX_KM) || !positivo(d.consumoKmPorL, MAX_KM_POR_L)) return null;
  if (!centavosValidos(d.precoLitro) || d.precoLitro === 0) return null;
  if (!centavosValidos(d.outrosPorDia)) return null;
  const litros = dividir(fracao(d.kmIdaVolta), fracao(d.consumoKmPorL));
  const custo = inteiroMaisProximo(
    somar(vezes(litros, fracao(d.precoLitro)), fracao(d.outrosPorDia)),
  );
  return centavosValidos(custo) ? custo : null;
}

/**
 * Com equipe, são as visitas do prazo. Sem ela, a função com mais horas dita o prazo, em
 * dias de 8 horas. Null sem horas ou com mão de obra por m²: o prazo dela é desconhecido, e
 * a sugestão sairia menor que o real.
 */
export function sugerirDias(r: Resultado): number | null {
  if (r.maoDeObra.some((l) => l.unidade === 'm²')) return null;
  if (r.prazo) return r.prazo.visitas || null;
  const maior = Math.max(0, ...r.maoDeObra.map((l) => l.quantidade));
  return maior > 0 ? Math.ceil(maior / HORAS_POR_DIA) : null;
}

/**
 * Cria o extra de deslocamento ou substitui um só: o que já tem os dados do cálculo ou,
 * sem nenhum, o primeiro do catálogo. Os demais ficam. Faltando dado para o custo, o preço
 * fica pendente. Com `acompanhar`, o cálculo com equipe troca `dias` pelas visitas do prazo,
 * mesmo que a obra mude depois; sem, valem os dias digitados.
 */
export function aplicarDeslocamento(
  o: Orcamento,
  d: Deslocamento,
  dias: number,
  hoje: string,
  acompanhar = false,
): Orcamento {
  const centavos = custoDiario(d);
  const anterior =
    o.extras.find((x) => x.deslocamento !== undefined) ??
    o.extras.find((x) => x.catalogoId === CATALOGO_ID);
  const extra: Extra = {
    id: anterior?.id ?? crypto.randomUUID(),
    catalogoId: CATALOGO_ID,
    descricao: 'Deslocamento',
    unidade: 'dia',
    quantidade: dias,
    preco: { centavos, origem: centavos === null ? null : { tipo: 'digitado', data: hoje } },
    deslocamento: { ...d },
    ...(acompanhar ? { porVisita: true as const } : {}),
    ...(anterior?.guia === undefined ? {} : { guia: anterior.guia }),
  };
  const extras = anterior
    ? o.extras.map((x) => (x === anterior ? extra : x))
    : [...o.extras, extra];
  return { ...o, extras };
}
