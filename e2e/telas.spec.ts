// Fotos, PDFs e verificações de layout. Os artefatos saem em
// test-results/telas/, que o CI guarda como o artefato "telas".
import { join } from 'node:path';
import type { Locator, Page, TestInfo } from '@playwright/test';
import type { Orcamento } from '../src/tipos';
import {
  ELEMENTOS_DA_OBRA,
  ORIGEM,
  PRIMEIRA_PERGUNTA_DA_OBRA,
  abrirHistorico,
  baixarPdf,
  barra,
  botao,
  campo,
  cartaoDoProvedor,
  expect,
  fluxoOpenAI,
  guardarChave,
  historico,
  linkDoMenu,
  menu,
  naoEncoberto,
  salvarSimples,
  secao,
  tabAte,
  test,
  titulo,
} from './apoio';
import {
  BASE,
  ESTADO,
  PORTAO,
  cidade,
  comPerfil,
  conversar,
  mais,
  marcar,
  medidas,
  perguntaAtiva,
  preencher,
  resultado,
  tocar,
  abrirEdicao,
} from './conversa';
import type { Roteiro } from './conversa';
import { paginasDoPdf, textoDoPdf } from './pdf';

const TEMAS = [
  ['claro', 'light'],
  ['escuro', 'dark'],
] as const;
const LARGURAS = [390, 1280];

const arquivo = (info: TestInfo, nome: string) => join(info.project.outputDir, 'telas', nome);

/** Claro e escuro, na largura atual. `inteira`: a página toda, e não só o que se vê. */
async function fotografar(
  page: Page,
  info: TestInfo,
  nome: string,
  { inteira = false } = {},
): Promise<void> {
  const largura = String(page.viewportSize()?.width);
  for (const [tema, colorScheme] of TEMAS) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({
      path: arquivo(info, `${nome}-${tema}-${largura}.png`),
      fullPage: inteira,
      animations: 'disabled',
    });
  }
}

/** Passa por uma pergunta de cada tipo: dois cômodos, teto, parede de fora e portas. */
const ROTEIRO: Roteiro = [
  [
    /ajudante/i,
    async (turno) => {
      await botao(turno, 'Mais: Ajudante').click();
      await campo(turno, 'Diária de cada ajudante (R$)').fill('120');
      await botao(turno, 'Continuar').click();
    },
  ],
  [/O que vai pintar/, marcar('Paredes de dentro', 'Tetos', 'Paredes de fora', 'Portas')],
  [/Quais cômodos/, mais('Quarto', 'Cozinha')],
  [/Como quer medir/, tocar('Tenho as medidas')],
  [/^Paredes de fora: qual o tamanho/, preencher({ 'Largura (m)': '6', 'Altura (m)': '2,8' })],
  [/qual o tamanho/, medidas('3,6', '2,25', '2,6')],
  [/azulejo/, tocar('Meia parede')],
  [/como está o teto/i, tocar('Descascando')],
  [ESTADO, marcar('Descascando', 'Manchas')],
  [/como a cor vai mudar/, tocar('De escura para clara')],
  [
    /qual a cor nova/i,
    async (turno) => {
      await botao(turno, 'Areia').click();
      await botao(turno, 'Continuar').click();
    },
  ],
  [/tem móveis/, tocar('Muitos')],
  [/compra o material/, tocar('Eu compro')],
  ...BASE,
];

