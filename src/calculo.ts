import { diasDeSecagem, ehFuncaoDeAjudante, planejar, quantas } from './equipe';
import { pinturaDoComodo } from './guia/diagnostico';
import type {
  Ambiente,
  Centavos,
  EntradaCalculo,
  Insumo,
  Linha,
  LinhaMaterial,
  Orcamento,
  Origem,
  Preco,
  Resultado,
  Servico,
  Superficie,
} from './tipos';

export interface MaterialPorCor extends LinhaMaterial {
  cor: string | null; // null sem divisão, '' a definir
  rotulo: string;
}

interface MaterialCalculado extends LinhaMaterial {
  cores?: MaterialPorCor[];
}

export interface ResultadoCalculo extends Resultado {
  materiais: MaterialCalculado[];
}

export function materiaisPorCor(r: Resultado): MaterialPorCor[] {
  return r.materiais.flatMap(
    (m: MaterialCalculado) => m.cores ?? [{ ...m, cor: null, rotulo: '' }],
  );
}

// Limites contra entrada absurda: acima deles o item vira pendência de dado.
const MAX_METROS = 10_000;
const MAX_AREA_M2 = 10_000_000;
const MAX_QUANTIDADE = 10_000_000;
const MAX_DEMAOS = 100;
const MAX_POR_M2 = 1_000;
const MAX_PCT = 1_000;
const MAX_CENTAVOS = 100_000_000_000;
const MAX_BUSCA_EMBALAGENS = 2_000_000;
const MAX_FATOR_HORAS = 2;
// Sem equipe, as horas fixas saem pelo preço destas funções.
const PINTOR = 'sinapi:88310';
const SERVENTE = 'sinapi:88316';

// --- Frações exatas -------------------------------------------------------------------
// Dinheiro e quantidades não passam por ponto flutuante: 671,30 × 5% é 33,565 de
// verdade e arredonda (meio para cima) para 33,57.

export interface Fracao {
  n: bigint;
  d: bigint;
}

const ZERO: Fracao = { n: 0n, d: 1n };
const UM: Fracao = { n: 1n, d: 1n };

/** Converte um número finito e não negativo pelo seu texto decimal. */
export function fracao(x: number): Fracao {
  const [mantissa = '0', expoente = '0'] = String(x).split('e');
  const [inteiro = '0', decimais = ''] = mantissa.split('.');
  const casas = decimais.length - Number(expoente);
  const n = BigInt(inteiro + decimais);
  return casas > 0 ? { n, d: 10n ** BigInt(casas) } : { n: n * 10n ** BigInt(-casas), d: 1n };
}

function reduzir(n: bigint, d: bigint): Fracao {
  let a = n < 0n ? -n : n;
  let b = d;
  while (b !== 0n) [a, b] = [b, a % b];
  return { n: n / a, d: d / a };
}

export const vezes = (a: Fracao, b: Fracao): Fracao => reduzir(a.n * b.n, a.d * b.d);
export const dividir = (a: Fracao, b: Fracao): Fracao => reduzir(a.n * b.d, a.d * b.n);
export const somar = (a: Fracao, b: Fracao): Fracao => reduzir(a.n * b.d + b.n * a.d, a.d * b.d);
const subtrair = (a: Fracao, b: Fracao): Fracao => reduzir(a.n * b.d - b.n * a.d, a.d * b.d);

/** Arredonda meio para cima uma fração não negativa. */
export const inteiroMaisProximo = (f: Fracao): number => Number((2n * f.n + f.d) / (2n * f.d));

/** Arredonda para cima uma fração não negativa. */
export const teto = (f: Fracao): number => Number((f.n + f.d - 1n) / f.d);

export const arredondar = (f: Fracao, casas: number): number =>
  inteiroMaisProximo(vezes(f, { n: 10n ** BigInt(casas), d: 1n })) / 10 ** casas;

// --- Validação ------------------------------------------------------------------------

const positivo = (x: number, maximo: number): boolean =>
  Number.isFinite(x) && x > 0 && x <= maximo;

