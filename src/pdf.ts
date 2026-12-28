import type { Content, TableCell, TDocumentDefinitions, TVirtualFileSystem } from 'pdfmake/interfaces';
import { calcular } from './calculo';
import type {
  Ambiente,
  Centavos,
  Linha,
  LinhaMaterial,
  Orcamento,
  Origem,
  Resultado,
  Superficie,
} from './tipos';

// --- Formatação -----------------------------------------------------------------------

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });

/** Valor ausente aparece como "pendente", nunca como zero. */
const reais = (c: Centavos | null): string => (c === null ? 'pendente' : moeda.format(c / 100));

/** AAAA-MM-DD vira DD/MM/AAAA, sem passar por fuso horário; outro texto fica como está. */
function data(texto: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto);
  return partes ? `${partes[3] ?? ''}/${partes[2] ?? ''}/${partes[1] ?? ''}` : texto;
}

const SUPERFICIES: Record<Superficie, string> = { paredes: 'paredes', teto: 'teto', area: '' };
const PROVEDORES = { anthropic: 'Anthropic', openai: 'OpenAI' };

const juntar = (partes: string[], separador = ' · '): string =>
  partes.filter((p) => p.trim() !== '').join(separador);

// --- Origem dos preços (R6) -----------------------------------------------------------