// Uma conversa por largura: redimensionar no meio desfaz a rolagem que o app deixou.
for (const width of LARGURAS) {
  test(`fotos das telas em ${String(width)}px`, async ({ page }, info) => {
    test.skip(info.project.name !== 'computador', 'um navegador basta para as fotos');
    test.setTimeout(240_000);

    await page.setViewportSize({ width, height: 844 });
    await page.goto('./');
    await expect(titulo(page, 'Que pintura vamos orçar?')).toBeVisible();
    await expect(perguntaAtiva(page)).toBeVisible();
    await expect(barra(page)).toBeInViewport();
    await expect(page.locator('main').getByText('Seus dados ficam só neste aparelho.')).toBeVisible();
    await fotografar(page, info, '01-inicio-sem-chave');

    const tipos = new Set<string>();
    let primeira = true;
    await conversar(page, ROTEIRO, {
      antes: async (id, turno) => {
        const [tipo = id] = id.split(':');
        const novo = !tipos.has(tipo);
        if (novo) {
          tipos.add(tipo);
          // O foco é o que rola até a pergunta nova; a primeira já está no alto.
          if (!primeira) await expect(turno.locator('h2')).toBeFocused();
          const ordem = String(tipos.size).padStart(2, '0');
          await fotografar(page, info, `02-pergunta-${ordem}-${tipo}`);
        }
        primeira = false;
      },
    });
    await expect(resultado(page)).toBeVisible();
    await fotografar(page, info, '03-resultado', { inteira: true });

    // Os PDFs não mudam com a largura: saem uma vez só.
    const comPdf = width === LARGURAS[0];
    const baseDasAmostras = comPdf ? await lerRascunhoDaConversa(page) : null;
    if (comPdf) {
      const proposta = await baixarPdf(page, arquivo(info, 'proposta.pdf'));
      expect.soft(paginasDoPdf(proposta.bytes), 'páginas da proposta simples do exemplo').toHaveLength(1);
      await baixarPdf(page, arquivo(info, 'proposta-detalhada.pdf'), { detalhado: true });
    }

    const lista = page
      .locator('details')
      .filter({ has: page.locator('summary', { hasText: 'Lista de compras' }) });
    await lista.evaluate((e) => ((e as HTMLDetailsElement).open = true));
    await fotografar(page, info, '04-lista-de-compras', { inteira: true });
    if (comPdf) {
      await botao(lista, 'Gerar PDF da lista').click();
      await expect(lista.getByText('Lista pronta.')).toBeVisible();
      const espera = page.waitForEvent('download');
      await botao(lista, 'Baixar lista').click();
      await (await espera).saveAs(arquivo(info, 'lista-de-compras.pdf'));
    }

    await abrirEdicao(page);
    await expect(secao(page, 'Região da obra')).toBeVisible();
    await fotografar(page, info, '05-edicao-avancada', { inteira: true });

    await page.goto('./#/config');
    await expect(titulo(page, 'Configurações')).toBeVisible();
    await secao(page, 'Quanto custa o seu dia').getByText('Mais ajustes').click();
    await fotografar(page, info, '06-configuracoes-do-dia', { inteira: true });
    if (baseDasAmostras) await baixarAmostras(page, info, baseDasAmostras);
  });
}

async function lerRascunhoDaConversa(page: Page): Promise<Orcamento> {
  return page.evaluate(() => {
    const id = localStorage.getItem('orc:v1:conversa');
    const rascunho = localStorage.getItem(`orc:v1:rascunho:${id}`);
    if (!rascunho) throw new Error('Rascunho da conversa não encontrado');
    return JSON.parse(rascunho) as Orcamento;
  });
}

async function abrirAmostra(page: Page, orcamento: Orcamento): Promise<void> {
  await page.evaluate((o) => {
    localStorage.setItem(`orc:v1:orcamento:${o.id}`, JSON.stringify(o));
  }, orcamento);
  await page.goto(`./#/orcamento/${orcamento.id}`);
  await expect(titulo(page, 'Orçamento')).toBeVisible();
  await expect(campo(page, 'Nome do cliente')).toHaveValue(orcamento.cliente.nome);
}

