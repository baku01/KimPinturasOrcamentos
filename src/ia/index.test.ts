import { describe, expect, it } from 'vitest';
import { calcular } from '../calculo';
import { adicionarServico, novoOrcamento } from '../padroes';
import type { Loja, Orcamento, Preco } from '../tipos';
import { aplicarSugestao, MODELOS, montarPedido, type Sugestao } from './index';

// Todos os dados são fictícios.
const HOJE = '2026-01-02';
const SERVICO = 'pintura-parede-interna';

function orcamento(): Orcamento {
  return {
    ...novoOrcamento('2026-01-01'),
    cliente: {
      nome: 'Fulano Fictício',
      contato: 'contato-ficticio@exemplo.invalid',
      enderecoObra: 'Rua Inventada do Teste, 0',
    },
    regiao: { cidade: 'Cidade Fictícia', uf: 'SP', coords: null },
    ambientes: [
      {
        id: 'amb1',
        nome: 'Cômodo Secreto',
        medidas: { tipo: 'comodo', comprimentoM: 4, larguraM: 3, peDireitoM: 2.5 },
        vaos: [{ id: 'v1', larguraM: 1, alturaM: 2.1, quantidade: 1 }],
      },
      { id: 'amb2', nome: 'Muro', medidas: { tipo: 'area', areaM2: 10 }, vaos: [] },
    ],
  };
}

const vazia: Sugestao = { servicos: [], embalagens: [], funcoes: [], extras: [], avisos: [] };

const loja = (i: number, nome: string | null): Loja => ({
  id: `node/${i}`,
  nome,
  categoria: 'tinta',
  distanciaM: i,
  site: null,
  telefone: '0000-0000',
  endereco: 'Endereço fictício',
  osmUrl: `https://osm.example/node/${i}`,
});

const digitado: Preco = { centavos: 999, origem: { tipo: 'digitado', data: HOJE } };
const deLoja: Preco = {
  centavos: 888,
  origem: { tipo: 'loja', nome: 'Loja Fictícia', url: null, data: HOJE },
};

const embalagem = (insumoId: string, tamanho: number, precoReais: number | null) => ({
  insumoId,
  tamanho,
  precoReais,
  loja: 'Loja Fictícia',
  fonteUrl: 'https://loja-ficticia.example/lata',
});

const comServico = () => adicionarServico(orcamento(), SERVICO, 'amb1', 'paredes');

describe('MODELOS', () => {
  it('traz o padrão primeiro', () => {
    expect(MODELOS.anthropic).toEqual(['claude-sonnet-5-6', 'claude-opus-5-6']);
    expect(MODELOS.openai).toEqual(['gpt-6.2-sol', 'gpt-6-luna']);
  });
});

describe('montarPedido', () => {
  it('não leva dados do cliente nem nomes de ambientes', () => {
    const pedido = montarPedido(
      comServico(),
      [],
      'Casa de fulano fictício na Rua Inventada do Teste, 0 (contato-ficticio@exemplo.invalid)',
    );
    const enviado = JSON.stringify(pedido).toLowerCase();
    for (const proibido of ['fulano', 'contato-ficticio', 'rua inventada', 'cômodo secreto']) {
      expect(enviado).not.toContain(proibido);
    }
    expect(pedido.descricaoServico).toBe('Casa de [removido] na [removido] ([removido])');
  });

  it('manda áreas, serviços atuais e os itens do catálogo mesmo sem serviços', () => {
    const pedido = montarPedido(orcamento(), [], 'pintar o quarto');
    expect(pedido.cidade).toBe('Cidade Fictícia');
    expect(pedido.uf).toBe('SP');
    expect(pedido.ambientes).toEqual([
      { id: 'amb1', tipo: 'comodo', areasM2: { paredes: 32.9, teto: 12 } },
      { id: 'amb2', tipo: 'area', areasM2: { area: 10 } },
    ]);
    expect(pedido.servicosAtuais).toEqual([]);
    expect(pedido.insumos.map((i) => i.id)).toContain('sinapi:7356');
    expect(new Set(pedido.insumos.map((i) => i.id)).size).toBe(pedido.insumos.length);
    expect(pedido.funcoes.length).toBeGreaterThan(0);
  });

  it('manda no máximo 15 lojas com nome, só com nome e site', () => {
    const lojas = [loja(0, null), ...Array.from({ length: 20 }, (_, i) => loja(i + 1, `L${i}`))];
    const pedido = montarPedido(orcamento(), lojas, '');
    expect(pedido.lojas).toHaveLength(15);
    expect(pedido.lojas[0]).toEqual({ nome: 'L0', site: null });
  });
});

