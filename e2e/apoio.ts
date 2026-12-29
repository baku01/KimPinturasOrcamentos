// Simulação da rede, vigias (CSP, destinos, erros) e passos comuns das telas.
// Todos os dados são fictícios; nenhum pedido sai da máquina.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test as base } from '@playwright/test';
import type { Download, Locator, Page, TestInfo } from '@playwright/test';

export { expect };

// Cópia independente da lista do aplicativo: um destino novo lá precisa falhar aqui.
export const ORIGEM = {
  nominatim: 'https://nominatim.openstreetmap.org',
  overpass: 'https://overpass.private.coffee',
  overpassReserva: 'https://ovp.dresel.systems',
  brasilapi: 'https://brasilapi.com.br',
  anthropic: 'https://api.anthropic.com',
  openai: 'https://api.openai.com',
} as const;

/** Fora de ORIGEM de propósito: não é destino de rede do app, só link que a pessoa abre (R14). */
export const WHATSAPP = 'https://wa.me';
export const PAGINA_WHATSAPP = 'WhatsApp simulado';

export interface Pedido {
  origem: string;
  metodo: string;
  url: URL;
  cabecalhos: Record<string, string>;
  corpo: string;
}

export interface Resposta {
  status?: number;
  tipo: string;
  corpo: string;
}

type Responder = (pedido: Pedido) => Resposta | Promise<Resposta>;

export interface Rede {
  /** Troca a resposta de uma das origens permitidas. */
  simular(origem: string, responder: Responder): void;
  pedidos: Pedido[]; // só os de fora do site
  urls: string[]; // todos
  console: string[];
  violacoesCsp: string[];
  foraDaLista: string[];
  whatsapp: string[]; // endereços do WhatsApp abertos, todos atendidos pela simulação
}

export const json = (dados: unknown, status = 200): Resposta => ({
  status,
  tipo: 'application/json',
  corpo: JSON.stringify(dados),
});

export const LOJAS = [
  {
    type: 'node',
    id: 1,
    lat: -23.501,
    lon: -46.601,
    tags: { shop: 'paint', name: 'Tintas Fictícias', website: 'https://tintas.exemplo.invalid/' },
  },
  {
    type: 'way',
    id: 2,
    center: { lat: -23.51, lon: -46.61 },
    tags: { shop: 'hardware', name: 'Depósito Fictício' },
  },
  {
    type: 'node',
    id: 3,
    lat: -23.52,
    lon: -46.62,
    tags: { shop: 'doityourself', name: 'Loja Maliciosa Fictícia', website: 'javascript:alert(1)' },
  },
];

// --- mapa e CEP (decisão 20) ----------------------------------------------------------
// Como os serviços reais: a `location` da BrasilAPI é o centro da cidade, qualquer que seja o
// CEP. Posição mais fina só vem do Nominatim, e só para o que ele tem: rua ou CEP que não
// estejam no mapa simulado não devolvem nada.

export interface Ponto {
  lat: string;
  lon: string;
}
export interface Mapa {
  ruas?: Record<string, Ponto>; // pelo nome da rua
  ceps?: Record<string, Ponto & { cidade: string; uf: string }>; // "00000-000"
  cidades?: Record<string, Ponto>; // sem entrada: CENTRO
}

/** Centro de qualquer cidade fictícia. */
export const CENTRO: Ponto = { lat: '-23.5', lon: '-46.6' };
/** Rua do CEP padrão, fora do centro de propósito. */
export const RUA_DO_CEP = 'Rua Fictícia do CEP';
const PONTO_DA_RUA: Ponto = { lat: '-23.52', lon: '-46.6' };
const UF_DO_ESTADO: Record<string, string> = {
  'São Paulo': 'SP',
  'Rio de Janeiro': 'RJ',
  'Minas Gerais': 'MG',
};

export const cepSimulado = (city: string, state: string, street?: string): Resposta =>
  json({
    state,
    city,
    ...(street === undefined ? {} : { street }),
    location: { type: 'Point', coordinates: { latitude: CENTRO.lat, longitude: CENTRO.lon } },
  });