const naoNegativo = (x: number, maximo: number): boolean =>
  Number.isFinite(x) && x >= 0 && x <= maximo;

const centavosValidos = (x: number): boolean => Number.isInteger(x) && x >= 0 && x <= MAX_CENTAVOS;

/** Preço sem valor ou sem origem conta como ausente. */
function precoUsavel(p: Preco): { centavos: Centavos; origem: Origem } | null {
  if (p.centavos === null || p.origem === null || !centavosValidos(p.centavos)) return null;
  return { centavos: p.centavos, origem: p.origem };
}

const precoInvalido = (p: Preco): boolean => p.centavos !== null && !centavosValidos(p.centavos);

type Pendencia = Resultado['pendencias'][number];
export type Pender = (itemId: string, descricao: string, motivo: Pendencia['motivo']) => void;

// --- Área -----------------------------------------------------------------------------

/**
 * Área líquida com 2 casas, ou null se as medidas não servem para a superfície. Vãos só
 * descontam de paredes e de panos.
 */
export function areaLiquida(ambiente: Ambiente, superficie: Superficie): number | null {
  const m = ambiente.medidas;
  const emM2 = (f: Fracao): number | null => {
    const area = arredondar(f, 2);
    return area > 0 ? area : null;
  };
  let bruta: Fracao;

  if (m.tipo === 'direto') {
    if (superficie === 'area') return null;
    const informada =
      superficie === 'paredes'
        ? m.paredesM2
        : superficie === 'piso'
          ? (m.pisoM2 ?? m.tetoM2)
          : m.tetoM2;
    if (informada === null || !positivo(informada, MAX_AREA_M2)) return null;
    return emM2(fracao(informada));
  }
  if (m.tipo === 'comodo') {
    const medidas = [m.comprimentoM, m.larguraM, m.peDireitoM];
    if (!medidas.every((x) => positivo(x, MAX_METROS))) return null;
    if (superficie === 'teto' || superficie === 'piso') {
      return emM2(vezes(fracao(m.comprimentoM), fracao(m.larguraM)));
    }
    if (superficie !== 'paredes') return null;
    const perimetro = vezes(fracao(2), somar(fracao(m.comprimentoM), fracao(m.larguraM)));
    bruta = vezes(perimetro, fracao(m.peDireitoM));
  } else {
    if (superficie !== 'area' || !positivo(m.areaM2, MAX_AREA_M2)) return null;
    bruta = fracao(m.areaM2);
  }

  let liquida = bruta;
  for (const vao of ambiente.vaos) {
    const medidas = [vao.larguraM, vao.alturaM, vao.quantidade];
    if (!medidas.every((x) => positivo(x, MAX_METROS))) return null;
    const area = vezes(vezes(fracao(vao.larguraM), fracao(vao.alturaM)), fracao(vao.quantidade));
    liquida = subtrair(liquida, area);
  }
  // Vãos maiores que a área bruta são erro de digitação: não zerar em silêncio.
  if (liquida.n <= 0n) return null;
  return emM2(liquida);
}

// --- Embalagens -----------------------------------------------------------------------

interface Opcao {
  tamanho: number;
  passo: number; // tamanho em décimos de milésimo da unidade (inteiro)
  centavos: Centavos;
  origem: Origem;
}

/**
 * Quantidades inteiras que cobrem `necessario` pelo menor custo; no empate, menor volume
 * e depois menos embalagens. Retorna null se os tamanhos exigirem uma busca grande demais.
 *
 * A busca é exata e não cresce com a quantidade: seja B a embalagem de menor preço por
 * unidade (a maior delas, no empate). Entre quaisquer `passo(B)` outras embalagens há um
 * grupo cujo volume é múltiplo de B e pode ser trocado por B sem piorar. Logo só é
 * preciso combinar as outras até `(passo(B) - 1) × maior outra` e completar com B.
 */
