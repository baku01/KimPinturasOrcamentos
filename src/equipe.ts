// Equipe, prazo e gastos do dia (docs/orcamento-guiado.md, seção 3). Funções puras.
// calculo.ts importa daqui e daqui se usam as contas de lá: nada de lá no topo do módulo.
import {
  arredondar,
  dividir,
  fracao,
  inteiroMaisProximo,
  linhaSimples,
  somar,
  teto,
  vezes,
} from './calculo';
import type { Fracao, Pender } from './calculo';
import type {
  Centavos,
  Equipe,
  Linha,
  PerfilProfissional,
  Pessoa,
  Preco,
  Resultado,
  Servico,
} from './tipos';

const AJUDANTES = new Set(['sinapi:88316', 'sinapi:88243']);
const M2_POR_PESSOA = 20; // abaixo disso um atrapalha o outro (estimativa)
const MAX_PESSOAS = 1_000;
const MAX_DIAS = 10_000;
const MAX_JORNADA_H = 24;
const MAX_CENTAVOS = 100_000_000_000;

export const ehFuncaoDeAjudante = (funcaoId: string): boolean => AJUDANTES.has(funcaoId);

/** Espera de cada serviço, em dias: uma vez só ou a cada demão. */
const SECAGEM: Record<string, { dias: number; porDemao: boolean }> = {};
const secar = (dias: number, porDemao: boolean, ids: string[]) => {
  for (const id of ids) SECAGEM[id] = { dias, porDemao };
};
secar(1, false, ['massa-corrida', 'massa-corrida-teto', 'massa-acrilica']);
secar(0.5, false, [
  'selador-interno',
  'selador-externo',
  'selador-teto',
  'fundo-preparador',
  'fundo-preparador-teto',
  'tratamento-mofo',
]);
secar(0.5, true, [
  'pintura-parede-interna',
  'pintura-teto',
  'pintura-parede-externa',
  'pintura-piso',
  'textura-interna',
  'textura-teto',
  'textura-externa',
]);
secar(1, true, [
  'esmalte-madeira',
  'esmalte-metal',
  'verniz-madeira',
  'fundo-madeira',
  'fundo-metal',
  'repintura-metal',
  'repintura-fundo-metal',
]);

/**
 * Dias de obra que a secagem exige: a superfície mais demorada, para cima. Parede, teto e
 * ambientes diferentes secam ao mesmo tempo.
 */
export function diasDeSecagem(servicos: readonly Servico[]): number {
  const porSuperficie = new Map<string, Fracao>();
  let maior = 0;
  for (const s of servicos) {
    const espera = SECAGEM[s.catalogoId ?? ''];
    if (!espera) continue;
    // Demãos inválidas já são pendência em calculo.ts.
    const vezesQue = espera.porDemao ? s.demaos : 1;
    if (!(vezesQue > 0 && vezesQue <= 100)) continue;
    const chave = `${s.superficie} ${s.ambienteId}`;
    const anterior = porSuperficie.get(chave) ?? fracao(0);
    const soma = somar(anterior, vezes(fracao(espera.dias), fracao(vezesQue)));
    porSuperficie.set(chave, soma);
    maior = Math.max(maior, teto(soma));
  }
  return maior;
}

/** A diária digitada vence; senão, renda do mês ÷ dias do mês. Null sem as duas. */
export function diariaDoPerfil(p: PerfilProfissional): Centavos | null {
  if (p.diaria !== null) return p.diaria;
  if (p.rendaMensal === null || !(p.diasMes > 0 && p.diasMes <= 31)) return null;
  return inteiroMaisProximo(dividir(fracao(p.rendaMensal), fracao(p.diasMes)));
}

const quantidadeValida = (p: Pessoa): boolean =>
  Number.isInteger(p.quantidade) && p.quantidade >= 0 && p.quantidade <= MAX_PESSOAS;

/** Quantas pessoas da função além de você. Quantidade inválida não conta. */
export const quantas = (equipe: Equipe, funcao: Pessoa['funcao']): number =>
  equipe.outros
    .filter((p) => p.funcao === funcao && quantidadeValida(p))
    .reduce((total, p) => total + p.quantidade, 0);

const emNumero = (f: Fracao): number => Number(f.n) / Number(f.d);

const preco = (centavos: Centavos | null): Preco => ({
  centavos,
  origem: centavos === null ? null : { tipo: 'digitado', data: '' },
});