export function mapaSimulado({ ruas = {}, ceps = {}, cidades = {} }: Mapa = {}): Responder {
  const conhecidas: Record<string, Ponto> = { [RUA_DO_CEP]: PONTO_DA_RUA, ...ruas };
  const endereco = (city: string, uf: string) => ({
    city,
    'ISO3166-2-lvl4': `BR-${uf}`,
    country_code: 'br',
  });
  const achado = ({ lat, lon }: Ponto, city: string, uf: string) =>
    json([{ lat, lon, address: endereco(city, uf) }]);
  return ({ url }) => {
    if (url.pathname === '/reverse') return json({ address: endereco('Cidade de Teste', 'SP') });
    const busca = url.searchParams;
    const cep = busca.get('postalcode');
    if (cep !== null) {
      const ponto = ceps[cep];
      return ponto ? achado(ponto, ponto.cidade, ponto.uf) : json([]);
    }
    const city = busca.get('city') ?? '';
    const uf = UF_DO_ESTADO[busca.get('state') ?? ''] ?? '';
    const rua = busca.get('street');
    if (rua === null) return achado(cidades[city] ?? CENTRO, city, uf);
    const ponto = conhecidas[rua];
    return ponto ? achado(ponto, city, uf) : json([]);
  };
}

/** O que o pedido leva, com os espaços de volta, para procurar texto que não podia sair. */
export const legivel = (p: Pedido): string =>
  decodeURIComponent(p.url.href.replace(/\+/g, ' ')) + p.corpo;

const PADRAO: [string, Responder][] = [
  [ORIGEM.nominatim, mapaSimulado()],
  [ORIGEM.brasilapi, () => cepSimulado('Cidade de Teste', 'SP', RUA_DO_CEP)],
  [ORIGEM.overpass, () => json({ elements: LOJAS })],
  [ORIGEM.overpassReserva, () => json({ elements: LOJAS })],
  // IA: cada teste define o que espera; sem isso, a chamada falha.
  [ORIGEM.anthropic, () => json({ erro: 'sem simulação neste teste' }, 500)],
  [ORIGEM.openai, () => json({ erro: 'sem simulação neste teste' }, 500)],
];

/**
 * Diária 200, condução 12 e comida 25, como o app grava: sem a diária a conversa não abre.
 */
export const configComPerfil = (diaria: number) => JSON.stringify({
  provedor: null,
  // Modelos de uma versão anterior, de propósito: o app tem de ignorá-los.
  modelos: { anthropic: 'claude-opus-5-6', openai: 'gpt-6.2-sol' },
  prestador: { nome: '', documento: '', contato: '' },
  perfil: {
    diaria,
    rendaMensal: null,
    diasMes: 20,
    transporteDia: 1200,
    alimentacaoDia: 2500,
    ajudantes: 0,
    diariaAjudante: null,
    jornadaH: 8,
    despesasMes: { ferramentas: 0, equipamentos: 0, outras: 0 },
    reservaPct: 10,
    lucroPct: 7.4,
    impostoPct: 0,
    rendimentoExtraPct: 80,
  },
});