async function baixarAmostras(page: Page, info: TestInfo, base: Orcamento): Promise<void> {
  const pintura = base.servicos.find((s) => s.catalogoId === 'pintura-parede-interna');
  const ambiente = base.ambientes.find((a) => a.id === pintura?.ambienteId);
  const guia = base.guia;
  const comodo = guia?.comodos.find((c) => c.id === ambiente?.id);
  if (!ambiente || !guia || !comodo) throw new Error('A conversa precisa ter um cômodo pintado');

  // Reaproveita os serviços e os preços da conversa, com novos ambientes para cada proposta.
  const servicos = base.servicos.filter((s) => s.ambienteId === ambiente.id);
  const amostra = (cliente: string, nomes: string[]): Orcamento => {
    const ambientes = nomes.map((nome, i) => ({ ...ambiente, id: `ambiente-${i + 1}`, nome }));
    return {
      ...base,
      id: crypto.randomUUID(),
      cliente: { nome: cliente, contato: '', enderecoObra: 'Rua de Teste, 120' },
      ambientes,
      servicos: ambientes.flatMap(({ id }) =>
        servicos.map((s) => ({ ...s, id: crypto.randomUUID(), ambienteId: id })),
      ),
      horasFixas: [],
      extras: [],
      guia: undefined,
    };
  };

  const longa = amostra(
    'Cliente da proposta longa',
    Array.from({ length: 20 }, (_, i) => `Ambiente ${String(i + 1).padStart(2, '0')}`),
  );
  await abrirAmostra(page, longa);
  const pdfLonga = await baixarPdf(page, arquivo(info, 'proposta-longa.pdf'), { detalhado: true });
  const paginas = paginasDoPdf(pdfLonga.bytes);
  expect(paginas.length).toBeGreaterThan(1);
  const textoLonga = paginas.join('');
  expect(textoLonga).toContain('Ambiente20');
  expect(textoLonga).toContain('Custodosmateriais');

  const nomesLongos = amostra(
    'Associação Fictícia dos Moradores e Comerciantes do Conjunto Residencial Jardim das Acácias',
    ['Sala', 'Quarto'],
  );
  nomesLongos.prestador.nome =
    'Ateliê Fictício de Pintura, Conservação e Restauro de Imóveis Históricos e Comerciais';
  nomesLongos.cliente.enderecoObra =
    'Avenida Fictícia das Palmeiras e dos Ipês, 12345, bloco de atendimento, segundo pavimento, sala 402';
  nomesLongos.valorFinal = 123_456_789;
  await abrirAmostra(page, nomesLongos);
  const pdfNomes = await baixarPdf(page, arquivo(info, 'proposta-nomes-longos.pdf'));
  const textoNomes = textoDoPdf(pdfNomes.bytes);
  expect(textoNomes.match(/R\$1\.234\.567,89/g)).toHaveLength(1);
  for (const texto of [
    nomesLongos.prestador.nome,
    nomesLongos.cliente.nome,
    nomesLongos.cliente.enderecoObra,
  ]) {
    expect(textoNomes).toContain(texto.replace(/\s/g, ''));
  }

  const colorida = amostra('Cliente da proposta com cores', ['Sala de entrada', 'Sala de leitura']);
  colorida.prestador = {
    nome: 'Oficina Fictícia de Pintura',
    documento: '00.000.000/0000-00',
    contato: '(00) 00000-0000',
  };
  const cores = ['Branco neve', 'Cinza grafite'];
  colorida.guia = {
    ...guia,
    externas: [],
    pecas: [],
    comodos: colorida.ambientes.map(({ id, nome }, i) => ({
      ...comodo,
      id,
      nome,
      corNova: cores[i],
    })),
  };
  await abrirAmostra(page, colorida);
  const pdfCores = await baixarPdf(page, arquivo(info, 'proposta-profissional-e-cores.pdf'));
  const textoCores = textoDoPdf(pdfCores.bytes);
  for (const texto of [colorida.prestador.nome, colorida.prestador.documento, colorida.prestador.contato]) {
    expect(textoCores).toContain(texto.replace(/\s/g, ''));
  }
  for (const cor of cores) expect(textoCores).toContain(`Cor:${cor.replace(/\s/g, '')}`);
}

test('fotos do menu lateral aberto e recolhido em 1280 px', async ({ page }, info) => {
  test.skip(info.project.name !== 'computador', 'o menu recolhível é do computador');
  await page.setViewportSize({ width: 1280, height: 844 });
  await salvarSimples(page, 'Cliente Foto');
  await page.goto('./#/orcamentos');
  await expect(titulo(page, 'Orçamentos')).toBeVisible();
  await expect(historico(page).getByRole('link', { name: 'Cliente Foto' })).toBeVisible();
  await fotografar(page, info, '07-menu-aberto');

  await botao(page, 'Recolher menu').click();
  await expect(botao(page, 'Expandir menu')).toBeVisible();
  await page.mouse.move(900, 600);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await fotografar(page, info, '08-menu-recolhido');
  await tabAte(page, linkDoMenu(page, 'Orçamentos'));
  await fotografar(page, info, '08-menu-recolhido-com-nome');
});

// O provedor escolhido mostra os dois campos de escolha da IA, um deles travado.
for (const width of LARGURAS) {
  test(`foto dos campos de escolha em ${String(width)}px`, async ({ page }, info) => {
    test.skip(info.project.name !== 'computador', 'um navegador basta para as fotos');
    await page.setViewportSize({ width, height: 844 });
    await page.goto('./#/config');
    await cartaoDoProvedor(page, 'openai').click();
    await expect(campo(page, 'Modelo de pesquisa')).toBeDisabled();
    await fotografar(page, info, '09-configuracoes-ia', { inteira: true });
  });
}

