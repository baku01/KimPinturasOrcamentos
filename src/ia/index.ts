// IA opcional: monta o pedido (sem dados do cliente), chama o provedor escolhido e
// aplica a sugestão que o usuário aceitar.
import { adicionarServico, CATALOGO, novoOrcamento } from '../padroes';
import type { Ambiente, Loja, Orcamento, Preco, Provedor, Superficie } from '../tipos';
import { pedirAnthropic } from './anthropic';
import { ErroIA, lerSugestao, type PedidoIA, type Sugestao } from './esquema';
import { pedirOpenAI } from './openai';

export { ErroIA };
export type { CodigoErroIA, PedidoIA, Sugestao } from './esquema';

/** O primeiro de cada lista é o padrão. */
export const MODELOS: Record<Provedor, string[]> = {
  anthropic: ['claude-sonnet-5-6', 'claude-opus-5-6'],
  openai: ['gpt-6.2-sol', 'gpt-6-luna'],
};

export interface RespostaIA {
  sugestao: Sugestao;
  buscas: number;
  tokensEntrada: number;
  tokensSaida: number;
}

const MAX_LOJAS = 15;

function areasDoAmbiente({ medidas, vaos }: Ambiente): Partial<Record<Superficie, number>> {
  const descontar = vaos.reduce((s, v) => s + v.larguraM * v.alturaM * v.quantidade, 0);
  const arredondar = (m2: number) => Math.max(0, Math.round(m2 * 100) / 100);
  if (medidas.tipo === 'area') return { area: arredondar(medidas.areaM2 - descontar) };
  const { comprimentoM, larguraM, peDireitoM } = medidas;
  return {
    paredes: arredondar(2 * (comprimentoM + larguraM) * peDireitoM - descontar),
    teto: arredondar(comprimentoM * larguraM),
  };
}

/** Tira do texto livre o nome, o contato e o endereço do cliente, se foram repetidos nele. */
function semDadosDoCliente(texto: string, cliente: Orcamento['cliente']): string {
  let limpo = texto;
  for (const dado of [cliente.nome, cliente.contato, cliente.enderecoObra]) {
    const trecho = dado.trim();
    if (trecho.length < 3) continue;
    const literal = trecho.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    limpo = limpo.replace(
      new RegExp(`(?<![\\p{L}\\p{N}])${literal}(?![\\p{L}\\p{N}])`, 'giu'),
      '[removido]',
    );
  }
  return limpo;
}

/**
 * Insumos e funções dos serviços do catálogo, além dos que o orçamento já tem: sem eles a
 * IA não teria o que precificar para um serviço que ela mesma escolher.
 */
function itensComPreco(o: Orcamento) {
  const ambiente: Ambiente = {
    id: 'catalogo',
    nome: '',
    medidas: { tipo: 'area', areaM2: 1 },
    vaos: [],
  };
  let completo: Orcamento = { ...novoOrcamento('2000-01-01'), ambientes: [ambiente] };
  for (const servico of CATALOGO) {
    completo = adicionarServico(completo, servico.id, ambiente.id, 'area');
  }
  const porId = <T extends { id: string; nome: string }>(itens: T[]) => [
    ...new Map(itens.map((i) => [i.id, i])).values(),
  ];
  return {
    insumos: porId([...completo.insumos, ...o.insumos]).map(({ id, nome, unidade }) => ({
      id,
      nome: semDadosDoCliente(nome, o.cliente),
      unidade,
    })),
    funcoes: porId([...completo.funcoes, ...o.funcoes]).map(({ id, nome }) => ({
      id,
      nome: semDadosDoCliente(nome, o.cliente),
    })),
  };
}

export function montarPedido(o: Orcamento, lojas: Loja[], descricaoServico: string): PedidoIA {
  return {
    cidade: o.regiao?.cidade ?? '',
    uf: o.regiao?.uf ?? '',
    descricaoServico: semDadosDoCliente(descricaoServico, o.cliente),
    ambientes: o.ambientes.map((a) => ({
      id: a.id,
      tipo: a.medidas.tipo,
      areasM2: areasDoAmbiente(a),
    })),
    catalogo: CATALOGO.map(({ id, nome }) => ({ id, nome })),
    servicosAtuais: o.servicos.map(({ catalogoId, ambienteId, superficie }) => ({
      catalogoId,
      ambienteId,
      superficie,
    })),
    ...itensComPreco(o),
    lojas: lojas
      .flatMap(({ nome, site }) => (nome ? [{ nome, site }] : []))
      .slice(0, MAX_LOJAS),
  };
}