export const test = base.extend<{ rede: Rede; primeiraVisita: boolean; comecar: void }>({
  /** `test.use({ primeiraVisita: true })`: aparelho sem nada nas Configurações. */
  primeiraVisita: [false, { option: true }],
  comecar: [
    async ({ context, primeiraVisita }, use) => {
      if (!primeiraVisita) {
        await context.addInitScript((texto) => {
          // about:blank não tem armazenamento.
          if (location.protocol === 'http:' && localStorage.getItem('orc:v1:config') === null) {
            localStorage.setItem('orc:v1:config', texto);
          }
        }, configComPerfil(20000));
      }
      await use();
    },
    { auto: true },
  ],
  rede: [
    async ({ context }, use) => {
      const respostas = new Map(PADRAO);
      const erros: string[] = [];
      const rede: Rede = {
        simular: (origem, responder) => respostas.set(origem, responder),
        pedidos: [],
        urls: [],
        console: [],
        violacoesCsp: [],
        foraDaLista: [],
        whatsapp: [],
      };

      await context.exposeFunction('__violacaoCsp', (texto: string) => {
        rede.violacoesCsp.push(texto);
      });
      await context.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (e) => {
          const janela = window as unknown as {
            __violacaoCsp(texto: string): Promise<void>;
            __capturando?: boolean;
          };
          // Ligado só por foto() no WebKit, onde o Playwright insere <style>body {}</style>.
          const daCaptura =
            janela.__capturando &&
            e.violatedDirective.startsWith('style-src') &&
            e.blockedURI === 'inline';
          if (daCaptura) return;
          const alvo = e.target instanceof Element ? e.target.tagName : 'documento';
          void janela.__violacaoCsp(`${e.violatedDirective} ${e.blockedURI} em ${alvo}`);
        });
      });
      context.on('request', (pedido) => rede.urls.push(pedido.url()));
      context.on('console', (mensagem) => rede.console.push(mensagem.text()));
      context.on('weberror', (erro) => erros.push(erro.error().message));

      await context.route('**/*', async (route) => {
        const pedido = route.request();
        const url = new URL(pedido.url());
        if (url.hostname === '127.0.0.1') return route.continue();
        // Só a navegação é atendida; um fetch para o WhatsApp cai em "fora da lista".
        if (url.origin === WHATSAPP && pedido.isNavigationRequest()) {
          rede.whatsapp.push(pedido.url());
          return route.fulfill({
            contentType: 'text/html; charset=utf-8',
            body: `<!doctype html><link rel="icon" href="data:,"><h1>${PAGINA_WHATSAPP}</h1>`,
          });
        }
        const responder = respostas.get(url.origin);
        if (!responder) {
          rede.foraDaLista.push(pedido.url());
          return route.abort();
        }
        const cabecalhos = await pedido.allHeaders();
        const cors = { 'access-control-allow-origin': '*' };
        if (pedido.method() === 'OPTIONS') {
          return route.fulfill({
            status: 204,
            headers: {
              ...cors,
              'access-control-allow-methods': 'GET, POST',
              'access-control-allow-headers': cabecalhos['access-control-request-headers'] ?? '',
            },
          });
        }
        const lido: Pedido = {
          origem: url.origin,
          metodo: pedido.method(),
          url,
          cabecalhos,
          corpo: pedido.postData() ?? '',
        };
        rede.pedidos.push(lido);
        const resposta = await responder(lido);
        return route.fulfill({
          status: resposta.status ?? 200,
          headers: cors,
          contentType: resposta.tipo,
          body: resposta.corpo,
        });
      });

      await use(rede);

      expect(rede.violacoesCsp, 'violações de CSP').toEqual([]);
      expect(rede.foraDaLista, 'destinos de rede fora da lista').toEqual([]);
      expect(erros, 'erros não tratados na página').toEqual([]);
    },
    { auto: true },
  ],
});

/**
 * Exporta e espera o aviso. Ele sai 100 ms depois e empurra a página: um clique dado nesse
 * instante se perde no WebKit (visto no CI, no botão do menu).
 */
export async function exportar(page: Page): Promise<Download> {
  const espera = page.waitForEvent('download');
  await botao(page, 'Exportar orçamentos').click();
  const baixado = await espera;
  await expect(page.getByText('Cópia exportada. Ela não contém chaves.')).toBeVisible();
  return baixado;
}

// --- localizadores -------------------------------------------------------------------

export const PINTURA = 'Pintura de parede interna (premium)';
export const TINTA = 'Tinta acrílica premium branca fosca';
export const PRECO_POR_LITRO = 'Preço por L (R$)';
/** Título da tela inicial, que é a conversa. */
export const TITULO_CONVERSA = 'Que pintura vamos orçar?';
export const PRIMEIRA_PERGUNTA_DA_OBRA = 'O que vai pintar?';
export const ELEMENTOS_DA_OBRA = [
  'Paredes de dentro', 'Tetos', 'Paredes de fora', 'Fachada', 'Muro',
  'Portas', 'Janelas', 'Grades', 'Portões', 'Pisos', 'Outra coisa',
] as const;
/** Endereço de um orçamento que já tem id (salvo ou em rascunho). */
export const ENDERECO_COM_ID = /#\/orcamento\/[0-9a-f-]{36}$/;

