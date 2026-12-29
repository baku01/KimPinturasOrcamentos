// Só fotos e PDFs, para conferência visual: nada aqui julga a aparência. Saem em
// test-results/telas/, que o CI guarda como o artefato "telas".
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import {
  ORIGEM,
  abrirMenu,
  baixarPdf,
  barra,
  botao,
  campo,
  expect,
  fluxoOpenAI,
  guardarChave,
  historico,
  linkDoMenu,
  menu,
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
} from './conversa';
import type { Roteiro } from './conversa';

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
    if (comPdf) {
      await baixarPdf(page, arquivo(info, 'proposta.pdf'));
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

    await page.getByRole('link', { name: 'Abrir na edição avançada' }).click();
    await expect(secao(page, 'Cliente e região')).toBeVisible();
    await fotografar(page, info, '05-edicao-avancada', { inteira: true });

    await page.goto('./#/config');
    await expect(titulo(page, 'Configurações')).toBeVisible();
    await secao(page, 'Quanto custa o seu dia').getByText('Mais ajustes').click();
    await fotografar(page, info, '06-configuracoes-do-dia', { inteira: true });
  });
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
    await campo(page, 'Provedor de IA').selectOption('openai');
    await expect(campo(page, 'Modelo')).toBeDisabled();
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
    await expect(topo).toContainText('Kim Pinturas');
    await fotografar(page, info, '10-abertura-com-ia');

    await escrever.fill(texto);
    await botao(page, 'Enviar').click();
    await expect(page.getByRole('list', { name: 'Conversa', exact: true })).toContainText(resposta);
    await expect(topo).toContainText(texto);
    await fotografar(page, info, '11-conversa-com-cabecalho');

    await abrirMenu(page);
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
