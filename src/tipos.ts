// Tipos do domínio. Contrato em docs/decisoes.md e docs/orcamento-guiado.md.
import type { RespostasGuia } from './guia/tipos';

export type Centavos = number; // inteiro >= 0
export type Provedor = 'anthropic' | 'openai';

/** De onde veio um preço; `data` é ISO (AAAA-MM-DD). */
export type Origem =
  | { tipo: 'digitado'; data: string }
  | { tipo: 'referencia'; fonte: string; url: string | null; data: string }
  | { tipo: 'loja'; nome: string; url: string | null; data: string }
  | { tipo: 'ia'; provedor: Provedor; url: string | null; data: string };

/** `centavos: null` é preço pendente, nunca zero. */
export interface Preco {
  centavos: Centavos | null;
  origem: Origem | null;
}

export interface Extra {
  id: string;
  descricao: string;
  quantidade: number;
  preco: Preco;
  catalogoId?: string; // item de EXTRAS_SUGERIDOS, para atualizar a referência por UF
  unidade?: string; // ex.: 'm² x mês'; sem ela, 'un'
  deslocamento?: Deslocamento; // só no extra de deslocamento, para recalcular
  porVisita?: true; // quantidade = visitas calculadas pelo prazo da equipe
  guia?: string; // chave estável do que o guia criou
}

/** Dados de um dia de ida e volta até a obra. */
export interface Deslocamento {
  kmIdaVolta: number;
  kmEstimado: boolean;
  consumoKmPorL: number;
  precoLitro: Centavos;
  outrosPorDia: Centavos; // com equipe: só pedágio e estacionamento
}

export interface Percentuais {
  despesasPct: number;
  impostoPct: number;
  lucroPct: number;
  reservaPct?: number; // para imprevistos; ausente = 0
}

export interface Coordenadas {
  lat: number;
  lon: number;
}

export interface Regiao {
  cidade: string;
  uf: string;
  coords: Coordenadas | null;
  centroDaCidade?: boolean; // posição aproximada; ausente em dados gravados antes
}

export interface Loja {
  whatsapp?: string | null;
  fonteContato?: string;
  id: string; // "node/123"
  nome: string | null;
  categoria: 'tinta' | 'material';
  distanciaM: number;
  site: string | null; // só http(s)
  telefone: string | null;
  endereco: string | null;
  osmUrl: string;
}

export type Unidade = 'L' | 'kg' | 'un';
export type Superficie = 'paredes' | 'teto' | 'area' | 'piso'; // piso = comprimento × largura

export interface Vao {
  id: string;
  larguraM: number;
  alturaM: number;
  quantidade: number;
}

export type Medidas =
  | { tipo: 'comodo'; comprimentoM: number; larguraM: number; peDireitoM: number }
  | { tipo: 'area'; areaM2: number } // fachada, porta, piso, metal...
  // Já líquida: os vãos não descontam. O piso tem a área do teto.
  | {
      tipo: 'direto';
      paredesM2: number | null;
      tetoM2: number | null;
      pisoM2?: number | null; // ausente = a do teto
    };

/**
 * `comodo`: 'paredes' (menos vãos), 'teto' e 'piso'. `area`: só 'area' (menos vãos).
 * `direto`: 'paredes', 'teto' e 'piso', sem descontar vãos.
 */
export interface Ambiente {
  id: string;
  nome: string;
  medidas: Medidas;
  vaos: Vao[];
  // Só na estimativa visual. 'area' usa paredesPct; 'piso' usa tetoPct.
  incerteza?: { paredesPct: number; tetoPct: number };
}

export interface Consumo {
  insumoId: string;
  porDemaoM2: number;
}

/** Horas por m² para `demaosPadrao` demãos. */
export interface HoraServico {
  funcaoId: string;
  horasPorM2: number;
}

export interface Servico {
  id: string;
  catalogoId: string | null;
  nome: string;
  ambienteId: string;
  superficie: Superficie;
  demaos: number;
  demaosPadrao: number;
  consumos: Consumo[];
  horas: HoraServico[];
  maoDeObra: { modo: 'hora' } | { modo: 'm2'; preco: Preco };
  parteArea?: number; // 0 < x <= 1; ausente = 1. Multiplica a área (material e horas)
  fatorHoras?: number; // 1 a 2; ausente = 1. Multiplica só as horas
  motivo?: string; // frase simples de por que entrou
  guia?: string; // chave estável do que o guia criou; ausente = incluído pela pessoa
}

export interface Embalagem {
  id: string;
  tamanho: number;
  preco: Preco;
}

/** Quem compra o material. 'jatem': o profissional já tem. */
export type Fornecedor = 'profissional' | 'cliente' | 'jatem';

export interface Insumo {
  id: string; // 'sinapi:7356' ou uuid
  nome: string;
  unidade: Unidade;
  perdaPct: number;
  embalagens: Embalagem[];
  fornecedor?: Fornecedor; // ausente = 'profissional'
}

export interface Funcao {
  id: string; // 'sinapi:88310' ou uuid
  nome: string;
  precoHora: Preco;
}

