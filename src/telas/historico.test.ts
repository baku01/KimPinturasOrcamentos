import { describe, expect, it } from 'vitest';
import { novasRespostas } from '../guia/perguntas';
import { novoOrcamento } from '../padroes';
import type { Orcamento } from '../tipos';
import { enderecoDoOrcamento, montarHistorico, nomeDoOrcamento } from './historico';

const branco = novoOrcamento('2026-12-29');
const orcamento = (id: string, nome = '', atualizadoEm = branco.atualizadoEm): Orcamento => ({
  ...branco,
  id,
  atualizadoEm,
  cliente: { ...branco.cliente, nome },
});

describe('histórico', () => {
  it('omite rascunho novo em branco e prefere o rascunho do salvo', () => {
    const salvo = orcamento('salvo', 'Salvo');
    const rascunho = { ...orcamento('salvo', 'Rascunho'), guia: novasRespostas() };
    const avulso = orcamento('avulso', 'Outro cliente', '2026-12-30');
    const vazio = orcamento('vazio');

    expect(montarHistorico([], [vazio], branco)).toEqual({ itens: [], temMais: false });
    const { itens, temMais } = montarHistorico([salvo], [rascunho, avulso, vazio], branco);
    expect(temMais).toBe(false);
    expect(itens.map(({ id, nome, href }) => [id, nome, href])).toEqual([
      ['avulso', 'Outro cliente', '#/orcamento/avulso'],
      ['salvo', 'Rascunho', '#/conversa/salvo'],
    ]);
  });

  it('ordena por atualização com empate estável e limita a vinte', () => {
    const salvos = Array.from({ length: 20 }, (_, i) => orcamento(String(i)));
    expect(montarHistorico(salvos, [], branco).temMais).toBe(false);
    const maisNovo = orcamento('mais-novo', 'Cliente', '2026-12-30T12:00:00.000Z');
    const { itens, temMais } = montarHistorico(salvos, [maisNovo], branco);
    expect(temMais).toBe(true);
    expect(itens.map(({ id }) => id)).toEqual(['mais-novo', ...salvos.slice(0, 19).map((o) => o.id)]);
  });
});

describe('nome e endereço do orçamento', () => {
  const comMensagem: Orcamento = {
    ...orcamento('um'),
    conversa: [
      { id: '1', de: 'ia', texto: 'O que vamos pintar?' },
      { id: '2', de: 'pessoa', texto: '  Quero pintar  a sala\ncom tinta lavável, incluindo as paredes. ' },
      { id: '3', de: 'pessoa', texto: 'E o quarto.' },
    ],
  };

  it('prefere o cliente e limita a primeira mensagem normalizada a quarenta caracteres', () => {
    expect(nomeDoOrcamento({ ...comMensagem, cliente: { ...branco.cliente, nome: '  Cliente  ' } }))
      .toBe('Cliente');
    expect(nomeDoOrcamento(comMensagem)).toBe('Quero pintar a sala com tinta lavável,…');
    expect(nomeDoOrcamento({
      ...comMensagem,
      conversa: [{ id: '1', de: 'pessoa', texto: '1234567890'.repeat(4) }],
    })).toBe('1234567890'.repeat(4));
  });

  it('usa data e localização quando não há mensagem da pessoa', () => {
    expect(nomeDoOrcamento(branco)).toBe('Orçamento de 29/12/2026');
    expect(nomeDoOrcamento({ ...branco, regiao: { cidade: 'Campinas', uf: 'SP', coords: null } }))
      .toBe('Orçamento de 29/12/2026, Campinas - SP');
  });

  it('abre guia ou conversa na conversa e os demais na edição', () => {
    expect(enderecoDoOrcamento(comMensagem)).toBe('/conversa/um');
    expect(enderecoDoOrcamento({ ...orcamento('dois'), guia: novasRespostas() })).toBe('/conversa/dois');
    expect(enderecoDoOrcamento(orcamento('três / quatro'))).toBe('/orcamento/tr%C3%AAs%20%2F%20quatro');
  });
});
