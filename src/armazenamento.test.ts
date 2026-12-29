import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apagarChave,
  apagarRascunho,
  apagarRascunhosIlegiveis,
  chaveLembrada,
  ErroArmazenamento,
  excluir,
  exportarDados,
  gravarRascunho,
  guardarChave,
  guardarMenuRecolhido,
  guardarTextoDaConversa,
  importarDados,
  itensIgnorados,
  lerChave,
  lerConfig,
  lerMenuRecolhido,
  lerRascunho,
  lerTextoDaConversa,
  listar,
  listarRascunhos,
  obter,
  rascunhosIlegiveis,
  salvar,
  salvarConfig,
} from './armazenamento';
import { calcular } from './calculo';
import { montar } from './guia/montar';
import { novasRespostas, proxima, responder } from './guia/perguntas';
import type { Diagnostico, RespostasGuia } from './guia/tipos';
import { novoOrcamento } from './padroes';
import { PERFIL_INICIAL } from './telas/perfil';
import type { MensagemConversa, Orcamento } from './tipos';

class ArmazenamentoFalso {
  itens = new Map<string, string>();
  cheio = false;
  get length() {
    return this.itens.size;
  }
  key(i: number) {
    return [...this.itens.keys()][i] ?? null;
  }
  getItem(chave: string) {
    return this.itens.get(chave) ?? null;
  }
  setItem(chave: string, valor: string) {
    if (this.cheio) throw new Error('QuotaExceededError');
    this.itens.set(chave, valor);
  }
  removeItem(chave: string) {
    this.itens.delete(chave);
  }
}

let local: ArmazenamentoFalso;
let sessao: ArmazenamentoFalso;

beforeEach(() => {
  local = new ArmazenamentoFalso();
  sessao = new ArmazenamentoFalso();
  vi.stubGlobal('localStorage', local);
  vi.stubGlobal('sessionStorage', sessao);
});

afterEach(() => vi.unstubAllGlobals());

const CHAVE_FALSA = 'chave-ficticia-de-teste';

/** Dados claramente fictícios, cobrindo cada variante dos tipos. */
function exemplo(id = 'teste-1', atualizadoEm = '2027-01-01'): Orcamento {
  return {
    versao: 1,
    id,
    criadoEm: '2027-01-01',
    atualizadoEm,
    prestador: { nome: 'Pintor Fictício', documento: '000', contato: 'sem contato' },
    cliente: { nome: 'Cliente Fictício', contato: '', enderecoObra: 'Rua Inventada, 0' },
    regiao: { cidade: 'Cidade Fictícia', uf: 'SP', coords: { lat: 1.5, lon: -2.5 } },
    ambientes: [
      {
        id: 'a1',
        nome: 'Sala de teste',
        medidas: { tipo: 'comodo', comprimentoM: 4, larguraM: 3, peDireitoM: 2.5 },
        vaos: [{ id: 'v1', larguraM: 1, alturaM: 2, quantidade: 1 }],
      },
      { id: 'a2', nome: 'Muro de teste', medidas: { tipo: 'area', areaM2: 10 }, vaos: [] },
    ],
    servicos: [
      {
        id: 's1',
        catalogoId: 'catalogo-ficticio',
        nome: 'Serviço fictício',
        ambienteId: 'a1',
        superficie: 'paredes',
        demaos: 2,
        demaosPadrao: 2,
        consumos: [{ insumoId: 'i1', porDemaoM2: 0.1 }],
        horas: [{ funcaoId: 'f1', horasPorM2: 0.2 }],
        maoDeObra: { modo: 'hora' },
      },
      {
        id: 's2',
        catalogoId: null,
        nome: 'Outro fictício',
        ambienteId: 'a2',
        superficie: 'area',
        demaos: 1,
        demaosPadrao: 1,
        consumos: [],
        horas: [],
        maoDeObra: {
          modo: 'm2',
          preco: { centavos: 100, origem: { tipo: 'digitado', data: '2027-01-01' } },
        },
      },
    ],
    insumos: [
      {
        id: 'i1',
        nome: 'Tinta fictícia',
        unidade: 'L',
        perdaPct: 10,
        embalagens: [
          {
            id: 'e1',
            tamanho: 18,
            preco: {
              centavos: 12345,
              origem: {
                tipo: 'loja',
                nome: 'Loja Exemplo Fictícia',
                url: 'https://loja.example/tinta',
                data: '2027-01-01',
              },
            },
          },
          { id: 'e2', tamanho: 3.6, preco: { centavos: null, origem: null } },
        ],
      },
    ],
    funcoes: [
      {
        id: 'f1',
        nome: 'Função fictícia',
        precoHora: {
          centavos: 1,
          origem: { tipo: 'referencia', fonte: 'Fonte fictícia', url: null, data: '2027-01-01' },
        },
      },
    ],
    extras: [
      {
        id: 'x1',
        descricao: 'Extra fictício',
        quantidade: 1,
        preco: {
          centavos: 500,
          origem: { tipo: 'ia', provedor: 'openai', url: null, data: '2027-01-01' },
        },
      },
    ],
    percentuais: { despesasPct: 1, impostoPct: 2, lucroPct: 3 },
    validadeDias: 10,
    condicoesPagamento: '',
    inicioPrevisto: '',
    terminoPrevisto: '',
    observacoes: 'Acentuação: ção, é, ã',
  };
}

