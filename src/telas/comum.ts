// Formatação, navegação e pequenos utilitários das telas.
import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import type { Fornecedor, Origem, Provedor, Resultado, Superficie } from '../tipos';
import { confirmar } from './Dialogo';
import { manterTelaAcesa } from './telaAcesa';

export const NOME_PROVEDOR: Record<Provedor, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
};

export const NOME_SUPERFICIE: Record<Superficie, string> = {
  paredes: 'paredes',
  teto: 'teto',
  area: 'área informada',
  piso: 'piso',
};

export const NOME_FORNECEDOR: Record<Fornecedor, string> = {
  profissional: 'Eu compro',
  cliente: 'O cliente compra',
  jatem: 'Já tenho (continua no preço)',
};

/** Preço da IA cuja página não foi confirmada: a tela precisa avisar. */
export function semFonte(origem: Origem | null): boolean {
  return origem?.tipo === 'ia' && !origem.url;
}

export function dinheiro(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Total ou parcial. Sem nada conhecido ainda, "Pendente" em vez de R$ 0,00. */
export function textoDoTotal(r: Pick<Resultado, 'total' | 'parcial'>): string {
  return r.total === null && r.parcial === 0 ? 'Pendente' : dinheiro(r.parcial);
}

export function numero(valor: number, casas = 2): string {
  return valor.toLocaleString('pt-BR', { maximumFractionDigits: casas });
}

/**
 * "1.500" é mil e quinhentos; "2.5", "2.50" e "0.500" são decimais; vírgula é sempre o
 * decimal. "R$" na frente e %, m ou m² no fim, que vêm junto ao colar, são ignorados.
 * Vazio, inválido ou ambíguo devolve `null`.
 */
export function lerNumero(texto: string): number | null {
  const limpo = texto.replace(/\s/g, '').replace(/^R\$/i, '').replace(/(%|m²|m2|m)$/i, '');
  let decimal: string;
  if (/^((\d+|[1-9]\d{0,2}(\.\d{3})+),\d*|,\d+)$/.test(limpo)) {
    decimal = limpo.replace(/\./g, '').replace(',', '.');
  } else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(limpo)) {
    decimal = limpo.replace(/\./g, '');
  } else if (/^(\d+(\.\d{0,2})?|0\.\d+|\.\d+)$/.test(limpo)) {
    decimal = limpo;
  } else {
    return null;
  }
  const valor = Number(decimal);
  return Number.isFinite(valor) ? valor : null;
}

/** Como o número aparece no campo. Dinheiro com centavos mostra as duas casas. */
export function paraCampo(valor: number, casas: number, dinheiroComCentavos = false): string {
  return valor.toLocaleString('pt-BR', {
    minimumFractionDigits: dinheiroComCentavos && !Number.isInteger(valor) ? 2 : 0,
    maximumFractionDigits: casas,
  });
}

/** Pontos só de milhar, em grupos completos: num texto assim eles são do app. */
const AGRUPADO = /^(\d{1,3}(\.\d{3})+|\d*)(,\d*)?$/;
/** Ponto que a pessoa digitou e que ainda pode virar milhar. */
const PONTO_DA_PESSOA = /^[1-9]\d{0,2}\.\d{0,2}$/;

const semPontos = (texto: string) => texto.replace(/\./g, '');

/**
 * Formata um campo em reais a cada mudança: ponto no milhar, vírgula com até dois centavos.
 * O ponto digitado fica como está enquanto puder ser de milhar ("1.50" vale 1,5 e "1.500",
 * mil e quinhentos). `cursor` é a posição no texto novo, logo depois do que entrou;
 * `paraFrente`, se o que se apagou foi com a tecla Delete. O que não é número volta como veio.
 */
