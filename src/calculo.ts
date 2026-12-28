import type {
  Ambiente,
  Centavos,
  EntradaCalculo,
  Insumo,
  Linha,
  LinhaMaterial,
  Origem,
  Preco,
  Resultado,
  Superficie,
} from './tipos';

// Limites contra entrada absurda: acima deles o item vira pendência de dado.
const MAX_METROS = 10_000;
const MAX_AREA_M2 = 10_000_000;
const MAX_QUANTIDADE = 10_000_000;
const MAX_DEMAOS = 100;
const MAX_POR_M2 = 1_000;
const MAX_PCT = 1_000;
const MAX_CENTAVOS = 100_000_000_000;
const MAX_BUSCA_EMBALAGENS = 2_000_000;

// --- Frações exatas -------------------------------------------------------------------
// Dinheiro e quantidades não passam por ponto flutuante: 671,30 × 5% é 33,565 de
// verdade e arredonda (meio para cima) para 33,57.

export interface Fracao {
  n: bigint;
  d: bigint;
}

const ZERO: Fracao = { n: 0n, d: 1n };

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

const arredondar = (f: Fracao, casas: number): number =>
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
type Pender = (itemId: string, descricao: string, motivo: Pendencia['motivo']) => void;

// --- Área -----------------------------------------------------------------------------

