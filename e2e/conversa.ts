// Passos da conversa guiada. A ordem das perguntas não importa: responde-se pela que está na
// tela, a partir de um roteiro "pergunta -> resposta".
import type { Locator, Page } from '@playwright/test';
import {
  PRIMEIRA_PERGUNTA_DA_OBRA, barra, botao, campo, configComPerfil, expect, grupo, secao,
} from './apoio';

export type Responder = (turno: Locator) => Promise<void>;
/** Vale a primeira entrada que casar com o texto: a troca de um teste vem antes da base. */
export type Roteiro = [pergunta: RegExp, responder: Responder][];

/** O nome do botão de escolha inclui a ajuda dele: só o começo identifica. */
export const opcao = (escopo: Locator, rotulo: string) =>
  escopo.getByRole('button', { name: new RegExp(`^(?:${rotulo})`) });

export const continuar: Responder = (turno) => botao(turno, 'Continuar').click();

export const tocar =
  (rotulo: string): Responder =>
  (turno) =>
    opcao(turno, rotulo).click();

export const marcar =
  (...rotulos: string[]): Responder =>
  async (turno) => {
    for (const rotulo of rotulos) await opcao(turno, rotulo).click();
    await continuar(turno);
  };

export const preencher =
  (campos: Record<string, string>): Responder =>
  async (turno) => {
    for (const [rotulo, valor] of Object.entries(campos)) await campo(turno, rotulo).fill(valor);
    await continuar(turno);
  };

export const mais =
  (...nomes: string[]): Responder =>
  async (turno) => {
    for (const nome of nomes) await botao(turno, `Mais: ${nome}`).click();
    await continuar(turno);
  };

/** Sem a pergunta "Como quer medir?", o jeito se troca no próprio cartão do tamanho. */
export const medidas =
  (comprimento: string, largura: string, altura: string): Responder =>
  async (turno) => {
    const atalho = botao(turno, 'Tenho as medidas');
    if ((await atalho.count()) > 0) await atalho.click();
    await campo(turno, 'Altura (m)').fill(altura);
    await turno.getByRole('checkbox', { name: 'Medi a altura' }).check();
    await preencher({ 'Comprimento (m)': comprimento, 'Largura (m)': largura })(turno);
  };

/** A mesma parte para cada condição perguntada. */
const umQuartoDeCada: Responder = async (turno) => {
  await expect(turno.getByRole('group').first()).toBeVisible();
  for (const condicao of await turno.getByRole('group').all()) {
    await opcao(condicao, 'Um quarto|Pouco').click();
  }
  await continuar(turno);
};

export const cidade: Responder = async (turno) => {
  await campo(turno, 'Cidade').fill('Cidade de Teste');
  await campo(turno, 'Estado (UF)').selectOption('SP');
  await botao(turno, 'Usar cidade').click();
};

/** A pergunta do estado: "Como estão as paredes?" ou "<lugar>: como está?". */
export const ESTADO = /como (estão as paredes|está\?)/i;

/** Um quarto médio "no olho", com a porta e a janela que já vêm; o material é do cliente. */
export const BASE: Roteiro = [
  [/quer ganhar por dia/, preencher({ 'Por dia de trabalho (R$)': '200' })],
  [/ajudante/i, (turno) => botao(turno, 'Trabalho sozinho').click()],
  [/gasta/i, preencher({ 'Condução por dia (R$)': '12', 'Comida por dia (R$)': '25' })],
  [/O que vai pintar/, marcar('Paredes de dentro')],
  [/tipo de imóvel/, tocar('Casa')],
  [/Quais cômodos/, mais('Quarto')],
  [/Como quer medir/, tocar('No olho')],
  [/qual o tamanho/, tocar('Quarto médio')],
  [/portas e janelas/, continuar],
  [/azulejo/, tocar('Não tem')],
  [/qual parte da superfície|quanto .*assim/i, umQuartoDeCada],
  [/como está o teto/i, tocar('Pintura em bom estado')],
  [ESTADO, marcar('Pintura em bom estado')],
  [/como a cor vai mudar/, tocar('Parecida')],
  [/qual a cor nova/i, continuar],
  [/diferente|em outro estado/i, (turno) => botao(turno, 'Todos iguais').click()],
  [/como são|quantas peças/, continuar],
  [/consertada/, tocar('Sim')],
  [/tem móveis/, tocar('Está vazio')],
  [/quantas horas/i, preencher({ Horas: '3' })],
  [/proteger o piso/, tocar('Sim')],
  [/metros quadrados de chão/, preencher({ 'Área do chão (m²)': '12' })],
  [/cantos apertados/, tocar('Normal')],
  [/andaime/i, tocar('Não')],
  [/empreita ou por diária/, tocar('Empreita')],
  [/compra o material/, tocar('O cliente compra')],
  [/cidade/i, cidade],
];

/** Tira a porta e a janela que já vêm marcadas. */
export const semVaos: Responder = async (turno) => {
  await botao(turno, 'Menos: Portas').click();
  await botao(turno, 'Menos: Janelas').click();
  await continuar(turno);
};

/** 4 × 3 × 2,5 m sem vãos: 35 m² de parede e 12 m² de piso, sem folga de medida. */
export const MEDIDO: Roteiro = [
  [/Como quer medir/, tocar('Tenho as medidas')],
  [/qual o tamanho/, medidas('4', '3', '2,5')],
  [/portas e janelas/, semVaos],
];

export const resultado = (page: Page) =>
  page.getByRole('heading', { level: 2, name: 'Resultado', exact: true });