describe('orçamentos', () => {
  it('salva, lista do mais recente para o mais antigo, reabre e exclui', () => {
    salvar(exemplo('antigo', '2027-01-01'));
    salvar(exemplo('novo', '2027-02-01'));

    expect(listar().map((o) => o.id)).toEqual(['novo', 'antigo']);
    expect(obter('antigo')).toEqual(exemplo('antigo', '2027-01-01'));

    excluir('antigo');
    expect(obter('antigo')).toBeNull();
    expect(listar()).toHaveLength(1);
  });

  it('ignora item corrompido sem apagar e informa quantos', () => {
    salvar(exemplo());
    local.setItem('orc:v1:orcamento:quebrado', '{"versao":1');
    local.setItem('orc:v1:orcamento:outro-formato', '{"versao":2}');

    expect(listar()).toHaveLength(1);
    expect(itensIgnorados()).toBe(2);
    expect(local.getItem('orc:v1:orcamento:quebrado')).toBe('{"versao":1');
  });

  it('não perde orçamento com número em branco e mantém preço pendente como null', () => {
    const o = exemplo();
    o.percentuais.lucroPct = Number.NaN;
    salvar(o);

    const lido = obter(o.id);
    expect(lido?.percentuais.lucroPct).toBeNaN();
    expect(lido?.insumos[0]?.embalagens[1]?.preco.centavos).toBeNull();
  });

  it('preserva catalogoId e unidade do extra ao salvar, reabrir, exportar e importar', () => {
    const o = exemplo();
    o.extras = [{ ...o.extras[0]!, catalogoId: 'andaime-fachada-aluguel', unidade: 'm² x mês' }];
    salvar(o);
    expect(obter(o.id)?.extras).toEqual(o.extras);

    gravarRascunho(o);
    expect(lerRascunho(o.id)?.extras).toEqual(o.extras);

    const copia = exportarDados();
    excluir(o.id);
    expect(importarDados(copia)).toEqual({ importados: 1, ignorados: 0 });
    expect(obter(o.id)?.extras).toEqual(o.extras);
  });

  it('avisa quando não há espaço', () => {
    local.cheio = true;
    expect(() => salvar(exemplo())).toThrow(ErroArmazenamento);
  });

  it('recusa salvar o que não poderia ser reaberto', () => {
    const o = exemplo();
    o.funcoes[0]!.precoHora.centavos = 1.5;
    expect(() => salvar(o)).toThrow(ErroArmazenamento);
    expect(local.length).toBe(0);
  });

  it('descarta endereço que não seja http(s)', () => {
    const o = exemplo();
    o.insumos[0]!.embalagens[0]!.preco.origem = {
      tipo: 'loja',
      nome: 'Loja Fictícia',
      url: 'javascript:alert(1)',
      data: '2027-01-01',
    };
    salvar(o);
    expect(obter(o.id)?.insumos[0]?.embalagens[0]?.preco.origem).toMatchObject({ url: null });
  });
});

describe('texto não enviado', () => {
  it('guarda um texto por ID só na aba e remove o registro ao esvaziar', () => {
    guardarTextoDaConversa('a', ' Primeira linha\nSegunda linha ');
    guardarTextoDaConversa('b', 'Outra conversa');

    expect(lerTextoDaConversa('a')).toBe(' Primeira linha\nSegunda linha ');
    expect(lerTextoDaConversa('b')).toBe('Outra conversa');
    expect(lerTextoDaConversa('nova')).toBe('');
    expect(local.length).toBe(0);

    vi.stubGlobal('sessionStorage', new ArmazenamentoFalso());
    expect(lerTextoDaConversa('a')).toBe('');
    vi.stubGlobal('sessionStorage', sessao);

    guardarTextoDaConversa('a', '');
    expect(sessao.length).toBe(1);
    expect(lerTextoDaConversa('a')).toBe('');
    expect(lerTextoDaConversa('b')).toBe('Outra conversa');
  });

  it('fica fora do orçamento e da exportação e some ao excluir', () => {
    salvar(exemplo('a'));
    guardarTextoDaConversa('a', 'Texto privado');
    guardarTextoDaConversa('b', 'Outro texto');

    expect(obter('a')).toEqual(exemplo('a'));
    expect(exportarDados()).not.toContain('Texto privado');

    excluir('a');
    expect(lerTextoDaConversa('a')).toBe('');
    expect(lerTextoDaConversa('b')).toBe('Outro texto');
  });

  it('só apaga com o rascunho se não houver um orçamento salvo', () => {
    salvar(exemplo('a'));
    for (const id of ['a', 'b']) {
      gravarRascunho(exemplo(id));
      guardarTextoDaConversa(id, 'Em edição');
      apagarRascunho(id);
    }
    expect(lerTextoDaConversa('a')).toBe('Em edição');
    expect(lerTextoDaConversa('b')).toBe('');
  });

  it('tolera falta de espaço e indisponibilidade da sessão', () => {
    sessao.cheio = true;
    expect(() => guardarTextoDaConversa('a', 'Em edição')).not.toThrow();
    expect(lerTextoDaConversa('a')).toBe('');

    vi.stubGlobal('sessionStorage', undefined);
    expect(lerTextoDaConversa('a')).toBe('');
    expect(() => guardarTextoDaConversa('a', '')).not.toThrow();
  });
});