function link(url: string | null): Content[] {
  if (url === null || !/^https?:\/\//i.test(url)) return [];
  const dominio = url.replace(/^https?:\/\//i, '').split(/[/?#]/)[0] ?? '';
  return [' · ', { text: dominio, link: url, decoration: 'underline' }];
}

function textoOrigem(origem: Origem | null): Content {
  if (origem === null) return { text: 'Preço pendente', style: 'detalhe' };
  switch (origem.tipo) {
    case 'digitado':
      return { text: `Informado pelo prestador em ${data(origem.data)}`, style: 'detalhe' };
    case 'referencia':
      return {
        text: [`Estimativa: ${origem.fonte}, ${data(origem.data)}`, ...link(origem.url)],
        style: 'detalhe',
      };
    case 'loja':
      return {
        text: [`Loja ${origem.nome}, ${data(origem.data)}`, ...link(origem.url)],
        style: 'detalhe',
      };
    case 'ia': {
      const fonte = link(origem.url);
      return {
        text: [
          `Pesquisado por IA (${PROVEDORES[origem.provedor]}), ${data(origem.data)}`,
          ...(fonte.length > 0 ? fonte : [' · sem fonte verificada']),
        ],
        style: 'detalhe',
      };
    }
  }
}

// --- Blocos ---------------------------------------------------------------------------

const secao = (texto: string): Content => ({ text: texto, style: 'secao' });

/** Duas colunas, descrição e valor: legível na largura de um celular. */
function tabela(linhas: { descricao: Content[]; valor: string }[]): Content {
  const corpo: TableCell[][] = linhas.map((l) => [
    { stack: l.descricao },
    { text: l.valor, alignment: 'right', noWrap: true },
  ]);
  return {
    table: { widths: ['*', 'auto'], body: corpo, dontBreakRows: true },
    layout: 'lightHorizontalLines',
  };
}

function medidas(a: Ambiente): string {
  const m = a.medidas;
  const base =
    m.tipo === 'comodo'
      ? `${numero.format(m.comprimentoM)} × ${numero.format(m.larguraM)} m, pé-direito ${numero.format(m.peDireitoM)} m`
      : `Área informada: ${numero.format(m.areaM2)} m²`;
  if (a.vaos.length === 0) return base;
  const vaos = a.vaos.map(
    (v) =>
      `${numero.format(v.quantidade)} de ${numero.format(v.larguraM)} × ${numero.format(v.alturaM)} m`,
  );
  return `${base} · vãos: ${vaos.join(', ')}`;
}

function ambientes(o: Orcamento, r: Resultado): Content[] {
  return o.ambientes.flatMap((a): Content[] => {
    const servicos = o.servicos.filter((s) => s.ambienteId === a.id);
    if (servicos.length === 0) return [];
    return [
      { text: a.nome, bold: true, margin: [0, 6, 0, 0] },
      { text: medidas(a), style: 'detalhe' },
      {
        ul: servicos.map((s) => {
          const area = r.areas.find((x) => x.servicoId === s.id)?.areaM2;
          return juntar([
            s.nome,
            SUPERFICIES[s.superficie],
            area === undefined ? 'área pendente' : `${numero.format(area)} m²`,
            `${numero.format(s.demaos)} ${s.demaos === 1 ? 'demão' : 'demãos'}`,
          ]);
        }),
      },
    ];
  });
}

function linhaMaterial(m: LinhaMaterial): { descricao: Content[]; valor: string } {
  const descricao: Content[] = [
    { text: m.descricao, bold: true },
    { text: `Necessário: ${numero.format(m.consumo)} ${m.unidade}`, style: 'detalhe' },
  ];
  for (const e of m.embalagens) {
    // A referência é um preço por unidade, não uma lata à venda.
    const porUnidade = e.origem.tipo === 'referencia' && e.tamanho === 1;
    const quantidade = porUnidade
      ? `${numero.format(e.quantidade)} ${m.unidade} × ${reais(e.precoUnitario)} por ${m.unidade}`
      : `${numero.format(e.quantidade)} × embalagem de ${numero.format(e.tamanho)} ${m.unidade} a ${reais(e.precoUnitario)}`;
    descricao.push(quantidade, textoOrigem(e.origem));
  }
  return { descricao, valor: reais(m.subtotal) };
}

function linhaSimples(l: Linha, origem: Origem | null): { descricao: Content[]; valor: string } {
  const unidade = l.unidade === 'dia' && l.quantidade !== 1 ? 'dias' : l.unidade;
  return {
    descricao: [
      { text: l.descricao, bold: true },
      `${numero.format(l.quantidade)} ${unidade} × ${reais(l.precoUnitario)}`,
      textoOrigem(origem),
    ],
    valor: reais(l.subtotal),
  };
}

function origemDaMaoDeObra(o: Orcamento, id: string): Origem | null {
  const funcao = o.funcoes.find((f) => f.id === id);
  if (funcao) return funcao.precoHora.origem;
  const maoDeObra = o.servicos.find((s) => s.id === id)?.maoDeObra;
  return maoDeObra?.modo === 'm2' ? maoDeObra.preco.origem : null;
}

/** Subtotal de um grupo com item sem preço fica "pendente", para não parecer zero. */
const grupo = (linhas: { subtotal: Centavos | null }[], soma: Centavos): Centavos | null =>
  linhas.some((l) => l.subtotal === null) ? null : soma;

function resumo(r: Resultado): Content {
  const acrescimos = r.total === null ? null : r.total - r.custoDireto;
  const linha = (rotulo: string, valor: Centavos | null): TableCell[] => [
    { text: rotulo },
    { text: reais(valor), alignment: 'right', noWrap: true },
  ];
  return {
    unbreakable: true,
    stack: [
      secao('Resumo'),
      {
        table: {
          widths: ['*', 'auto'],
          body: [
            linha('Materiais', grupo(r.materiais, r.subtotalMateriais)),
            linha('Mão de obra', grupo(r.maoDeObra, r.subtotalMaoDeObra)),
            linha('Equipamentos e outros', grupo(r.extras, r.subtotalExtras)),
            linha('Despesas, impostos e lucro', acrescimos),
            [
              { text: 'Total', style: 'total' },
              { text: reais(r.total), style: 'total', alignment: 'right', noWrap: true },
            ],
          ],
        },
        layout: 'lightHorizontalLines',
      },
    ],
  };
}

// --- Documento ------------------------------------------------------------------------

export function montarDocumento(o: Orcamento, r: Resultado, hoje: string): TDocumentDefinitions {
  const validade = Number.isFinite(o.validadeDias) && o.validadeDias > 0 ? o.validadeDias : 10;
  const temEstimativa =
    r.materiais.some((m) => m.estimativa) ||
    r.maoDeObra.some((l) => origemDaMaoDeObra(o, l.id)?.tipo === 'referencia') ||
    o.extras.some((x) => x.preco.origem?.tipo === 'referencia');

  const content: Content[] = [
    { text: 'Orçamento de pintura', style: 'titulo' },
    {
      text: `Nº ${o.id.slice(0, 8)} · ${data(hoje)} · válido por ${numero.format(validade)} dias`,
      style: 'detalhe',
    },
  ];
  if (r.total === null) {
    content.push({ text: 'ORÇAMENTO INCOMPLETO: há itens pendentes.', bold: true });
  }

  content.push(
    secao('Prestador'),
    juntar([o.prestador.nome, o.prestador.documento, o.prestador.contato]) || 'Não informado',
    secao('Cliente'),
    juntar([o.cliente.nome, o.cliente.contato]) || 'Não informado',
    juntar(
      [o.cliente.enderecoObra, o.regiao ? `${o.regiao.cidade}/${o.regiao.uf}` : ''],
      ' - ',
    ) || 'Endereço da obra não informado',
    secao('Ambientes e serviços'),
    ...ambientes(o, r),
  );

  if (r.materiais.length > 0) {
    content.push(secao('Materiais'), tabela(r.materiais.map(linhaMaterial)));
  }
  if (r.maoDeObra.length > 0) {
    const linhas = r.maoDeObra.map((l) => linhaSimples(l, origemDaMaoDeObra(o, l.id)));
    content.push(secao('Mão de obra'), tabela(linhas));
  }
  if (r.extras.length > 0) {
    const linhas = r.extras.map((l) =>
      linhaSimples(l, o.extras.find((x) => x.id === l.id)?.preco.origem ?? null),
    );
    content.push(secao('Equipamentos e outros'), tabela(linhas));
  }

  content.push(
    resumo(r),
    secao('Condições'),
    `Condições de pagamento: ${o.condicoesPagamento.trim() || 'a combinar'}`,
    `Início previsto: ${data(o.inicioPrevisto.trim()) || 'a combinar'}`,
    `Término previsto: ${data(o.terminoPrevisto.trim()) || 'a combinar'}`,
    `Validade: ${numero.format(validade)} dias a contar do recebimento deste orçamento.`,
    'Estão incluídos os serviços, materiais e itens listados acima. O que não está listado ' +
      'não está incluído e só será feito ou cobrado se as duas partes combinarem.',
  );
  if (o.observacoes.trim() !== '') content.push(`Observações: ${o.observacoes.trim()}`);
  if (temEstimativa) {
    content.push({
      text:
        'Os preços marcados como "Estimativa" vêm de tabela de referência de custos de obra ' +
        '(por litro, quilo, unidade ou hora). Não são preço cotado em loja.',
      style: 'detalhe',
      margin: [0, 8, 0, 0],
    });
  }
  content.push({
    unbreakable: true,
    margin: [0, 28, 0, 0],
    stack: [
      'Aprovo este orçamento:',
      { text: '______________________________', margin: [0, 18, 0, 0] },
      'Assinatura do cliente',
      { text: 'Data: ____/____/________', margin: [0, 12, 0, 0] },
    ],
  });

  return {
    info: { title: 'Orçamento de pintura' },
    // A5 com letra 11: lê-se na tela do celular e amplia bem na impressão em A4.
    pageSize: 'A5',
    pageMargins: [24, 24, 24, 32],
    defaultStyle: { fontSize: 11, lineHeight: 1.15 },
    styles: {
      titulo: { fontSize: 18, bold: true },
      secao: { fontSize: 13, bold: true, margin: [0, 14, 0, 4] },
      detalhe: { fontSize: 9.5, color: '#444444' },
      total: { fontSize: 15, bold: true },
    },
    footer: (pagina: number, paginas: number): Content => ({
      text: `Página ${String(pagina)} de ${String(paginas)}`,
      alignment: 'center',
      fontSize: 9,
    }),
    content,
  };
}

// --- Geração e entrega ----------------------------------------------------------------

/** O pacote é CommonJS: conforme o empacotador, vem em `default` ou na raiz. */
const padrao = <T>(modulo: T): T => (modulo as T & { default?: T }).default ?? modulo;

/** Com a hora local: uma versão nova não se confunde com a antiga na pasta de downloads. */
function nomeDoArquivo(o: Orcamento, hoje: string, agora: Date): string {
  const hora = [agora.getHours(), agora.getMinutes(), agora.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join('');
  const cliente = o.cliente.nome
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-|-$/g, '');
  return `${['orcamento', cliente, hoje, hora].filter(Boolean).join('-')}.pdf`;
}

/** Carregados sob demanda; as fontes vão dentro do pacote, então funciona sem internet. */
async function carregarGerador() {
  try {
    return await Promise.all([
      import('pdfmake/build/pdfmake'),
      import('pdfmake/build/vfs_fonts'),
    ]);
  } catch (erro) {
    // Versão antiga aberta depois de uma atualização, ou pacote ainda não guardado.
    throw new Error(
      'Não foi possível carregar o gerador de PDF. Recarregue o aplicativo e tente de novo.',
      { cause: erro },
    );
  }
}

export async function gerarPdf(
  o: Orcamento,
  hoje: string,
  agora = new Date(),
): Promise<File> {
  const r = calcular(o);
  if (r.total === null) {
    throw new Error('Há itens pendentes. Preencha o que falta antes de gerar o PDF.');
  }
  const [biblioteca, fontes] = await carregarGerador();
  const pdfMake = padrao(biblioteca);
  pdfMake.addVirtualFileSystem(padrao(fontes) as unknown as TVirtualFileSystem);
  const blob = await pdfMake.createPdf(montarDocumento(o, r, hoje)).getBlob();
  return new File([blob], nomeDoArquivo(o, hoje, agora), { type: 'application/pdf' });
}

export function baixarArquivo(f: File): void {
  const url = URL.createObjectURL(f);
  const ancora = document.createElement('a');
  ancora.href = url;
  ancora.download = f.name;
  document.body.append(ancora);
  ancora.click();
  ancora.remove();
  // Revogar na hora cancela o download em alguns navegadores de celular.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}

export function podeCompartilhar(f: File): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [f] })
  );
}

/** `false` quando a pessoa fecha a lista de compartilhar, o que não é erro. */
export async function compartilhar(f: File): Promise<boolean> {
  try {
    await navigator.share({ files: [f], title: f.name });
    return true;
  } catch (erro) {
    if (erro instanceof Error && erro.name === 'AbortError') return false;
    throw erro;
  }
}
