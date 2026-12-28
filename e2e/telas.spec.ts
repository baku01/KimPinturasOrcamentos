// Só fotos e PDFs, para conferência visual: nada aqui julga a aparência. Saem em
// test-results/telas/, que o CI guarda como o artefato "telas".
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { baixarPdf, botao, campo, expect, secao, test, titulo } from './apoio';
import {
  BASE,
  ESTADO,
  conversar,
  mais,
  marcar,
  medidas,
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

async function fotografar(page: Page, info: TestInfo, nome: string): Promise<void> {
  for (const [tema, colorScheme] of TEMAS) {
    await page.emulateMedia({ colorScheme });
    for (const width of LARGURAS) {
      await page.setViewportSize({ width, height: 844 });
      await page.screenshot({
        path: arquivo(info, `${nome}-${tema}-${String(width)}.png`),
        fullPage: true,
      });
    }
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

test('fotos das telas e os PDFs', async ({ page }, info) => {
  test.skip(info.project.name !== 'computador', 'um navegador basta para as fotos');
  test.setTimeout(240_000);

  await page.goto('./');
  await expect(titulo(page, 'Que pintura vamos orçar?')).toBeVisible();
  await fotografar(page, info, '01-inicio');

  const tipos = new Set<string>();
  await conversar(page, ROTEIRO, {
    antes: async (id) => {
      const [tipo = id] = id.split(':');
      if (tipos.has(tipo)) return;
      tipos.add(tipo);
      await fotografar(page, info, `02-pergunta-${String(tipos.size).padStart(2, '0')}-${tipo}`);
    },
  });
  await expect(resultado(page)).toBeVisible();
  await fotografar(page, info, '03-resultado');

  await baixarPdf(page, arquivo(info, 'proposta.pdf'));
  await baixarPdf(page, arquivo(info, 'proposta-detalhada.pdf'), { detalhado: true });

  const lista = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: 'Lista de compras' }) });
  await lista.evaluate((e) => ((e as HTMLDetailsElement).open = true));
  await fotografar(page, info, '04-lista-de-compras');
  await botao(lista, 'Gerar PDF da lista').click();
  await expect(lista.getByText('Lista pronta.')).toBeVisible();
  const espera = page.waitForEvent('download');
  await botao(lista, 'Baixar lista').click();
  await (await espera).saveAs(arquivo(info, 'lista-de-compras.pdf'));

  await page.getByRole('link', { name: 'Abrir na edição avançada' }).click();
  await expect(secao(page, 'Cliente e região')).toBeVisible();
  await fotografar(page, info, '05-edicao-avancada');

  await page.goto('./#/config');
  await expect(titulo(page, 'Configurações')).toBeVisible();
  await secao(page, 'Quanto custa o seu dia').getByText('Mais ajustes').click();
  await fotografar(page, info, '06-configuracoes-do-dia');
});
