// IA nos dois provedores, simulada. As "chaves" são textos fictícios.
//
// Conta conferida à mão: latas de 3,6 L a 90 (3 × 90 = 270,00) + mão de obra 267,60
// = 537,60; despesas 21,50; lucro 41,37; total 600,47.
// No PDF: materiais 270,00 e mão de obra 600,47 − 270,00 = 330,47.
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import {
  CHAVE,
  MODELO,
  ORIGEM,
  PINTURA,
  TETO,
  TINTA,
  adicionarComodo,
  artefato,
  baixarPdf,
  barra,
  botao,
  campo,
  cartaoDoProvedor,
  comoFoiPedido,
  confirmacao,
  dialogo,
  expect,
  exportar,
  fluxoOpenAI,
  foto,
  grupo,
  guardarChave,
  json,
  menu,
  novoOrcamento,
  salvar,
  secao,
  semCustosInternos,
  test,
  usarCidade,
  preencherOpcional,
} from './apoio';
import type { Pedido, Provedor, Rede, Resposta } from './apoio';
import { comPerfil } from './conversa';
import { textoDoPdf } from './pdf';

const NOME: Record<Provedor, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
};
/** A única opção que o seletor "Modelo" mostra, travado. */
const OPCAO_DO_MODELO: Record<Provedor, string> = {
  anthropic: 'Sonnet 5.6, esforço alto',
  openai: 'GPT-6.2 Sol, esforço médio',
};

const PAGINA_DA_LATA = 'https://tintas.exemplo.invalid/lata';

function sugestao(ambienteId: string): string {
  return JSON.stringify({
    servicos: [{ catalogoId: 'pintura-parede-interna', ambienteId, superficie: 'paredes', demaos: 2 }],
    embalagens: [
      {
        insumoId: 'sinapi:7356',
        tamanho: 3.6,
        precoReais: 90,
        loja: 'Tintas Fictícias',
        fonteUrl: PAGINA_DA_LATA,
      },
      // Endereço que a busca não devolveu: a fonte tem de ser descartada.
      {
        insumoId: 'sinapi:7356',
        tamanho: 18,
        precoReais: 500,
        loja: null,
        fonteUrl: 'https://inventado.exemplo.invalid/x',
      },
    ],
    funcoes: [],
    extras: [],
    avisos: ['Dados fictícios de teste.'],
  });
}

const ambienteDoPedido = (texto: string): string =>
  (JSON.parse(texto) as { ambientes: { id: string }[] }).ambientes[0]?.id ?? '';

/** Resposta em fluxo (SSE), no formato que o SDK da Anthropic lê. */
function fluxoAnthropic(texto: string): Resposta {
  const conteudo = {
    type: 'web_search_tool_result',
    tool_use_id: 'srvtoolu_ficticio',
    content: [
      {
        type: 'web_search_result',
        url: PAGINA_DA_LATA,
        title: 'Página fictícia',
        encrypted_content: 'ficticio',
        page_age: null,
      },
    ],
  };
  const mensagem = {
    id: 'msg_ficticio',
    type: 'message',
    role: 'assistant',
    model: MODELO.anthropic,
    content: [],
    stop_reason: null,
    stop_sequence: null,
    usage: { input_tokens: 100, output_tokens: 1 },
  };
  const eventos: [string, object][] = [
    ['message_start', { message: mensagem }],
    ['content_block_start', { index: 0, content_block: conteudo }],
    ['content_block_stop', { index: 0 }],
    ['content_block_start', { index: 1, content_block: { type: 'text', text: '' } }],
    ['content_block_delta', { index: 1, delta: { type: 'text_delta', text: texto } }],
    ['content_block_stop', { index: 1 }],
    [
      'message_delta',
      { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 50 } },
    ],
    ['message_stop', {}],
  ];
  return {
    tipo: 'text/event-stream',
    corpo: eventos
      .map(([tipo, dados]) => `event: ${tipo}\ndata: ${JSON.stringify({ type: tipo, ...dados })}\n\n`)
      .join(''),
  };
}