describe('rascunhos', () => {
  it('guarda um rascunho por orçamento, no aparelho, do mais recente para o mais antigo', () => {
    gravarRascunho(exemplo('a', '2027-01-01'));
    gravarRascunho(exemplo('b', '2027-02-01'));

    expect(lerRascunho('a')).toEqual(exemplo('a', '2027-01-01'));
    expect(lerRascunho('b')).toEqual(exemplo('b', '2027-02-01'));
    expect(listarRascunhos().map((o) => o.id)).toEqual(['b', 'a']);
    expect(local.length).toBe(2);
    expect(sessao.length).toBe(0);
  });

  it('gravar de novo substitui só o do mesmo id', () => {
    gravarRascunho(exemplo('a'));
    gravarRascunho(exemplo('b'));
    gravarRascunho({ ...exemplo('a'), observacoes: 'alterado' });

    expect(lerRascunho('a')?.observacoes).toBe('alterado');
    expect(lerRascunho('b')).toEqual(exemplo('b'));
  });

  it('apagar um não toca no outro nem nos salvos', () => {
    salvar(exemplo('a'));
    gravarRascunho({ ...exemplo('a'), observacoes: 'em edição' });
    gravarRascunho(exemplo('b'));

    apagarRascunho('a');

    expect(lerRascunho('a')).toBeNull();
    expect(lerRascunho('b')).toEqual(exemplo('b'));
    expect(obter('a')).toEqual(exemplo('a'));
  });

  it('rascunho não entra nos salvos nem na cópia de segurança', () => {
    gravarRascunho(exemplo('so-rascunho'));

    expect(listar()).toEqual([]);
    expect(obter('so-rascunho')).toBeNull();
    expect(exportarDados()).not.toContain('so-rascunho');
  });

  it('rascunho corrompido é ignorado, não apagado', () => {
    gravarRascunho(exemplo('a'));
    local.setItem('orc:v1:rascunho:quebrado', '{');

    expect(listarRascunhos().map((o) => o.id)).toEqual(['a']);
    expect(lerRascunho('quebrado')).toBeNull();
    expect(local.getItem('orc:v1:rascunho:quebrado')).toBe('{');
    expect(itensIgnorados()).toBe(0);
  });

  it('conta e apaga só os rascunhos ilegíveis', () => {
    gravarRascunho(exemplo('a'));
    local.setItem('orc:v1:rascunho:quebrado', '{');
    local.setItem('orc:v1:rascunho:incompleto', '{"id":"incompleto"}');
    local.setItem('orc:v1:orcamento:ruim', '{');
    expect(rascunhosIlegiveis()).toBe(2);

    apagarRascunhosIlegiveis();

    expect(rascunhosIlegiveis()).toBe(0);
    expect(local.getItem('orc:v1:rascunho:quebrado')).toBeNull();
    expect(local.getItem('orc:v1:rascunho:incompleto')).toBeNull();
    expect(lerRascunho('a')).toEqual(exemplo('a'));
    expect(local.getItem('orc:v1:orcamento:ruim')).toBe('{');
  });

  it('não sobrescreve o rascunho com o que não poderia ser lido de volta', () => {
    gravarRascunho(exemplo('a'));
    const o = exemplo('a');
    o.funcoes[0]!.precoHora.centavos = Number.MAX_SAFE_INTEGER + 1;

    expect(gravarRascunho(o)).toBe(false);
    expect(lerRascunho('a')).toEqual(exemplo('a'));
  });

  it('devolve false, sem lançar erro, quando não consegue gravar o rascunho', () => {
    expect(gravarRascunho(exemplo())).toBe(true);
    local.cheio = true;
    expect(gravarRascunho(exemplo())).toBe(false);
  });
});

