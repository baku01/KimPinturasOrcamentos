import { describe, expect, it } from 'vitest';
import type { Sugestao } from '../../ia';
import type { Orcamento, Preco } from '../../tipos';
import { compararSugestao } from './comparar';

// Dados fictícios.
const digitado: Preco = { centavos: 1000, origem: { tipo: 'digitado', data: '2000-01-01' } };
const daIA: Preco = {
  centavos: 2000,
  origem: { tipo: 'ia', provedor: 'openai', url: null, data: '2000-01-02' },
};
const vazio: Preco = { centavos: null, origem: null };

const antes: Orcamento = {
  versao: 1,
  id: 'o1',
  criadoEm: '2000-01-01',
  atualizadoEm: '2000-01-01',
  prestador: { nome: '', documento: '', contato: '' },
  cliente: { nome: '', contato: '', enderecoObra: '' },
  regiao: null,
  validadeDias: 10,
  condicoesPagamento: '',
  inicioPrevisto: '',
  terminoPrevisto: '',
  observacoes: '',
  ambientes: [],
  servicos: [],
  insumos: [
    {
      id: 'i1',
      nome: 'Tinta fictícia',
      unidade: 'L',
      perdaPct: 0,
      embalagens: [{ id: 'e1', tamanho: 18, preco: digitado }],
    },
  ],
  funcoes: [{ id: 'f1', nome: 'Função fictícia', precoHora: vazio }],
  extras: [],
  percentuais: { despesasPct: 0, impostoPct: 0, lucroPct: 0 },
};

const sugestao: Sugestao = {
  servicos: [],
  embalagens: [{ insumoId: 'i1', tamanho: 3.6, precoReais: 20, loja: null, fonteUrl: null }],
  funcoes: [{ funcaoId: 'f1', precoHoraReais: 20, fonteUrl: null }],
  extras: [],
  avisos: [],
};

describe('compararSugestao', () => {
  it('lista só o que muda e separa o que o usuário já tinha informado', () => {
    const depois: Orcamento = {
      ...antes,
      funcoes: [{ id: 'f1', nome: 'Função fictícia', precoHora: daIA }],
    };
    const { mudancas, mantidos } = compararSugestao(antes, depois, sugestao);

    expect(mudancas.map((m) => m.chave)).toEqual(['f1']);
    expect(mudancas[0]?.preco).toEqual(daIA);
    expect(mantidos).toEqual(['Tinta fictícia']);
  });

  it('não lista nada quando nada muda', () => {
    expect(compararSugestao(antes, antes, { ...sugestao, embalagens: [], funcoes: [] })).toEqual({
      mudancas: [],
      mantidos: [],
    });
  });
});