function menorCusto(necessario: number, opcoes: readonly Opcao[]): number[] | null {
  let divisor = 0;
  for (const o of opcoes) {
    let a = o.passo;
    while (a !== 0) [divisor, a] = [a, divisor % a];
  }
  const passos = opcoes.map((o) => o.passo / divisor);
  const precos = opcoes.map((o) => o.centavos);
  const meta = Math.ceil(necessario / divisor);

  let base = 0;
  for (let i = 1; i < opcoes.length; i++) {
    const atual = BigInt(precos[i] ?? 0) * BigInt(passos[base] ?? 1);
    const melhor = BigInt(precos[base] ?? 0) * BigInt(passos[i] ?? 1);
    if (atual < melhor || (atual === melhor && (passos[i] ?? 0) > (passos[base] ?? 0))) base = i;
  }
  const passoBase = passos[base] ?? 1;
  const precoBase = precos[base] ?? 0;
  const outras = opcoes.map((_, i) => i).filter((i) => i !== base);
  const maiorOutra = Math.max(0, ...outras.map((i) => passos[i] ?? 0));
  const limite = Math.min((passoBase - 1) * maiorOutra, meta + maiorOutra);
  if (limite > MAX_BUSCA_EMBALAGENS) return null;

  // Para cada volume exato formado só pelas outras embalagens: menor custo e contagem.
  const custo = new Array<number>(limite + 1).fill(Infinity);
  const itens = new Array<number>(limite + 1).fill(0);
  const ultima = new Array<number>(limite + 1).fill(-1);
  custo[0] = 0;
  for (let v = 1; v <= limite; v++) {
    for (const i of outras) {
      const passo = passos[i] ?? 0;
      if (passo > v) continue;
      const c = (custo[v - passo] ?? Infinity) + (precos[i] ?? 0);
      const n = (itens[v - passo] ?? 0) + 1;
      const atual = custo[v] ?? Infinity;
      if (c < atual || (c === atual && n < (itens[v] ?? 0))) {
        custo[v] = c;
        itens[v] = n;
        ultima[v] = i;
      }
    }
  }

  let melhor = { custo: Infinity, volume: Infinity, itens: Infinity, v: 0, nBase: 0 };
  for (let v = 0; v <= limite; v++) {
    const custoOutras = custo[v] ?? Infinity;
    if (custoOutras === Infinity) continue;
    const nBase = Math.max(0, Math.ceil((meta - v) / passoBase));
    const c = {
      custo: custoOutras + nBase * precoBase,
      volume: v + nBase * passoBase,
      itens: (itens[v] ?? 0) + nBase,
      v,
      nBase,
    };
    const diferenca =
      c.custo - melhor.custo || c.volume - melhor.volume || c.itens - melhor.itens;
    if (diferenca < 0) melhor = c;
  }

  const quantidades = new Array<number>(opcoes.length).fill(0);
  quantidades[base] = melhor.nBase;
  let v = melhor.v;
  while (v > 0) {
    const i = ultima[v] ?? base;
    quantidades[i] = (quantidades[i] ?? 0) + 1;
    v -= passos[i] ?? v;
  }
  return quantidades;
}