for (const width of LARGURAS) {
  test(`fotos da abertura, da conversa e da privacidade em ${String(width)}px`, async ({
    page,
    rede,
  }, info) => {
    test.skip(info.project.name !== 'computador', 'um navegador basta para as fotos');
    test.slow();
    await page.setViewportSize({ width, height: 844 });
    await comPerfil(page);
    await salvarSimples(page, 'Cliente Foto');
    await guardarChave(page, 'openai');
    const texto = 'Quero pintar as paredes de uma casa';
    const resposta = 'Anotei as paredes da casa.';
    rede.simular(ORIGEM.openai, () => fluxoOpenAI({
      status: 'completed',
      usage: { input_tokens: 100, output_tokens: 50 },
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({
        texto: resposta,
        mudancas: [
          { tipo: 'elementos', comodo: null, nome: null, incluir: ['paredes-internas'], tirar: [] },
          { tipo: 'imovel', imovel: 'casa' },
        ],
        suposicoes: [],
        pergunta: '',
        respostas: [],
        puladas: [],
        acao: 'nenhuma',
      }) }] }],
    }));

    await page.goto('./#/nova');
    const escrever = campo(page, 'Conte a obra do seu jeito');
    const topo = page.locator('header.topo');
    await expect(escrever).toBeVisible();
    await expect(topo.getByRole('img', { name: 'Kim Pinturas' })).toBeVisible();
    await fotografar(page, info, '10-abertura-com-ia');

    await escrever.fill(texto);
    await botao(page, 'Enviar').click();
    await expect(page.getByRole('list', { name: 'Conversa', exact: true })).toContainText(resposta);
    await expect(topo).toContainText(texto);
    await fotografar(page, info, '11-conversa-com-cabecalho');

    await abrirHistorico(page);
    await expect(historico(page).getByRole('link', { name: texto, exact: true }))
      .toHaveAttribute('aria-current', 'true');
    await expect(historico(page).getByRole('link', { name: 'Cliente Foto' })).toBeVisible();
    await fotografar(page, info, width === 390 ? '12-gaveta-com-historico' : '12-menu-com-historico');

    await menu(page, 'Privacidade e fontes');
    await expect(titulo(page, 'Privacidade e fontes')).toBeVisible();
    await fotografar(page, info, '13-privacidade');
  });
}

test('fotos do roteiro de um portão por botões em 390 px', async ({ page }, info) => {
  test.skip(info.project.name !== 'computador', 'um navegador basta para as fotos');
  await page.setViewportSize({ width: 390, height: 844 });
  await comPerfil(page);
  await page.goto('./');
  const roteiro: Roteiro = [
    [/Quem compra o material/, tocar('Eu compro')],
    [/Em que cidade/, cidade],
    ...PORTAO,
  ];
  await conversar(page, roteiro, {
    antes: async (id, turno) => {
      await expect(turno).toBeVisible();
      await fotografar(page, info, `portao-${id.replaceAll(':', '-')}`, { inteira: id.startsWith('peca:') });
    },
  });
  await expect(resultado(page)).toBeVisible();
  await fotografar(page, info, 'portao-resultado', { inteira: true });
});

