// Valores FICTÍCIOS.
import { describe, expect, it } from 'vitest';
import { calcular } from '../calculo';
import { novoOrcamento } from '../padroes';
import type { Equipe } from '../tipos';
import {
  PERFIL_INICIAL,
  faltasDoPerfil,
  comAjudantes,
  equipeComResposta,
  perfilDoOrcamento,
  precoDaEquipe,
  quantosAjudantes,
} from './perfil';

const equipe: Equipe = {
  voce: 25000,
  outros: [{ id: 'ajudante', funcao: 'ajudante', quantidade: 1, diaria: 12000 }],
  transporteDia: 1000,
  alimentacaoDia: 2000,
  despesasDia: 0,
  jornadaH: 8,
  rendimentoExtraPct: 80,
  diasInformados: null,
};

describe('perfilDoOrcamento', () => {
  it('sem equipe, vale o perfil guardado, menos a equipe de uma versão antiga', () => {
    const antigo = { ...PERFIL_INICIAL, diariaAjudante: 9000, ajudantes: 2, diariasAjudantes: [9000, 8000] };
    expect(perfilDoOrcamento(antigo, undefined)).toEqual({
      ...PERFIL_INICIAL, diariaAjudante: 9000, ajudantes: 0, diariasAjudantes: [],
    });
  });

  it('com equipe, as respostas partem do que está no orçamento', () => {
    expect(perfilDoOrcamento(PERFIL_INICIAL, equipe)).toMatchObject({
      diaria: 25000,
      transporteDia: 1000,
      alimentacaoDia: 2000,
      ajudantes: 1,
      diariaAjudante: 12000,
    });
  });
});

describe('diária do ajudante', () => {
  it('tirar e pôr de volta mantém a diária deste orçamento', () => {
    const sozinho = comAjudantes(equipe, 0, null);
    expect(quantosAjudantes(sozinho)).toBe(0);
    expect(comAjudantes(sozinho, 1, 9000).outros).toEqual(equipe.outros);
  });

  it('a diária respondida de novo vale mais que a guardada', () => {
    const perfil = { ...PERFIL_INICIAL, ajudantes: 2, diariaAjudante: 9000 };
    expect(equipeComResposta(equipe, 'perfil-ajudante', perfil).outros[0]?.diaria).toBe(9000);
    const sozinho = equipeComResposta(equipe, 'perfil-ajudante', { ...perfil, ajudantes: 0 });
    expect(sozinho.outros[0]).toMatchObject({ quantidade: 0, diaria: 12000 });
  });

  it('sem ela, a comparação não mostra valor', () => {
    const sem = comAjudantes({ ...equipe, outros: [] }, 1, null);
    const r = calcular({ ...novoOrcamento('2000-01-01'), equipe: sem });
    expect(precoDaEquipe(sem, r)).toBe('falta a diária do ajudante');
    expect(precoDaEquipe(equipe, r)).not.toContain('falta');
  });
});

it('a conversa só espera a diária e a jornada: equipe e cobrança se perguntam em cada obra', () => {
  expect(faltasDoPerfil(null)).toEqual(['diária ou renda mensal', 'horas de trabalho por dia']);
  expect(faltasDoPerfil({ ...PERFIL_INICIAL, diaria: 30000 })).toEqual([]);
  const pronto = { ...PERFIL_INICIAL, diaria: 30000, ajudantes: 2, diariaAjudante: 15000,
    diariasAjudantes: [15000, 18000] };
  expect(equipeComResposta(equipe, 'perfil-ajudante', pronto).outros.map(x => x.diaria)).toEqual([15000, 18000]);
  expect(faltasDoPerfil({ ...pronto, jornadaH: 0 })).toContain('horas de trabalho por dia');
});