/** Cada simulação só aceita a chave do próprio provedor, em `Authorization: Bearer`. */
function simularProvedores(rede: Rede): void {
  const autorizado = (p: Pedido, chave: string) =>
    p.cabecalhos.authorization === `Bearer ${chave}` && p.cabecalhos['x-api-key'] === undefined;

  rede.simular(ORIGEM.anthropic, (p) => {
    if (!autorizado(p, CHAVE.anthropic)) {
      return json({ type: 'error', error: { type: 'authentication_error', message: 'x' } }, 401);
    }
    const corpo = JSON.parse(p.corpo) as { messages: { content: string }[] };
    return fluxoAnthropic(sugestao(ambienteDoPedido(corpo.messages[0]?.content ?? '{}')));
  });

  rede.simular(ORIGEM.openai, (p) => {
    if (!autorizado(p, CHAVE.openai)) return json({ error: { type: 'invalid_request' } }, 401);
    const corpo = JSON.parse(p.corpo) as { input: { content: string }[] };
    return fluxoOpenAI({
      status: 'completed',
      output: [
        { type: 'web_search_call', action: { type: 'search', sources: [{ url: PAGINA_DA_LATA }] } },
        {
          type: 'message',
          content: [
            { type: 'output_text', text: sugestao(ambienteDoPedido(corpo.input.at(-1)?.content ?? '{}')), annotations: [] },
          ],
        },
      ],
      usage: { input_tokens: 100, output_tokens: 50 },
    });
  });
}

async function prepararPedido(page: Page, descricao: string): Promise<void> {
  await novoOrcamento(page);
  await preencherOpcional(page, 'Nome do cliente', 'João Conceição (teste)');
  await preencherOpcional(page, 'Contato do cliente', '(00) 00000-0000');
  await preencherOpcional(page, 'Endereço da obra', 'Rua Fictícia, 123');
  await usarCidade(page);
  await adicionarComodo(page);
  await campo(page, 'Descrição do serviço para a IA').fill(descricao);
}

const armazenado = (page: Page, onde: 'localStorage' | 'sessionStorage') =>
  page.evaluate((nome) => JSON.stringify({ ...window[nome] }), onde);