export const secao = (page: Page, nome: string) =>
  page.getByRole('region', { name: nome, exact: true });
export const grupo = (page: Page, nome: string) =>
  page.getByRole('group', { name: nome, exact: true });
export const campo = (escopo: Page | Locator, rotulo: string) =>
  escopo.getByLabel(rotulo, { exact: true });
/** Preenche um campo que pode estar num bloco "(opcional)" recolhido, abrindo o bloco antes. */
export async function preencherOpcional(
  escopo: Page | Locator,
  rotulo: string,
  valor: string,
): Promise<void> {
  const alvo = campo(escopo, rotulo);
  await expect(alvo).toBeAttached();
  const fechado = alvo.locator('xpath=ancestor::details[not(@open)]');
  if ((await fechado.count()) > 0) await fechado.locator('> summary').click();
  await alvo.fill(valor);
}
export const botao = (escopo: Page | Locator, nome: string) =>
  escopo.getByRole('button', { name: nome, exact: true });
export const barra = (page: Page) => secao(page, 'Total do orçamento');
export const titulo = (page: Page, nome: string) =>
  page.getByRole('heading', { level: 1, name: nome, exact: true });
export const ROTA_DE_CONVERSA = /^#\/conversa\/[^/]+$/;

export async function rotaDaConversa(link: Locator): Promise<string> {
  await expect(link).toHaveAttribute('href', ROTA_DE_CONVERSA);
  const href = await link.getAttribute('href');
  if (!href) throw new Error('link da conversa sem endereço');
  return href;
}

export const lado = (page: Page) => page.locator('#menu-lateral');
export const historico = (page: Page) =>
  lado(page).getByRole('navigation', { name: 'Histórico', exact: true });
export const linkDoMenu = (page: Page, nome: string) =>
  lado(page)
    .getByRole('link', { name: nome, exact: true })
    .and(page.locator('a:not(nav[aria-label="Histórico"] a)'));
export const caixaDeDetalhes = (page: Page) =>
  page.getByRole('checkbox', { name: 'Mostrar detalhes dos custos', exact: true });
export const doResumo = (page: Page, nome: string) =>
  secao(page, 'Resumo')
    .locator('dl > div')
    .filter({ has: page.getByText(nome, { exact: true }) })
    .locator('dd');

// --- passos ---------------------------------------------------------------------------

/** Deixa os links do menu à vista, inclusive quando a gaveta já está aberta. */
export async function abrirMenu(page: Page): Promise<void> {
  if (!(await page.evaluate(() => matchMedia('(min-width: 64rem)').matches))) {
    // Fechar pode continuar visível durante a animação de saída. O estado da gaveta
    // vem de aria-expanded, mesmo quando o cabeçalho está inerte por ela estar aberta.
    const abrir = page.locator('button[aria-label="Abrir menu"][aria-controls="menu-lateral"]');
    await expect(abrir).toBeVisible();
    if ((await abrir.getAttribute('aria-expanded')) === 'false') await abrir.click();
    await expect(abrir).toHaveAttribute('aria-expanded', 'true');
  }
  await expect(linkDoMenu(page, 'Orçamentos')).toBeVisible();
}

/** Abre a gaveta ou expande a faixa. O histórico ainda pode estar vazio. */
export async function abrirHistorico(page: Page): Promise<void> {
  await abrirMenu(page);
  const expandir = botao(lado(page), 'Expandir menu');
  if (await expandir.isVisible()) {
    await expandir.click();
    await expect(botao(lado(page), 'Recolher menu')).toBeVisible();
  }
}

/** Vai a uma tela pelo menu, sem confundir os links dele com os do cabeçalho. */
export async function menu(page: Page, nome: string): Promise<void> {
  await abrirMenu(page);
  await linkDoMenu(page, nome).click();
}

