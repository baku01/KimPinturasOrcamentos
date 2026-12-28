import dados from '../docs/pesquisa/dados-referencia.json';
import type {
  Ambiente,
  Extra,
  Funcao,
  Insumo,
  Orcamento,
  Origem,
  Preco,
  Prestador,
  Regiao,
  Servico,
  Superficie,
  Unidade,
} from './tipos';

export interface ServicoCatalogo {
  id: string;
  nome: string;
  categoria: 'acabamento' | 'preparo';
  demaosPadrao: number;
}

// Nomes mostrados ao pintor e ao cliente, no lugar da descrição técnica do SINAPI. Mantêm o
// que muda o preço (linha premium ou standard, base, tipo); o id continua com o código.
export const NOMES_SERVICO: Record<string, string> = {
  'pintura-parede-interna': 'Pintura de parede interna (premium)',
  'pintura-teto': 'Pintura de teto (premium)',
  'pintura-parede-externa': 'Pintura de parede externa de casa (premium)',
  'selador-interno': 'Selador acrílico em parede interna',
  'selador-externo': 'Selador acrílico em parede externa de casa',
  'massa-corrida': 'Massa corrida em parede interna, com lixamento',
  'massa-acrilica': 'Massa acrílica em parede externa de casa, com lixamento',
  'textura-interna': 'Textura acrílica lisa em parede interna',
  'textura-externa': 'Textura acrílica em parede externa de casa, uma cor',
  'esmalte-madeira': 'Esmalte sintético acetinado em madeira',
  'lixamento-madeira': 'Lixamento de madeira',
  'fundo-madeira': 'Fundo nivelador sintético branco em madeira',
  'esmalte-metal': 'Esmalte sintético acetinado em metal (exceto vigas e perfis)',
  'lixamento-metal': 'Lixamento manual de metal',
  'fundo-metal': 'Zarcão (antiferrugem) em metal',
  'verniz-madeira': 'Verniz em madeira, interno e externo',
  'pintura-piso': 'Pintura de piso com tinta acrílica premium e selador',
  impermeabilizante: 'Impermeabilização com argamassa polimérica',
};

export const NOMES_INSUMO: Record<number, string> = {
  135: 'Argamassa impermeabilizante semiflexível, dois componentes',
  3767: 'Lixa nº 120 para parede e madeira',
  3768: 'Lixa nº 150 para ferro',
  5318: 'Aguarrás (diluente)',
  6085: 'Selador acrílico premium fosco, interno e externo',
  7307: 'Zarcão (fundo antiferrugem para ferro)',
  7311: 'Esmalte sintético premium acetinado',
  7348: 'Tinta acrílica premium para piso',
  7356: 'Tinta acrílica premium branca fosca',
  10481: 'Verniz marítimo premium brilhante, com filtro solar',
  12815: 'Fita crepe de 25 mm, rolo de 50 m',
  35692: 'Tinta acrílica standard branca',
  38877: 'Massa acrílica premium para textura lisa',
  43626: 'Massa corrida para área interna',
  43651: 'Massa acrílica para área interna e externa',
  43653: 'Fundo nivelador sintético branco fosco para madeira',
};

export const NOMES_FUNCAO: Record<number, string> = {
  88243: 'Ajudante especializado',
  88270: 'Impermeabilizador',
  88310: 'Pintor',
  88316: 'Servente',
};

export const CATALOGO: ServicoCatalogo[] = dados.servicos.map((s) => ({
  id: s.id,
  nome: NOMES_SERVICO[s.id] ?? s.nome,
  categoria: s.categoria === 'preparo' ? 'preparo' : 'acabamento',
  demaosPadrao: s.demaos_padrao,
}));

const NOMES_PRESET: Record<string, string> = {
  'parede-nova-interna': 'Parede interna nova',
  'repintura-parede-interna': 'Repintura de parede interna',
  'parede-nova-externa': 'Parede externa nova',
  madeira: 'Esmalte em madeira',
  metal: 'Esmalte em metal',
};

export const PRESETS: { id: string; nome: string; servicos: string[] }[] = dados.presets.map(
  (p) => ({ id: p.id, nome: NOMES_PRESET[p.id] ?? p.id, servicos: [...p.servicos] }),
);