describe('configuração', () => {
  it('tem padrão e grava alterações', () => {
    const config = lerConfig();
    expect(config.provedor).toBeNull();

    config.provedor = 'openai';
    config.prestador.nome = 'Pintor Fictício';
    salvarConfig(config);
    expect(lerConfig()).toEqual(config);
  });

  it('configuração com outros modelos abre com tudo preservado e grava os ids fixos', () => {
    const resto = {
      provedor: 'openai',
      prestador: { nome: 'Pintor Fictício', documento: 'doc fictício', contato: 'contato fictício' },
      base: { cidade: 'Base Fictícia', uf: 'SP', coords: { lat: 1.5, lon: -2.5 } },
      veiculo: { consumoKmPorL: 13, precoLitro: 689, outrosPorDia: 0 },
      perfil: {
        diaria: 20000,
        rendaMensal: null,
        diasMes: 20,
        transporteDia: 1000,
        alimentacaoDia: 2000,
        ajudantes: 1,
        diariaAjudante: 15000,
        jornadaH: 8,
        despesasMes: { ferramentas: 0, equipamentos: 0, outras: 0 },
        reservaPct: 10,
        lucroPct: 7.4,
        impostoPct: 0,
        rendimentoExtraPct: 80,
      },
      avisoIaVisto: true,
    };
    const antigos = { anthropic: 'claude-opus-5-6', openai: 'gpt-6.3-astra' };
    local.setItem('orc:v1:config', JSON.stringify({ ...resto, modelos: antigos }));

    expect(lerConfig()).toEqual(resto);
    salvarConfig(lerConfig());
    expect(JSON.parse(local.getItem('orc:v1:config') ?? '')).toEqual({
      ...resto,
      modelos: { anthropic: 'claude-sonnet-5-6', openai: 'gpt-6.2-sol' },
    });
  });

  it('configuração gravada antes de base e veículo continua válida', () => {
    local.setItem(
      'orc:v1:config',
      JSON.stringify({
        provedor: 'openai',
        modelos: { anthropic: 'modelo-a', openai: 'modelo-b' },
        prestador: { nome: 'Pintor Fictício', documento: '', contato: '' },
      }),
    );
    const config = lerConfig();
    expect(config.prestador.nome).toBe('Pintor Fictício');
    expect(config.base).toBeNull();
    expect(config.veiculo).toBeNull();
  });

  it('guarda a base e o veículo', () => {
    const config = lerConfig();
    expect(config.base).toBeNull();
    expect(config.veiculo).toBeNull();

    config.base = { cidade: 'Base Fictícia', uf: 'SP', coords: { lat: 1.5, lon: -2.5 } };
    config.veiculo = { consumoKmPorL: 13, precoLitro: 689, outrosPorDia: 0 };
    salvarConfig(config);
    expect(lerConfig()).toEqual(config);
  });

  it('local de saída guarda o aviso de posição pelo centro, e o antigo segue sem ele', () => {
    const base = { cidade: 'Base Fictícia', uf: 'SP', coords: { lat: 1.5, lon: -2.5 } };
    salvarConfig({ ...lerConfig(), base });
    expect(lerConfig().base).toEqual(base);
    salvarConfig({ ...lerConfig(), base: { ...base, centroDaCidade: true } });
    expect(lerConfig().base?.centroDaCidade).toBe(true);
  });

  it('orçamento guarda o aviso de posição pelo centro', () => {
    const o = exemplo();
    const regiao = { cidade: 'Cidade Fictícia', uf: 'SP', coords: null, centroDaCidade: true };
    salvar({ ...o, regiao });
    expect(obter(o.id)?.regiao?.centroDaCidade).toBe(true);
    salvar(o);
    expect(obter(o.id)?.regiao).not.toHaveProperty('centroDaCidade');
  });

  it('não grava campo estranho à configuração', () => {
    salvarConfig({ ...lerConfig(), chave: CHAVE_FALSA } as ReturnType<typeof lerConfig>);
    expect(local.getItem('orc:v1:config')).not.toContain(CHAVE_FALSA);
  });
});

describe('chave de API', () => {
  it('dura só a sessão por padrão', () => {
    guardarChave('anthropic', ` ${CHAVE_FALSA} `, false);
    expect(lerChave('anthropic')).toBe(CHAVE_FALSA);
    expect(chaveLembrada('anthropic')).toBe(false);
    expect(local.length).toBe(0);
    expect(lerChave('openai')).toBeNull();
  });

  it('só fica no aparelho quando pedido, e apagar remove dos dois lugares', () => {
    guardarChave('openai', CHAVE_FALSA, true);
    expect(chaveLembrada('openai')).toBe(true);
    expect(sessao.length).toBe(0);

    guardarChave('openai', CHAVE_FALSA, false);
    expect(chaveLembrada('openai')).toBe(false);

    local.setItem('orc:v1:chave:openai', CHAVE_FALSA);
    apagarChave('openai');
    expect(lerChave('openai')).toBeNull();
    expect(local.length + sessao.length).toBe(0);
  });
});

describe('cópia de segurança', () => {
  it('exporta sem chaves nem configuração e importa em outro aparelho', () => {
    guardarChave('anthropic', CHAVE_FALSA, true);
    salvar({ ...exemplo(), chave: CHAVE_FALSA } as Orcamento);
    const copia = exportarDados();
    expect(copia).not.toContain(CHAVE_FALSA);

    local.itens.clear();
    expect(importarDados(copia)).toEqual({ importados: 1, ignorados: 0 });
    expect(obter('teste-1')).toEqual(exemplo());
  });

  it('deixa de fora a base, o veículo e os km, mas mantém a linha do deslocamento', () => {
    salvarConfig({
      ...lerConfig(),
      base: { cidade: 'Base Fictícia', uf: 'SP', coords: null },
      veiculo: { consumoKmPorL: 13, precoLitro: 689, outrosPorDia: 0 },
    });
    const linha = {
      id: 'd',
      catalogoId: 'deslocamento',
      descricao: 'Deslocamento',
      unidade: 'dia',
      quantidade: 3,
      preco: { centavos: 1961, origem: { tipo: 'digitado', data: '2027-01-01' } as const },
    };
    const deslocamento = {
      kmIdaVolta: 37,
      kmEstimado: true,
      consumoKmPorL: 13,
      precoLitro: 689,
      outrosPorDia: 0,
    };
    const o = { ...exemplo(), extras: [{ ...linha, deslocamento }] };
    salvar(o);
    expect(obter(o.id)?.extras).toEqual(o.extras); // no aparelho, fica para recalcular

    const copia = exportarDados();
    for (const campo of ['Base Fictícia', 'kmIdaVolta', 'consumoKmPorL', 'precoLitro']) {
      expect(copia).not.toContain(campo);
    }
    local.itens.clear();
    importarDados(copia);
    expect(obter(o.id)?.extras).toEqual([linha]);
  });

  it('não sobrescreve o que existe e ignora itens inválidos', () => {
    salvar(exemplo());
    const alterado = { ...exemplo(), observacoes: 'vindo do arquivo' };
    const copia = JSON.stringify({
      formato: 'orcamentos-de-pintura',
      versao: 1,
      orcamentos: [alterado, { id: 'incompleto' }, exemplo('teste-2')],
    });

    expect(importarDados(copia)).toEqual({ importados: 1, ignorados: 2 });
    expect(obter('teste-1')?.observacoes).toBe(exemplo().observacoes);
  });

  it('recusa arquivo que não é uma cópia do aplicativo', () => {
    expect(() => importarDados('isto não é json')).toThrow(ErroArmazenamento);
    expect(() => importarDados('{"orcamentos":[]}')).toThrow(ErroArmazenamento);
    expect(local.length).toBe(0);
  });
});

