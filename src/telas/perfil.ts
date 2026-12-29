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
  const ajudante = {
    id: atual?.id ?? 'ajudante',
    funcao: 'ajudante' as const,
    quantidade: Math.max(0, quantidade),
    diaria: atual?.diaria ?? diaria,
  };
  return { ...e, outros: [...resto, ajudante] };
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
      // A diária que acabou de ser respondida vale mais que a guardada.
      const outros = e.outros.filter((x) => x.funcao !== 'ajudante');
      return comAjudantes({ ...e, outros }, p.ajudantes, p.diariaAjudante);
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