export function formatarDigitacao(
  anterior: string,
  novo: string,
  cursor: number,
  paraFrente = false,
): { texto: string; cursor: number } {
  const resto = novo.slice(cursor);
  const limite = Math.min(cursor, anterior.length - resto.length);
  let inicio = 0;
  while (inicio < limite && anterior[inicio] === novo[inicio]) inicio++;
  let entrou = novo.slice(inicio, cursor);
  let junto = novo;
  // Os pontos do app que já estavam saem da conta.
  const soDigitos = entrou.length <= 1 || /^\d+$/.test(entrou);
  if (soDigitos && AGRUPADO.test(anterior) && anterior.endsWith(resto)) {
    const antes = anterior.slice(0, inicio);
    // O ponto digitado vira vírgula quando não pode ser de milhar.
    if (entrou === '.' && (anterior.includes('.') || !/^[1-9]\d{0,2}$/.test(antes))) entrou = ',';
    junto = semPontos(antes) + entrou + semPontos(resto);
  }

  if (entrou.length > 1) {
    // Colado ou preenchido de uma vez: vale o que `lerNumero` lê, em centavos.
    const valor = lerNumero(junto);
    if (valor === null) return { texto: novo, cursor };
    junto = paraCampo(Math.round(valor * 100) / 100, 2, true);
  } else if (PONTO_DA_PESSOA.test(junto)) {
    return { texto: junto, cursor };
  }

  // Fora do agrupamento, o ponto que sobrou é o decimal.
  const milhar = AGRUPADO.test(junto);
  const limpar = (t: string) => (milhar ? semPontos(t) : t.replace('.', ','));
  const limpo = limpar(junto);
  if (!/^\d*(,\d*)?$/.test(limpo)) return { texto: novo, cursor };
  let adiante = limpo.length - limpar(resto).length;

  const [inteiro = '', centavos] = limpo.split(',');
  // Ao apagar, os zeros ficam: tirar o "1" de "1.000" para pôr "2" tem de dar 2.000.
  const semZeros = entrou ? inteiro.replace(/^0+(?=\d)/, '') : inteiro;
  adiante -= Math.min(adiante, inteiro.length - semZeros.length);
  const comPontos = semZeros.startsWith('0') ? semZeros : semZeros.replace(/\B(?=(\d{3})+$)/g, '.');
  const texto = centavos === undefined ? comPontos : `${comPontos},${centavos.slice(0, 2)}`;

  let posicao = 0;
  for (let contados = 0; contados < adiante && posicao < texto.length; posicao++) {
    if (texto[posicao] !== '.') contados++;
  }
  // Delete em cima de um ponto do milhar passa por ele, para a próxima tecla pegar o dígito.
  if (paraFrente && texto[posicao] === '.') posicao++;
  return { texto, cursor: posicao };
}

/** Data local em AAAA-MM-DD. */
export function hojeIso(agora = new Date()): string {
  const doisDigitos = (n: number) => String(n).padStart(2, '0');
  return `${agora.getFullYear()}-${doisDigitos(agora.getMonth() + 1)}-${doisDigitos(agora.getDate())}`;
}

export function dataBr(iso: string): string {
  return iso.slice(0, 10).split('-').reverse().join('/');
}

/** Dia local de uma data (AAAA-MM-DD) ou de data e hora ISO. */
export function dataDe(iso: string): string {
  return dataBr(iso.includes('T') ? hojeIso(new Date(iso)) : iso);
}

export const AVISO_IOS =
  'No iPhone sem o app instalado, o Safari pode apagar os dados após 7 dias sem uso. ' +
  'Adicione o app à Tela de Início ou exporte os orçamentos em Configurações.';

export function descreverOrigem(origem: Origem | null): string {
  if (!origem) return 'Sem preço';
  const quando = dataBr(origem.data);
  switch (origem.tipo) {
    case 'digitado':
      return `Digitado por você em ${quando}`;
    case 'referencia':
      return `Tabela de referência (estimativa): ${origem.fonte}, ${quando}`;
    case 'loja':
      return `Loja ${origem.nome}, ${quando}`;
    case 'ia':
      return origem.url
        ? `IA ${NOME_PROVEDOR[origem.provedor]}, ${quando}`
        : `IA ${NOME_PROVEDOR[origem.provedor]}, ${quando}: preço da IA sem fonte verificada`;
  }
}