function linhaMaterial(insumo: Insumo, consumo: number, pender: Pender): LinhaMaterial {
  const linha: LinhaMaterial = {
    insumoId: insumo.id,
    descricao: insumo.nome,
    unidade: insumo.unidade,
    consumo,
    embalagens: [],
    subtotal: null,
    estimativa: false,
    fornecedor: insumo.fornecedor ?? 'profissional',
  };
  // Do cliente: só a quantidade. Não soma nem pede preço.
  if (linha.fornecedor === 'cliente') return linha;

  const comPreco: Opcao[] = [];
  for (const embalagem of insumo.embalagens) {
    // Milésimos de unidade, arredondando para baixo: nunca prometer mais do que a lata tem.
    const milesimos = positivo(embalagem.tamanho, MAX_QUANTIDADE)
      ? Math.floor(arredondar(fracao(embalagem.tamanho), 6) * 1000 + 1e-6)
      : 0;
    if (milesimos < 1) {
      pender(insumo.id, `${insumo.nome}: tamanho de embalagem inválido`, 'dado');
      continue;
    }
    if (precoInvalido(embalagem.preco)) {
      pender(insumo.id, `${insumo.nome}: preço inválido`, 'dado');
    }
    const preco = precoUsavel(embalagem.preco);
    if (preco) comPreco.push({ tamanho: embalagem.tamanho, passo: milesimos * 10, ...preco });
  }

  // Havendo preço de outra origem, o de referência (estimativa por unidade) é ignorado.
  const reais = comPreco.filter((o) => o.origem.tipo !== 'referencia');
  const usadas = (reais.length > 0 ? reais : comPreco).sort((a, b) => b.passo - a.passo);

  if (usadas.length === 0) {
    // O que já tem continua no preço; sem preço conhecido, conta zero e não trava.
    if (linha.fornecedor === 'jatem') linha.subtotal = 0;
    else pender(insumo.id, `${insumo.nome}: falta o preço`, 'preco');
    return linha;
  }

  const quantidades = menorCusto(inteiroMaisProximo(vezes(fracao(consumo), fracao(10_000))), usadas);
  if (!quantidades) {
    pender(insumo.id, `${insumo.nome}: confira os tamanhos das embalagens`, 'dado');
    return linha;
  }

  let subtotal = 0;
  usadas.forEach((o, i) => {
    const quantidade = quantidades[i] ?? 0;
    if (quantidade === 0) return;
    linha.embalagens.push({
      tamanho: o.tamanho,
      quantidade,
      precoUnitario: o.centavos,
      subtotal: quantidade * o.centavos,
      origem: o.origem,
    });
    subtotal += quantidade * o.centavos;
    if (o.origem.tipo === 'referencia') linha.estimativa = true;
  });
  linha.subtotal = subtotal;
  return linha;
}

// --- Cálculo --------------------------------------------------------------------------

const PREFIXO_SUPERFICIE: Record<Superficie, string> = {
  paredes: 'paredes de ',
  teto: 'teto de ',
  area: '',
  piso: 'piso de ',
};

export function linhaSimples(
  id: string,
  descricao: string,
  quantidade: number,
  unidade: string,
  preco: Preco,
  pender: Pender,
): Linha {
  const usavel = precoUsavel(preco);
  if (!usavel) {
    pender(id, `${descricao}: falta o preço`, precoInvalido(preco) ? 'dado' : 'preco');
    return { id, descricao, quantidade, unidade, precoUnitario: null, subtotal: null };
  }
  const subtotal = inteiroMaisProximo(vezes(fracao(quantidade), fracao(usavel.centavos)));
  return { id, descricao, quantidade, unidade, precoUnitario: usavel.centavos, subtotal };
}

const somaConhecida = (linhas: readonly { subtotal: Centavos | null }[]): Centavos =>
  linhas.reduce((total, linha) => total + (linha.subtotal ?? 0), 0);

function acumular(mapa: Map<string, Fracao>, chave: string, valor: Fracao): void {
  mapa.set(chave, somar(mapa.get(chave) ?? ZERO, valor));
}

const pctDeIncerteza = (ambiente: Ambiente, servico: Servico): number => {
  const { incerteza } = ambiente;
  if (!incerteza) return 0;
  const doPiso = servico.superficie === 'teto' || servico.superficie === 'piso';
  return doPiso ? incerteza.tetoPct : incerteza.paredesPct;
};

/** Em cada ambiente com serviço, o piso; sem ele, as paredes ou o pano. Diz quantos cabem. */
function areaDeTrabalho(e: EntradaCalculo): Fracao {
  let total = ZERO;
  for (const ambiente of e.ambientes) {
    if (!e.servicos.some((s) => s.ambienteId === ambiente.id)) continue;
    const area =
      areaLiquida(ambiente, 'piso') ??
      areaLiquida(ambiente, 'paredes') ??
      areaLiquida(ambiente, 'area') ??
      0;
    total = somar(total, fracao(area));
  }
  return total;
}

export const tintaDeParedeOuTeto = (id: string): boolean =>
  id === 'sinapi:7356' || id === 'sinapi:35692';

interface ConsumoDaCor {
  cor: string;
  locais: Set<string>;
  liquido: Fracao;
}