// --- orçamento guiado -------------------------------------------------------

/** Todos os campos novos preenchidos, com valores fictícios. */
function guiado(): Orcamento {
  const base = exemplo('guiado');
  const diagnostico: Diagnostico = {
    condicoes: [
      { condicao: 'mofo', parte: 'pontos' },
      { condicao: 'descascando', parte: 25 },
    ],
    brilho: true,
    liso: false,
    cor: 'escura-clara',
    corNova: 'Branco',
  };
  const vaos = { quantidade: 1, larguraM: 0.8, alturaM: 2.1 };
  const [a1, a2] = base.ambientes;
  const [s1, s2] = base.servicos;
  return {
    ...base,
    versao: 2,
    ambientes: [
      { ...a1!, incerteza: { paredesPct: 15, tetoPct: 20 } },
      a2!,
      {
        id: 'a3',
        nome: 'Direto de teste',
        medidas: { tipo: 'direto', paredesM2: 30, tetoM2: null },
        vaos: [],
      },
    ],
    servicos: [
      { ...s1!, parteArea: 0.25, fatorHoras: 1.3, motivo: 'Motivo fictício', guia: 'a1:massa' },
      s2!,
      { ...s1!, id: 's3', superficie: 'piso' },
    ],
    insumos: base.insumos.map((i) => ({ ...i, fornecedor: 'jatem' })),
    extras: base.extras.map((x) => ({ ...x, porVisita: true, guia: 'andaime' })),
    percentuais: { ...base.percentuais, reservaPct: 10 },
    horasFixas: [
      {
        id: 'h1',
        descricao: 'Móveis',
        horasPintor: 2,
        horasAjudante: 1,
        motivo: 'Motivo fictício',
        guia: 'moveis',
      },
    ],
    equipe: {
      voce: null,
      outros: [{ id: 'p1', funcao: 'ajudante', quantidade: 2, diaria: 9000 }],
      transporteDia: 1000,
      alimentacaoDia: 1500,
      despesasDia: 500,
      jornadaH: 8,
      rendimentoExtraPct: 80,
      diasInformados: 3.5,
    },
    valorFinal: 0,
    materiaisPor: 'cliente',
    guia: {
      teto: 'mofo',
      tetoParte: 25,
      imovel: 'casa',
      elementos: ['paredes-internas', 'tetos', 'portas'],
      jeitoDeMedir: 'olho',
      comodos: [
        {
          id: 'c1',
          tipo: 'quarto',
          nome: 'Quarto',
          tamanho: {
            modo: 'olho',
            referencia: 'quarto-m',
            ajuste: { comprimentoM: 3, larguraM: 3, alturaM: 2.6 },
          },
          portas: vaos,
          janelas: vaos,
          azulejoAteM: 1.5,
          diagnostico,
          teto: 'descascando',
          tetoParte: 'pontos',
          corNova: 'Areia',
        },
        {
          id: 'c2',
          tipo: 'sala',
          nome: 'Sala',
          tamanho: { modo: 'medidas', comprimentoM: 4, larguraM: null, alturaM: 2.6 },
          portas: vaos,
          janelas: vaos,
          azulejoAteM: null,
        },
        {
          id: 'c3',
          tipo: 'outro',
          nome: 'Depósito',
          tamanho: { modo: 'direto', paredesM2: 20, tetoM2: null },
          portas: vaos,
          janelas: vaos,
          azulejoAteM: null,
        },
      ],
      paredes: diagnostico,
      externas: [
        {
          id: 'e1',
          elemento: 'muro',
          nome: 'Muro',
          larguraM: 10,
          alturaM: 2,
          areaM2: null,
          diagnostico,
        },
      ],
      pecas: [
        {
          id: 'pe1',
          elemento: 'portas',
          quantidade: 2,
          larguraM: 0.8,
          alturaM: 2.1,
          material: 'madeira',
          forma: 'com-batente',
          estado: 'boa',
          acabamento: 'verniz',
        },
      ],
      pisoM2: 20,
      moveis: 'muitos',
      horasMoveis: 2,
      consertoAntes: true,
      horasBuracos: 1,
      protegerPiso: true,
      execucao: 'dificil',
      andaime: { alturaM: 4, meses: 1 },
      materiais: 'cliente',
      respondidas: ['imovel'],
      descartados: ['a1:limpeza'],
    },
  };
}