export interface Obra {
  horasPintor: Fracao; // já com as do ajudante, se não houver ajudante
  horasAjudante: Fracao;
  areaTrabalhoM2: Fracao; // piso dos cômodos e área dos panos com serviço
  secagem: number; // dias
  temDeslocamento: boolean; // o transporte já está no extra de deslocamento
}

export interface Plano {
  maoDeObra: Linha[];
  gastos: Linha[]; // transporte e alimentação
  prazo: NonNullable<Resultado['prazo']>;
}

export function planejar(equipe: Equipe, obra: Obra, pender: Pender): Plano {
  const conferir = (ok: boolean, campo: string, texto: string): boolean => {
    if (!ok) pender(`equipe:${campo}`, texto, 'dado');
    return ok;
  };
  for (const p of equipe.outros) {
    conferir(quantidadeValida(p), p.id, 'Confira quantas pessoas há na equipe');
  }
  const pintores = 1 + quantas(equipe, 'pintor');
  const pessoas = pintores + quantas(equipe, 'ajudante');
  const area = obra.areaTrabalhoM2;
  const maximo = Math.max(2, teto(dividir(area, fracao(M2_POR_PESSOA))));

  const jornadaOk = conferir(
    equipe.jornadaH > 0 && equipe.jornadaH <= MAX_JORNADA_H,
    'jornada',
    'Confira as horas de trabalho por dia',
  );
  const rendimentoOk = conferir(
    equipe.rendimentoExtraPct >= 0 && equipe.rendimentoExtraPct <= 100,
    'rendimento',
    'Confira quanto rende cada pessoa a mais',
  );
  const extra = rendimentoOk ? dividir(fracao(equipe.rendimentoExtraPct), fracao(100)) : fracao(0);
  // Horas que `n` pessoas entregam em um dia.
  const porDia = (n: number): Fracao =>
    vezes(fracao(equipe.jornadaH), somar(fracao(1), vezes(extra, fracao(Math.min(n, maximo) - 1))));

  // Meios dias, sempre para cima: o maior entre o trabalho do pintor e o de todos.
  let meiosDias = 0;
  if (jornadaOk) {
    const todas = somar(obra.horasPintor, obra.horasAjudante);
    meiosDias = Math.max(
      teto(dividir(vezes(obra.horasPintor, fracao(2)), porDia(pintores))),
      teto(dividir(vezes(todas, fracao(2)), porDia(pessoas))),
    );
  }
  let dias: Fracao = { n: BigInt(meiosDias), d: 2n };
  const informados = equipe.diasInformados;
  if (
    informados !== null &&
    conferir(informados > 0 && informados <= MAX_DIAS, 'dias', 'Confira os dias de trabalho')
  ) {
    dias = fracao(informados);
  }
  const visitas = Math.max(teto(dias), obra.secagem);

  const maoDeObra: Linha[] = [];
  // Sem a sua diária não há preço, nunca zero.
  if (equipe.voce === null) pender('voce', 'Sua diária: falta o preço', 'preco');
  if (dias.n > 0n) {
    maoDeObra.push(
      linhaSimples('voce', 'Sua diária', emNumero(dias), 'dia', preco(equipe.voce), pender),
    );
    for (const p of equipe.outros) {
      if (!quantidadeValida(p) || p.quantidade === 0) continue;
      const nome = `Diária do ${p.funcao}${p.quantidade > 1 ? ` (${String(p.quantidade)})` : ''}`;
      const total = emNumero(vezes(dias, fracao(p.quantidade)));
      maoDeObra.push(linhaSimples(p.id, nome, total, 'dia', preco(p.diaria), pender));
    }
  }

  const gastos: Linha[] = [];
  const gastar = (id: string, nome: string, valor: Centavos) => {
    const ok = Number.isInteger(valor) && valor >= 0 && valor <= MAX_CENTAVOS;
    if (!conferir(ok, id, `Confira o gasto do dia com ${nome.toLowerCase()}`)) return;
    if (valor === 0 || visitas === 0) return;
    gastos.push(linhaSimples(id, `${nome} da equipe`, visitas, 'dia', preco(valor), pender));
  };
  if (!obra.temDeslocamento) gastar('transporte-equipe', 'Transporte', equipe.transporteDia);
  gastar('alimentacao-equipe', 'Alimentação', equipe.alimentacaoDia);

  return {
    maoDeObra,
    gastos,
    prazo: {
      horasPintor: arredondar(obra.horasPintor, 2),
      horasAjudante: arredondar(obra.horasAjudante, 2),
      dias: emNumero(dias),
      visitas,
      pessoas,
      pessoasUteis: Math.min(pessoas, maximo),
    },
  };
}