/** O app foca o título na troca de rota, depois de montar a tela. */
export async function irParaTela(page: Page, endereco: string, nome: string): Promise<void> {
  const anterior = page.url();
  const resposta = await page.goto(endereco);
  const cabecalho = titulo(page, nome);
  if (resposta === null && page.url() !== anterior) {
    await expect(cabecalho).toBeFocused();
  } else {
    await expect(cabecalho).toBeVisible();
  }
}

/** Edição avançada em branco; a tela inicial é a conversa. */
export async function novoOrcamento(page: Page, inicio = './'): Promise<void> {
  await irParaTela(page, `${inicio}#/orcamento/novo`, 'Novo orçamento');
}

export async function usarCidade(page: Page): Promise<void> {
  const regiao = secao(page, 'Região da obra');
  await campo(regiao, 'Cidade').fill('Cidade de Teste');
  await campo(regiao, 'Estado (UF)').selectOption('SP');
  await botao(regiao, 'Usar cidade').click();
  await expect(regiao).toContainText('Região: Cidade de Teste - SP.');
}

/** Cômodo 4 × 3 × 2,5 m com uma porta 0,9 × 2,1 m: 33,11 m² de parede. */
export async function adicionarComodo(page: Page): Promise<void> {
  await botao(page, 'Adicionar ambiente').click();
  const ambiente = grupo(page, 'Ambiente 1');
  await campo(ambiente, 'Comprimento (m)').fill('4');
  await campo(ambiente, 'Largura (m)').fill('3');
  await campo(ambiente, 'Pé-direito (m)').fill('2,5');
  await botao(ambiente, 'Descontar porta ou janela').click();
  await campo(ambiente, 'Largura do vão (m)').fill('0,9');
  await campo(ambiente, 'Altura do vão (m)').fill('2,1');
}

export async function adicionarServico(page: Page, nome = PINTURA): Promise<void> {
  const formulario = page.getByRole('form', { name: 'Adicionar serviço' });
  await campo(formulario, 'Serviço ou conjunto pronto').selectOption({ label: nome });
  await botao(formulario, 'Adicionar serviço').click();
}

export async function adicionarLata(
  page: Page,
  tamanho: string,
  preco: string,
  loja: string,
): Promise<void> {
  const tinta = grupo(page, TINTA);
  const formulario = tinta.getByRole('form', { name: `Nova lata de ${TINTA}` });
  await campo(formulario, 'Tamanho da lata (L)').fill(tamanho);
  await campo(formulario, 'Preço da lata (R$)').fill(preco);
  await campo(formulario, 'Loja (opcional)').fill(loja);
  await botao(formulario, 'Informar preço da lata').click();
  await expect(formulario).toContainText(`Preço da lata de ${tamanho} L incluído.`);
}

/** Extra digitado, com quantidade 1 e ainda sem preço (os sugeridos nascem sem quantidade). */
export async function adicionarExtra(page: Page, descricao = 'Andaime'): Promise<void> {
  await botao(page, 'Adicionar outro extra').click();
  const extra = grupo(page, 'Extra 1');
  await campo(extra, 'Descrição do extra').fill(descricao);
  await campo(extra, 'Quantidade do extra').fill('1');
}

export async function salvar(page: Page): Promise<void> {
  await botao(page, 'Salvar orçamento').click();
  await expect(page.getByText('Orçamento salvo neste aparelho.')).toBeVisible();
}

/** Orçamento mínimo, só com um extra de R$ 100,00: total R$ 111,70 (4% e 7,4%). */
export async function salvarSimples(page: Page, cliente: string): Promise<void> {
  await novoOrcamento(page);
  await preencherOpcional(page, 'Nome do cliente', cliente);
  await adicionarExtra(page);
  await campo(grupo(page, 'Extra 1'), 'Preço unitário do extra (R$)').fill('100');
  await expect(barra(page)).toContainText('R$ 111,70');
  await salvar(page);
}

/**
 * Aparelho sem espaço: o `localStorage` passa a recusar gravação quando o teste manda.
 * Chamar antes de abrir a página.
 */