/** Devolve o endereço se for http(s); senão `null`. */
export function linkSeguro(texto: string): string | null {
  try {
    const url = new URL(texto.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

export function dominio(url: string): string {
  return linkSeguro(url) ? new URL(url).hostname.replace(/^www\./, '') : '';
}

export function mensagemDeErro(erro: unknown, padrao: string): string {
  return erro instanceof Error && erro.message ? erro.message : padrao;
}

export function navegar(caminho: string): void {
  window.location.hash = caminho;
}

/** Troca o endereço sem remontar a tela. */
export function trocarEndereco(caminho: string): void {
  window.history.replaceState(null, '', `#${caminho}`);
}

// --- Anúncios e foco (leitor de tela e teclado) -------------------------------------------

let ouvinte: ((texto: string) => void) | null = null;

let anuncioPendente: ReturnType<typeof setTimeout> | undefined;

/** Diz o que aconteceu a quem usa leitor de tela. Limpa antes, para ler também o repetido. */
export function anunciar(texto: string): void {
  clearTimeout(anuncioPendente);
  ouvinte?.('');
  anuncioPendente = setTimeout(() => ouvinte?.(texto), 100);
}

/** O aviso entra junto com os botões. Só a repetição para o leitor de tela pode esperar. */
export function useAviso(): [string, (texto: string) => void] {
  const [aviso, setAviso] = useState('');
  const anterior = useRef('');
  const avisar = useCallback((texto: string) => {
    if (texto && texto === anterior.current) anunciar(texto);
    anterior.current = texto;
    setAviso(texto);
  }, []);
  return [aviso, avisar];
}

export function ouvirAnuncios(novo: (texto: string) => void): () => void {
  ouvinte = novo;
  return () => {
    ouvinte = null;
  };
}

/** Depois de a tela se atualizar, leva o foco ao elemento ou ao primeiro campo dentro dele. */
export function focar(idElemento: string): void {
  setTimeout(() => {
    const alvo = document.getElementById(idElemento);
    const focavel = alvo?.matches('input, select, textarea, button, [tabindex]')
      ? alvo
      : alvo?.querySelector<HTMLElement>('input, select, textarea, button, a[href]');
    focavel?.focus();
  }, 0);
}

// --- O que se perderia ao sair da tela -----------------------------------------------------

let pedidoIa = false;
let pesquisaAtiva = false;

export function marcarPesquisaAtiva(ativa: boolean) {
  pesquisaAtiva = ativa;
  vigiarFechamento();
}
let semRascunho = false;
type PendenciaDeAtualizacao = 'texto' | 'chave' | 'cotacao';
const pendenciasDeAtualizacao = new Set<PendenciaDeAtualizacao>();
const segurarSaida = (e: BeforeUnloadEvent) => e.preventDefault();

/** Há algo só na memória (pedido à IA ou rascunho sem gravar) que fechar ou recarregar perde. */
export function haOQuePerder(): boolean {
  return pedidoIa || semRascunho || pesquisaAtiva;
}

/** Texto, chave e cotação só seguram a atualização automática. */
export function marcarPendenciaDeAtualizacao(tipo: PendenciaDeAtualizacao, ativa: boolean): void {
  if (ativa) pendenciasDeAtualizacao.add(tipo);
  else pendenciasDeAtualizacao.delete(tipo);
}

export function haPendenciaDeAtualizacao(): boolean {
  return haOQuePerder() || pendenciasDeAtualizacao.size > 0;
}

function vigiarFechamento(): void {
  manterTelaAcesa(pedidoIa || pesquisaAtiva);
  if (haOQuePerder()) window.addEventListener('beforeunload', segurarSaida);
  else window.removeEventListener('beforeunload', segurarSaida);
}

export function marcarPedidoIa(ativo: boolean): void {
  pedidoIa = ativo;
  vigiarFechamento();
}

export function marcarSemRascunho(ativo: boolean): void {
  semRascunho = ativo;
  vigiarFechamento();
}

/** Só pergunta: a tela pode ter outra confirmação depois, e o pedido segue se ela for recusada. */
export function podeInterromperIa(): boolean | Promise<boolean> {
  if (!pedidoIa) return true;
  return confirmar({
    titulo: 'Interromper o pedido à IA?',
    texto: 'Se sair agora, a resposta é perdida e o provedor pode cobrar mesmo assim.',
    acao: 'Sair mesmo assim',
    perigo: true,
  });
}

/** Antes de trocar de tela. */
export function podeSair(): boolean | Promise<boolean> {
  if (!semRascunho && !pedidoIa) return true;
  return (async () => {
    if (semRascunho) {
      const sair = await confirmar({
        titulo: 'Sair sem guardar o rascunho?',
        texto: 'O rascunho não está sendo guardado neste aparelho: as alterações se perdem. Gere o PDF antes.',
        acao: 'Sair mesmo assim',
        perigo: true,
      });
      if (!sair) return false;
    }
    if (!(await podeInterromperIa())) return false;
    marcarPedidoIa(false);
    marcarSemRascunho(false);
    return true;
  })();
}

function assinarRede(avisar: () => void): () => void {
  window.addEventListener('online', avisar);
  window.addEventListener('offline', avisar);
  return () => {
    window.removeEventListener('online', avisar);
    window.removeEventListener('offline', avisar);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    assinarRede,
    () => navigator.onLine,
    () => true,
  );
}

/** Rola até o começo de um bloco, sem abrir o teclado do celular. */
export function irAte(idElemento: string): void {
  const alvo = document.getElementById(idElemento);
  alvo?.scrollIntoView({ block: 'start' });
  alvo?.focus({ preventScroll: true });
}

/** Rola até o bloco e coloca o foco no primeiro campo vazio dele. */
export function irPara(idElemento: string): void {
  const alvo = document.getElementById(idElemento) ?? document.getElementById('sec-servicos');
  if (!alvo) return;
  for (let pai: HTMLElement | null = alvo; pai; pai = pai.parentElement) {
    if (pai instanceof HTMLDetailsElement) pai.open = true;
  }
  const campos = Array.from(
    alvo.querySelectorAll<HTMLInputElement>(
      'input:not([type=radio]):not([type=checkbox]), select, textarea',
    ),
  );
  const visiveis = campos.filter((c) => !c.closest('details:not([open])'));
  const campo = visiveis.find((c) => c.value === '') ?? visiveis[0] ?? alvo;
  alvo.scrollIntoView({ block: 'start' });
  campo.focus();
}

// --- O que falta preencher ------------------------------------------------------------------

/** O nome que a pessoa lê: rótulo do campo, legenda do grupo ou nome do controle. */
function nomeDe(alvo: HTMLElement): string {
  const rotulo =
    alvo instanceof HTMLInputElement ||
    alvo instanceof HTMLSelectElement ||
    alvo instanceof HTMLTextAreaElement
      ? alvo.labels?.[0]?.textContent
      : null;
  return (rotulo ?? alvo.getAttribute('aria-label') ?? '').trim();
}

/** A primeira parte do formulário ainda sem resposta que valha, e como pedi-la. */
function oQueFalta(formulario: HTMLElement): { alvo: HTMLElement; texto: string } | null {
  const campos = Array.from(
    formulario.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      'input:not([type=radio], [type=checkbox], [type=file]), select, textarea',
    ),
  ).filter((c) => !c.disabled);
  const campo = campos.find((c) => {
    if (c.value.trim() === '' || c.getAttribute('aria-invalid') === 'true') return true;
    return c.inputMode === 'decimal' && (lerNumero(c.value) ?? 0) <= 0;
  });
  if (campo) return { alvo: campo, texto: `Falta preencher: ${nomeDe(campo)}.` };

  for (const grupo of formulario.querySelectorAll<HTMLElement>('fieldset, .escolhas')) {
    const opcao = grupo.querySelector<HTMLElement>('button[aria-pressed]');
    if (!opcao || grupo.querySelector('button[aria-pressed="true"]')) continue;
    const legenda = grupo.querySelector('legend')?.textContent?.trim();
    return { alvo: opcao, texto: legenda ? `Falta escolher: ${legenda}.` : 'Escolha pelo menos uma opção.' };
  }

  for (const contador of formulario.querySelectorAll<HTMLElement>('.contador')) {
    const mais = contador.querySelector<HTMLElement>('button:last-of-type');
    if (mais && contador.querySelector('output')?.textContent?.trim() === '0') {
      return { alvo: mais, texto: 'Falta informar a quantidade.' };
    }
  }
  return null;
}

/** Abre o que estiver recolhido em volta, traz o campo para o meio da tela e dá o foco. */
export function levarAoCampo(alvo: HTMLElement): void {
  for (let pai: HTMLElement | null = alvo; pai; pai = pai.parentElement) {
    if (pai instanceof HTMLDetailsElement) pai.open = true;
  }
  const focar = () => {
    alvo.focus({ preventScroll: true });
    alvo.scrollIntoView({ block: 'center' });
  };
  // No toque, e não depois: o iPhone só abre o teclado se o foco vier junto.
  focar();
  // O bloco que acabou de abrir só aceita foco no quadro seguinte.
  if (document.activeElement !== alvo) requestAnimationFrame(() => requestAnimationFrame(focar));
}

/** Leva à primeira parte que falta e a destaca. Devolve o que dizer, ou '' se nada falta. */
export function irAoQueFalta(formulario: HTMLElement): string {
  desmarcarFalta(formulario);
  const falta = oQueFalta(formulario);
  if (!falta) return '';
  falta.alvo.dataset.falta = '';
  levarAoCampo(falta.alvo);
  return falta.texto;
}

export function desmarcarFalta(formulario: HTMLElement): void {
  for (const marcado of formulario.querySelectorAll<HTMLElement>('[data-falta]')) {
    delete marcado.dataset.falta;
  }
}

/** Mantém o campo em foco acima da barra fixa, respeitando a folga de rolagem. */
export function revelarCampo(): void {
  const campo = document.activeElement;
  // Caixa de marcar, opção e arquivo ficam fora: o mousedown já dá o foco, e rolar no meio
  // do clique faz o mouseup cair em outro elemento, perdendo a marcação (visto no WebKit).
  const seletor = 'textarea, select, input:not([type="checkbox"], [type="radio"], [type="file"])';
  // O campo da conversa mora na própria barra, sempre à vista: rolar por ele tiraria a tela da
  // resposta que acabou de chegar.
  if (campo instanceof HTMLElement && campo.matches(seletor) && !campo.closest('.rodape')) {
    campo.scrollIntoView({ block: 'nearest' });
  }
}

/**
 * `ref` da barra fixa: grava a altura real dela (já com a área segura) em `--barra`, que o CSS
 * usa como folga. Se ela crescer depois do foco, o campo é revelado de novo.
 */
export function medirBarra(barra: HTMLDivElement): () => void {
  const raiz = document.documentElement;
  const observador = new ResizeObserver(() => {
    raiz.style.setProperty('--barra', `${barra.offsetHeight}px`);
    revelarCampo();
  });
  observador.observe(barra, { box: 'border-box' });
  return () => {
    observador.disconnect();
    raiz.style.removeProperty('--barra');
  };
}