describe('orçamento guiado', () => {
  it('ida e volta de todos os campos novos: salvo, rascunho e cópia', () => {
    salvar(guiado());
    expect(obter('guiado')).toEqual(guiado());
    expect(gravarRascunho(guiado())).toBe(true);
    expect(lerRascunho('guiado')).toEqual(guiado());

    const copia = exportarDados();
    local.itens.clear();
    expect(importarDados(copia)).toEqual({ importados: 1, ignorados: 0 });
    expect(obter('guiado')).toEqual(guiado());
  });

  it('guia gravado sem a parte do teto continua abrindo', () => {
    const o = guiado();
    o.guia = { ...o.guia!, teto: 'bom' };
    delete o.guia.tetoParte;
    salvar(o);
    expect(obter('guiado')).toEqual(o);
  });

  it('andaime dispensado e sem andaime também voltam', () => {
    for (const andaime of ['nao', null] as const) {
      const o = guiado();
      o.guia = { ...o.guia!, andaime };
      salvar(o);
      expect(obter('guiado')?.guia?.andaime).toBe(andaime);
    }
  });

  it.each<[string, Partial<Orcamento>]>([
    ['equipe', { equipe: guiado().equipe }],
    ['valor final zero', { valorFinal: 0 }],
    ['horas fixas', { horasFixas: guiado().horasFixas }],
    ['reserva', { percentuais: { despesasPct: 1, impostoPct: 2, lucroPct: 3, reservaPct: 0 } }],
    ['quem compra', { materiaisPor: 'cliente' }],
  ])('com %s é gravado como versão 2', (_, campo) => {
    salvar({ ...exemplo(), ...campo });
    expect(obter('teste-1')?.versao).toBe(2);
    gravarRascunho({ ...exemplo(), ...campo });
    expect(lerRascunho('teste-1')?.versao).toBe(2);
  });

  it('sem campo novo continua na versão 1', () => {
    salvar({ ...exemplo(), valorFinal: null, horasFixas: [] });
    expect(obter('teste-1')?.versao).toBe(1);
  });

  it('orçamento gravado antes abre com o mesmo total', () => {
    // Cômodo 4 × 3 × 2,5, porta e janela, paredes e teto: o total de sempre é R$ 775,36.
    const antigo =
      '{"versao":1,"id":"antigo","criadoEm":"2027-01-01","atualizadoEm":"2027-01-01",' +
      '"prestador":{"nome":"","documento":"","contato":""},' +
      '"cliente":{"nome":"","contato":"","enderecoObra":""},"regiao":null,' +
      '"ambientes":[{"id":"sala","nome":"Sala","medidas":{"tipo":"comodo","comprimentoM":4,' +
      '"larguraM":3,"peDireitoM":2.5},"vaos":[' +
      '{"id":"p","larguraM":0.8,"alturaM":2.1,"quantidade":1},' +
      '{"id":"j","larguraM":1.5,"alturaM":1,"quantidade":1}]}],' +
      '"servicos":[' +
      '{"id":"s1","catalogoId":null,"nome":"Pintura","ambienteId":"sala","superficie":"paredes",' +
      '"demaos":2,"demaosPadrao":2,"consumos":[{"insumoId":"tinta","porDemaoM2":0.1}],' +
      '"horas":[{"funcaoId":"pintor","horasPorM2":0.18},{"funcaoId":"servente","horasPorM2":0.05}],' +
      '"maoDeObra":{"modo":"hora"}},' +
      '{"id":"s2","catalogoId":null,"nome":"Pintura","ambienteId":"sala","superficie":"teto",' +
      '"demaos":2,"demaosPadrao":2,"consumos":[{"insumoId":"tinta","porDemaoM2":0.1}],' +
      '"horas":[{"funcaoId":"pintor","horasPorM2":0.18},{"funcaoId":"servente","horasPorM2":0.05}],' +
      '"maoDeObra":{"modo":"hora"}}],' +
      '"insumos":[{"id":"tinta","nome":"Tinta","unidade":"L","perdaPct":10,"embalagens":[' +
      '{"id":"a","tamanho":18,"preco":{"centavos":30000,"origem":{"tipo":"digitado","data":"2027-01-01"}}},' +
      '{"id":"b","tamanho":3.6,"preco":{"centavos":8000,"origem":{"tipo":"digitado","data":"2027-01-01"}}},' +
      '{"id":"c","tamanho":0.9,"preco":{"centavos":3000,"origem":{"tipo":"digitado","data":"2027-01-01"}}}]}],' +
      '"funcoes":[' +
      '{"id":"pintor","nome":"Pintor","precoHora":{"centavos":4000,"origem":{"tipo":"digitado","data":"2027-01-01"}}},' +
      '{"id":"servente","nome":"Servente","precoHora":{"centavos":3000,"origem":{"tipo":"digitado","data":"2027-01-01"}}}],' +
      '"extras":[{"id":"d","descricao":"Deslocamento","quantidade":2,' +
      '"preco":{"centavos":2500,"origem":{"tipo":"digitado","data":"2027-01-01"}}}],' +
      '"percentuais":{"despesasPct":5,"impostoPct":0,"lucroPct":10},"validadeDias":10,' +
      '"condicoesPagamento":"","inicioPrevisto":"","terminoPrevisto":"","observacoes":""}';
    local.setItem('orc:v1:orcamento:antigo', antigo);

    const o = obter('antigo')!;
    expect(o.versao).toBe(1);
    expect(calcular(o)).toMatchObject({ total: 77536, recomendado: 77536, reserva: 0 });
  });

  const perfil = {
    diaria: null,
    rendaMensal: 400_000,
    diasMes: 20,
    transporteDia: 1000,
    alimentacaoDia: 1500,
    ajudantes: 1,
    diariaAjudante: 9000,
    jornadaH: 8,
    despesasMes: { ferramentas: 5000, equipamentos: 3000, outras: 12_000 },
    reservaPct: 10,
    lucroPct: 7.4,
    impostoPct: 0,
    rendimentoExtraPct: 80,
  };

  it('guarda o perfil, que começa vazio e fica fora da cópia de segurança', () => {
    expect(lerConfig().perfil).toBeNull();
    salvarConfig({ ...lerConfig(), perfil });
    expect(lerConfig().perfil).toEqual(perfil);
    salvar(exemplo());
    expect(exportarDados()).not.toContain('rendaMensal');
  });
});