export async function aparelhoSemEspaco(page: Page): Promise<(cheio: boolean) => Promise<void>> {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, chave: string, valor: string) {
      const cheio = (window as unknown as { __cheio?: boolean }).__cheio;
      if (cheio && this === window.localStorage) {
        throw new DOMException('cheio', 'QuotaExceededError');
      }
      original.call(this, chave, valor);
    };
  });
  return (cheio) =>
    page.evaluate((valor) => {
      (window as unknown as { __cheio?: boolean }).__cheio = valor;
    }, cheio);
}

export const dialogo = (page: Page) => page.getByRole('alertdialog');

/** Responde ao próximo diálogo de confirmação do app e devolve o título e o texto dele. */
export async function confirmacao(page: Page, aceitar: boolean): Promise<string> {
  await dialogo(page).waitFor();
  const titulo = await dialogo(page).getByRole('heading').innerText();
  const texto = dialogo(page).locator('.dialogo-corpo > p');
  const visto = [titulo, ...(await texto.allInnerTexts())].join(' ');
  // O primeiro botão recusa, o segundo aceita.
  await dialogo(page).getByRole('button').nth(aceitar ? 1 : 0).click();
  await dialogo(page).filter({ hasText: titulo }).waitFor({ state: 'hidden' });
  return visto;
}

/** O campo inteiro fica dentro da tela e acima da barra fixa do total. */
export async function naoEncoberto(page: Page, alvo: Locator): Promise<void> {
  await expect
    .poll(
      async () => {
        const c = await alvo.boundingBox();
        const b = await barra(page).boundingBox();
        if (!c || !b) return 'sem caixa';
        if (c.y >= 0 && c.y + c.height <= b.y) return 'visível';
        return `campo de ${c.y} a ${c.y + c.height}, barra em ${b.y}`;
      },
      { message: 'campo em foco escondido pela barra fixa' },
    )
    .toBe('visível');
}

/** Nenhuma das larguras tem rolagem lateral; a janela volta ao tamanho que tinha. */
export async function semRolagemLateral(
  page: Page,
  tela: string,
  larguras: number[],
): Promise<void> {
  const inicial = page.viewportSize();
  for (const largura of larguras) {
    await page.setViewportSize({ width: largura, height: 740 });
    const medida = await page.evaluate((limite) => {
      const fora = [...document.querySelectorAll('body *')]
        .filter((e) => e.checkVisibility() && e.getBoundingClientRect().right > limite + 0.5)
        .slice(0, 5)
        .map((e) => e.outerHTML.slice(0, 120));
      return { total: document.documentElement.scrollWidth, fora };
    }, largura);
    expect
      .soft(medida.total, `${tela} em ${largura}px: ${medida.fora.join(' | ')}`)
      .toBeLessThanOrEqual(largura);
  }
  if (inicial) await page.setViewportSize(inicial);
}