export const REFERENCIA: { fonte: string; mes: string; url: string } = {
  fonte: 'SINAPI/Caixa/IBGE, sem desoneração',
  mes: dados.meta.sinapi.referencia,
  url: dados.meta.sinapi.url,
};

const UNIDADES: Record<string, Unidade> = { L: 'L', KG: 'kg', UN: 'un' };

const idSinapi = (codigo: number): string => `sinapi:${String(codigo)}`;

const semPreco = (): Preco => ({ centavos: null, origem: null });

function origemReferencia(uf: string): Origem {
  const [ano = '', mes = ''] = REFERENCIA.mes.split('-');
  return {
    tipo: 'referencia',
    fonte: `SINAPI ${mes}/${ano} ${uf}, sem desoneração (tabela de referência)`,
    url: REFERENCIA.url,
    data: dados.meta.sinapi.emissao,
  };
}

function daUf<T>(porUf: Record<string, T> | undefined, uf: string): T | undefined {
  return porUf && Object.keys(porUf).includes(uf) ? porUf[uf] : undefined;
}

/** Preço SINAPI em reais para Preco em centavos; sem UF ou sem preço publicado, pendente. */
function precoDeReferencia(reais: number | null | undefined, uf: string | null): Preco {
  if (uf === null || typeof reais !== 'number') return semPreco();
  return { centavos: Math.round(reais * 100), origem: origemReferencia(uf) };
}

function precoDoInsumo(insumoId: string, uf: string | null): Preco {
  const insumo = dados.insumos.find((i) => idSinapi(i.sinapi_codigo) === insumoId);
  return precoDeReferencia(uf === null ? null : daUf<number | null>(insumo?.preco_unitario_brl, uf), uf);
}

function precoDaFuncao(funcaoId: string, uf: string | null): Preco {
  const funcao = dados.mao_de_obra.find((m) => idSinapi(m.sinapi_codigo) === funcaoId);
  return precoDeReferencia(uf === null ? null : daUf<{ custo: number | null }>(funcao?.custo_por_uf, uf)?.custo, uf);
}

export function novoOrcamento(hoje: string, prestador?: Prestador): Orcamento {
  const { despesas_pct, imposto_pct, lucro_pct } = dados.percentuais_padrao;
  return {
    versao: 1,
    id: crypto.randomUUID(),
    criadoEm: hoje,
    atualizadoEm: hoje,
    prestador: prestador ? { ...prestador } : { nome: '', documento: '', contato: '' },
    cliente: { nome: '', contato: '', enderecoObra: '' },
    regiao: null,
    validadeDias: 10,
    condicoesPagamento: '',
    inicioPrevisto: '',
    terminoPrevisto: '',
    observacoes: '',
    ambientes: [],
    servicos: [],
    insumos: [],
    funcoes: [],
    extras: [],
    percentuais: {
      despesasPct: despesas_pct.valor,
      impostoPct: imposto_pct.valor,
      lucroPct: lucro_pct.valor,
    },
  };
}

// --- Onde cada serviço se aplica --------------------------------------------------------

interface Aplicacao {
  superficies: Superficie[];
  ambiente: 'interno' | 'externo' | 'qualquer';
}

// 'area' nos internos de parede: também se mede a parede direto pela área.
const APLICACOES: Record<string, Aplicacao> = {
  'pintura-parede-interna': { superficies: ['paredes', 'area'], ambiente: 'interno' },
  'pintura-teto': { superficies: ['teto'], ambiente: 'interno' },
  'pintura-parede-externa': { superficies: ['area'], ambiente: 'externo' },
  'selador-interno': { superficies: ['paredes', 'teto', 'area'], ambiente: 'interno' },
  'selador-externo': { superficies: ['area'], ambiente: 'externo' },
  'massa-corrida': { superficies: ['paredes', 'teto', 'area'], ambiente: 'interno' },
  'massa-acrilica': { superficies: ['area'], ambiente: 'externo' },
  'textura-interna': { superficies: ['paredes', 'area'], ambiente: 'interno' },
  'textura-externa': { superficies: ['area'], ambiente: 'externo' },
  'esmalte-madeira': { superficies: ['area'], ambiente: 'qualquer' },
  'lixamento-madeira': { superficies: ['area'], ambiente: 'qualquer' },
  'fundo-madeira': { superficies: ['area'], ambiente: 'qualquer' },
  'esmalte-metal': { superficies: ['area'], ambiente: 'qualquer' },
  'lixamento-metal': { superficies: ['area'], ambiente: 'qualquer' },
  'fundo-metal': { superficies: ['area'], ambiente: 'qualquer' },
  'verniz-madeira': { superficies: ['area'], ambiente: 'qualquer' },
  'pintura-piso': { superficies: ['area'], ambiente: 'qualquer' },
  impermeabilizante: { superficies: ['area'], ambiente: 'qualquer' },
};