/** O turno da pergunta que espera resposta. */
export const perguntaAtiva = (page: Page) =>
  page.getByRole('listitem').filter({ has: page.locator('h2[id^="pergunta-"]') });

/** Responde à seleção inicial e confere o id acordado para a pergunta. */
export async function escolherElementos(page: Page, ...nomes: string[]): Promise<void> {
  const turno = perguntaAtiva(page);
  const pergunta = turno.getByRole('heading', { name: PRIMEIRA_PERGUNTA_DA_OBRA, exact: true });
  await expect(pergunta).toHaveAttribute('id', 'pergunta-elementos');
  await marcar(...nomes)(turno);
}

const portaoDeFerro: Responder = async (turno) => {
  // Exercita o contador e volta a uma peça. Acabamento em esmalte é próprio do ferro.
  await botao(turno, 'Mais: Quantidade').click();
  await botao(turno, 'Menos: Quantidade').click();
  await campo(turno, 'Largura (m)').fill('3');
  await campo(turno, 'Altura (m)').fill('2');
  await turno.getByRole('radio', { name: 'Ferro', exact: true }).check();
  await campo(turno, 'Formato').selectOption({ label: 'Chapa fechada' });
  await turno.getByRole('radio', { name: 'Com ferrugem', exact: true }).check();
  await continuar(turno);
};

export const PORTAO: Roteiro = [
  [/O que vai pintar/, marcar('Portões')],
  [/^Port(?:ão|ões): quantas peças/i, portaoDeFerro],
  [/Há cantos apertados, muitos recortes ou locais altos para pintar/, tocar('Normal')],
  [/ajudante/i, (turno) => botao(turno, 'Trabalho sozinho').click()],
  [/empreita ou por diária/, tocar('Empreita')],
  [/Quem compra o material/, tocar('O cliente compra')],
];

/**
 * Responde até não sobrar pergunta, ou até a primeira que casar com `ate`. `antes` vê cada
 * pergunta antes da resposta. Devolve os textos das respondidas.
 */
export async function conversar(
  page: Page,
  roteiro: Roteiro,
  {
    ate,
    antes,
  }: { ate?: RegExp; antes?: (id: string, turno: Locator) => Promise<void> } = {},
): Promise<string[]> {
  const ativa = perguntaAtiva(page);
  const vistas: string[] = [];
  while (vistas.length < 60) {
    await expect(ativa.or(resultado(page)).first()).toBeVisible();
    if ((await ativa.count()) === 0) return vistas;
    const titulo = ativa.locator('h2');
    const id = (await titulo.getAttribute('id')) ?? '';
    const texto = await titulo.innerText();
    if (ate?.test(texto)) return vistas;
    const passo = roteiro.find(([pergunta]) => pergunta.test(texto));
    if (!passo) throw new Error(`pergunta sem resposta no roteiro: ${texto}`);
    await antes?.(id.replace('pergunta-', ''), ativa);
    await passo[1](ativa);
    // O id tem ":", que um seletor "#..." não aceita.
    await expect(page.locator(`[id="${id}"]`)).toHaveCount(0);
    vistas.push(texto);
  }
  throw new Error(`a conversa não terminou: ${vistas.join(' | ')}`);
}

/** Reabre uma resposta e espera a pergunta voltar. */
export async function mudar(page: Page, pergunta: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`^Mudar: ${pergunta}`) }).click();
  await expect(perguntaAtiva(page)).toBeVisible();
}

/** A edição avançada abre por cima da conversa e muda o mesmo orçamento. */
export async function abrirEdicao(page: Page): Promise<Locator> {
  await botao(page, 'Abrir edição avançada').click();
  const janela = page.getByRole('dialog', { name: 'Edição avançada' });
  await expect(janela.getByRole('heading', { name: 'Edição avançada' })).toBeFocused();
  return janela;
}

export async function concluirEdicao(page: Page): Promise<void> {
  const janela = page.getByRole('dialog', { name: 'Edição avançada' });
  await botao(janela, 'Concluir').click();
  await expect(janela).toHaveCount(0);
}

/** Inclui a conversa na cópia de segurança das Configurações. */
export async function guardarVersao(page: Page): Promise<void> {
  await page.locator('summary').filter({ hasText: 'Versão para exportar' }).click();
  await botao(page, 'Guardar versão para exportar').click();
  await expect(page.getByText('Versão guardada para exportar nas Configurações.')).toBeVisible();
}

/** O valor da barra fixa: o texto final, e não o que se anima ao lado. */
export const total = (page: Page) => barra(page).locator('strong.so-leitor');

/** Um número do resultado, pelo nome que o acompanha. */
export const medida = (page: Page, nome: string) =>
  secao(page, 'Resultado')
    .locator('dl > div')
    .filter({ has: page.getByText(nome, { exact: true }) })
    .locator('dd');

/** Cartão de um serviço na edição avançada. */
export const servico = (page: Page, nome: string, superficie: 'paredes' | 'teto' | 'piso') =>
  grupo(page, `${nome}: Quarto, ${superficie}`);

/** Outra diária guardada nas Configurações. Chamar antes de abrir a página. */
export async function comPerfil(page: Page, diaria = 20000): Promise<void> {
  await page.addInitScript(([padrao, texto]) => {
    if (location.protocol !== 'http:') return;
    const guardada = localStorage.getItem('orc:v1:config');
    if (guardada === null || guardada === padrao) localStorage.setItem('orc:v1:config', texto);
  }, [configComPerfil(20000), configComPerfil(diaria)] as const);
}
