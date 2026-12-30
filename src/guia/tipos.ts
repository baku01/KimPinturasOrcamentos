// Respostas do orçamento guiado. Contrato em docs/orcamento-guiado.md, seção 6.

export type Imovel = 'casa' | 'apartamento' | 'comercio' | 'outro';

export type Elemento =
  | 'paredes-internas'
  | 'tetos'
  | 'paredes-externas'
  | 'fachada'
  | 'muro'
  | 'portas'
  | 'janelas'
  | 'grades'
  | 'portoes'
  | 'pisos'
  | 'outros';

export type Condicao =
  | 'nova'
  | 'conservada'
  | 'pequenas'
  | 'muitas'
  | 'descascando'
  | 'buracos'
  | 'manchas'
  | 'mofo'
  | 'umidade'
  | 'po'
  | 'textura'
  | 'nao-sei';

/** Proporção afetada, em %. 'pontos' = 5% (hipótese). */
export type Parte = 'pontos' | 25 | 50 | 75 | 100;

export type Cor = 'parecida' | 'escura-clara' | 'clara-escura' | 'viva';

/** 'igual' = mesmo diagnóstico das paredes; mofo, descascando e umidade são só do teto. */
export type Teto = 'bom' | 'igual' | 'mofo' | 'descascando' | 'umidade';

export interface Diagnostico {
  condicoes: { condicao: Condicao; parte: Parte }[];
  brilho: boolean;
  liso: boolean;
  cor: Cor;
  corNova?: string;
}

export type TipoComodo =
  | 'quarto'
  | 'sala'
  | 'cozinha'
  | 'banheiro'
  | 'corredor'
  | 'garagem'
  | 'outro';

export type Tamanho =
  | {
      modo: 'medidas';
      comprimentoM: number | null;
      larguraM: number | null;
      alturaM: number | null;
      alturaSuposta?: true; // a comum, que ninguém mediu ainda
    }
  | { modo: 'direto'; paredesM2: number | null; tetoM2: number | null }
  | {
      modo: 'olho';
      referencia: string;
      ajuste?: { comprimentoM: number; larguraM: number; alturaM: number; alturaSuposta?: true };
    };

export interface Vaos {
  quantidade: number;
  larguraM: number;
  alturaM: number;
}

export interface Comodo {
  id: string;
  tipo: TipoComodo;
  nome: string;
  tamanho: Tamanho | null;
  portas: Vaos;
  janelas: Vaos;
  azulejoAteM: number | null;
  diagnostico?: Diagnostico; // só se diferente do geral
  teto?: Teto; // só no cômodo diferente
  tetoParte?: Parte;
  pisoM2?: number | null; // só quando se sabe a área das paredes e não a do teto
  corNova?: string; // só deste cômodo, sem separar o diagnóstico; '' = definir depois
}

export interface AreaExterna {
  id: string;
  elemento: 'paredes-externas' | 'fachada' | 'muro' | 'outros';
  nome: string;
  larguraM: number | null;
  alturaM: number | null;
  areaM2: number | null;
  diagnostico: Diagnostico | null;
  separada?: true; // estado ou cor diferente da outra do mesmo elemento: não soma
  material?: 'alvenaria' | Peca['material'] | null; // só em "outros"; ausente = alvenaria antiga
  estadoPeca?: Peca['estado'];
  acabamento?: Peca['acabamento'];
}

export interface Peca {
  id: string;
  elemento: 'portas' | 'janelas' | 'grades' | 'portoes';
  quantidade: number;
  larguraM: number;
  alturaM: number;
  material: 'madeira' | 'ferro';
  forma: 'com-batente' | 'sem-batente' | 'veneziana' | 'vazada' | 'chapa'; // multiplicador do vão
  estado: 'nova' | 'boa' | 'ruim' | 'ferrugem';
  acabamento: 'esmalte' | 'verniz';
}

export interface RespostasGuia {
  teto: Teto | null;
  tetoParte?: Parte; // quanto do teto, com mofo ou descascando
  imovel: Imovel | null; // só aparece na proposta quando a obra pede tipo de imóvel
  elementos: Elemento[];
  jeitoDeMedir: 'medidas' | 'direto' | 'olho' | null;
  comodos: Comodo[];
  paredes: Diagnostico | null; // geral, para os cômodos
  externas: AreaExterna[];
  pecas: Peca[];
  pisoM2: number | null; // sem cômodos
  moveis: 'vazio' | 'poucos' | 'muitos' | null;
  horasMoveis: number | null; // informada pelo pintor
  consertoAntes: boolean; // umidade: o conserto de todas será feito antes
  consertos?: string[]; // só de algumas: 'ambienteId:superficie'
  horasBuracos: number | null; // idem, só com 'buracos'
  protegerPiso: boolean | null;
  execucao: 'normal' | 'dificil' | 'muito-dificil' | null; // 1 / 1,3 / 1,6 (hipótese)
  andaime: { alturaM: number | null; meses: number } | null | 'nao';
  materiais: 'profissional' | 'cliente' | null;
  modalidade?: 'empreita' | 'diaria' | null; // ausente = guia de antes desta pergunta
  respondidas: string[];
  descartados: string[];
}
