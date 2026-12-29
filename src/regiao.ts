// Região do orçamento: GPS, CEP ou cidade. A UF sai sempre como sigla de duas letras.
import { ORIGENS } from './rede';
import type { Coordenadas, Regiao } from './tipos';

export type CodigoErroRede =
  | 'sem_rede'
  | 'limite'
  | 'indisponivel'
  | 'nao_encontrado'
  | 'gps_negado';

const MENSAGENS: Record<CodigoErroRede, string> = {
  sem_rede: 'Sem conexão com a internet.',
  limite: 'Muitas consultas seguidas. Espere um pouco e tente de novo.',
  indisponivel: 'O serviço não respondeu. Tente de novo mais tarde.',
  nao_encontrado: 'Não encontramos esse local.',
  gps_negado: 'A permissão de localização foi negada. Use o CEP ou a cidade.',
};

export class ErroRede extends Error {
  codigo: CodigoErroRede;
  /** Status HTTP, ou `null` se a resposta não chegou. */
  status: number | null;

  constructor(codigo: CodigoErroRede, status: number | null = null) {
    super(MENSAGENS[codigo]);
    this.name = 'ErroRede';
    this.codigo = codigo;
    this.status = status;
  }
}

const NOMES_UF: Record<string, string> = {
  AC: 'Acre',
  AL: 'Alagoas',
  AP: 'Amapá',
  AM: 'Amazonas',
  BA: 'Bahia',
  CE: 'Ceará',
  DF: 'Distrito Federal',
  ES: 'Espírito Santo',
  GO: 'Goiás',
  MA: 'Maranhão',
  MT: 'Mato Grosso',
  MS: 'Mato Grosso do Sul',
  MG: 'Minas Gerais',
  PA: 'Pará',
  PB: 'Paraíba',
  PR: 'Paraná',
  PE: 'Pernambuco',
  PI: 'Piauí',
  RJ: 'Rio de Janeiro',
  RN: 'Rio Grande do Norte',
  RS: 'Rio Grande do Sul',
  RO: 'Rondônia',
  RR: 'Roraima',
  SC: 'Santa Catarina',
  SP: 'São Paulo',
  SE: 'Sergipe',
  TO: 'Tocantins',
};

export const UFS: string[] = Object.keys(NOMES_UF);

function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
}

/** Aceita "sp", "BR-SP" ou "São Paulo". Devolve `null` se não for uma UF. */
export function siglaUf(texto: string): string | null {
  const sigla = texto.trim().toUpperCase().replace(/^BR-/, '');
  if (UFS.includes(sigla)) return sigla;
  const nome = semAcento(texto);
  return UFS.find((uf) => semAcento(NOMES_UF[uf] ?? '') === nome) ?? null;
}

/** 3 casas decimais (cerca de 100 m), para não enviar a posição exata. */
function arredondar(lat: number, lon: number): Coordenadas {
  return { lat: Math.round(lat * 1000) / 1000, lon: Math.round(lon * 1000) / 1000 };
}

const TEMPO_LIMITE_MS = 30_000;

/** `fetch` de JSON com tempo limite e erros em `ErroRede`. Cancelar mantém o erro original. */
export async function pedirJson(
  url: string,
  init: RequestInit,
  sinal?: AbortSignal,
  limiteMs = TEMPO_LIMITE_MS,
): Promise<unknown> {
  sinal?.throwIfAborted();
  const controle = new AbortController();
  const cancelar = () => controle.abort();
  sinal?.addEventListener('abort', cancelar, { once: true });
  const relogio = setTimeout(cancelar, limiteMs);
  try {
    let resposta: Response;
    try {
      resposta = await fetch(url, { ...init, signal: controle.signal });
    } catch (erro) {
      if (sinal?.aborted) throw erro;
      throw new ErroRede(controle.signal.aborted ? 'indisponivel' : 'sem_rede');
    }
    const { status } = resposta;
    if (status === 429) throw new ErroRede('limite', status);
    if (status === 400 || status === 404) throw new ErroRede('nao_encontrado', status);
    if (!resposta.ok) throw new ErroRede('indisponivel', status);
    try {
      return await resposta.json();
    } catch (erro) {
      if (sinal?.aborted) throw erro;
      throw new ErroRede('indisponivel', status);
    }
  } finally {
    clearTimeout(relogio);
    sinal?.removeEventListener('abort', cancelar);
  }
}

function objeto(valor: unknown): Record<string, unknown> {
  return typeof valor === 'object' && valor !== null ? (valor as Record<string, unknown>) : {};
}

function texto(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim() : '';
}

// Nominatim: no máximo 1 pedido por segundo, com cache em memória.
const cache = new Map<string, unknown>();
let fila: Promise<unknown> = Promise.resolve();
let ultimoPedido = 0;

function nominatim(caminho: string, sinal?: AbortSignal): Promise<unknown> {
  const url = `${ORIGENS.nominatim}${caminho}`;
  const vez = fila.then(async () => {
    if (cache.has(url)) return cache.get(url);
    const espera = ultimoPedido + 1000 - Date.now();
    if (espera > 0) await new Promise((pronto) => setTimeout(pronto, espera));
    sinal?.throwIfAborted();
    ultimoPedido = Date.now();
    const dados = await pedirJson(url, {}, sinal);
    cache.set(url, dados);
    return dados;
  });
  fila = vez.catch(() => undefined);
  return vez;
}