describe('conversa guardada', () => {
  const conversa: MensagemConversa[] = [
    { id: 'm1', de: 'pessoa', texto: 'Pintar a sala fictícia' },
    {
      id: 'm2',
      de: 'ia',
      texto: 'Anotei a sala.',
      pergunta: 'Como estão as paredes da sala?',
      respostas: ['Estão boas', 'Estão descascando um pouco'],
      anotado: ['Sala: 5 × 4 m'],
      supostos: ['altura de 2,60 m'],
      recusados: ['cor não reconhecida'],
    },
  ];

  it('vai no rascunho e no salvo, sem mudar a versão nem o total', () => {
    const o = { ...exemplo(), conversa };
    salvar(o);
    expect(obter(o.id)?.conversa).toEqual(conversa);
    expect(obter(o.id)?.versao).toBe(1);
    expect(calcular(obter(o.id)!).total).toBe(calcular(exemplo()).total);

    expect(gravarRascunho(o)).toBe(true);
    expect(lerRascunho(o.id)?.conversa).toEqual(conversa);
  });

  it('não vai na cópia de segurança', () => {
    salvar({ ...exemplo(), conversa });
    const copia = exportarDados();
    expect(copia).not.toContain('conversa');
    expect(copia).not.toContain('Pintar a sala fictícia');
    expect(copia).not.toContain('Como estão as paredes da sala?');
    expect(copia).not.toContain('Estão descascando um pouco');
  });

  it('lê falas antigas e limita a pergunta e as quatro respostas sem perder o histórico', () => {
    const antiga = { id: 'm1', de: 'ia', texto: 'Anotei.' };
    const longa = {
      ...antiga, id: 'm2', pergunta: 'a'.repeat(201),
      respostas: ['b'.repeat(41), 'C', 'D', 'E', 'F'],
    };
    const gravado = JSON.stringify({ ...exemplo(), conversa: [antiga, longa] });
    local.setItem('orc:v1:orcamento:teste-1', gravado);
    local.setItem('orc:v1:rascunho:teste-1', gravado);
    for (const lido of [obter('teste-1'), lerRascunho('teste-1')]) {
      expect(lido?.conversa).toEqual([
        antiga, { ...longa, pergunta: 'a'.repeat(200), respostas: ['b'.repeat(40), 'C', 'D', 'E'] },
      ]);
    }
  });

  it('guarda o id da pergunta e descarta só o id longo demais ou ilegível', () => {
    const fala: MensagemConversa = { id: 'm1', de: 'ia', texto: 'Qual a cor?', perguntaId: 'cor:quarto-1' };
    salvar({ ...exemplo(), conversa: [fala] });
    expect(obter('teste-1')?.conversa).toEqual([fala]);

    const ruins = [{ ...fala, perguntaId: 'a'.repeat(101) }, { ...fala, perguntaId: 7 }];
    local.setItem('orc:v1:orcamento:teste-1', JSON.stringify({ ...exemplo(), conversa: ruins }));
    const semId = { id: 'm1', de: 'ia', texto: 'Qual a cor?' };
    expect(obter('teste-1')?.conversa).toEqual([semId, semId]);
  });

  it.each<[string, unknown]>([
    ['bem formada', conversa],
    ['malformada', 'isto não é uma conversa'],
  ])('a que vier num arquivo, %s, é ignorada', (_, deFora) => {
    const copia = JSON.stringify({
      formato: 'orcamentos-de-pintura',
      versao: 1,
      orcamentos: [{ ...exemplo(), conversa: deFora }],
    });
    expect(importarDados(copia)).toEqual({ importados: 1, ignorados: 0 });
    expect(obter('teste-1')?.conversa).toBeUndefined();
  });

  it('passando do limite, saem as mais antigas e o orçamento é gravado assim mesmo', () => {
    const longa: MensagemConversa[] = Array.from({ length: 205 }, (_, i) => ({
      id: `m${String(i)}`,
      de: 'pessoa',
      texto: 'a'.repeat(2500),
    }));
    const o = { ...exemplo(), conversa: longa };
    salvar(o);
    expect(gravarRascunho(o)).toBe(true);

    for (const lido of [obter(o.id), lerRascunho(o.id)]) {
      expect(lido?.conversa).toHaveLength(200);
      expect(lido?.conversa?.[0]?.id).toBe('m5');
      expect(lido?.conversa?.[199]?.id).toBe('m204');
      expect(lido?.conversa?.[0]?.texto).toHaveLength(2000);
    }
  });

  it.each<[string, unknown]>([
    ['não é uma lista', 'isto não é uma conversa'],
    ['tem uma mensagem inválida', [...conversa, { id: 'm3', de: 'outro', texto: 'x' }]],
  ])('gravada no aparelho que %s: sai só ela, o orçamento abre', (_, ruim) => {
    const gravado = JSON.stringify({ ...exemplo(), conversa: ruim });
    local.setItem('orc:v1:orcamento:teste-1', gravado);
    local.setItem('orc:v1:rascunho:teste-1', gravado);

    for (const lido of [obter('teste-1'), lerRascunho('teste-1')]) {
      expect(lido).toEqual(exemplo());
    }
    expect(itensIgnorados()).toBe(0);
    expect(rascunhosIlegiveis()).toBe(0);
  });

  it('o aviso da IA começa não visto, também em configuração antiga, e fica gravado', () => {
    local.setItem(
      'orc:v1:config',
      JSON.stringify({
        provedor: null,
        modelos: { anthropic: 'modelo-a', openai: 'modelo-b' },
        prestador: { nome: '', documento: '', contato: '' },
      }),
    );
    expect(lerConfig().avisoIaVisto).toBe(false);
    salvarConfig({ ...lerConfig(), avisoIaVisto: true });
    expect(lerConfig().avisoIaVisto).toBe(true);
  });
});

