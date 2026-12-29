// Envio do PDF pelo WhatsApp (R14). A folha de compartilhamento é simulada ou negada em todos
// os projetos, sem depender do navegador, e o wa.me é atendido por uma página local (apoio.ts):
// nada chega ao WhatsApp. Cliente, telefone e endereço são fictícios.
import type { BrowserContext, Page } from '@playwright/test';
import {
  PAGINA_WHATSAPP,
  barra,
  botao,
  caixaDeDetalhes,
  campo,
  expect,
  grupo,
  salvarSimples,
  test,
  preencherOpcional,
} from './apoio';

const CONTATO = '(11) 90000-0000';
const ENDERECO = 'Rua Fictícia, 123';
const FALHA = 'Não foi possível compartilhar. Use Baixar PDF.';
const ARQUIVO = /^orcamento-cliente-envio-\d{4}-\d{2}-\d{2}-\d{6}\.pdf$/;
const NUMERO_USADO = 'Número usado: +55 (11) 90000-0000. Confira antes de abrir.';
const SEM_NUMERO =
  'Não há um número reconhecível em “Contato do cliente”: o WhatsApp abre sem número e você escolhe a conversa.';

interface Compartilhado {
  nome: string;
  tipo: string;
  inicio: string;
}
interface Janela {
  __envios: Compartilhado[];
  __falhaDaFolha?: string;
}

/** Define as duas funções de compartilhar, para o caminho não depender do navegador. */
async function folha(page: Page, anexaArquivo: boolean): Promise<void> {
  await page.addInitScript((anexa) => {
    const janela = window as unknown as Janela;
    janela.__envios = [];
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => anexa });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (dados: ShareData) => {
        for (const f of dados.files ?? []) {
          janela.__envios.push({ nome: f.name, tipo: f.type, inicio: await f.slice(0, 5).text() });
        }
        if (janela.__falhaDaFolha) throw new DOMException('simulada', janela.__falhaDaFolha);
      },
    });
  }, anexaArquivo);
}

const envios = (page: Page) => page.evaluate(() => (window as unknown as Janela).__envios);
const enviar = (page: Page) => botao(page, 'Enviar pelo WhatsApp');
const conversa = (page: Page) =>
  page.getByRole('link', { name: 'Abrir conversa no WhatsApp', exact: true });
const destino = async (page: Page) => new URL((await conversa(page).getAttribute('href')) ?? '');
// O espaço depois de "R$" é não separável.
const texto = (url: URL) => url.searchParams.get('text')?.replace(/\u00a0/g, ' ') ?? '';

/** A pessoa confere o número antes de chegar ao link. */
async function numeroAntesDoLink(page: Page): Promise<void> {
  const numero = page.getByText(NUMERO_USADO);
  await expect(numero).toBeVisible();
  const acima = await numero.boundingBox();
  const link = await conversa(page).boundingBox();
  expect(acima?.y ?? Infinity).toBeLessThan(link?.y ?? 0);
}

/** O que não pode acontecer sem toque: baixar arquivo ou abrir janela. */
function vigiar(page: Page, context: BrowserContext) {
  const visto = { downloads: [] as string[], janelas: 0 };
  page.on('download', (d) => visto.downloads.push(d.suggestedFilename()));
  context.on('page', () => (visto.janelas += 1));
  return visto;
}

async function gerar(page: Page): Promise<void> {
  await botao(page, 'Gerar PDF').click();
  await expect(page.getByText('PDF pronto.')).toBeVisible();
}

async function orcamentoPronto(page: Page, contato: string): Promise<void> {
  await salvarSimples(page, 'Cliente Envio');
  await preencherOpcional(page, 'Contato do cliente', contato);
  await preencherOpcional(page, 'Endereço da obra', ENDERECO);
  await gerar(page);
}