/** Elementos visíveis do seletor menores que 44 × 44 px. Rádio e caixa valem pelo rótulo. */
export function menoresQue44(page: Page, seletor: string, abrirDetalhes = true): Promise<string[]> {
  return page.evaluate(async ({ alvos, abrir }) => {
    if (abrir) {
      for (const detalhe of document.querySelectorAll('details')) detalhe.open = true;
    }
    // O botão tocado encolhe e volta: medir no meio do caminho dá menos que o tamanho real.
    // As infinitas não acabam nunca, e uma cancelada rejeita sem que isso importe.
    const assentar = () =>
      Promise.all(
        document
          .getAnimations()
          .filter(
            (a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity,
          )
          .map((a) => a.finished.catch(() => undefined)),
      );
    const medir = () =>
      [...document.querySelectorAll<HTMLElement>(alvos)].flatMap((elemento) => {
        const toque = elemento.matches('[type=radio], [type=checkbox]')
          ? (elemento.closest('label') ?? elemento)
          : elemento;
        if (!toque.checkVisibility()) return [];
        const { width, height } = toque.getBoundingClientRect();
        if (width >= 43.5 && height >= 43.5) return [];
        const rotulo = (elemento as HTMLInputElement).labels?.[0] ?? elemento;
        const nome = elemento.getAttribute('aria-label') ?? rotulo.textContent?.trim() ?? '';
        return [`${elemento.tagName} "${nome.slice(0, 60)}": ${width.toFixed(0)}×${height.toFixed(0)}`];
      });
    await assentar();
    // Uma animação pode começar depois da espera; o alvo pequeno de verdade continua pequeno.
    let pequenos = medir();
    for (let i = 0; i < 10 && pequenos.length > 0; i++) {
      await new Promise((pronto) => setTimeout(pronto, 50));
      await assentar();
      pequenos = medir();
    }
    return pequenos;
  }, { alvos: seletor, abrir: abrirDetalhes });
}

export async function tabAte(page: Page, alvo: Locator): Promise<void> {
  for (let i = 0; i < 120; i++) {
    await page.keyboard.press('Tab');
    if (await alvo.evaluate((e) => e === document.activeElement)) return;
  }
  throw new Error('elemento não alcançado com a tecla Tab');
}

/** Espera o service worker instalar e passar a controlar a página. */
export async function aguardarControle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((pronto) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => pronto(), {
          once: true,
        }),
      );
    }
  });
}

// --- chave de API (textos fictícios) --------------------------------------------------

export type Provedor = 'anthropic' | 'openai';

export const CHAVE: Record<Provedor, string> = {
  anthropic: 'chave-ficticia-anthropic-000',
  openai: 'chave-ficticia-openai-000',
};
export const ROTULO_CHAVE: Record<Provedor, string> = {
  anthropic: 'Chave de API da Anthropic',
  openai: 'Chave de API da OpenAI',
};
/** O modelo travado de cada provedor. Cópia independente da do aplicativo. */
export const MODELO: Record<Provedor, string> = {
  anthropic: 'claude-sonnet-5-6',
  openai: 'gpt-6.2-sol',
};
/** Tetos de saída, raciocínio incluído. */
export const TETO = { conversa: 32_000, pesquisa: 64_000 } as const;

/** Modelo, esforço, teto e fluxo como foram no corpo, nos campos que cada provedor lê. */
export function comoFoiPedido(p: Pedido) {
  const corpo = JSON.parse(p.corpo) as {
    stream?: boolean;
    model?: string;
    output_config?: { effort?: string };
    reasoning?: { effort?: string };
    max_tokens?: number;
    max_output_tokens?: number;
  };
  const comum = { fluxo: corpo.stream, modelo: corpo.model };
  return p.origem === ORIGEM.anthropic
    ? { ...comum, esforco: corpo.output_config?.effort, teto: corpo.max_tokens }
    : { ...comum, esforco: corpo.reasoning?.effort, teto: corpo.max_output_tokens };
}

/**
 * Resposta da Responses API em fluxo (SSE): eventos do meio e o final, com a resposta inteira.
 * Sem `final`, a conexão acaba antes dele.
 */
export function fluxoOpenAI(final?: {
  status: 'completed';
  output: object[];
  usage: object;
}): Resposta {
  const aberta = { id: 'resp_ficticia', status: 'in_progress', output: [] };
  const onde = { item_id: 'msg_ficticio', output_index: 0, content_index: 0 };
  const eventos: [string, object][] = [
    ['response.created', { response: aberta }],
    ['response.in_progress', { response: aberta }],
    ['response.output_item.added', { output_index: 0, item: { type: 'message', content: [] } }],
    // Um pedaço só, que não é a resposta: quem vale é a do evento final.
    ['response.output_text.delta', { ...onde, delta: '{"' }],
  ];
  if (final) {
    eventos.push(['response.completed', { response: { ...aberta, ...final } }]);
  }
  return {
    tipo: 'text/event-stream',
    corpo: eventos
      .map(([tipo, dados], n) => {
        const evento = JSON.stringify({ type: tipo, sequence_number: n, ...dados });
        return `event: ${tipo}\ndata: ${evento}\n\n`;
      })
      .join(''),
  };
}

