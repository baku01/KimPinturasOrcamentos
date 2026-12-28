// Perfil do profissional e equipe: o que as telas mudam. A conta é de equipe.ts.
import { diariaDoPerfil } from '../equipe';
import type { Centavos, Equipe, PerfilProfissional } from '../tipos';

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
  if (quantidade <= 0) return { ...e, outros: resto };
  const ajudante = {
    id: atual?.id ?? 'ajudante',
    funcao: 'ajudante' as const,
    quantidade,
    diaria: atual?.diaria ?? diaria,
  };
  return { ...e, outros: [...resto, ajudante] };
}

/** Leva para a equipe do orçamento a resposta de perfil que acabou de ser dada. */
export function equipeComResposta(e: Equipe, pergunta: string, p: PerfilProfissional): Equipe {
  switch (pergunta) {
    case 'perfil-diaria':
      return { ...e, voce: diariaDoPerfil(p) };
    case 'perfil-gastos':
      return { ...e, transporteDia: p.transporteDia, alimentacaoDia: p.alimentacaoDia };
    case 'perfil-ajudante': {
      const semAjudante = comAjudantes(e, 0, null);
      return comAjudantes(semAjudante, p.ajudantes, p.diariaAjudante);
    }
    default:
      return e;
  }
}