describe('menu recolhido', () => {
  it('começa aberto e guarda a escolha na chave própria', () => {
    expect(lerMenuRecolhido()).toBe(false);
    guardarMenuRecolhido(true);
    expect(lerMenuRecolhido()).toBe(true);
    expect([...local.itens.keys()]).toEqual(['orc:v1:menu']);
    guardarMenuRecolhido(false);
    expect(lerMenuRecolhido()).toBe(false);
  });

  it('não entra na configuração nem na cópia exportada', () => {
    const antes = { config: lerConfig(), copia: exportarDados() };
    guardarMenuRecolhido(true);
    expect({ config: lerConfig(), copia: exportarDados() }).toEqual(antes);
  });

  it('com o armazenamento bloqueado não lança erro', () => {
    const bloqueado = () => {
      throw new Error('SecurityError');
    };
    vi.stubGlobal('localStorage', { getItem: bloqueado, setItem: bloqueado });
    expect(lerMenuRecolhido()).toBe(false);
    expect(() => guardarMenuRecolhido(true)).not.toThrow();
  });
});

describe('G7: leitura do orçamento guiado de antes do novo roteiro', () => {
  const perfil = { ...PERFIL_INICIAL, diaria: 20000 };
  const antigas: RespostasGuia = {
    ...novasRespostas(),
    imovel: 'casa',
    elementos: ['outros'],
    externas: [{
      id: 'outros', elemento: 'outros', nome: 'Outra área',
      larguraM: null, alturaM: null, areaM2: 12, diagnostico: null,
    }],
    execucao: 'normal',
    materiais: 'cliente',
    modalidade: undefined, // ainda não existia
    andaime: 'nao',
    respondidas: ['imovel', 'elementos', 'area:outros', 'estado:outros', 'cor:outros', 'execucao', 'andaime', 'materiais'],
  };

  it('preserva preço e respostas no salvo e no rascunho antigos', () => {
    const montado = montar(novoOrcamento('2027-01-01'), antigas, perfil);
    const antigo = {
      ...montado,
      guia: { ...antigas, respondidas: montado.guia?.respondidas ?? antigas.respondidas },
    };
    const antes = calcular(antigo);
    expect(antes.total).not.toBeNull();
    salvar(antigo);
    expect(gravarRascunho(antigo)).toBe(true);
    for (const lido of [obter(antigo.id), lerRascunho(antigo.id)]) {
      if (!lido?.guia) throw new Error('Faltou o guia antigo');
      expect(lido.guia).toEqual(antigo.guia);
      expect(calcular(lido).total).toBe(antes.total);
      expect(proxima(lido.guia, { perfil, temRegiao: false })).toBeNull();
      expect(lido.servicos.map((s) => s.catalogoId)).toEqual(['pintura-parede-externa']);
      expect(calcular(montar(lido, lido.guia, perfil)).total).toBe(antes.total);
    }
  });

  it('persiste o material, o acabamento e o nome de uma nova área', () => {
    const base = responder(novasRespostas(), 'elementos', ['outros']);
    const g = responder(base, 'area:outros', {
      nome: 'Pergolado', material: 'madeira', estadoPeca: 'nova',
      acabamento: 'verniz', areaM2: 12, larguraM: null, alturaM: null,
    });
    const o = montar(novoOrcamento('2027-01-01'), g, perfil);
    salvar(o);
    expect(obter(o.id)?.guia?.externas[0]).toMatchObject({
      nome: 'Pergolado', material: 'madeira', estadoPeca: 'nova', acabamento: 'verniz', areaM2: 12,
    });
  });
});