function juntarEmbalagens(cores: MaterialPorCor[]): LinhaMaterial['embalagens'] {
  const porTamanho = new Map<number, LinhaMaterial['embalagens'][number]>();
  for (const cor of cores) {
    for (const lata of cor.embalagens) {
      const soma = porTamanho.get(lata.tamanho);
      if (soma) {
        soma.quantidade += lata.quantidade;
        soma.subtotal += lata.subtotal;
      } else porTamanho.set(lata.tamanho, { ...lata });
    }
  }
  return [...porTamanho.values()].sort((a, b) => b.tamanho - a.tamanho);
}

function acumularCor(cores: Map<string, ConsumoDaCor>, o: Orcamento, s: Servico, qtd: Fracao) {
  const local = s.superficie === 'teto' ? 'teto' : 'parede';
  const externa = o.guia?.externas.find((a) => a.id === s.ambienteId);
  const pintura = pinturaDoComodo(o, s.ambienteId);
  const nome = externa
    ? externa.diagnostico?.corNova?.trim()
    : local === 'teto' ? pintura.teto : pintura.paredes;
  const cor = /^branc[ao]$/iu.test(nome ?? '') ? 'branca' : (nome ?? '');
  const chave = cor.toLocaleLowerCase('pt-BR');
  const item = cores.get(chave) ?? { cor, locais: new Set<string>(), liquido: ZERO };
  item.locais.add(local);
  item.liquido = somar(item.liquido, qtd);
  cores.set(chave, item);
}

