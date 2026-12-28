// Tipos do domínio. Contrato em docs/decisoes.md.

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
}

/** Dados de um dia de ida e volta até a obra. */
export interface Deslocamento {
  kmIdaVolta: number;
  kmEstimado: boolean;
  consumoKmPorL: number;
  precoLitro: Centavos;
  outrosPorDia: Centavos;
}

export interface Percentuais {
  despesasPct: number;
  impostoPct: number;
  lucroPct: number;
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
export type Superficie = 'paredes' | 'teto' | 'area';

export interface Vao {
  id: string;
  larguraM: number;
  alturaM: number;
  quantidade: number;
}

export type Medidas =
  | { tipo: 'comodo'; comprimentoM: number; larguraM: number; peDireitoM: number }
  | { tipo: 'area'; areaM2: number }; // fachada, porta, piso, metal...

/** `comodo`: superfícies 'paredes' (menos vãos) e 'teto'. `area`: só 'area' (menos vãos). */
export interface Ambiente {
  id: string;
  nome: string;
  medidas: Medidas;
  vaos: Vao[];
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
}

export interface Embalagem {
  id: string;
  tamanho: number;
  preco: Preco;
}

export interface Insumo {
  id: string; // 'sinapi:7356' ou uuid
  nome: string;
  unidade: Unidade;
  perdaPct: number;
  embalagens: Embalagem[];
}

export interface Funcao {
  id: string; // 'sinapi:88310' ou uuid
  nome: string;
  precoHora: Preco;
}

export interface EntradaCalculo {
  ambientes: Ambiente[];
  servicos: Servico[];
  insumos: Insumo[];
  funcoes: Funcao[];
  extras: Extra[];
  percentuais: Percentuais;
}

export interface Prestador {
  nome: string;
  documento: string;
  contato: string;
}

export interface Orcamento extends EntradaCalculo {
  versao: 1;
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
  parcial: Centavos;
  total: Centavos | null; // null se houver pendência
  pendencias: { itemId: string; descricao: string; motivo: 'preco' | 'dado' }[];
}