function cidadeDoEndereco(endereco: Record<string, unknown>): string {
  return (
    texto(endereco.city) ||
    texto(endereco.town) ||
    texto(endereco.village) ||
    texto(endereco.municipality)
  );
}

export function posicaoGps(): Promise<Coordenadas> {
  return new Promise((resolver, rejeitar) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      rejeitar(new ErroRede('indisponivel'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolver(arredondar(coords.latitude, coords.longitude)),
      // Código 1 é PERMISSION_DENIED.
      (erro) => rejeitar(new ErroRede(erro.code === 1 ? 'gps_negado' : 'indisponivel')),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 60_000 },
    );
  });
}

const ufDoEndereco = (endereco: Record<string, unknown>): string | null =>
  siglaUf(texto(endereco['ISO3166-2-lvl4'])) ?? siglaUf(texto(endereco.state));

/** Primeiro resultado de uma busca estruturada no Brasil, ou `null`. */
async function buscarNoMapa(campos: Record<string, string>, sinal?: AbortSignal) {
  const parametros = new URLSearchParams({
    format: 'jsonv2',
    ...campos,
    countrycodes: 'br',
    limit: '1',
    addressdetails: '1',
    'accept-language': 'pt-BR',
  });
  const lista = await nominatim(`/search?${parametros}`, sinal);
  const achado = objeto(Array.isArray(lista) ? lista[0] : null);
  const lat = Number.parseFloat(texto(achado.lat));
  const lon = Number.parseFloat(texto(achado.lon));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { coords: arredondar(lat, lon), endereco: objeto(achado.address) };
}

export async function regiaoPorCoordenadas(
  c: Coordenadas,
  sinal?: AbortSignal,
): Promise<Regiao> {
  const coords = arredondar(c.lat, c.lon);
  const parametros = new URLSearchParams({
    format: 'jsonv2',
    lat: String(coords.lat),
    lon: String(coords.lon),
    zoom: '10',
    addressdetails: '1',
    'accept-language': 'pt-BR',
  });
  const endereco = objeto(objeto(await nominatim(`/reverse?${parametros}`, sinal)).address);
  const cidade = cidadeDoEndereco(endereco);
  const uf = ufDoEndereco(endereco);
  if (texto(endereco.country_code) !== 'br' || !cidade || !uf) {
    throw new ErroRede('nao_encontrado');
  }
  return { cidade, uf, coords };
}

/** A posição é o centro da cidade: serve de aproximação, e a tela avisa. */
export async function regiaoPorCidade(
  cidade: string,
  uf: string,
  sinal?: AbortSignal,
): Promise<Regiao> {
  const sigla = siglaUf(uf);
  const nome = cidade.trim();
  if (!sigla || !nome) throw new ErroRede('nao_encontrado');
  const achado = await buscarNoMapa({ city: nome, state: NOMES_UF[sigla] ?? sigla }, sinal);
  if (!achado) throw new ErroRede('nao_encontrado');
  return {
    cidade: cidadeDoEndereco(achado.endereco) || nome,
    uf: sigla,
    coords: achado.coords,
    centroDaCidade: true,
  };
}

/**
 * Posição do CEP (decisão 20): rua, depois o próprio CEP, os dois só se caírem na cidade e
 * na UF do CEP; por fim o centro da cidade. A `location` da BrasilAPI é sempre o centro da
 * cidade e não é usada. A rua é a do CEP, nunca o endereço da obra digitado.
 */
export async function regiaoPorCep(cep: string, sinal?: AbortSignal): Promise<Regiao> {
  const digitos = cep.replace(/[\s.-]/g, '');
  if (!/^\d{8}$/.test(digitos)) throw new ErroRede('nao_encontrado');
  const dados = objeto(await pedirJson(`${ORIGENS.brasilapi}/api/cep/v2/${digitos}`, {}, sinal));
  const cidade = texto(dados.city);
  const uf = siglaUf(texto(dados.state));
  if (!cidade || !uf) throw new ErroRede('nao_encontrado');

  const rua = texto(dados.street);
  const buscas: Record<string, string>[] = [
    // Cidade de CEP único não tem rua.
    ...(rua ? [{ street: rua, city: cidade, state: NOMES_UF[uf] ?? uf }] : []),
    { postalcode: `${digitos.slice(0, 5)}-${digitos.slice(5)}` },
  ];
  // Falhando tudo, a cidade e a UF já bastam para os preços.
  try {
    for (const campos of buscas) {
      try {
        const achado = await buscarNoMapa(campos, sinal);
        if (
          achado &&
          semAcento(cidadeDoEndereco(achado.endereco)) === semAcento(cidade) &&
          ufDoEndereco(achado.endereco) === uf
        ) {
          return { cidade, uf, coords: achado.coords };
        }
      } catch (erro) {
        // A próxima busca ainda pode dar certo; com excesso de consultas, insistir só piora.
        if (!(erro instanceof ErroRede) || erro.codigo === 'limite') throw erro;
      }
    }
    const { coords } = await regiaoPorCidade(cidade, uf, sinal);
    return { cidade, uf, coords, centroDaCidade: true };
  } catch (erro) {
    if (!(erro instanceof ErroRede)) throw erro;
    return { cidade, uf, coords: null };
  }
}
