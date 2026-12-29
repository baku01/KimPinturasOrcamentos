import { comDiarias, diariasDaEquipe, diariasDoPerfil } from '../ajudantes';
// Perfil do profissional e equipe: o que as telas mudam. A conta é de equipe.ts.
import { diariaDoPerfil } from '../equipe';
import type { Centavos, Equipe, PerfilProfissional, Resultado } from '../tipos';
import { dinheiro } from './comum';

/** Padrões do contrato; dias do mês, jornada e rendimento são hipóteses. */
export const PERFIL_INICIAL: PerfilProfissional = {
  diaria: null,
  rendaMensal: null,
  diasMes: 20,
  transporteDia: 0,
  alimentacaoDia: 0,
  ajudantes: 0,
  diariaAjudante: null,
  jornadaH: 8,
  despesasMes: { ferramentas: 0, equipamentos: 0, outras: 0 },
  reservaPct: 10,
  lucroPct: 7.4,
  impostoPct: 0,
  rendimentoExtraPct: 80,
};

export const quantosAjudantes = (e: Equipe): number =>
  e.outros.reduce((total, p) => total + (p.funcao === 'ajudante' ? p.quantidade : 0), 0);

/** Muda a quantidade de ajudantes; a diária já informada na equipe vale mais que `diaria`. */
export function comAjudantes(e: Equipe, quantidade: number, diaria: Centavos | null): Equipe {
  const atual = e.outros.find((p) => p.funcao === 'ajudante');
  const resto = e.outros.filter((p) => p.funcao !== 'ajudante');
  // Sem ajudante a linha fica com 0 (não entra na conta) e guarda a diária para quando voltar.
  if (quantidade <= 0 && !atual) return { ...e, outros: resto };
  if (quantidade <= 0 && atual) return { ...e, outros: [...resto, { ...atual, quantidade: 0 }] };
  const antes = diariasDaEquipe(e);
  return comDiarias(e, Array.from({ length: quantidade }, (_, i) =>
    i < antes.length ? antes[i] ?? null : atual?.diaria ?? diaria,
  ));
}

/** Num orçamento com equipe, "Mudar" parte do que vale nele, e não do perfil guardado. */
export function perfilDoOrcamento(
  p: PerfilProfissional,
  e: Equipe | undefined,
): PerfilProfissional {
  if (!e) return p;
  const ajudante = e.outros.find((x) => x.funcao === 'ajudante');
  return {
    ...p,
    diaria: e.voce ?? p.diaria,
    transporteDia: e.transporteDia,
    alimentacaoDia: e.alimentacaoDia,
    ajudantes: quantosAjudantes(e),
    diariasAjudantes: diariasDaEquipe(e),
    diariaAjudante: ajudante?.diaria ?? p.diariaAjudante,
  };
}

/** Leva para a equipe do orçamento a resposta de perfil que acabou de ser dada. */
export function equipeComResposta(e: Equipe, pergunta: string, p: PerfilProfissional): Equipe {
  switch (pergunta) {
    case 'perfil-diaria':
      return { ...e, voce: diariaDoPerfil(p) };
    case 'perfil-gastos':
      return { ...e, transporteDia: p.transporteDia, alimentacaoDia: p.alimentacaoDia };
    case 'perfil-ajudante': {
      if (p.ajudantes <= 0) return comAjudantes(e, 0, null);
      return comDiarias(e, diariasDoPerfil(p));
    }
    default:
      return e;
  }
}

/** O preço de uma das equipes comparadas: faltando uma diária não há valor, nem parcial. */
export function precoDaEquipe(e: Equipe, v: Resultado): string {
  const semDiaria = e.outros.filter((p) => p.quantidade > 0 && p.diaria === null);
  if (semDiaria.some((p) => p.funcao === 'ajudante')) return 'falta a diária do ajudante';
  if (e.voce === null || semDiaria.length > 0) return 'falta a diária';
  if (v.pendencias.some((p) => p.itemId.startsWith('equipe:'))) return 'confira a equipe';
  return `${dinheiro(v.recomendado)}${v.total === null ? ' (parcial)' : ''}`;
}

export function faltasDoPerfil(p: PerfilProfissional | null): string[] {
  const faltas: string[] = [];
  if (!p?.modalidade) faltas.push('modalidade de cobrança');
  if (!p || !(Number(diariaDoPerfil(p)) > 0)) faltas.push('diária ou renda mensal');
  if (!p || !(p.jornadaH > 0 && p.jornadaH <= 24)) faltas.push('horas de trabalho por dia');
  if (!p?.equipeConfirmada || !Number.isInteger(p.ajudantes) || p.ajudantes < 0 || p.ajudantes > 10) {
    faltas.push('composição da equipe');
  }
  if (p && diariasDoPerfil(p).some(v => !v || v <= 0)) faltas.push('diária de cada ajudante');
  return faltas;
}