test('com compartilhamento de arquivo, o PDF vai anexado, sem download nem link', async ({
  page,
  context,
  rede,
}) => {
  await folha(page, true);
  const visto = vigiar(page, context);
  await orcamentoPronto(page, CONTATO);
  expect(await envios(page)).toEqual([]);
  expect(visto).toEqual({ downloads: [], janelas: 0 });

  await enviar(page).click();
  await expect
    .poll(() => envios(page))
    .toEqual([{ nome: expect.stringMatching(ARQUIVO), tipo: 'application/pdf', inicio: '%PDF-' }]);
  await expect(page.getByText('Na lista que abrir, escolha o WhatsApp e o cliente.')).toBeVisible();
  await expect(conversa(page)).toHaveCount(0);

  // O único download é o pedido à parte: o envio não baixou nada.
  const baixado = page.waitForEvent('download');
  await botao(page, 'Baixar PDF').click();
  await baixado;
  expect(visto.downloads).toHaveLength(1);
  expect(visto.janelas).toBe(0);
  expect(rede.whatsapp).toEqual([]);
});

test('fechar a lista ou falhar oferece a conversa sem baixar; envio concluído não mostra link', async ({
  page,
  context,
  rede,
}) => {
  await folha(page, true);
  const visto = vigiar(page, context);
  await orcamentoPronto(page, CONTATO);
  const falharCom = (nome: string) =>
    page.evaluate((valor) => {
      (window as unknown as Janela).__falhaDaFolha = valor;
    }, nome);

  // Fechar a lista não é erro.
  await falharCom('AbortError');
  await enviar(page).click();
  await expect(conversa(page)).toBeVisible();
  const [compartilhado] = await envios(page);
  const orientacao = page.getByText(
    `Para mandar pela conversa, toque em Baixar PDF e anexe o arquivo ${compartilhado?.nome ?? ''}.`,
  );
  await expect(orientacao).toBeVisible();
  await numeroAntesDoLink(page);
  await expect(page.getByText(FALHA)).toHaveCount(0);

  await falharCom(''); // agora o envio se conclui
  await enviar(page).click();
  await expect.poll(async () => (await envios(page)).length).toBe(2);
  await expect(conversa(page)).toHaveCount(0);
  await expect(orientacao).toHaveCount(0);
  await expect(page.getByText(NUMERO_USADO)).toHaveCount(0);

  await falharCom('NotAllowedError');
  await enviar(page).click();
  await expect(page.getByText(FALHA)).toBeVisible();
  await expect(conversa(page)).toBeVisible();
  await expect(orientacao).toBeVisible();
  expect(visto).toEqual({ downloads: [], janelas: 0 });
  expect(rede.whatsapp).toEqual([]);
});

test('sem compartilhar arquivo, baixa o PDF e oferece a conversa com total e validade, sem o endereço', async ({
  page,
  context,
  rede,
}) => {
  await folha(page, false);
  const visto = vigiar(page, context);
  await salvarSimples(page, 'Cliente Envio');
  await preencherOpcional(page, 'Contato do cliente', CONTATO);
  await preencherOpcional(page, 'Endereço da obra', ENDERECO);
  await campo(page, 'Validade (dias)').fill('15');
  await page.getByText('Seus dados no PDF').click();
  await preencherOpcional(page, 'Seu nome ou empresa', 'Pintor Fictício');
  await gerar(page);
  await expect(conversa(page)).toHaveCount(0);
  expect(visto).toEqual({ downloads: [], janelas: 0 });
  expect(rede.whatsapp).toEqual([]);

  const baixado = page.waitForEvent('download');
  await enviar(page).click();
  const nome = (await baixado).suggestedFilename();
  expect(nome).toMatch(ARQUIVO);
  await expect(
    page.getByText(`PDF baixado agora. Abra a conversa e anexe o arquivo ${nome}.`),
  ).toBeVisible();

  // Baixou e mostrou o link, mas o WhatsApp só abre com outro toque.
  await numeroAntesDoLink(page);
  expect(await envios(page)).toEqual([]);
  expect(visto.janelas).toBe(0);
  expect(rede.whatsapp).toEqual([]);

  const url = await destino(page);
  expect(`${url.origin}${url.pathname}`).toBe('https://wa.me/5511900000000');
  expect([...url.searchParams.keys()]).toEqual(['text']);
  // Texto inteiro: o endereço da obra não pode estar em lugar nenhum dele.
  expect(texto(url)).toBe(
    'Olá! Segue o orçamento de pintura.\nPintor Fictício\nTotal: R$ 111,70\n' +
      'Validade: 15 dias a contar do recebimento.',
  );
  await expect(page.getByText(SEM_NUMERO)).toHaveCount(0);
  expect((await conversa(page).boundingBox())?.height).toBeGreaterThanOrEqual(43.5);

  const nova = context.waitForEvent('page');
  await conversa(page).click();
  await expect((await nova).getByRole('heading', { name: PAGINA_WHATSAPP })).toBeVisible();
  expect(rede.whatsapp).toEqual([url.href]);
  expect(visto.janelas).toBe(1);
});