for (const provedor of ['anthropic', 'openai'] as const) {
  const outro: Provedor = provedor === 'anthropic' ? 'openai' : 'anthropic';

  test(`${provedor}: nada se aplica sem aceite, e a chave só vai ao provedor escolhido`, async ({
    page,
    rede,
  }, info) => {
    simularProvedores(rede);
    await guardarChave(page, outro);
    await guardarChave(page, provedor); // o último escolhido fica selecionado
    await prepararPedido(
      page,
      'Pintar as paredes para João Conceição (teste), na Rua Fictícia, 123.',
    );

    const ia = secao(page, 'Ajuda da IA (opcional)');
    await expect(campo(ia, 'Provedor de IA')).toHaveValue(provedor);
    await botao(ia, 'Pedir sugestão à IA').click();

    const previa = page.getByRole('group', { name: 'Prévia da sugestão' });
    await expect(previa).toContainText('passa a R$ 600,47');
    await expect(previa).toContainText(`Serviço novo: ${PINTURA}, Ambiente 1 (paredes), 2 demãos`);
    await expect(previa.getByRole('link', { name: 'Fonte: tintas.exemplo.invalid' })).toBeVisible();
    await expect(previa).toContainText('preço da IA sem fonte verificada');
    await expect(previa).toContainText(`${TINTA}, 3,6 L: R$ 90,00`);
    await expect(previa).toContainText('Dados fictícios de teste.');
    await expect(page.locator('a[href*="inventado.exemplo"]')).toHaveCount(0);
    await expect(barra(page)).toContainText('Pendente');
    await expect(grupo(page, TINTA)).toHaveCount(0);
    await foto(page, info, `ia-previa-${provedor}`);

    await botao(previa, 'Aplicar sugestão').click();
    await expect(barra(page)).toContainText('R$ 600,47');
    await expect(
      campo(grupo(page, TINTA), 'Preço da lata de 3,6 L (R$)'),
    ).toHaveAccessibleDescription(new RegExp(`IA ${NOME[provedor]}`));
    await expect(
      campo(grupo(page, TINTA), 'Preço da lata de 18 L (R$)'),
    ).toHaveAccessibleDescription(/preço da IA sem fonte verificada/);

    await expect(secao(page, 'Resumo')).toContainText('Há preço da IA sem fonte verificada.');

    // Um pedido, só ao provedor escolhido, sem dados do cliente.
    expect(rede.pedidos.filter((p) => p.origem === ORIGEM[outro])).toEqual([]);
    const enviados = rede.pedidos.filter((p) => p.origem === ORIGEM[provedor]);
    expect(enviados).toHaveLength(1);
    const [enviado] = enviados;
    if (!enviado) return;
    expect(enviado.cabecalhos.authorization).toBe(`Bearer ${CHAVE[provedor]}`);
    expect(enviado.cabecalhos['x-api-key']).toBeUndefined();
    if (provedor === 'anthropic') {
      expect(enviado.url.pathname).toBe('/v1/messages');
      expect(enviado.cabecalhos['anthropic-dangerous-direct-browser-access']).toBe('true');
    } else {
      expect(enviado.url.pathname).toBe('/v1/responses');
      expect((JSON.parse(enviado.corpo) as { store: boolean }).store).toBe(false);
    }
    expect(comoFoiPedido(enviado)).toEqual({
      fluxo: true,
      modelo: MODELO[provedor],
      esforco: provedor === 'openai' ? 'medium' : 'high',
      teto: TETO.pesquisa,
    });
    expect(enviado.corpo).toContain('web_search');
    for (const dado of ['João', 'Conceição', '00000-0000', 'Rua Fictícia']) {
      expect(enviado.corpo, `dado do cliente "${dado}" no pedido à IA`).not.toContain(dado);
    }

    // A chave não vai para PDF, exportação, URL, console nem para o armazenamento fixo.
    await salvar(page);
    // O preço veio da IA, mas nenhum PDF diz a origem nem a loja.
    const pdfs: string[] = [];
    for (const detalhado of [false, true]) {
      const nome = `orcamento-ia-${provedor}${detalhado ? '-detalhado' : ''}.pdf`;
      const pdf = await baixarPdf(page, artefato(info, nome), { detalhado });
      const texto = textoDoPdf(pdf.bytes);
      for (const trecho of ['R$270,00', 'R$330,47', 'R$600,47']) {
        expect(texto, `"${trecho}" no PDF`).toContain(trecho);
      }
      semCustosInternos(texto);
      expect(texto).not.toContain('TintasFictícias');
      expect(texto).not.toContain('tintas.exemplo');
      expect(texto.includes('3×embalagemde3,6LaR$90,00'), nome).toBe(detalhado);
      pdfs.push(pdf.bytes.toString('latin1') + texto);
    }
    expect(rede.violacoesCsp, 'CSP ao usar a IA e gerar o PDF').toEqual([]);
    const enderecoAtual = page.url();
    await menu(page, 'Configurações');
    const exportado = await readFile(await (await exportar(page)).path(), 'utf8');
    const fixo = await armazenado(page, 'localStorage');

    for (const chave of Object.values(CHAVE)) {
      for (const [onde, conteudo] of [
        ['PDF', pdfs.join('\n')],
        ['exportação', exportado],
        ['URL da página', enderecoAtual + page.url()],
        ['URLs pedidas', rede.urls.join('\n')],
        ['console', rede.console.join('\n')],
        ['localStorage', fixo],
      ] as const) {
        expect(conteudo, `chave em: ${onde}`).not.toContain(chave);
      }
    }
    for (const p of rede.pedidos) {
      for (const dono of ['anthropic', 'openai'] as const) {
        expect(p.url.href + p.corpo).not.toContain(CHAVE[dono]);
        if (p.origem !== ORIGEM[dono]) {
          expect(JSON.stringify(p.cabecalhos), `chave ${dono} em ${p.origem}`).not.toContain(
            CHAVE[dono],
          );
        }
      }
    }
  });

  test(`${provedor}: chave recusada vira mensagem fixa, sem repetir o provedor`, async ({
    page,
    rede,
  }) => {
    rede.simular(ORIGEM[provedor], () =>
      json(
        {
          type: 'error',
          error: { type: 'authentication_error', message: `recusada: ${CHAVE[provedor]}` },
        },
        401,
      ),
    );
    await guardarChave(page, provedor);
    await prepararPedido(page, 'Pintar as paredes.');
    await botao(page, 'Pedir sugestão à IA').click();
    await expect(secao(page, 'Ajuda da IA (opcional)')).toContainText('O provedor recusou a chave.');
    await expect(page.locator('body')).not.toContainText(CHAVE[provedor]);
    expect(rede.console.join('\n')).not.toContain(CHAVE[provedor]);
    expect(rede.pedidos.filter((p) => p.origem === ORIGEM[provedor])).toHaveLength(1);
  });
}