/** Serviço desconhecido não se aplica a nenhuma superfície. */
export function superficiesDoServico(catalogoId: string): Aplicacao {
  const aplicacao = Object.keys(APLICACOES).includes(catalogoId)
    ? APLICACOES[catalogoId]
    : undefined;
  return aplicacao
    ? { superficies: [...aplicacao.superficies], ambiente: aplicacao.ambiente }
    : { superficies: [], ambiente: 'qualquer' };
}

// --- Extras sugeridos -------------------------------------------------------------------

export const EXTRAS_SUGERIDOS: { id: string; nome: string; unidade: string }[] = [
  { id: 'andaime-fachada-aluguel', nome: 'Aluguel de andaime de fachada', unidade: 'm² x mês' },
  { id: 'andaime-fachada-montagem', nome: 'Montagem e desmontagem de andaime de fachada', unidade: 'm²' },
  { id: 'andaime-torre-aluguel', nome: 'Aluguel de andaime de torre', unidade: 'm de altura x mês' },
  { id: 'andaime-torre-montagem', nome: 'Montagem e desmontagem de andaime de torre', unidade: 'm de altura' },
  { id: 'deslocamento', nome: 'Deslocamento', unidade: 'dia' },
];

// Aluguel é insumo do SINAPI; montagem é composição. Deslocamento não tem referência.
const ALUGUEIS: Record<string, number> = {
  'andaime-fachada-aluguel': 20193,
  'andaime-torre-aluguel': 10527,
};
const MONTAGENS: Record<string, number> = {
  'andaime-fachada-montagem': 97063,
  'andaime-torre-montagem': 97064,
};

const temReferencia = (extraId: string): boolean =>
  Object.keys(ALUGUEIS).includes(extraId) || Object.keys(MONTAGENS).includes(extraId);

function precoDoExtra(extraId: string, uf: string | null): Preco {
  if (uf === null || !temReferencia(extraId)) return semPreco();
  const codigo = ALUGUEIS[extraId] ?? MONTAGENS[extraId];
  const item = dados.extras.find((e) => e.sinapi_codigo === codigo);
  if (!item) return semPreco();
  const reais =
    'preco_unitario_brl' in item
      ? daUf<number | null>(item.preco_unitario_brl, uf)
      : daUf<{ custo: number | null }>(item.custo_por_uf, uf)?.custo;
  return precoDeReferencia(reais, uf);
}

/** A quantidade nasce 0 (pendente): não há como adivinhar área de andaime ou dias. */
export function novoExtra(extraId: string, uf: string | null): Extra {
  const sugerido = EXTRAS_SUGERIDOS.find((e) => e.id === extraId);
  if (!sugerido) throw new Error(`Extra desconhecido: ${extraId}`);
  return {
    id: crypto.randomUUID(),
    catalogoId: sugerido.id,
    descricao: sugerido.nome,
    unidade: sugerido.unidade,
    quantidade: 0,
    preco: precoDoExtra(sugerido.id, uf),
  };
}

// Cômodo tem paredes e teto; os demais ambientes têm só a área informada.
const aceita = (ambiente: Ambiente, superficie: Superficie): boolean =>
  ambiente.medidas.tipo === 'comodo' ? superficie !== 'area' : superficie === 'area';