test('telefone sem DDD, mesmo com outro número ao lado: conversa sem número e aviso', async ({
  page,
}) => {
  await folha(page, false);
  await salvarSimples(page, 'Cliente Envio');
  // Os dígitos do apartamento não podem completar um número.
  for (const contato of ['9000-0000 ap 12', '98765-4321 ap 12']) {
    await preencherOpcional(page, 'Contato do cliente', contato);
    await gerar(page);
    await enviar(page).click();

    const url = await destino(page);
    expect(`${url.origin}${url.pathname}`, contato).toBe('https://wa.me/');
    expect(texto(url)).toContain('Total: R$ 111,70');
    await expect(page.getByText(SEM_NUMERO)).toBeVisible();
    await expect(page.getByText(/^Número usado:/)).toHaveCount(0);
  }
});

test('mudar o orçamento retira o envio antigo, e a versão nova sai com outro nome', async ({
  page,
}) => {
  await folha(page, false);
  // Relógio parado: o segundo só muda quando o teste manda.
  await page.clock.setFixedTime('2026-12-28T10:00:00-03:00');
  await orcamentoPronto(page, CONTATO);
  const enviarEBaixar = async () => {
    const espera = page.waitForEvent('download');
    await enviar(page).click();
    return (await espera).suggestedFilename();
  };
  const primeiro = await enviarEBaixar();
  expect(primeiro).toBe('orcamento-cliente-envio-2026-12-28-100000.pdf');
  await expect(conversa(page)).toBeVisible();

  // Pedir os detalhes troca o documento: o pronto não vale para o que está marcado.
  await caixaDeDetalhes(page).check();
  await expect(enviar(page)).toHaveCount(0);
  await expect(conversa(page)).toHaveCount(0);
  await caixaDeDetalhes(page).uncheck();

  await campo(grupo(page, 'Extra 1'), 'Preço unitário do extra (R$)').fill('200');
  await expect(barra(page)).toContainText('R$ 223,39');
  await expect(enviar(page)).toHaveCount(0);
  await expect(botao(page, 'Baixar PDF')).toHaveCount(0);
  await expect(conversa(page)).toHaveCount(0);

  // O link só volta depois de um novo toque, já com o total e o arquivo novos.
  await page.clock.setFixedTime('2026-12-28T10:00:01-03:00');
  await gerar(page);
  await expect(conversa(page)).toHaveCount(0);
  const segundo = await enviarEBaixar();
  expect(segundo).toBe('orcamento-cliente-envio-2026-12-28-100001.pdf');
  await expect(
    page.getByText(`PDF baixado agora. Abra a conversa e anexe o arquivo ${segundo}.`),
  ).toBeVisible();
  await expect(page.getByText(primeiro)).toHaveCount(0);
  expect(texto(await destino(page))).toContain('Total: R$ 223,39');
});
