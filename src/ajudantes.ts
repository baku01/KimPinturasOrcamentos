import type { Centavos, Equipe, PerfilProfissional } from './tipos';

type Diaria = Centavos | null;

export function diariasDoPerfil(p: PerfilProfissional, quantidade = p.ajudantes): Diaria[] {
  return Array.from({ length: Math.min(20, quantidade) }, (_, i) =>
    i === 0 || p.diariasAjudantes?.[i] === undefined ? p.diariaAjudante : p.diariasAjudantes[i],
  );
}

export function diariasDaEquipe(e: Equipe): Diaria[] {
  return e.outros.filter(x => x.funcao === 'ajudante')
    .flatMap(x => Array<Diaria>(Math.min(1000, Math.max(0, Math.floor(x.quantidade)))).fill(x.diaria));
}

export function linhasAjudantes(diarias: Diaria[]): Equipe['outros'] {
  if (!diarias.length) return [];
  if (new Set(diarias).size === 1) {
    return [{ id: 'ajudante', funcao: 'ajudante', quantidade: diarias.length, diaria: diarias[0] ?? null }];
  }
  return diarias.map((diaria, i) => ({
    id: i ? `ajudante-${i + 1}` : 'ajudante', funcao: 'ajudante', quantidade: 1, diaria,
  }));
}

export function comDiarias(e: Equipe, diarias: Diaria[]): Equipe {
  return { ...e, outros: [...e.outros.filter(x => x.funcao !== 'ajudante'), ...linhasAjudantes(diarias)] };
}