export async function pedirSugestao(a: {
  provedor: Provedor;
  chave: string;
  modelo: string;
  pedido: PedidoIA;
  sinal: AbortSignal;
}): Promise<RespostaIA> {
  const { provedor, modelo, pedido, sinal } = a;
  if (sinal.aborted) throw new ErroIA('cancelado');
  // Um caractere inválido no cabeçalho geraria um erro que cita a chave inteira.
  const chave = a.chave.trim();
  if (!/^[\x21-\x7e]+$/.test(chave)) throw new ErroIA('chave');

  const pedir = provedor === 'anthropic' ? pedirAnthropic : pedirOpenAI;
  const { texto, urls, ...consumo } = await pedir({ chave, modelo, pedido, sinal });
  return { sugestao: lerSugestao(texto, urls), ...consumo };
}

/** Preço nulo ou de tabela de referência pode ser trocado; os demais ficam. */
const podeTrocar = (p: Preco) => p.centavos === null || p.origem?.tipo === 'referencia';

const precoDoUsuario = (p: Preco) =>
  p.centavos !== null && (p.origem?.tipo === 'digitado' || p.origem?.tipo === 'loja');

export function aplicarSugestao(
  o: Orcamento,
  s: Sugestao,
  p: Provedor,
  hoje: string,
): Orcamento {
  const precoIA = (reais: number, url: string | null): Preco => ({
    centavos: Math.round(reais * 100),
    origem: { tipo: 'ia', provedor: p, url, data: hoje },
  });

  let novo = o;

  // Serviços primeiro: são eles que trazem os insumos e as funções a precificar.
  for (const item of s.servicos) {
    const ambiente = novo.ambientes.find((a) => a.id === item.ambienteId);
    if (!ambiente || !CATALOGO.some((c) => c.id === item.catalogoId)) continue;
    if ((ambiente.medidas.tipo === 'area') !== (item.superficie === 'area')) continue;
    const repetido = novo.servicos.some(
      (x) =>
        x.catalogoId === item.catalogoId &&
        x.ambienteId === item.ambienteId &&
        x.superficie === item.superficie,
    );
    if (repetido) continue;

    const anteriores = new Set(novo.servicos.map((x) => x.id));
    const comServico = adicionarServico(novo, item.catalogoId, item.ambienteId, item.superficie);
    novo = {
      ...comServico,
      servicos: comServico.servicos.map((x) =>
        anteriores.has(x.id) ? x : { ...x, demaos: item.demaos },
      ),
    };
  }

  for (const item of s.embalagens) {
    if (item.precoReais === null) continue;
    const preco = precoIA(item.precoReais, item.fonteUrl);
    novo = {
      ...novo,
      insumos: novo.insumos.map((insumo) => {
        if (insumo.id !== item.insumoId) return insumo;
        // Com preço do usuário em qualquer embalagem, a IA não toca no insumo: outro
        // tamanho (ou a referência, antes ignorada) passaria a entrar no cálculo.
        if (insumo.embalagens.some((e) => precoDoUsuario(e.preco))) return insumo;
        const atual = insumo.embalagens.find((e) => e.tamanho === item.tamanho);
        const embalagens = atual
          ? insumo.embalagens.map((e) =>
              e === atual && podeTrocar(e.preco) ? { ...e, preco } : e,
            )
          : [...insumo.embalagens, { id: crypto.randomUUID(), tamanho: item.tamanho, preco }];
        return { ...insumo, embalagens };
      }),
    };
  }

  for (const item of s.funcoes) {
    if (item.precoHoraReais === null) continue;
    const precoHora = precoIA(item.precoHoraReais, item.fonteUrl);
    novo = {
      ...novo,
      funcoes: novo.funcoes.map((f) =>
        f.id === item.funcaoId && podeTrocar(f.precoHora) ? { ...f, precoHora } : f,
      ),
    };
  }

  const chaveDe = (descricao: string) => descricao.trim().toLocaleLowerCase('pt-BR');
  for (const item of s.extras) {
    const descricao = item.descricao.trim();
    if (!descricao) continue;
    const preco: Preco =
      item.precoReais === null
        ? { centavos: null, origem: null }
        : precoIA(item.precoReais, item.fonteUrl);
    const atual = novo.extras.find((e) => chaveDe(e.descricao) === chaveDe(descricao));
    novo = {
      ...novo,
      extras: atual
        ? novo.extras.map((e) =>
            e === atual && preco.centavos !== null && podeTrocar(e.preco) ? { ...e, preco } : e,
          )
        : [
            ...novo.extras,
            { id: crypto.randomUUID(), descricao, quantidade: item.quantidade, preco },
          ],
    };
  }

  return novo;
}