export function adicionarServico(
  o: Orcamento,
  catalogoId: string,
  ambienteId: string,
  superficie: Superficie,
): Orcamento {
  const definicao = dados.servicos.find((s) => s.id === catalogoId);
  const ambiente = o.ambientes.find((a) => a.id === ambienteId);
  if (!definicao || !ambiente || !aceita(ambiente, superficie)) return o;
  const uf = o.regiao?.uf ?? null;

  // Insumo ou função que já existe fica como está: o preço pode ter sido editado.
  const insumos: Insumo[] = definicao.materiais
    .filter((m) => !o.insumos.some((i) => i.id === idSinapi(m.sinapi_insumo)))
    .map((m) => ({
      id: idSinapi(m.sinapi_insumo),
      nome: NOMES_INSUMO[m.sinapi_insumo] ?? m.descricao,
      unidade: UNIDADES[m.unidade] ?? 'un',
      perdaPct: m.perda_adicional_padrao_pct,
      embalagens: [
        { id: crypto.randomUUID(), tamanho: 1, preco: precoDoInsumo(idSinapi(m.sinapi_insumo), uf) },
      ],
    }));
  const funcoes: Funcao[] = definicao.mao_de_obra_h_por_m2
    .filter((h) => !o.funcoes.some((f) => f.id === idSinapi(h.sinapi_composicao)))
    .map((h) => ({
      id: idSinapi(h.sinapi_composicao),
      nome: NOMES_FUNCAO[h.sinapi_composicao] ?? h.funcao,
      precoHora: precoDaFuncao(idSinapi(h.sinapi_composicao), uf),
    }));

  const servico: Servico = {
    id: crypto.randomUUID(),
    catalogoId: definicao.id,
    nome: NOMES_SERVICO[definicao.id] ?? definicao.nome,
    ambienteId,
    superficie,
    demaos: definicao.demaos_padrao,
    demaosPadrao: definicao.demaos_padrao,
    consumos: definicao.materiais.map((m) => ({
      insumoId: idSinapi(m.sinapi_insumo),
      porDemaoM2: m.consumo_total_por_m2 / definicao.demaos_padrao,
    })),
    horas: definicao.mao_de_obra_h_por_m2.map((h) => ({
      funcaoId: idSinapi(h.sinapi_composicao),
      horasPorM2: h.coeficiente_total,
    })),
    maoDeObra: { modo: 'hora' },
  };

  return {
    ...o,
    servicos: [...o.servicos, servico],
    insumos: [...o.insumos, ...insumos],
    funcoes: [...o.funcoes, ...funcoes],
  };
}

export function removerServico(o: Orcamento, servicoId: string): Orcamento {
  const servicos = o.servicos.filter((s) => s.id !== servicoId);
  if (servicos.length === o.servicos.length) return o;
  const insumos = new Set(servicos.flatMap((s) => s.consumos.map((c) => c.insumoId)));
  const funcoes = new Set(servicos.flatMap((s) => s.horas.map((h) => h.funcaoId)));
  return {
    ...o,
    servicos,
    insumos: o.insumos.filter((i) => insumos.has(i.id)),
    funcoes: o.funcoes.filter((f) => funcoes.has(f.id)),
  };
}

const substituivel = (preco: Preco): boolean =>
  preco.centavos === null || preco.origem?.tipo === 'referencia';

export function aplicarRegiao(o: Orcamento, r: Regiao): Orcamento {
  return {
    ...o,
    regiao: r,
    insumos: o.insumos.map((insumo) => {
      if (!dados.insumos.some((i) => idSinapi(i.sinapi_codigo) === insumo.id)) return insumo;
      return {
        ...insumo,
        embalagens: insumo.embalagens.map((embalagem) => {
          if (!substituivel(embalagem.preco)) return embalagem;
          // A referência é por unidade: só vale para a embalagem de tamanho 1.
          if (embalagem.tamanho === 1) {
            return { ...embalagem, preco: precoDoInsumo(insumo.id, r.uf) };
          }
          return embalagem.preco.origem?.tipo === 'referencia'
            ? { ...embalagem, preco: semPreco() }
            : embalagem;
        }),
      };
    }),
    extras: o.extras.map((extra) =>
      extra.catalogoId !== undefined &&
      temReferencia(extra.catalogoId) &&
      substituivel(extra.preco)
        ? { ...extra, preco: precoDoExtra(extra.catalogoId, r.uf) }
        : extra,
    ),
    funcoes: o.funcoes.map((funcao) => {
      const conhecida = dados.mao_de_obra.some((m) => idSinapi(m.sinapi_codigo) === funcao.id);
      return conhecida && substituivel(funcao.precoHora)
        ? { ...funcao, precoHora: precoDaFuncao(funcao.id, r.uf) }
        : funcao;
    }),
  };
}