const NOME_DO_PROVEDOR = { anthropic: 'Anthropic', openai: 'OpenAI' } as const;
/** O cartão do provedor nas Configurações; null = sem IA. */
export const cartaoDoProvedor = (page: Page, provedor: Provedor | null) =>
  page.getByRole('radiogroup', { name: 'Provedor de IA', exact: true })
    .getByRole('radio', { name: new RegExp(`^${provedor ? NOME_DO_PROVEDOR[provedor] : 'Sem IA'}`) });

export async function guardarChave(
  page: Page,
  provedor: Provedor,
  lembrar = false,
  inicio = './',
): Promise<void> {
  await irParaTela(page, `${inicio}#/config`, 'Configurações');
  await cartaoDoProvedor(page, provedor).click();
  await campo(page, ROTULO_CHAVE[provedor]).fill(CHAVE[provedor]);
  await page.getByLabel('Lembrar neste aparelho').setChecked(lembrar);
  await botao(page, 'Guardar chave').click();
  await expect(
    page.getByText(
      lembrar ? 'Chave guardada neste aparelho.' : 'Chave guardada até fechar esta aba.',
    ),
  ).toBeVisible();
  await expect(campo(page, ROTULO_CHAVE[provedor])).toHaveValue('');
}

// --- artefatos do CI ------------------------------------------------------------------

export const artefato = (info: TestInfo, nome: string): string =>
  join(info.project.outputDir, 'artefatos', info.project.name, nome);

export async function foto(page: Page, info: TestInfo, nome: string): Promise<void> {
  const webkit = page.context().browser()?.browserType().name() === 'webkit';
  if (webkit) await marcarCaptura(page, true);
  await page.screenshot({ path: artefato(info, `${nome}.png`), fullPage: true });
  if (webkit) await marcarCaptura(page, false);
}

/** A violação é enfileirada pelo navegador: a marca só muda depois de a fila andar. */
const marcarCaptura = (page: Page, ligada: boolean): Promise<void> =>
  page.evaluate(
    (valor) =>
      new Promise<void>((pronto) => {
        setTimeout(() => {
          (window as unknown as { __capturando?: boolean }).__capturando = valor;
          pronto();
        }, 100);
      }),
    ligada,
  );

/** Gera, baixa e guarda o PDF da tela atual: a proposta ou, se pedido, com os custos. */
export async function baixarPdf(
  page: Page,
  destino: string,
  { detalhado = false } = {},
): Promise<{ bytes: Buffer; nome: string }> {
  await caixaDeDetalhes(page).setChecked(detalhado);
  return gerarEBaixarPdf(page, page, destino);
}

/** Na conversa dá para gerar pelo total ou pela proposta aberta. */
export async function gerarEBaixarPdf(
  page: Page,
  escopo: Page | Locator,
  destino: string,
): Promise<{ bytes: Buffer; nome: string }> {
  await botao(escopo, 'Gerar PDF').click();
  await expect(escopo.getByText('PDF pronto.')).toBeVisible();
  const espera = page.waitForEvent('download');
  await botao(escopo, 'Baixar PDF').click();
  const baixado = await espera;
  await baixado.saveAs(destino);
  return { bytes: await readFile(destino), nome: baixado.suggestedFilename() };
}

/**
 * O que nenhum PDF mostra ao cliente, com ou sem detalhes: a origem dos preços, horas vezes
 * valor por hora e as parcelas internas do preço. `texto` é o de `textoDoPdf`, sem espaços.
 */
export function semCustosInternos(texto: string): void {
  for (const trecho of [
    'Informadopeloprestador',
    'Digitado',
    'Tabeladereferência',
    'SINAPI',
    'PesquisadoporIA',
    'semfonte',
    'Despesas',
    'lucro',
    'Lucro',
    'Reserva',
    'R$38,83', // hora do pintor em SP
    'R$32,18', // hora do servente em SP
  ]) {
    expect(texto, `"${trecho}" não pode estar no PDF`).not.toContain(trecho);
  }
}