interface Gravada {
  perfil: { diaria: number };
  modelos: Record<Provedor, string>;
}

const gravada = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('orc:v1:config') ?? 'null') as Gravada);

for (const provedor of ['anthropic', 'openai'] as const) {
  test(`${provedor}: o modelo é travado, e o gravado por uma versão anterior não vale`, async ({
    page,
    rede,
  }) => {
    // A resposta não importa: o que se confere é o pedido.
    rede.simular(ORIGEM[provedor], () =>
      json({ type: 'error', error: { type: 'authentication_error', message: 'x' } }, 401),
    );
    await comPerfil(page);
    await guardarChave(page, provedor);

    const cartoes = page.getByRole('radiogroup', { name: 'Provedor de IA', exact: true });
    await expect(cartoes.getByRole('radio')).toHaveCount(3);
    await expect(cartaoDoProvedor(page, null)).not.toBeChecked();
    await expect(cartaoDoProvedor(page, provedor)).toBeChecked();
    const modelo = campo(page, provedor === 'openai' ? 'Modelo de pesquisa' : 'Modelo');
    await expect(modelo).toBeDisabled();
    await expect(modelo.getByRole('option')).toHaveText([OPCAO_DO_MODELO[provedor]]);
    await expect(page.locator('body')).not.toContainText(/codex/i);

    // Ao gravar, os dois ids fixos, para a versão anterior ainda conseguir ler; o perfil fica.
    const atual = await gravada(page);
    expect(atual.modelos).toEqual(MODELO);
    expect(atual.perfil.diaria).toBe(20000);

    // Uma aba na versão anterior regrava os modelos dela.
    const anteriores = provedor === 'openai'
      ? { ...MODELO, openai: 'gpt-6.3-astra' }
      : { ...MODELO, anthropic: 'claude-opus-5-6' };
    await page.evaluate(
      (config) => localStorage.setItem('orc:v1:config', JSON.stringify(config)),
      { ...atual, avisoIaVisto: true, modelos: anteriores },
    );
    await page.goto('./#/');
    await page.reload();
    expect((await gravada(page)).modelos).toEqual(anteriores);
    await campo(page, 'Conte a obra do seu jeito').fill('quarto 4 por 3');
    await botao(page, 'Enviar').click();
    await expect(page.locator('main')).toContainText('O provedor recusou a chave.');
    await expect(page.locator('body')).not.toContainText(/codex/i);

    const enviados = rede.pedidos.filter((p) => p.origem === ORIGEM[provedor]);
    expect(enviados.map(comoFoiPedido)).toEqual([
      { fluxo: true, modelo: provedor === 'openai' ? 'gpt-5.4-mini' : MODELO[provedor],
        esforco: provedor === 'openai' ? 'low' : 'high', teto: TETO.conversa },
    ]);
  });
}

test('sugestão descartada não muda o orçamento', async ({ page, rede }) => {
  simularProvedores(rede);
  await guardarChave(page, 'anthropic');
  await prepararPedido(page, 'Pintar as paredes.');
  await botao(page, 'Pedir sugestão à IA').click();
  await botao(page, 'Descartar sugestão').click();
  await expect(page.getByText('Sugestão descartada.')).toBeVisible();
  await expect(barra(page)).toContainText('Pendente');
  await expect(grupo(page, TINTA)).toHaveCount(0);
});