/** Área líquida com 2 casas, ou null se as medidas não servem para a superfície. */
function areaLiquida(ambiente: Ambiente, superficie: Superficie): number | null {
  const m = ambiente.medidas;
  let bruta: Fracao;

  if (m.tipo === 'comodo') {
    const medidas = [m.comprimentoM, m.larguraM, m.peDireitoM];
    if (!medidas.every((x) => positivo(x, MAX_METROS))) return null;
    if (superficie === 'teto') {
      const teto = arredondar(vezes(fracao(m.comprimentoM), fracao(m.larguraM)), 2);
      return teto > 0 ? teto : null;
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
  const resultado = arredondar(liquida, 2);
  return resultado > 0 ? resultado : null;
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

  const linha: LinhaMaterial = {
    insumoId: insumo.id,
    descricao: insumo.nome,
    unidade: insumo.unidade,
    consumo,
    embalagens: [],
    subtotal: null,
    estimativa: false,
  };
  if (usadas.length === 0) {
    pender(insumo.id, `${insumo.nome}: falta o preço`, 'preco');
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
};

function linhaSimples(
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

export function calcular(e: EntradaCalculo): Resultado {
  const pendencias = new Map<string, Pendencia>();
  const pender: Pender = (itemId, descricao, motivo) => {
    pendencias.set(`${motivo}:${itemId}`, { itemId, descricao, motivo });
  };

  if (e.servicos.length === 0 && e.extras.length === 0) {
    pender('orcamento', 'Inclua ao menos um serviço ou item extra', 'dado');
  }

  const areas: Resultado['areas'] = [];
  const consumos = new Map<string, Fracao>();
  const horas = new Map<string, Fracao>();
  const porM2: Linha[] = [];
  const idsInsumos = new Set(e.insumos.map((i) => i.id));
  const idsFuncoes = new Set(e.funcoes.map((f) => f.id));

  for (const servico of e.servicos) {
    const ambiente = e.ambientes.find((a) => a.id === servico.ambienteId);
    // A superfície evita linhas idênticas para paredes e teto do mesmo cômodo.
    const local = ambiente && `${PREFIXO_SUPERFICIE[servico.superficie]}${ambiente.nome}`;
    const descricao = local ? `${servico.nome} - ${local}` : servico.nome;
    const area = ambiente ? areaLiquida(ambiente, servico.superficie) : null;
    if (area === null) {
      pender(servico.id, `${descricao}: confira as medidas e os vãos`, 'dado');
      continue;
    }
    areas.push({ servicoId: servico.id, areaM2: area });

    if (!positivo(servico.demaos, MAX_DEMAOS) || !positivo(servico.demaosPadrao, MAX_DEMAOS)) {
      pender(servico.id, `${descricao}: confira o número de demãos`, 'dado');
      continue;
    }
    const demaos = fracao(servico.demaos);
    const areaDemaos = vezes(fracao(area), demaos);

    for (const c of servico.consumos) {
      if (!positivo(c.porDemaoM2, MAX_POR_M2) || !idsInsumos.has(c.insumoId)) {
        pender(servico.id, `${descricao}: confira o consumo de material`, 'dado');
        continue;
      }
      acumular(consumos, c.insumoId, vezes(areaDemaos, fracao(c.porDemaoM2)));
    }

    if (servico.maoDeObra.modo === 'm2') {
      const rotulo = `${descricao} (mão de obra por m²)`;
      porM2.push(linhaSimples(servico.id, rotulo, area, 'm²', servico.maoDeObra.preco, pender));
      continue;
    }
    for (const h of servico.horas) {
      if (!naoNegativo(h.horasPorM2, MAX_POR_M2) || !idsFuncoes.has(h.funcaoId)) {
        pender(servico.id, `${descricao}: confira as horas de mão de obra`, 'dado');
        continue;
      }
      const total = dividir(vezes(areaDemaos, fracao(h.horasPorM2)), fracao(servico.demaosPadrao));
      acumular(horas, h.funcaoId, total);
    }
  }

  // Materiais: soma de todos os ambientes antes de converter em embalagens.
  const materiais: LinhaMaterial[] = [];
  for (const insumo of e.insumos) {
    const liquido = consumos.get(insumo.id);
    if (!liquido) continue;
    if (!naoNegativo(insumo.perdaPct, MAX_PCT)) {
      pender(insumo.id, `${insumo.nome}: confira a perda`, 'dado');
      continue;
    }
    const comPerda = vezes(liquido, dividir(somar(fracao(100), fracao(insumo.perdaPct)), fracao(100)));
    const consumo = arredondar(comPerda, 4);
    if (consumo === 0) continue;
    if (consumo > MAX_QUANTIDADE) {
      pender(insumo.id, `${insumo.nome}: quantidade grande demais`, 'dado');
      continue;
    }
    materiais.push(linhaMaterial(insumo, consumo, pender));
  }

  const maoDeObra: Linha[] = [];
  for (const funcao of e.funcoes) {
    const total = horas.get(funcao.id);
    if (!total) continue;
    const quantidade = arredondar(total, 2);
    if (quantidade === 0) continue;
    maoDeObra.push(
      linhaSimples(funcao.id, funcao.nome, quantidade, 'h', funcao.precoHora, pender),
    );
  }
  maoDeObra.push(...porM2);

  const extras: Linha[] = e.extras.map((x) => {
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

  const subtotalMateriais = somaConhecida(materiais);
  const subtotalMaoDeObra = somaConhecida(maoDeObra);
  const subtotalExtras = somaConhecida(extras);
  const custoDireto = subtotalMateriais + subtotalMaoDeObra + subtotalExtras;

  const taxa = (valor: number, nome: string, valido: boolean): Fracao => {
    if (valido) return dividir(fracao(valor), fracao(100));
    pender(`percentual:${nome}`, `Confira o percentual de ${nome}`, 'dado');
    return ZERO;
  };
  const { despesasPct, lucroPct, impostoPct } = e.percentuais;
  const taxaDespesas = taxa(despesasPct, 'despesas', naoNegativo(despesasPct, MAX_PCT));
  const taxaLucro = taxa(lucroPct, 'lucro', naoNegativo(lucroPct, MAX_PCT));
  const taxaImposto = taxa(
    impostoPct,
    'imposto',
    naoNegativo(impostoPct, MAX_PCT) && impostoPct < 100,
  );

  const despesas = inteiroMaisProximo(vezes(fracao(custoDireto), taxaDespesas));
  const lucro = inteiroMaisProximo(vezes(fracao(custoDireto + despesas), taxaLucro));
  const semImposto = custoDireto + despesas + lucro;
  // Imposto "por dentro": incide sobre o preço final.
  const parcial = inteiroMaisProximo(
    dividir(fracao(semImposto), subtrair(fracao(1), taxaImposto)),
  );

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
    lucro,
    imposto: parcial - semImposto,
    parcial,
    total: pendencias.size === 0 ? parcial : null,
    pendencias: [...pendencias.values()],
  };
}