/** O que o cálculo tira das respostas, numa escala de áreas (1, ou 1 + incerteza). */
function custear(e: EntradaCalculo | Orcamento, escala: Fracao, pender: Pender) {
  const { equipe } = e;
  const horasFixas = e.horasFixas ?? [];
  if (e.servicos.length === 0 && e.extras.length === 0 && horasFixas.length === 0) {
    pender('orcamento', 'Inclua ao menos um serviço ou item extra', 'dado');
  }

  const areas: Resultado['areas'] = [];
  const consumos = new Map<string, Fracao>();
  const porCor = new Map<string, Map<string, ConsumoDaCor>>();
  const horas = new Map<string, Fracao>();
  const horasPorServico: Resultado['horasPorServico'] = [];
  const porM2: Linha[] = [];
  const idsInsumos = new Set(e.insumos.map((i) => i.id));
  const idsFuncoes = new Set(e.funcoes.map((f) => f.id));
  const semAjudante = equipe !== undefined && quantas(equipe, 'ajudante') === 0;
  let somaAreas = ZERO;
  let somaIncerteza = ZERO;

  for (const servico of e.servicos) {
    const ambiente = e.ambientes.find((a) => a.id === servico.ambienteId);
    // A superfície evita linhas idênticas para paredes e teto do mesmo cômodo.
    const local = ambiente && `${PREFIXO_SUPERFICIE[servico.superficie]}${ambiente.nome}`;
    const descricao = local ? `${servico.nome} - ${local}` : servico.nome;
    const liquida = ambiente ? areaLiquida(ambiente, servico.superficie) : null;
    if (!ambiente || liquida === null) {
      pender(servico.id, `${descricao}: confira as medidas e os vãos`, 'dado');
      continue;
    }
    const parte = servico.parteArea ?? 1;
    if (!positivo(parte, 1)) {
      pender(servico.id, `${descricao}: confira a parte da área`, 'dado');
      continue;
    }
    const area = vezes(vezes(fracao(liquida), fracao(parte)), escala);
    const areaM2 = arredondar(area, 2);
    areas.push({ servicoId: servico.id, areaM2 });

    const pct = pctDeIncerteza(ambiente, servico);
    if (naoNegativo(pct, 100)) {
      somaAreas = somar(somaAreas, area);
      somaIncerteza = somar(somaIncerteza, vezes(area, fracao(pct)));
    } else {
      pender(servico.id, `${descricao}: confira a incerteza das medidas`, 'dado');
    }

    if (!positivo(servico.demaos, MAX_DEMAOS) || !positivo(servico.demaosPadrao, MAX_DEMAOS)) {
      pender(servico.id, `${descricao}: confira o número de demãos`, 'dado');
      continue;
    }
    const areaDemaos = vezes(area, fracao(servico.demaos));

    for (const c of servico.consumos) {
      if (!positivo(c.porDemaoM2, MAX_POR_M2) || !idsInsumos.has(c.insumoId)) {
        pender(servico.id, `${descricao}: confira o consumo de material`, 'dado');
        continue;
      }
      const qtd = vezes(areaDemaos, fracao(c.porDemaoM2));
      acumular(consumos, c.insumoId, qtd);
      if ('guia' in e && e.guia && tintaDeParedeOuTeto(c.insumoId)) {
        const cores = porCor.get(c.insumoId) ?? new Map<string, ConsumoDaCor>();
        acumularCor(cores, e, servico, qtd);
        porCor.set(c.insumoId, cores);
      }
    }

    if (servico.maoDeObra.modo === 'm2') {
      const rotulo = `${descricao} (mão de obra por m²)`;
      porM2.push(linhaSimples(servico.id, rotulo, areaM2, 'm²', servico.maoDeObra.preco, pender));
      continue;
    }
    const fator = servico.fatorHoras ?? 1;
    if (!(fator >= 1 && fator <= MAX_FATOR_HORAS)) {
      pender(servico.id, `${descricao}: confira a dificuldade`, 'dado');
      continue;
    }
    let pintor = ZERO;
    let ajudante = ZERO;
    for (const h of servico.horas) {
      if (!naoNegativo(h.horasPorM2, MAX_POR_M2) || !idsFuncoes.has(h.funcaoId)) {
        pender(servico.id, `${descricao}: confira as horas de mão de obra`, 'dado');
        continue;
      }
      const base = dividir(vezes(areaDemaos, fracao(h.horasPorM2)), fracao(servico.demaosPadrao));
      const total = vezes(base, fracao(fator));
      acumular(horas, h.funcaoId, total);
      if (ehFuncaoDeAjudante(h.funcaoId) && !semAjudante) ajudante = somar(ajudante, total);
      else pintor = somar(pintor, total);
    }
    horasPorServico.push({
      servicoId: servico.id,
      pintor: arredondar(pintor, 2),
      ajudante: arredondar(ajudante, 2),
    });
  }

  for (const fixa of horasFixas) {
    const partes = [
      [PINTOR, fixa.horasPintor],
      [SERVENTE, fixa.horasAjudante],
    ] as const;
    for (const [funcaoId, quantidade] of partes) {
      if (!naoNegativo(quantidade, MAX_QUANTIDADE)) {
        pender(fixa.id, `${fixa.descricao}: confira as horas`, 'dado');
      } else if (quantidade > 0) {
        if (!equipe && !idsFuncoes.has(funcaoId)) {
          const nome = funcaoId === PINTOR ? 'pintor' : 'servente';
          pender(fixa.id, `${fixa.descricao}: falta o preço da hora de ${nome}`, 'dado');
        }
        acumular(horas, funcaoId, fracao(quantidade));
      }
    }
  }

  // Ambientes da mesma cor compartilham as latas, cores diferentes não.
  const materiais: MaterialCalculado[] = [];
  for (const insumo of e.insumos) {
    const liquido = consumos.get(insumo.id);
    if (!liquido) continue;
    if (!naoNegativo(insumo.perdaPct, MAX_PCT)) {
      pender(insumo.id, `${insumo.nome}: confira a perda`, 'dado');
      continue;
    }
    const fator = dividir(somar(fracao(100), fracao(insumo.perdaPct)), fracao(100));
    const consumo = arredondar(vezes(liquido, fator), 4);
    if (consumo === 0) continue;
    if (consumo > MAX_QUANTIDADE) {
      pender(insumo.id, `${insumo.nome}: quantidade grande demais`, 'dado');
      continue;
    }
    const grupos = porCor.get(insumo.id);
    if (!grupos) {
      materiais.push(linhaMaterial(insumo, consumo, pender));
      continue;
    }
    const cores: MaterialPorCor[] = [];
    const ordenados = [...grupos.values()].sort(
      (a, b) => Number(b.locais.has('parede')) - Number(a.locais.has('parede')),
    );
    for (const grupo of ordenados) {
      const litros = arredondar(vezes(grupo.liquido, fator), 4);
      if (litros === 0) continue;
      const locais = ['parede', 'teto'].filter((l) => grupo.locais.has(l)).join(' e ');
      cores.push({
        ...linhaMaterial(insumo, litros, pender),
        cor: grupo.cor,
        rotulo: `${locais}: ${grupo.cor || 'cor a definir'}`,
      });
    }
    const primeira = cores[0];
    if (!primeira) continue;
    materiais.push({
      insumoId: insumo.id,
      descricao: insumo.nome,
      unidade: insumo.unidade,
      fornecedor: primeira.fornecedor,
      consumo,
      embalagens: juntarEmbalagens(cores),
      subtotal: cores.some((c) => c.subtotal === null) ? null : somaConhecida(cores),
      estimativa: cores.some((c) => c.estimativa),
      cores,
    });
  }

  // Com equipe, o que se paga são diárias: o preço por hora não entra.
  let plano: ReturnType<typeof planejar> | null = null;
  const maoDeObra: Linha[] = [];
  if (equipe) {
    let horasPintor = ZERO;
    let horasAjudante = ZERO;
    for (const [funcaoId, total] of horas) {
      if (ehFuncaoDeAjudante(funcaoId) && !semAjudante) {
        horasAjudante = somar(horasAjudante, total);
      } else {
        horasPintor = somar(horasPintor, total);
      }
    }
    const obra = {
      horasPintor,
      horasAjudante,
      areaTrabalhoM2: areaDeTrabalho(e),
      secagem: diasDeSecagem(e.servicos),
      temDeslocamento: e.extras.some(
        (x) => x.catalogoId === 'deslocamento' || x.deslocamento !== undefined,
      ),
    };
    plano = planejar(equipe, obra, pender);
    maoDeObra.push(...plano.maoDeObra);
  } else {
    for (const funcao of e.funcoes) {
      const total = horas.get(funcao.id);
      if (!total) continue;
      const quantidade = arredondar(total, 2);
      if (quantidade === 0) continue;
      maoDeObra.push(
        linhaSimples(funcao.id, funcao.nome, quantidade, 'h', funcao.precoHora, pender),
      );
    }
  }
  maoDeObra.push(...porM2);

  const visitas = plano?.prazo.visitas ?? 0;
  const extras: Linha[] = e.extras.map((original) => {
    const x = original.porVisita && visitas > 0 ? { ...original, quantidade: visitas } : original;
    const unidade = x.unidade?.trim() || 'un';
    const semDescricao = x.descricao.trim() === '';
    const nome = semDescricao ? 'Item extra' : x.descricao;
    const quantidadeValida = positivo(x.quantidade, MAX_QUANTIDADE);
    const problemas = [
      ...(semDescricao ? ['a descrição'] : []),
      ...(quantidadeValida ? [] : ['a quantidade']),
    ];
    if (problemas.length > 0) {
      pender(x.id, `${nome}: informe ${problemas.join(' e ')}`, 'dado');
    }
    if (!quantidadeValida) {
      return {
        id: x.id,
        descricao: x.descricao,
        quantidade: x.quantidade,
        unidade,
        precoUnitario: precoUsavel(x.preco)?.centavos ?? null,
        subtotal: null,
      };
    }
    const linha = linhaSimples(x.id, nome, x.quantidade, unidade, x.preco, pender);
    return { ...linha, descricao: x.descricao };
  });
  extras.push(...(plano?.gastos ?? []));

  const subtotalMateriais = somaConhecida(materiais);
  const subtotalMaoDeObra = somaConhecida(maoDeObra);
  const subtotalExtras = somaConhecida(extras);
  const custoDireto = subtotalMateriais + subtotalMaoDeObra + subtotalExtras;

  const taxa = (valor: number, nome: string, valido: boolean): Fracao => {
    if (valido) return dividir(fracao(valor), fracao(100));
    pender(`percentual:${nome}`, `Confira o percentual de ${nome}`, 'dado');
    return ZERO;
  };
  const { despesasPct, lucroPct, impostoPct, reservaPct = 0 } = e.percentuais;
  const taxaDespesas = taxa(despesasPct, 'despesas', naoNegativo(despesasPct, MAX_PCT));
  const taxaReserva = taxa(reservaPct, 'reserva', naoNegativo(reservaPct, MAX_PCT));
  const taxaLucro = taxa(lucroPct, 'lucro', naoNegativo(lucroPct, MAX_PCT));
  const taxaImposto = taxa(
    impostoPct,
    'imposto',
    naoNegativo(impostoPct, MAX_PCT) && impostoPct < 100,
  );

  // Despesas do negócio: o valor cadastrado por dia ou o percentual, nunca os dois.
  const despesasDia = equipe?.despesasDia ?? 0;
  if (despesasDia !== 0 && !centavosValidos(despesasDia)) {
    pender('equipe:despesas', 'Confira as despesas mensais', 'dado');
  }
  const despesas =
    // Obra sem dias (só por m² ou extras) zeraria as despesas: aí vale o percentual.
    plano && plano.prazo.dias > 0 && despesasDia > 0 && centavosValidos(despesasDia)
      ? inteiroMaisProximo(vezes(fracao(despesasDia), fracao(plano.prazo.dias)))
      : inteiroMaisProximo(vezes(fracao(custoDireto), taxaDespesas));
  const reserva = inteiroMaisProximo(vezes(fracao(custoDireto), taxaReserva));

  // Imposto "por dentro": incide sobre o preço final.
  const comImposto = (valor: number): Centavos =>
    inteiroMaisProximo(dividir(fracao(valor), subtrair(UM, taxaImposto)));
  const comLucro = (custo: number): number =>
    custo + inteiroMaisProximo(vezes(fracao(custo), taxaLucro));
  const semImposto = comLucro(custoDireto + reserva + despesas);
  const lucro = semImposto - (custoDireto + reserva + despesas);

  return {
    areas,
    materiais,
    maoDeObra,
    extras,
    subtotalMateriais,
    subtotalMaoDeObra,
    subtotalExtras,
    custoDireto,
    despesas,
    reserva,
    lucro,
    imposto: comImposto(semImposto) - semImposto,
    minimo: comImposto(custoDireto + despesas),
    semReserva: comImposto(comLucro(custoDireto + despesas)),
    recomendado: comImposto(semImposto),
    incerteza: somaAreas.n > 0n ? dividir(somaIncerteza, somaAreas) : ZERO, // em %
    horasPorServico,
    prazo: plano?.prazo ?? null,
  };
}

export function calcular(e: EntradaCalculo | Orcamento): ResultadoCalculo {
  const pendencias = new Map<string, Pendencia>();
  const pender: Pender = (itemId, descricao, motivo) => {
    pendencias.set(`${motivo}:${itemId}`, { itemId, descricao, motivo });
  };

  const { semReserva, incerteza, recomendado, ...resto } = custear(e, UM, pender);
  // O alto da faixa é a mesma conta com as áreas maiores; as pendências são as de cima.
  const ate =
    incerteza.n > 0n
      ? custear(e, somar(UM, dividir(incerteza, fracao(100))), () => undefined).recomendado
      : recomendado;

  const valorFinal = e.valorFinal ?? null;
  if (valorFinal !== null && !centavosValidos(valorFinal)) {
    pender('valorFinal', 'Confira o valor final', 'dado');
  }
  const parcial = valorFinal !== null && centavosValidos(valorFinal) ? valorFinal : recomendado;

  return {
    ...resto,
    recomendado,
    faixa: { de: semReserva, ate },
    incertezaPct: arredondar(incerteza, 2),
    parcial,
    total: pendencias.size === 0 ? parcial : null,
    pendencias: [...pendencias.values()],
  };
}