describe('aplicarSugestao', () => {
  const servico = {
    catalogoId: SERVICO,
    ambienteId: 'amb1',
    superficie: 'paredes' as const,
    demaos: 3,
  };

  it('acrescenta o serviço com as demãos sugeridas, sem duplicar e sem mudar a entrada', () => {
    const original = orcamento();
    const novo = aplicarSugestao(
      original,
      { ...vazia, servicos: [servico, servico] },
      'openai',
      HOJE,
    );
    expect(novo.servicos).toHaveLength(1);
    expect(novo.servicos[0]?.demaos).toBe(3);
    expect(novo.percentuais).toEqual(original.percentuais);
    expect(original.servicos).toHaveLength(0);

    const base = comServico();
    const igual = aplicarSugestao(base, { ...vazia, servicos: [servico] }, 'openai', HOJE);
    expect(igual.servicos).toEqual(base.servicos);
  });

  it('ignora ids desconhecidos e superfície incompatível', () => {
    const base = comServico();
    const novo = aplicarSugestao(
      base,
      {
        ...vazia,
        servicos: [
          { ...servico, catalogoId: 'nao-existe' },
          { ...servico, ambienteId: 'nao-existe' },
          { ...servico, superficie: 'area' },
          { ...servico, ambienteId: 'amb2' },
        ],
        embalagens: [embalagem('nao-existe', 18, 10)],
        funcoes: [{ funcaoId: 'nao-existe', precoHoraReais: 10, fonteUrl: null }],
      },
      'anthropic',
      HOJE,
    );
    expect(novo).toEqual(base);
  });

  it('troca preço de referência ou nulo e acrescenta embalagem nova', () => {
    const base = comServico();
    const insumoId = base.insumos[0]!.id;
    const funcaoId = base.funcoes[0]!.id;
    const novo = aplicarSugestao(
      base,
      {
        ...vazia,
        embalagens: [embalagem(insumoId, 1, 12.34), embalagem(insumoId, 18, 111.11)],
        funcoes: [{ funcaoId, precoHoraReais: 22.22, fonteUrl: null }],
      },
      'anthropic',
      HOJE,
    );
    const origem = {
      tipo: 'ia',
      provedor: 'anthropic',
      url: 'https://loja-ficticia.example/lata',
      data: HOJE,
    };
    expect(novo.insumos[0]?.embalagens.map((e) => [e.tamanho, e.preco])).toEqual([
      [1, { centavos: 1234, origem }],
      [18, { centavos: 11111, origem }],
    ]);
    expect(novo.funcoes[0]?.precoHora).toEqual({
      centavos: 2222,
      origem: { tipo: 'ia', provedor: 'anthropic', url: null, data: HOJE },
    });
  });

  it('preserva preço digitado e de loja', () => {
    const base = comServico();
    const insumoId = base.insumos[0]!.id;
    const funcaoId = base.funcoes[0]!.id;
    const editado: Orcamento = {
      ...base,
      insumos: base.insumos.map((i) => ({
        ...i,
        embalagens: [{ id: 'e1', tamanho: 18, preco: deLoja }],
      })),
      funcoes: base.funcoes.map((f) => ({ ...f, precoHora: digitado })),
    };
    const novo = aplicarSugestao(
      editado,
      {
        ...vazia,
        embalagens: [embalagem(insumoId, 18, 1)],
        funcoes: [{ funcaoId, precoHoraReais: 1, fonteUrl: null }],
      },
      'openai',
      HOJE,
    );
    expect(novo.insumos).toEqual(editado.insumos);
    expect(novo.funcoes).toEqual(editado.funcoes);
  });

  it.each([
    ['digitado', digitado],
    ['de loja', deLoja],
  ])('com preço %s, não acrescenta embalagem e o material não muda', (_nome, doUsuario) => {
    const base = comServico();
    const insumoId = base.insumos[0]!.id;
    // Embalagem do usuário ao lado da de referência, que o cálculo ignora.
    const editado: Orcamento = {
      ...base,
      insumos: base.insumos.map((i) => ({
        ...i,
        embalagens: [...i.embalagens, { id: 'e1', tamanho: 18, preco: doUsuario }],
      })),
    };
    const sugestao = {
      ...vazia,
      embalagens: [embalagem(insumoId, 1, 0.01), embalagem(insumoId, 3.6, 0.02)],
    };
    const material = (o: Orcamento) =>
      calcular(o).materiais.find((m) => m.insumoId === insumoId);

    const novo = aplicarSugestao(editado, sugestao, 'openai', HOJE);
    expect(novo.insumos).toEqual(editado.insumos);
    expect(material(novo)?.subtotal).toBeGreaterThan(0);
    expect(material(novo)).toEqual(material(editado));

    // Controle: sem preço do usuário, a mesma sugestão muda o material.
    const semUsuario = aplicarSugestao(base, sugestao, 'openai', HOJE);
    expect(material(semUsuario)?.subtotal).not.toBe(material(base)?.subtotal);
  });

  it('preço não achado não altera nada', () => {
    const base = comServico();
    const novo = aplicarSugestao(
      base,
      {
        ...vazia,
        embalagens: [embalagem(base.insumos[0]!.id, 18, null)],
        funcoes: [{ funcaoId: base.funcoes[0]!.id, precoHoraReais: null, fonteUrl: null }],
      },
      'openai',
      HOJE,
    );
    expect(novo).toEqual(base);
  });

  it('extra sem preço fica pendente; extra digitado com o mesmo nome não é duplicado', () => {
    const base: Orcamento = {
      ...orcamento(),
      extras: [{ id: 'x1', descricao: 'Andaime', quantidade: 2, preco: digitado }],
    };
    const novo = aplicarSugestao(
      base,
      {
        ...vazia,
        extras: [
          { descricao: ' andaime ', quantidade: 9, precoReais: 1, fonteUrl: null },
          { descricao: 'Deslocamento', quantidade: 1, precoReais: null, fonteUrl: null },
        ],
      },
      'openai',
      HOJE,
    );
    expect(novo.extras).toHaveLength(2);
    expect(novo.extras[0]).toEqual(base.extras[0]);
    expect(novo.extras[1]).toMatchObject({
      descricao: 'Deslocamento',
      preco: { centavos: null, origem: null },
    });
  });
});