test.describe('primeira pergunta no celular em pé', () => {
  test.use({ hasTouch: true });

  test('opções inteiras, alcançáveis por toque e com letra ampliada', async ({ page }, info) => {
    test.skip(info.project.name !== 'computador', 'um navegador basta para conferir e fotografar');
    await comPerfil(page);
    const turno = perguntaAtiva(page);
    const continuar = botao(turno, 'Continuar');
    const ultima = botao(turno, 'Outra coisa');
    const acoes = turno.locator('form > .acoes');

    const esperarLayout = async () => {
      await page.evaluate(async () => { await document.fonts.ready; });
      await expect.poll(() => turno.evaluate(async (el) => {
        const medir = () => {
          const rodape = document.querySelector<HTMLElement>('.conversa .rodape');
          const raiz = document.documentElement;
          const alturaDaBarra = parseFloat(raiz.style.getPropertyValue('--barra'));
          if (!rodape || alturaDaBarra !== rodape.offsetHeight) return null;
          const caixas = [el, rodape, ...el.querySelectorAll('button')].map((alvo) => {
            const { x, y, width, height } = alvo.getBoundingClientRect();
            return [x, y, width, height];
          });
          return JSON.stringify([window.scrollY, raiz.scrollHeight, caixas]);
        };
        const quadro = () => new Promise<ReturnType<typeof medir>>((pronto) => {
          requestAnimationFrame(() => pronto(medir()));
        });
        const antes = await quadro();
        return antes !== null && antes === (await quadro());
      }), { message: 'geometria da primeira pergunta estável entre dois quadros' }).toBe(true);
    };

    const abrir = async (width: number, height: number) => {
      await page.setViewportSize({ width, height });
      // Mudar a query abre outro documento, sem reaproveitar a rolagem da largura anterior.
      await page.goto(`./?largura=${width}#/nova`);
      await expect(turno.getByRole('heading', { name: PRIMEIRA_PERGUNTA_DA_OBRA, exact: true }))
        .toHaveAttribute('id', 'pergunta-elementos');
      const opcoes = turno.locator('button.escolha');
      await expect(opcoes).toHaveCount(ELEMENTOS_DA_OBRA.length);
      for (const [indice, nome] of ELEMENTOS_DA_OBRA.entries()) {
        await expect(opcoes.nth(indice)).toHaveAccessibleName(nome);
        await expect(opcoes.nth(indice)).toHaveAttribute('aria-pressed', 'false');
      }
      await expect(barra(page)).toContainText('0 respondidas');
      await esperarLayout();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    };

    const inteiroELivre = async (alvo: Locator) => {
      await expect(alvo).toBeInViewport({ ratio: 1 });
      await expect.poll(() => alvo.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        const pontos = [[0.5, 0.5], [0.25, 0.25], [0.25, 0.75], [0.75, 0.25], [0.75, 0.75]] as const;
        return pontos.every(([dx, dy]) =>
          el.contains(document.elementFromPoint(x + dx * width, y + dy * height)),
        );
      }), { message: `${alvo.toString()} descoberto` }).toBe(true);
    };

    await abrir(390, 844);
    await fotografar(page, info, 'primeira-pergunta-390');
    for (const nome of ELEMENTOS_DA_OBRA) {
      const opcao = botao(turno, nome);
      await naoEncoberto(page, opcao);
      await inteiroELivre(opcao);
      const [cartao, faixa, topo] = await Promise.all([
        opcao.boundingBox(), acoes.boundingBox(), page.locator('header.topo').boundingBox(),
      ]);
      if (!cartao || !faixa || !topo) throw new Error(`Não foi possível medir ${nome}`);
      expect(cartao.height, nome).toBeGreaterThanOrEqual(44);
      expect(cartao.y, nome).toBeGreaterThanOrEqual(topo.y + topo.height);
      expect(cartao.y + cartao.height, nome).toBeLessThanOrEqual(faixa.y);
    }
    await naoEncoberto(page, continuar);
    await inteiroELivre(continuar);
    await inteiroELivre(barra(page));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

    await abrir(360, 640);
    await fotografar(page, info, 'primeira-pergunta-360');
    // Neste tamanho a lista cabe inteira; numa tela mais baixa ela passa por trás do Continuar.
    for (const nome of ELEMENTOS_DA_OBRA) await inteiroELivre(botao(turno, nome));
    await inteiroELivre(continuar);
    await abrir(360, 480);
    await expect.poll(() => acoes.evaluate((faixa) => {
      const { top, bottom } = faixa.getBoundingClientRect();
      return Array.from(faixa.parentElement?.querySelectorAll('.escolha') ?? []).some((opcao) => {
        const caixa = opcao.getBoundingClientRect();
        const inicio = Math.max(top, caixa.top);
        const fim = Math.min(bottom, caixa.bottom);
        return inicio < fim && faixa.contains(
          document.elementFromPoint(caixa.x + caixa.width / 2, (inicio + fim) / 2),
        );
      });
    }), { message: 'parte da lista passa atrás da faixa de Continuar em 360 × 480' }).toBe(true);
    await ultima.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await naoEncoberto(page, ultima);
    await inteiroELivre(ultima);
    // O degradê não participa do hit test, mas também precisa ficar abaixo do cartão.
    await expect.poll(() => acoes.evaluate((faixa) => {
      const cartao = faixa.parentElement?.querySelector('.escolha:last-child');
      const degrade = getComputedStyle(faixa, '::before');
      const altura = degrade.content === 'none' ? 0 : parseFloat(degrade.height);
      return cartao
        ? cartao.getBoundingClientRect().bottom + altura - faixa.getBoundingClientRect().top
        : Infinity;
    }), { message: 'Outra coisa inteira acima do degradê de Continuar' }).toBeLessThanOrEqual(0);
    await ultima.tap();
    await expect(ultima).toHaveAttribute('aria-pressed', 'true');
    await expect(continuar).toBeEnabled();

    await page.setViewportSize({ width: 320, height: 640 });
    const fonte = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await expect.poll(() => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize)))
      .toBe(2 * fonte);
    await esperarLayout();
    await expect.poll(() => page.evaluate(() => {
      const raiz = document.documentElement;
      return raiz.scrollWidth - raiz.clientWidth;
    })).toBeLessThanOrEqual(0);
    for (const nome of ELEMENTOS_DA_OBRA) {
      const opcao = botao(turno, nome);
      const { scrollWidth, clientWidth } = await opcao.evaluate((el) => ({
        scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
      }));
      expect(scrollWidth, nome).toBeLessThanOrEqual(clientWidth);
    }
  });
});