test('trocar de região com a prévia aberta impede aplicar', async ({ page, rede }) => {
  simularProvedores(rede);
  await guardarChave(page, 'anthropic');
  await prepararPedido(page, 'Pintar as paredes.');
  await botao(page, 'Pedir sugestão à IA').click();
  await expect(page.getByRole('group', { name: 'Prévia da sugestão' })).toBeVisible();

  const regiao = secao(page, 'Região da obra');
  await campo(regiao, 'Cidade').fill('Outra Cidade de Teste');
  await campo(regiao, 'Estado (UF)').selectOption('RJ');
  await botao(regiao, 'Usar cidade').click();
  await expect(regiao).toContainText('Região: Outra Cidade de Teste - RJ.');

  // A sugestão foi pesquisada para a região antiga: sai a prévia e não há como aplicar.
  const vencida = page.getByRole('group', { name: 'Sugestão de outra região' });
  await expect(vencida).toContainText('foi pedida para Cidade de Teste - SP');
  await expect(page.getByRole('group', { name: 'Prévia da sugestão' })).toHaveCount(0);
  await expect(botao(page, 'Aplicar sugestão')).toHaveCount(0);
  await expect(barra(page)).toContainText('Pendente');

  // "Pedir de novo" consulta já com a região atual.
  await botao(vencida, 'Pedir de novo').click();
  await expect(page.getByRole('group', { name: 'Prévia da sugestão' })).toBeVisible();
  await expect(vencida).toHaveCount(0);
  const enviados = rede.pedidos.filter((p) => p.origem === ORIGEM.anthropic);
  expect(enviados).toHaveLength(2);
  expect(enviados[1]?.corpo).toContain('Outra Cidade de Teste');

  await campo(regiao, 'Estado (UF)').selectOption('SP');
  await botao(regiao, 'Usar cidade').click();
  await botao(vencida, 'Descartar sugestão').click();
  await expect(page.getByText('Sugestão descartada.')).toBeVisible();
  await expect(vencida).toHaveCount(0);
  await expect(grupo(page, TINTA)).toHaveCount(0);
});

test('sem chave, a seção explica e não chama nenhum provedor', async ({ page, rede }) => {
  await novoOrcamento(page);
  await expect(secao(page, 'Ajuda da IA (opcional)')).toContainText(
    'O orçamento funciona sem ela.',
  );
  await expect(botao(page, 'Pedir sugestão à IA')).toHaveCount(0);
  expect(rede.pedidos).toEqual([]);
});

test('a chave dura só a sessão, a não ser que se peça para lembrar', async ({ page, context }) => {
  const chave = CHAVE.anthropic;
  await guardarChave(page, 'anthropic');
  await expect(
    page.getByText('Chave de API da Anthropic: guardada até fechar esta aba.'),
  ).toBeVisible();
  expect(await armazenado(page, 'sessionStorage')).toContain(chave);
  expect(await armazenado(page, 'localStorage')).not.toContain(chave);
  const outraAba = await context.newPage();
  await outraAba.goto('./#/config');
  await expect(botao(outraAba, 'Apagar chave da Anthropic')).toHaveCount(0);

  await guardarChave(page, 'anthropic', true);
  await expect(
    page.getByText('Chave de API da Anthropic: guardada neste aparelho.'),
  ).toBeVisible();
  expect(await armazenado(page, 'localStorage')).toContain(chave);
  expect(await armazenado(page, 'sessionStorage')).not.toContain(chave);
  await outraAba.reload();
  await botao(outraAba, 'Apagar chave da Anthropic').click();
  await expect(botao(outraAba, 'Apagar chave da Anthropic')).toHaveCount(0);
  expect(await armazenado(outraAba, 'localStorage')).not.toContain(chave);
});

// Com as animações ligadas: o segundo diálogo abre logo depois de o primeiro sair.
test('excluir com um pedido em andamento pergunta duas vezes, e recusar mantém o pedido', async ({
  page,
  rede,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  rede.simular(ORIGEM.openai, () => new Promise<Resposta>(() => undefined));
  await guardarChave(page, 'openai');
  await prepararPedido(page, 'Pintar as paredes.');
  await salvar(page);
  await botao(page, 'Pedir sugestão à IA').click();
  const cancelar = botao(page, 'Cancelar pedido');
  await expect(cancelar).toBeVisible();

  let primeira = confirmacao(page, true);
  await botao(page, 'Excluir orçamento').click();
  expect(await primeira).toContain('Interromper o pedido à IA?');
  expect(await confirmacao(page, false)).toBe('Excluir este orçamento? Não dá para desfazer.');
  await expect(dialogo(page)).toHaveCount(0);
  await expect(cancelar).toBeVisible();

  // O pedido segue, então a pergunta se repete.
  primeira = confirmacao(page, true);
  await botao(page, 'Excluir orçamento').click();
  expect(await primeira).toContain('Interromper o pedido à IA?');
  await confirmacao(page, true);
  await expect(page.getByText('Nenhum orçamento neste aparelho.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Orçamentos', level: 1 })).toBeFocused();
  expect(rede.pedidos.filter((p) => p.origem === ORIGEM.openai)).toHaveLength(1);
});
