// Envio do PDF pelo WhatsApp (R14). A folha de compartilhamento é simulada ou negada em todos
// os projetos, sem depender do navegador, e o wa.me é atendido por uma página local (apoio.ts):
// nada chega ao WhatsApp. Cliente, telefone e endereço são fictícios.
import type { BrowserContext, Page } from '@playwright/test';
import {
  PAGINA_WHATSAPP,
  barra,
  botao,
  campo,
  expect,
  grupo,
  salvarSimples,
  test,
} from './apoio';

const CONTATO = '(11) 90000-0000';
const ENDERECO = 'Rua Fictícia, 123';
const FALHA = 'Não foi possível compartilhar. Use Baixar PDF.';
const ARQUIVO = /^orcamento-cliente-envio-\d{4}-\d{2}-\d{2}\.pdf$/;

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
  await campo(page, 'Contato do cliente').fill(contato);
  await campo(page, 'Endereço da obra').fill(ENDERECO);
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

test('fechar a lista de compartilhar não é erro; outra falha avisa e não abre o WhatsApp', async ({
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

  await falharCom('AbortError');
  await enviar(page).click();
  await expect.poll(async () => (await envios(page)).length).toBe(1);
  // Dá tempo de a recusa chegar à tela antes de afirmar que nada apareceu.
  await page.waitForTimeout(500);
  await expect(page.getByText(FALHA)).toHaveCount(0);
  await expect(page.getByText('PDF pronto.')).toBeVisible();

  await falharCom('NotAllowedError');
  await enviar(page).click();
  await expect(page.getByText(FALHA)).toBeVisible();
  await expect(conversa(page)).toHaveCount(0);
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
  await campo(page, 'Contato do cliente').fill(CONTATO);
  await campo(page, 'Endereço da obra').fill(ENDERECO);
  await campo(page, 'Validade (dias)').fill('15');
  await page.getByText('Seus dados no PDF').click();
  await campo(page, 'Seu nome ou empresa').fill('Pintor Fictício');
  await gerar(page);
  await expect(conversa(page)).toHaveCount(0);
  expect(visto).toEqual({ downloads: [], janelas: 0 });
  expect(rede.whatsapp).toEqual([]);

  const baixado = page.waitForEvent('download');
  await enviar(page).click();
  const nome = (await baixado).suggestedFilename();
  expect(nome).toMatch(ARQUIVO);
  await expect(
    page.getByText(`PDF baixado. Abra a conversa e anexe o arquivo ${nome}.`),
  ).toBeVisible();

  // Baixou e mostrou o link, mas o WhatsApp só abre com outro toque.
  await expect(conversa(page)).toBeVisible();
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
  await expect(page.getByText(/Não há um número reconhecível/)).toHaveCount(0);
  expect((await conversa(page).boundingBox())?.height).toBeGreaterThanOrEqual(43.5);

  const nova = context.waitForEvent('page');
  await conversa(page).click();
  await expect((await nova).getByRole('heading', { name: PAGINA_WHATSAPP })).toBeVisible();
  expect(rede.whatsapp).toEqual([url.href]);
  expect(visto.janelas).toBe(1);
});

test('contato sem telefone: a conversa abre sem número e a tela avisa', async ({ page }) => {
  await folha(page, false);
  // Oito dígitos, sem DDD: não dá para saber o número.
  await orcamentoPronto(page, 'Recado no portão, 9000-0000');
  await enviar(page).click();

  const url = await destino(page);
  expect(`${url.origin}${url.pathname}`).toBe('https://wa.me/');
  expect(texto(url)).toContain('Total: R$ 111,70');
  await expect(
    page.getByText(
      'Não há um número reconhecível em “Contato do cliente”: o WhatsApp abre sem número e você escolhe a conversa.',
    ),
  ).toBeVisible();
});

test('mudar o orçamento depois de gerar retira o envio antigo', async ({ page }) => {
  await folha(page, false);
  await orcamentoPronto(page, CONTATO);
  await enviar(page).click();
  await expect(conversa(page)).toBeVisible();

  await campo(grupo(page, 'Extra 1'), 'Preço unitário do extra (R$)').fill('200');
  await expect(barra(page)).toContainText('R$ 223,39');
  await expect(enviar(page)).toHaveCount(0);
  await expect(botao(page, 'Baixar PDF')).toHaveCount(0);
  await expect(conversa(page)).toHaveCount(0);

  // O link só volta depois de um novo toque, já com o total novo.
  await gerar(page);
  await expect(conversa(page)).toHaveCount(0);
  await enviar(page).click();
  expect(texto(await destino(page))).toContain('Total: R$ 223,39');
});