/** Tempo que não depende da área, como mover móveis. */
export interface HorasFixas {
  id: string;
  descricao: string;
  horasPintor: number;
  horasAjudante: number;
  motivo?: string;
  guia?: string;
}

export interface Pessoa {
  id: string;
  funcao: 'pintor' | 'ajudante';
  quantidade: number;
  diaria: Centavos | null;
}

export interface Equipe {
  modalidade?: 'empreita' | 'diaria'; // como cobra nesta obra; só muda a apresentação do preço
  voce: Centavos | null; // quanto o profissional quer ganhar por dia
  outros: Pessoa[];
  transporteDia: Centavos; // gasto do dia, da equipe toda
  alimentacaoDia: Centavos; // idem
  despesasDia: Centavos; // despesas mensais ÷ dias do mês; 0 = não cadastrou
  jornadaH: number; // 8
  rendimentoExtraPct: number; // 80 (hipótese): quanto rende cada pessoa a mais
  diasInformados: number | null; // a pessoa corrigiu os dias
}

/** Custo do profissional, guardado na configuração. */
export interface PerfilProfissional {
  diaria: Centavos | null;
  rendaMensal: Centavos | null;
  diasMes: number; // 20 (hipótese)
  transporteDia: Centavos;
  alimentacaoDia: Centavos;
  ajudantes: number; // só leva a resposta de um orçamento: a equipe é perguntada em cada obra
  diariaAjudante: Centavos | null;
  diariasAjudantes?: (Centavos | null)[];
  jornadaH: number; // 8
  despesasMes: { ferramentas: Centavos; equipamentos: Centavos; outras: Centavos };
  reservaPct: number; // 10
  lucroPct: number; // 7.4
  impostoPct: number; // 0
  rendimentoExtraPct: number; // 80
}

export interface EntradaCalculo {
  ambientes: Ambiente[];
  servicos: Servico[];
  insumos: Insumo[];
  funcoes: Funcao[];
  extras: Extra[];
  percentuais: Percentuais;
  horasFixas?: HorasFixas[];
  equipe?: Equipe;
  valorFinal?: Centavos | null; // preço que o profissional decidiu cobrar
}

export interface Prestador {
  nome: string;
  documento: string;
  contato: string;
}

/** Uma fala da conversa com a IA. Fica só neste aparelho (docs/conversa-ia.md). */
export interface MensagemConversa {
  id: string;
  de: 'pessoa' | 'ia';
  texto: string;
  pergunta?: string;
  perguntaId?: string; // id da pergunta da fila de que a fala trata
  respostas?: string[];
  anotado?: string[];
  supostos?: string[];
  recusados?: string[];
}

export interface Orcamento extends EntradaCalculo {
  tituloChat?: string;
  versao: 1 | 2; // 2: usa algum campo do orçamento guiado
  id: string;
  criadoEm: string;
  atualizadoEm: string;
  prestador: Prestador;
  cliente: { nome: string; contato: string; enderecoObra: string };
  regiao: Regiao | null;
  validadeDias: number; // padrão 10
  condicoesPagamento: string;
  inicioPrevisto: string;
  terminoPrevisto: string;
  observacoes: string;
  materiaisPor?: 'profissional' | 'cliente';
  guia?: RespostasGuia;
  conversa?: MensagemConversa[]; // não muda a versão nem o total, e não vai na cópia
}

export interface Linha {
  id: string;
  descricao: string;
  quantidade: number;
  unidade: string;
  precoUnitario: Centavos | null;
  subtotal: Centavos | null;
}

export interface LinhaMaterial {
  insumoId: string;
  descricao: string;
  unidade: Unidade;
  consumo: number;
  embalagens: {
    tamanho: number;
    quantidade: number;
    precoUnitario: Centavos;
    subtotal: Centavos;
    origem: Origem;
  }[];
  subtotal: Centavos | null;
  estimativa: boolean; // true se usa preço de referência
  fornecedor: Fornecedor;
}

export interface Resultado {
  areas: { servicoId: string; areaM2: number }[];
  materiais: LinhaMaterial[];
  maoDeObra: Linha[];
  extras: Linha[];
  subtotalMateriais: Centavos;
  subtotalMaoDeObra: Centavos;
  subtotalExtras: Centavos;
  custoDireto: Centavos;
  despesas: Centavos;
  lucro: Centavos;
  imposto: Centavos; // parcial - (custoDireto + despesas + lucro)
  reserva: Centavos;
  minimo: Centavos; // cobre custos e despesas, sem reserva nem lucro
  recomendado: Centavos;
  faixa: { de: Centavos; ate: Centavos };
  incertezaPct: number; // 0 = medidas exatas
  horasPorServico: { servicoId: string; pintor: number; ajudante: number }[];
  prazo: {
    horasPintor: number;
    horasAjudante: number;
    dias: number; // de trabalho
    visitas: number; // dias de obra
    pessoas: number;
    pessoasUteis: number; // quem passa disso não adianta o prazo
  } | null; // null sem equipe
  parcial: Centavos; // valorFinal, ou o recomendado
  total: Centavos | null; // null se houver pendência
  pendencias: { itemId: string; descricao: string; motivo: 'preco' | 'dado' }[];
}
