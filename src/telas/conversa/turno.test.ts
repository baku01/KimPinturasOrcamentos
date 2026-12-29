// O fechamento de cada mensagem da conversa. Perfil, cidade, nomes e medidas são FICTÍCIOS.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { lerConfig } from '../../armazenamento';
import { areaLiquida, calcular } from '../../calculo';
import { SEM_DIAGNOSTICO } from '../../guia/diagnostico';
import {
  filaDaEntrevista,
  marcarPesquisa,
  pesquisaFeita,
  supostasDoPulo,
} from '../../guia/entrevista';
import { montar } from '../../guia/montar';
import { lerMudancas, type Mudanca } from '../../guia/mudancas';
import { PULADA, novasRespostas, responder, type Pergunta } from '../../guia/perguntas';
import type { Peca, RespostasGuia } from '../../guia/tipos';
import type { RespostaConversa } from '../../ia/conversa';
import { aplicarPrecos, type Cotacao, type Opcao } from '../../ia/cotacao';
import { aplicarRegiao, novoOrcamento } from '../../padroes';
import { montarDocumento } from '../../pdf';
import type { Orcamento, PerfilProfissional } from '../../tipos';
import { trocarProvedor } from '../Config';
import { dinheiro, textoDoTotal } from '../comum';
import { avisoDaSugestao } from '../orcamento/Ia';
import { conteudoDoPdf } from '../orcamento/regras';
import { Pdf, usePdf } from '../orcamento/Resumo';
import { Achados, CartaoCotacao, Compositor, Conta, Falas } from './Chat';
import { editarLote, Resposta } from './Respostas';
import { ResultadoDaConversa } from './Resultado';
import {
  DESFEITO,
  FECHAR,
  alternarOpcao,
  andamentoDaEntrevista,
  conviteParaCotar,
  desenhoDaMensagem,
  desfazerPasso,
  enviaComEnter,
  faltaParaOPdf,
  falasDaEntrevista,
  fecharTurno,
  haMaterialParaCotar,
  linhaDoSuposto,
  linkTelefone,
  mudouAObra,
  oQueFalta,
  ordemDasOpcoes,
  pedidoDaConversa,
  premissasDaCotacao,
  regiaoRecebida,
  respostasDoFormulario,
  rotuloDaPergunta,
  temConta,
  temPrecoCotado,
  voltarObra,
  type Passo,
} from './turno';

const perfil: PerfilProfissional = {
  diaria: 20000,
  rendaMensal: null,
  diasMes: 20,
  transporteDia: 1000,
  alimentacaoDia: 2000,
  ajudantes: 0,
  diariaAjudante: null,
  jornadaH: 8,
  despesasMes: { ferramentas: 0, equipamentos: 0, outras: 0 },
  reservaPct: 10,
  lucroPct: 7.4,
  impostoPct: 0,
  rendimentoExtraPct: 80,
};

it('a edição avançada abre por botão, sem trocar de tela, e espera a IA responder', () => {
  const o = novoOrcamento('2026-12-29');
  function Proposta({ livre }: { livre: boolean }) {
    const pdf = usePdf();
    return createElement(ResultadoDaConversa, {
      o,
      r: calcular(o),
      pdf,
      perfil,
      cor: undefined,
      mudar: () => {},
      aoEscolherCor: () => {},
      abrirPergunta: () => false,
      aoRevisar: () => {},
      aoSalvar: () => {},
      aoEditar: livre ? () => {} : undefined,
      aviso: '',
    });
  }
  const html = (livre: boolean) => renderToStaticMarkup(createElement(Proposta, { livre }));
  expect(html(true)).toContain('<button type="button">Abrir edição avançada</button>');
  expect(html(false)).toContain('<button type="button" disabled="">Abrir edição avançada</button>');
  expect(html(true)).not.toContain('#/orcamento/');
});

const comodo = (tipo: 'quarto' | 'sala', comprimentoM: number, larguraM: number): Mudanca => ({
  tipo: 'comodo',
  acao: 'incluir',
  comodo: tipo,
  nome: null,
  quantidade: null,
  comprimentoM,
  larguraM,
  alturaM: null,
  paredesM2: null,
  tetoM2: null, pisoM2: null,
  porte: null,
  portas: null,
  janelas: null,
  azulejoAteM: null,
});

const resposta = (extra: Partial<RespostaConversa> = {}): RespostaConversa => ({
  texto: 'Anotado.',
  pergunta: '',
  sobre: 0,
  valorRecusado: false,
  respostas: [],
  puladas: [],
  mudancas: [],
  suposicoes: [],
  acao: 'nenhuma',
  ignoradas: 0,
  ...extra,
});

const vazio = (): Orcamento => novoOrcamento('2000-01-01');

const comCidade = (): Orcamento =>
  aplicarRegiao(vazio(), { cidade: 'Cidade Fictícia', uf: 'SP', coords: null });

const turno = (
  o: Orcamento,
  r: RespostaConversa,
  passo: Passo | null = null,
  ids: [string, string] = ['p1', 'i1'],
) => fecharTurno({ o, mensagem: 'quarto 3 por 3', resposta: r, perfil, passo, ids });

const comQuarto = () => turno(comCidade(), resposta({ mudancas: [comodo('quarto', 3, 3)] }));

const pergunta = (id: string, extra: Partial<Pergunta> = {}): Pergunta => ({
  id,
  grupo: 'tamanho',
  texto: `Pergunta ${id}?`,
  tipo: 'uma',
  opcoes: [],
  opcional: false,
  ...extra,
});

const ultima = (o: Orcamento) => o.conversa?.at(-1);

const falas = (o: Orcamento, passo: Passo | null = null, esperando = false) =>
  renderToStaticMarkup(createElement(Falas, {
    o, fila: filaDaEntrevista(o, perfil), editando: false,
    ia: {
      passo, podeDesfazer: !!passo, desfazer: () => {}, fechar: () => {}, enviar: async () => {},
      esperando: esperando ? { tipo: 'conversa', texto: 'Casa' } : null,
    },
  }));

describe('respostas por botões', () => {
  const campos = (p: Pergunta, g: RespostasGuia) =>
    renderToStaticMarkup(createElement(Resposta, {
      p, g, perfil, regiao: null, respondida: true,
      aoResponder: () => {}, aoPerfil: () => {}, aoRegiao: () => {},
    }));

  it('G4: o cartão de portão reúne quantidade, medidas, material, formato e estado', () => {
    const g = responder(novasRespostas(), 'elementos', ['portoes']);
    const html = campos(pergunta('peca:portoes', { tipo: 'peca', alvo: 'portoes' }), g);
    for (const rotulo of ['Quantidade', 'Largura (m)', 'Altura (m)', 'Madeira', 'Formato', 'Com ferrugem']) {
      expect(html).toContain(rotulo);
    }
    expect(html).not.toContain('Cômodo');
  });

  it('G5: o cartão da área pede o nome e permite escolher alvenaria, ferro ou madeira', () => {
    const g = responder(novasRespostas(), 'elementos', ['outros']);
    const p = pergunta('area:outros', { tipo: 'area', alvo: 'outros' });
    const html = campos(p, g);
    for (const rotulo of ['O que é?', 'Alvenaria', 'Ferro', 'Madeira', 'Ou a área (m²)']) {
      expect(html).toContain(rotulo);
    }
    const nomeada = responder(g, p.id, {
      nome: 'Pergolado', material: 'madeira', areaM2: 12, estadoPeca: 'boa', acabamento: 'verniz',
    });
    const madeira = campos(p, nomeada);
    expect(madeira).toContain('Pergolado');
    expect(madeira).toContain('Acabamento');
    expect(madeira).toContain('Verniz');
  });

  it.each([
    ['legado puro', 'outros', false],
    ['legado com pergolado', 'outros', true],
    ['muro', 'muro', false],
    ['fachada', 'fachada', false],
  ] as const)('soma a segunda área de %s sobre a primeira medida na edição avançada', (_, elemento, misto) => {
    const g = responder(novasRespostas(), 'elementos', [elemento]);
    const segunda = `${elemento}-2`;
    const o = montar(vazio(), {
      ...g,
      externas: [
        { id: elemento, elemento, nome: 'Primeira área', areaM2: 12, larguraM: null, alturaM: null, diagnostico: null },
        { id: segunda, elemento, nome: 'Segunda área', areaM2: null, larguraM: null, alturaM: null, diagnostico: null },
        ...(misto ? [{
          id: 'pergolado', elemento: 'outros' as const, nome: 'Pergolado', material: 'madeira' as const,
          areaM2: 10, larguraM: null, alturaM: null, diagnostico: null,
        }] : []),
      ],
    }, perfil);
    if (!o.guia) throw new Error('Faltou o guia da obra');
    const base: Orcamento = {
      ...o,
      ambientes: o.ambientes.map((a) =>
        a.id === elemento ? { ...a, medidas: { tipo: 'area', areaM2: 16 } } : a,
      ),
    };
    const p = pergunta(`area:${segunda}`, { tipo: 'area', alvo: segunda });
    const formulario = respostasDoFormulario(base, p);
    expect(formulario.externas[0]?.areaM2).toBe(16);
    expect(o.guia.externas[0]?.areaM2).toBe(12);

    // Assim como a tela, o cartão envia só os campos do segundo alvo.
    const novo = montar(base, responder(o.guia, p.id, {
      areaM2: 6, alturaM: null, larguraM: null,
      ...(elemento === 'outros' ? { nome: 'Segunda área', material: 'alvenaria' } : {}),
    }), perfil);
    expect(novo.guia?.externas[0]?.areaM2).toBe(22);
    expect(novo.ambientes.find((a) => a.id === elemento)?.medidas).toEqual({ tipo: 'area', areaM2: 22 });
    expect(novo.ambientes.some((a) => a.id === segunda)).toBe(false);
    if (misto) expect(novo.ambientes.find((a) => a.id === 'pergolado')?.medidas).toEqual({
      tipo: 'area', areaM2: 10,
    });
  });

  it('N14: mudar só a largura mantém o comprimento ajustado na edição avançada', () => {
    const p = pergunta('tamanho:quarto-1', { tipo: 'tamanho', alvo: 'quarto-1' });
    const elementos = responder(novasRespostas(), 'elementos', ['paredes-internas', 'tetos']);
    const g = responder(responder(elementos, 'comodos', { quarto: 1 }), p.id, {
      modo: 'medidas', comprimentoM: 3, larguraM: 3, alturaM: 2.6,
    });
    const o = montar(vazio(), g, perfil);
    const quarto = o.ambientes[0];
    if (quarto?.medidas.tipo !== 'comodo' || !o.guia) throw new Error('Faltou o quarto');
    const ajustado = { ...quarto, medidas: { ...quarto.medidas, comprimentoM: 3.2 } };
    const base = { ...o, ambientes: [ajustado] };
    const formulario = respostasDoFormulario(base, p);
    expect(campos(p, formulario)).toContain('value="3,2"');
    expect(o.guia.comodos[0]?.tamanho).toMatchObject({ comprimentoM: 3 });
    const resposta = { ...formulario.comodos[0]?.tamanho, larguraM: 4 };
    const novo = montar(base, responder(o.guia, p.id, resposta), perfil);
    const ambiente = novo.ambientes[0];
    if (!ambiente) throw new Error('Faltou o quarto alterado');
    expect(areaLiquida(ambiente, 'teto')).toBe(12.8);
  });

  it('N14: mudar só a largura da cozinha mantém a faixa ajustada acima do azulejo', () => {
    const p = pergunta('tamanho:cozinha-1', { tipo: 'tamanho', alvo: 'cozinha-1' });
    const elementos = responder(novasRespostas(), 'elementos', ['paredes-internas']);
    const g = responder(responder(elementos, 'comodos', { cozinha: 1 }), p.id, {
      modo: 'medidas', comprimentoM: 3, larguraM: 3, alturaM: 2.6,
    });
    const semVao = { quantidade: 0, larguraM: 1, alturaM: 1 };
    const semVaos = responder(g, 'vaos:cozinha-1', { portas: semVao, janelas: semVao });
    const o = montar(vazio(), responder(semVaos, 'azulejo:cozinha-1', 1.5), perfil);
    const cozinha = o.ambientes[0];
    if (cozinha?.medidas.tipo !== 'comodo' || !o.guia) throw new Error('Faltou a cozinha');
    expect(cozinha.medidas.peDireitoM).toBe(1.1);
    expect(respostasDoFormulario(o, p)).toBe(o.guia);
    const ajustada = { ...cozinha, medidas: { ...cozinha.medidas, peDireitoM: 1.3 } };
    const base = { ...o, ambientes: [ajustada] };
    const formulario = respostasDoFormulario(base, p);
    const tamanho = formulario.comodos[0]?.tamanho;
    expect(tamanho).toMatchObject({ alturaM: 2.8 });
    const novo = montar(base, responder(o.guia, p.id, { ...tamanho, larguraM: 4 }), perfil);
    const ambiente = novo.ambientes[0];
    if (!ambiente) throw new Error('Faltou a cozinha alterada');
    expect(areaLiquida(ambiente, 'paredes')).toBe(18.2);
  });

  it('N2: exige paredes e a medida compartilhada pelo teto e pelo piso', () => {
    const quarto = comQuarto().orcamento.guia?.comodos[0];
    if (!quarto) throw new Error('Faltou o quarto');
    const p = pergunta(`tamanho:${quarto.id}`, { tipo: 'tamanho', alvo: quarto.id });
    const direto = (elementos: RespostasGuia['elementos'], paredesM2: number | null, tetoM2: number | null) =>
      campos(p, {
        ...novasRespostas(), elementos,
        comodos: [{ ...quarto, tamanho: { modo: 'direto', paredesM2, tetoM2 } }],
      });
    const faltaPiso = direto(['paredes-internas', 'pisos'], 30, null);
    expect(faltaPiso).toContain('Piso (m²)');
    expect(faltaPiso).toContain('data-incompleto=""');
    expect(direto(['paredes-internas', 'pisos'], 30, 12)).not.toContain('data-incompleto');
    expect(direto(['paredes-internas', 'tetos'], null, 12)).toContain('data-incompleto=""');
    const completo = direto(['paredes-internas', 'tetos', 'pisos'], 30, 12);
    expect(completo).toContain('Teto e piso (m²)');
    expect(completo.match(/<input /g)).toHaveLength(2);
    expect(completo).not.toContain('data-incompleto');
  });

  it('N3: edita um lote de portas e mantém os dois com os mesmos ids', () => {
    const madeira: Peca = {
      id: 'portas-1', elemento: 'portas', quantidade: 4, larguraM: 0.8, alturaM: 2.1,
      material: 'madeira', forma: 'com-batente', estado: 'boa', acabamento: 'verniz',
    };
    const ferro: Peca = {
      ...madeira, id: 'portas-2', quantidade: 2, material: 'ferro', acabamento: 'esmalte',
    };
    const p = pergunta('peca:portas', { tipo: 'peca', alvo: 'portas' });
    const g: RespostasGuia = { ...novasRespostas(), elementos: ['portas'], pecas: [madeira, ferro] };
    const html = campos(p, g);
    expect(html.match(/Largura \(m\)/g)).toHaveLength(2);
    expect(html.match(/>Continuar</g)).toHaveLength(1);
    expect(campos(p, { ...g, pecas: [ferro] })).not.toContain('Lote 1');
    const lotes = editarLote(g.pecas, madeira.id, { larguraM: 0.9 });
    expect(responder(g, p.id, lotes).pecas).toEqual([{ ...madeira, larguraM: 0.9 }, ferro]);
    expect(madeira.larguraM).toBe(0.8);
  });
});

describe('entrevista', () => {
  const fechar = (o: Orcamento, doPerfil: PerfilProfissional | null = perfil) =>
    fecharTurno({ o, perfil: doPerfil, mensagem: FECHAR, resposta: null, passo: null, ids: ['p2', 'i2'] });

  const conta = (o: Orcamento) => {
    function Total() {
      return createElement(Conta, {
        aoRevisar: () => {},
        o, r: calcular(o), pdf: usePdf(), entrevistando: filaDaEntrevista(o, perfil).length > 0,
        ia: { esperando: null, pedirCotacao: () => {}, cotacao: null },
      });
    }
    return renderToStaticMarkup(createElement(Total));
  };

  it('G1: abre com as opções do que pintar e envia a primeira pergunta', () => {
    const o = vazio();
    const html = falas(o);
    expect(html).toContain('O que vai pintar?');
    expect(html).not.toContain('Qual o tipo de imóvel?');
    for (const nome of ['Paredes de dentro', 'Portões', 'Outra coisa', 'Não sei']) {
      expect(html).toContain(`>${nome}</button>`);
    }
    // Na abertura não há contagem nem "Fechar": vêm depois da primeira resposta.
    expect(html).not.toContain(FECHAR);
    expect(html).not.toContain('Faltam');
    const selecionou = turno(o, resposta({ mudancas: lerMudancas([
      { tipo: 'elementos', incluir: ['paredes-internas'] },
    ]).mudancas }));
    expect(falas(selecionou.orcamento)).toContain('Qual o tipo de imóvel?');
    expect(falas(selecionou.orcamento)).toContain(`>${FECHAR}</button>`);
    expect(o.conversa).toBeUndefined();
    const pedido = pedidoDaConversa(o, 'Paredes de dentro', perfil);
    expect(pedido.historico).toEqual([
      { de: 'ia', texto: 'O que vai pintar?' }, { de: 'pessoa', texto: 'Paredes de dentro' },
    ]);
    expect(pedido.faltam).toEqual(filaDaEntrevista(o, perfil).map((p, i) => ({
      n: i + 1, pergunta: p.texto,
    })));
  });

  it('G6: orça um portão de ferro enferrujado em um turno, sem imóvel ou cômodo', () => {
    const lida = lerMudancas([{
      tipo: 'peca', acao: 'incluir', peca: 'portoes', quantidade: 1, material: 'ferro',
      larguraM: 3, alturaM: 2, estado: 'ferrugem',
    }]);
    expect(lida.ignoradas).toBe(0);
    const t = fecharTurno({
      o: vazio(), mensagem: 'quero orçar um portão de ferro de 3 por 2 com ferrugem',
      resposta: resposta({ mudancas: lida.mudancas, pergunta: 'Qual o tipo de imóvel?' }),
      perfil, passo: null, ids: ['portao-p', 'portao-ia'],
    });
    const o = t.orcamento;
    expect(o.guia).toMatchObject({
      imovel: null, elementos: ['portoes'], comodos: [], andaime: null,
      pecas: [{
        quantidade: 1, material: 'ferro', larguraM: 3, alturaM: 2, estado: 'ferrugem', acabamento: 'esmalte',
      }],
    });
    expect(o.servicos.map((s) => s.catalogoId)).toEqual(['remocao-metal', 'repintura-fundo-metal', 'repintura-metal']);
    expect(ultima(o)?.perguntaId).toBe('execucao');
    expect(pedidoDaConversa(o, 'normal', perfil).obra).toMatchObject({ imovel: null, comodos: [] });
    const antigo = o.guia && { ...o, guia: { ...o.guia, imovel: 'casa' as const } };
    if (!antigo) throw new Error('Faltou o guia');
    expect(pedidoDaConversa(antigo, 'normal', perfil).obra.imovel).toBeNull();
    const pdf = JSON.stringify(montarDocumento(antigo, calcular(antigo), '2000-01-01'));
    expect(pdf).toContain('Portões');
    expect(pdf).not.toContain('Pintura de casa');
  });

  it('anuncia a pergunta, oferece apenas as respostas atuais e as desativa durante o envio', () => {
    const guia = responder(novasRespostas(), 'elementos', ['paredes-internas']);
    const t = turno({ ...vazio(), guia }, resposta({
      texto: 'Uma casa.', mudancas: [{ tipo: 'imovel', imovel: 'casa' }],
      pergunta: 'Quais cômodos vai pintar?', respostas: ['Sala', 'Quarto'],
    }));
    const html = falas(t.orcamento);
    expect(html).not.toContain('>Casa</button>');
    expect(html).toContain('>Sala</button>');
    expect(html).toContain('>Quarto</button>');
    expect(html.match(/>Não sei<\/button>/g)).toHaveLength(1);
    expect(falas(t.orcamento, null, true).match(/disabled=""/g)).toHaveLength(6);
    expect(t.anuncio).toContain('Quais cômodos?');
    expect(pedidoDaConversa(t.orcamento, 'Sala', perfil).historico.at(-2)).toEqual({
      de: 'ia', texto: 'Uma casa.\nQuais cômodos?',
    });
  });

  it('retoma uma conversa antiga e usa a próxima pergunta do guia quando a IA não pergunta', () => {
    const o = { ...vazio(), conversa: [{ id: 'antiga', de: 'ia' as const, texto: 'Certo.' }] };
    expect(falas(o)).toContain('O que vai pintar?');
    const t = turno(o, resposta({ mudancas: lerMudancas([
      { tipo: 'elementos', incluir: ['paredes-internas'] },
    ]).mudancas }));
    expect(t.orcamento.conversa?.[1]?.pergunta).toBe('O que vai pintar?');
    expect(ultima(t.orcamento)).toMatchObject({
      pergunta: 'Qual o tipo de imóvel?', respostas: ['Casa', 'Apartamento', 'Comércio', 'Outro'],
    });
    expect(t.anuncio).toContain('Qual o tipo de imóvel?');
  });

  it('G7: uma conversa antiga sem escopo volta a perguntar o que pintar', () => {
    const o = {
      ...vazio(),
      conversa: [{ id: 'antiga', de: 'ia' as const, texto: '', pergunta: 'Qual o tipo de imóvel?' }],
    };
    expect(pedidoDaConversa(o, 'um portão', perfil).ultima?.id).toBe('elementos');
    expect(falas(o)).toContain('>Portões</button>');
    expect(falas(o)).not.toContain('>Apartamento</button>');
  });

  it('pula pela numeração anterior, sem supor o que a própria mensagem respondeu', () => {
    const o = vazio();
    const fila = filaDaEntrevista(o, perfil);
    const n = (id: string) => fila.findIndex((p) => p.id === id) + 1;
    const t = turno(o, resposta({
      mudancas: [comodo('quarto', 3, 3), { tipo: 'material', quem: 'cliente', itens: 'tudo' }],
      puladas: [n('materiais'), n('elementos')],
    }));
    expect(ultima(t.orcamento)?.texto).toBe('Anotado.');
    expect(t.orcamento.guia?.materiais).toBe('cliente');
    expect(ultima(t.orcamento)?.supostos ?? []).not.toContain('você compra o material');
    expect(filaDaEntrevista(t.orcamento, perfil).some((p) => p.id === 'imovel')).toBe(true);
    expect(t.orcamento.guia?.respondidas).not.toContain('imovel');
  });

  it('explica por que não dá para fechar sem dizer o que pintar ou pular os cômodos', () => {
    const texto = 'Sem isso não dá para montar o orçamento.';
    const inicio = fechar(vazio());
    expect(ultima(inicio.orcamento)).toMatchObject({ texto, pergunta: 'O que vai pintar?' });
    const casa = responder(novasRespostas(), 'imovel', 'casa');
    const guia = responder(casa, 'elementos', ['paredes-internas']);
    const t = fecharTurno({
      o: { ...vazio(), guia }, mensagem: 'Não sei', perfil, passo: null, ids: ['p1', 'i1'],
      resposta: resposta({ puladas: [1], pergunta: 'Qual a cor?' }),
    });
    expect(ultima(t.orcamento)).toMatchObject({ texto, pergunta: 'Quais cômodos?' });
    expect(t.anuncio).toBe(`${texto} Quais cômodos?`);
  });

  it('fechar usa tamanho médio e material do profissional, mas deixa diária e cidade pendentes', () => {
    const g = responder(novasRespostas(), 'elementos', ['paredes-internas']);
    const guia = responder(g, 'comodos', { quarto: 1 });
    const t = fechar({ ...vazio(), guia }, null);
    expect(filaDaEntrevista(t.orcamento, null)).toEqual([]);
    const ids = filaDaEntrevista({ ...vazio(), guia }, null).map((p) => p.id);
    const supostos = [...(ultima(t.orcamento)?.supostos ?? [])].sort();
    expect(supostos).toEqual(supostasDoPulo(guia, ids).sort());
    expect(supostos).toContain('Quarto: tamanho no olho (quarto médio)');
    expect(supostos).toContain('sem ajudante');
    expect(supostos).toContain('sem gasto com transporte e alimentação');
    expect(t.anuncio).toContain('Falta informar sua diária.');
    expect(t.anuncio).toContain('Falta informar a cidade da obra.');
    expect(t.orcamento.guia?.respondidas).not.toContain('tamanho:quarto-1');
    expect(t.cotar).toBe(false);
  });

  it('ao fechar, cota uma vez, conserva a marca ao desfazer e aceita novo pedido explícito', () => {
    const o = comQuarto().orcamento;
    const t = fechar(o);
    expect(t.cotar).toBe(true);
    expect(t.anuncio).toContain('Já tenho tudo. Vou pesquisar os preços em Cidade Fictícia.');
    expect(ultima(t.orcamento)?.pergunta).toBeUndefined();
    expect(falas(t.orcamento)).not.toContain(`>${FECHAR}</button>`);
    const marcado = marcarPesquisa(t.orcamento);
    expect(turno(marcado, resposta()).cotar).toBe(false);
    expect(turno(marcado, resposta({ acao: 'cotar' })).cotar).toBe(true);
    expect(pesquisaFeita(voltarObra(marcado, o))).toBe(true);
    expect(fechar(marcarPesquisa(o)).cotar).toBe(false);
  });

  it('a cidade é escrita, não sugerida, e ao recebê-la pesquisa sem novo toque', () => {
    const o = { ...comQuarto().orcamento, regiao: null };
    const puladas = filaDaEntrevista(o, perfil).flatMap((p, i) => p.id === 'regiao' ? [] : [i + 1]);
    const t = turno(o, resposta({
      puladas, pergunta: 'Onde fica?', respostas: ['Cidade Fictícia'],
    }), null, ['p2', 'i2']);
    expect(ultima(t.orcamento)?.respostas).toEqual([]);
    expect(falas(t.orcamento)).toContain('Falta 1 pergunta');
    expect(t.cotar).toBe(false);
    const cidade = resposta({ mudancas: [{ tipo: 'cidade', cidade: 'Cidade Fictícia', uf: 'SP' }] });
    expect(turno(t.orcamento, cidade, null, ['p3', 'i3']).cotar).toBe(true);
  });

  it.each(['Não sei', 'tanto faz', 'pula'])('“%s” sem número não pula a pergunta inicial', (mensagem) => {
    const t = fecharTurno({
      o: vazio(), mensagem, resposta: resposta(), perfil, passo: null, ids: ['p1', 'i1'],
    });
    expect(ultima(t.orcamento)).toMatchObject({
      perguntaId: 'elementos',
      pergunta: 'O que vai pintar?',
      texto: 'Sem isso não dá para montar o orçamento.',
    });
    expect(t.orcamento.guia).toBeUndefined();
  });

  it.each(['Não sei', 'tanto faz', 'pula'])('“%s” sem número pula o tipo de imóvel', (mensagem) => {
    const guia = responder(novasRespostas(), 'elementos', ['paredes-internas']);
    const o = { ...vazio(), guia };
    expect(pedidoDaConversa(o, mensagem, perfil).ultima?.id).toBe('imovel');

    const t = fecharTurno({
      o, mensagem, resposta: resposta(), perfil, passo: null, ids: ['p1', 'i1'],
    });
    expect(t.orcamento.guia).toMatchObject({
      elementos: ['paredes-internas'],
      imovel: null,
      respondidas: expect.arrayContaining(['elementos', PULADA + 'imovel']),
    });
    expect(filaDaEntrevista(t.orcamento, perfil)[0]?.id).toBe('comodos');
    expect(ultima(t.orcamento)).toMatchObject({ perguntaId: 'comodos', pergunta: 'Quais cômodos?' });
  });

  it('o fim da fila ignora outra pergunta da IA e uma recusa impede a pesquisa', () => {
    const o = comQuarto().orcamento;
    const puladas = filaDaEntrevista(o, perfil).map((_, i) => i + 1);
    const t = turno(o, resposta({ puladas, pergunta: 'Outra pergunta?', respostas: ['Sim'] }));
    expect(t.cotar).toBe(true);
    expect(t.anuncio).not.toContain('Outra pergunta?');
    expect(turno(o, resposta({ puladas, ignoradas: 1 })).cotar).toBe(false);
    const dois = turno(o, resposta({ mudancas: [comodo('sala', 5, 4)] })).orcamento;
    const recusada = turno(dois, resposta({
      puladas: filaDaEntrevista(dois, perfil).map((_, i) => i + 1),
      mudancas: [{ tipo: 'elementos', comodo: 'sala', nome: null, incluir: ['tetos'], tirar: [] }],
    }));
    expect(ultima(recusada.orcamento)?.recusados?.[0]).toContain('edição avançada');
    expect(recusada.cotar).toBe(false);
  });

  it('durante a entrevista mantém Cotar e Gerar PDF sem destaque, ao fim destaca Cotar', () => {
    const o = comQuarto().orcamento;
    const html = conta(o);
    expect(html).toContain('Cotar materiais');
    expect(html).toContain('Gerar PDF');
    expect(html).not.toContain('principal');
    expect(conta(fechar(o).orcamento)).toContain('principal largo com-icone');
  });

  it('com o material do cliente segue para o PDF sem pesquisar', () => {
    const o = turno(comQuarto().orcamento, resposta({
      mudancas: [{ tipo: 'material', quem: 'cliente', itens: 'tudo' }],
    })).orcamento;
    const t = fechar(o);
    expect(t.cotar).toBe(false);
    expect(t.anuncio).toContain('Já tenho tudo. Confira e gere o PDF.');
    expect(conta(t.orcamento)).toContain('principal largo');
  });

  it('edição avançada com serviços e sem guia mantém apenas a cotação a pedido', () => {
    const o = { ...comQuarto().orcamento, guia: undefined, conversa: [] };
    const t = turno(o, resposta({ pergunta: 'Onde?', respostas: ['Casa'] }));
    expect(t.orcamento.guia).toBeUndefined();
    expect(t.cotar).toBe(false);
    expect(ultima(t.orcamento)?.pergunta).toBeUndefined();
    expect(falas(t.orcamento)).not.toContain(FECHAR);
    expect(falas(t.orcamento)).not.toContain('Faltam');
    expect(conta(t.orcamento)).toContain('Cotar materiais');
    expect(turno(o, resposta({ acao: 'cotar' })).cotar).toBe(true);
  });
});

// Cada caso é um defeito da revisão: falhava antes da correção.
describe('a IA conduz sem se perder', () => {
  const fechar = (o: Orcamento, extra: { perfil?: null; semRede?: boolean } = {}) =>
    fecharTurno({
      o, perfil, mensagem: FECHAR, resposta: null, passo: null, ids: ['p2', 'i2'], ...extra,
    });

  const diz = (
    o: Orcamento,
    r: Partial<RespostaConversa>,
    mensagem = '50',
    doPerfil: PerfilProfissional | null = null,
  ) =>
    fecharTurno({
      o, mensagem, resposta: resposta(r), perfil: doPerfil, passo: null, ids: ['p3', 'i3'],
    });

  const aposPergunta = (o: Orcamento, id: string, texto: string): Orcamento => ({
    ...o,
    conversa: [{ id: 'i0', de: 'ia', texto: '', pergunta: texto, perguntaId: id, respostas: [] }],
  });

  const DIARIA = 'Quanto você quer ganhar por dia?';

  const equipe = (
    extra: Partial<Extract<Mudanca, { tipo: 'equipe' }>>,
  ): Mudanca => ({
    tipo: 'equipe', diariaReais: null, ajudantes: null, diariaAjudanteReais: null,
    transporteReais: null, alimentacaoReais: null, ...extra,
  });

  const elementos = (...incluir: ('tetos' | 'fachada')[]): Mudanca => ({
    tipo: 'elementos', comodo: null, nome: null, incluir, tirar: [],
  });

  const guiaDoQuarto = () =>
    responder(
      responder(novasRespostas(), 'elementos', ['paredes-internas']), 'comodos', { quarto: 1 },
    );

  /** Tudo pulado, menos o que se quer deixar em aberto. */
  const sobrando = (id: string): Orcamento => {
    const o = montar(comCidade(), guiaDoQuarto(), perfil);
    const puladas = filaDaEntrevista(o, null).flatMap((p, i) => (p.id === id ? [] : [i + 1]));
    return diz(o, { puladas }, 'o resto eu não sei').orcamento;
  };

  it('usa a primeira etapa em aberto quando a API sugere pular para outra', () => {
    const o = vazio();
    const t = diz(o, { pergunta: 'Quem compra o material?', sobre: 3 }, 'oi', perfil);
    expect(ultima(t.orcamento)?.perguntaId).toBe('elementos');
    expect(pedidoDaConversa(t.orcamento, 'Muro', perfil).ultima).toEqual({
      id: 'elementos', texto: 'O que vai pintar?',
    });
  });

  it('recalcula a próxima etapa quando a API pergunta algo que a mensagem já respondeu', () => {
    const guia = responder(novasRespostas(), 'elementos', ['paredes-internas']);
    const t = diz({ ...vazio(), guia }, {
      pergunta: 'Qual o tipo de imóvel?', sobre: 1, respostas: ['Apartamento', 'Casa'],
      mudancas: [{ tipo: 'imovel', imovel: 'casa' }],
    }, 'casa', perfil);
    expect(ultima(t.orcamento)).toMatchObject({
      perguntaId: 'comodos', pergunta: 'Quais cômodos?', respostas: ['Quarto', 'Sala', 'Cozinha', 'Banheiro'],
    });
  });

  it('B1: valor recusado repete a pergunta anterior com o texto do guia', () => {
    const o = aposPergunta(vazio(), 'perfil-diaria', DIARIA);
    const item = filaDaEntrevista(o, null).find((p) => p.id === 'perfil-diaria');
    const t = diz(o, { valorRecusado: true, pergunta: 'E o material?', sobre: 1 });
    expect(ultima(t.orcamento)).toMatchObject({
      pergunta: item?.texto, perguntaId: 'perfil-diaria',
    });
    const quarto = comQuarto().orcamento;
    const puladas = filaDaEntrevista(quarto, perfil).map((_, i) => i + 1);
    expect(turno(quarto, resposta({ puladas, valorRecusado: true })).cotar).toBe(false);
  });

  it('C2: pergunta respondida pelos botões perde os botões e vem a próxima', () => {
    const guia = responder(novasRespostas(), 'imovel', 'casa');
    const o = aposPergunta({ ...vazio(), guia }, 'imovel', 'Que tipo é a obra?');
    expect(falas(o)).toContain('O que vai pintar?');
    expect(falas(o)).not.toContain('>Casa</button>');
    expect(pedidoDaConversa(o, 'x', perfil).ultima?.id).toBe('elementos');
  });

  it('C2: o mesmo id com outro texto também é outra pergunta', () => {
    const transporte = 'Quanto gasta por dia com transporte?';
    const alimentacao = 'E com alimentação, quanto por dia?';
    const o = sobrando('perfil-gastos');
    expect(ultima(o)?.pergunta).toBe(transporte);
    const n = filaDaEntrevista(o, null).findIndex((p) => p.id === 'perfil-gastos') + 1;
    // A IA não sabe o texto seguinte: se citar o assunto que mudou, vale o do app.
    const t = diz(o, {
      mudancas: [equipe({ transporteReais: 50 })], pergunta: 'E a condução?', sobre: n,
    });
    expect(ultima(t.orcamento)?.pergunta).toBe(alimentacao);
    const antiga = aposPergunta(t.orcamento, 'perfil-gastos', transporte);
    expect(pedidoDaConversa(antiga, 'x', null).ultima?.texto).toBe(alimentacao);

    const ajudante = sobrando('perfil-ajudante');
    expect(ultima(ajudante)?.pergunta).toBe('Quantos ajudantes vão com você nesta obra?');
    const um = diz(ajudante, { mudancas: [equipe({ ajudantes: 1 })] }, 'um').orcamento;
    const velha = aposPergunta(um, 'perfil-ajudante', 'Quantos ajudantes vão com você nesta obra?');
    expect(pedidoDaConversa(velha, 'x', null).ultima?.texto).toBe('Qual a diária do ajudante?');
  });

  it('“não sei” sem número pula a última pergunta feita, não a primeira da fila', () => {
    const t = diz(aposPergunta(vazio(), 'perfil-diaria', DIARIA), { puladas: [1] }, 'Não sei');
    expect(t.orcamento.guia?.respondidas).toContain(PULADA + 'perfil-diaria');
    expect(t.orcamento.guia?.respondidas).not.toContain(PULADA + 'imovel');
  });

  it('C3: o pulo vale sobre os cômodos de antes da própria mensagem', () => {
    const guia = responder(
      responder(novasRespostas(), 'elementos', ['paredes-internas']), 'comodos', { quarto: 3 },
    );
    const o = montar(comCidade(), guia, perfil);
    const n = filaDaEntrevista(o, perfil).findIndex((p) => p.id === 'tamanho:quarto-2') + 1;
    const tirar: Mudanca = {
      tipo: 'comodo', acao: 'tirar', comodo: 'quarto', nome: 'Quarto 1', quantidade: null,
      comprimentoM: null, larguraM: null, alturaM: null, paredesM2: null, tetoM2: null, pisoM2: null,
      porte: null, portas: null, janelas: null, azulejoAteM: null,
    };
    const t = turno(o, resposta({ puladas: [n], mudancas: [tirar] }));
    expect(t.orcamento.guia?.comodos.map((c) => c.tamanho?.modo ?? null)).toEqual(['olho', null]);
  });

  it('C7: só diz "Já tenho tudo" quando nada além dos preços impede o PDF', () => {
    const soDiaria = fechar({ ...comCidade(), guia: guiaDoQuarto() }, { perfil: null });
    expect(soDiaria.cotar).toBe(true);
    expect(soDiaria.anuncio).toContain('Para o PDF ainda falta: Sua diária');
    expect(soDiaria.anuncio).toContain('Vou pesquisar os preços em Cidade Fictícia.');
    expect(soDiaria.anuncio).not.toContain('Já tenho tudo');

    const comFachada = turno(comQuarto().orcamento, resposta({ mudancas: [elementos('fachada')] }));
    const semMedida = fechar(comFachada.orcamento);
    expect(haMaterialParaCotar(calcular(semMedida.orcamento))).toBe(true);
    expect(semMedida.cotar).toBe(false);
    expect(semMedida.anuncio).toContain('confira as medidas');

    const umido = montar(comCidade(), responder(guiaDoQuarto(), 'estado', ['umidade']), perfil);
    const { anuncio } = fechar(umido);
    expect(anuncio).toContain('falta confirmar o conserto da umidade');
    expect(anuncio).toContain('“Por botões”');
    expect(anuncio).not.toContain('gere o PDF');
  });

  it('D2: pergunta solta num orçamento pronto não pesquisa e mostra a resposta da IA', () => {
    const o = fechar(comQuarto().orcamento).orcamento;
    const t = turno(o, resposta({ texto: 'Está no resumo.' }));
    expect(t.cotar).toBe(false);
    expect(ultima(t.orcamento)?.texto).toBe('Está no resumo.');
  });

  it('edição avançada: dizer quem compra ou a equipe não abre a pesquisa', () => {
    const o = { ...comQuarto().orcamento, guia: undefined, conversa: [] };
    for (const mudanca of [
      equipe({ diariaReais: 250 }),
      { tipo: 'material', quem: 'profissional', itens: 'tudo' } satisfies Mudanca,
    ]) {
      expect(turno(o, resposta({ mudancas: [mudanca] })).cotar).toBe(false);
    }
  });

  it('D4: a pergunta de cômodos tem exemplos da etapa atual', () => {
    const paredes = responder(novasRespostas(), 'elementos', ['paredes-internas']);
    const o = { ...vazio(), guia: responder(paredes, 'imovel', 'casa') };
    const html = falas(o);
    expect(html).toContain('Quais cômodos?');
    expect(html).toContain('>Quarto</button>');
    expect(html).toContain('>Não sei</button>');
  });

  it('D5: sem internet não começa a pesquisa nem a dá por feita', () => {
    const t = fechar(comQuarto().orcamento, { semRede: true });
    expect(t.cotar).toBe(false);
    expect(pesquisaFeita(t.orcamento)).toBe(false);
    expect(t.anuncio).toContain('preciso de internet');
  });

  it('N1: "Supus" diz a equipe e os gastos que a conta usa', () => {
    const semDiariaDoAjudante = { ...perfil, ajudantes: 1, diariaAjudante: null };
    const semASua = {
      ...perfil, diaria: null, transporteDia: 5000, ajudantes: 1, diariaAjudante: 15000,
    };
    for (const meu of [semDiariaDoAjudante, semASua]) {
      // Já montado: a equipe do perfil está no orçamento e a fila pergunta o que falta dela.
      const t = fecharTurno({
        o: montar(comCidade(), guiaDoQuarto(), meu), perfil: meu, mensagem: FECHAR,
        resposta: null, passo: null, ids: ['p2', 'i2'],
      });
      expect(t.orcamento.equipe?.outros.filter((x) => x.funcao === 'ajudante')).toEqual([]);
      const supus = ultima(t.orcamento)?.supostos?.join('; ') ?? '';
      expect(supus).toContain('sem ajudante');
      expect(supus).not.toContain('sem gasto');
    }
  });

  it('N4: fila fechada sem pesquisa convida a cotar, sem gravar nem destacar a pergunta', () => {
    const cotar = 'Toque em Cotar materiais para eu pesquisar os preços.';
    const o = aposPergunta(fechar(comQuarto().orcamento).orcamento, 'cor', 'Vai trocar a cor?');
    const html = falas(o);
    expect(html).toContain(`Já tenho tudo. ${cotar}`);
    expect(html).toContain('<p class="pergunta-anterior">Vai trocar a cor?</p>');
    expect(html).not.toContain('pergunta-ia');
    expect(o.conversa).toHaveLength(1);
    expect(falas(marcarPesquisa(o))).not.toContain(cotar);
    const depois = turno(o, resposta({ texto: 'Está no resumo.' }));
    expect(depois.cotar).toBe(false);
    expect(depois.orcamento.conversa?.some((m) => m.texto.includes(cotar))).toBe(false);
  });

  it('P2: depois de recusa ou com umidade, o convite não diz "Já tenho tudo"', () => {
    const cotar = 'Toque em Cotar materiais para eu pesquisar os preços.';
    const pronto = fechar(comQuarto().orcamento).orcamento;
    const recusado: Orcamento = {
      ...pronto,
      conversa: [{ id: 'i0', de: 'ia', texto: '', recusados: ['Informe o valor de novo.'] }],
    };
    expect(conviteParaCotar(recusado)).toBe(cotar);
    const salaUmida: Mudanca = {
      tipo: 'estado', onde: 'paredes', comodo: 'sala', nome: null, area: null,
      condicoes: ['umidade'], tirar: [], parte: null, brilho: null, liso: null, horasBuracos: null,
    };
    const comSala = turno(
      comQuarto().orcamento, resposta({ mudancas: [comodo('sala', 5, 4), salaUmida] }),
    );
    const umido = aposPergunta(fechar(comSala.orcamento).orcamento, 'cor', 'Vai trocar a cor?');
    expect(conviteParaCotar(umido)).toBe(
      `${cotar} Há umidade: o conserto se confirma em “Por botões”.`,
    );
  });

  it('N5: "Supus" usa o nome novo do cômodo que recebeu o pulo', () => {
    const tres = responder(
      responder(novasRespostas(), 'elementos', ['paredes-internas']), 'comodos', { quarto: 3 },
    );
    const guia = responder(tres, 'tamanho:quarto-3', {
      modo: 'medidas', comprimentoM: 3, larguraM: 3, alturaM: 2.6,
    });
    const o = montar(comCidade(), guia, perfil);
    const n = filaDaEntrevista(o, perfil).findIndex((p) => p.id === 'tamanho:quarto-2') + 1;
    const tirar: Mudanca = {
      tipo: 'comodo', acao: 'tirar', comodo: 'quarto', nome: 'Quarto 1', quantidade: null,
      comprimentoM: null, larguraM: null, alturaM: null, paredesM2: null, tetoM2: null, pisoM2: null,
      porte: null, portas: null, janelas: null, azulejoAteM: null,
    };
    const t = turno(o, resposta({ puladas: [n], mudancas: [tirar] }));
    expect(ultima(t.orcamento)?.supostos).toContain('Quarto 1: tamanho no olho (quarto médio)');
    expect(ultima(t.orcamento)?.supostos?.join()).not.toContain('Quarto 2');
  });

  it('cômodo separado na mesma mensagem: o "Supus" diz de quem é o resto', () => {
    const guia = responder(
      responder(novasRespostas(), 'elementos', ['paredes-internas']),
      'comodos', { quarto: 1, sala: 1 },
    );
    const o = montar(comCidade(), guia, perfil);
    const fila = filaDaEntrevista(o, perfil);
    const puladas = ['estado', 'cor'].map((id) => fila.findIndex((p) => p.id === id) + 1);
    const descascando: Mudanca = {
      tipo: 'estado', onde: 'paredes', comodo: 'quarto', nome: null, area: null,
      condicoes: ['descascando'], tirar: [], parte: '25', brilho: null, liso: null, horasBuracos: null,
    };
    const t = turno(o, resposta({ puladas, mudancas: [descascando] }));
    const supostos = ultima(t.orcamento)?.supostos ?? [];
    expect(supostos).toContain('Sala: paredes em bom estado');
    expect(supostos).not.toContain('paredes em bom estado');
    // A cor ninguém disse: vale para os dois.
    const cor = supostos.find((s) => s.includes('cor parecida'));
    expect(cor).toContain('Quarto');
    expect(cor).toContain('Sala');
  });

  it('com a cotação aberta, "Cotar materiais" deixa de ser a ação principal', () => {
    const o = fechar(comQuarto().orcamento).orcamento;
    function Total() {
      return createElement(Conta, {
        aoRevisar: () => {},
        o, r: calcular(o), pdf: usePdf(), entrevistando: false,
        ia: {
          esperando: null, pedirCotacao: () => {},
          cotacao: { estado: 'resultado', cotacao: cotacaoDe(), premissas: '', cidade: 'X' },
        },
      });
    }
    const html = renderToStaticMarkup(createElement(Total));
    expect(html).toContain('Cotar materiais');
    expect(html).not.toContain('principal');
  });

  it('D7: encerrada a fila, a última fala pode receber o foco', () => {
    const t = fechar(comQuarto().orcamento);
    expect(falas(t.orcamento)).toMatch(/<li class="msg" tabindex="-1">/i);
  });
});

describe('uma mensagem', () => {
  it('N11: anuncia a mesma frase de suposições que aparece na conversa', () => {
    const t = turno(vazio(), resposta({ suposicoes: ['largura estimada.', 'altura de 2,6 m'] }));
    const supostas = ultima(t.orcamento)?.supostos ?? [];
    expect(t.anuncio).toContain(linhaDoSuposto(supostas));
  });

  it('grava a pergunta inicial, as duas falas, a anotação e o passo que se desfaz', () => {
    const t = turno(
      vazio(),
      resposta({ mudancas: [comodo('quarto', 3, 3)], suposicoes: ['altura de 2,60 m'] }),
    );
    expect(t.orcamento.conversa?.map((m) => [m.id, m.de])).toEqual([
      ['pergunta-inicio', 'ia'],
      ['p1', 'pessoa'],
      ['i1', 'ia'],
    ]);
    expect(ultima(t.orcamento)?.anotado).toContain('Quarto: 3 × 3 m');
    expect(ultima(t.orcamento)?.supostos).toContain('altura de 2,60 m');
    expect(t.orcamento.ambientes.map((a) => a.nome)).toEqual(['Quarto']);
    expect(t.passo?.id).toBe('i1');
    expect(t.anuncio).toContain('Quarto: 3 × 3 m');
    expect(t.anuncio).not.toContain('..');
  });

  it('sem mudança, guarda só a resposta e mantém o passo anterior', () => {
    const primeiro = comQuarto();
    const t = turno(primeiro.orcamento, resposta({ texto: 'Está no resumo.' }), primeiro.passo, [
      'p2',
      'i2',
    ]);
    expect(ultima(t.orcamento)).toMatchObject({
      id: 'i2', de: 'ia', texto: 'Está no resumo.',
      pergunta: 'O que vai pintar?', perguntaId: 'elementos',
      respostas: expect.arrayContaining(['Muro']),
    });
    expect(t.passo).toBe(primeiro.passo);
    expect(mudouAObra(primeiro.orcamento, t.orcamento)).toBe(false);
  });

  it('acima do campo, troca o aviso inicial pelo atalho com o total atualizado', () => {
    const campo = (o: Orcamento | null) => renderToStaticMarkup(createElement(Compositor, {
      provedor: 'openai',
      destaque: !o,
      conta: o ? calcular(o) : null,
      ia: {
        esperando: null, aviso: '', avisoPendente: !o, removidos: 0,
        lerTexto: () => '', observarTexto: () => () => {}, setTexto: () => {}, enviar: async () => {},
      },
    }));
    expect(campo(null)).toContain('vai para OpenAI');
    expect(campo(null)).toContain('um portão de ferro');
    const o = comQuarto().orcamento;
    const html = campo(o);
    expect(html).not.toContain('aviso-ia');
    expect(html).toContain(`Total <strong>${textoDoTotal(calcular(o))}</strong>`);
    expect(html.indexOf('atalho-total')).toBeLessThan(html.indexOf('<textarea'));
    const edicao = { ...o, valorFinal: 100000 };
    expect(campo(edicao)).toContain(textoDoTotal(calcular(edicao)));
    expect(html).not.toBe(campo(edicao));
  });

  it('P3: uma pergunta mantém Desfazer e o arquivo gerado para a obra', () => {
    const primeiro = comQuarto();
    const t = turno(primeiro.orcamento, resposta(), primeiro.passo, ['p2', 'i2']);
    const html = falas(t.orcamento, t.passo);
    expect(html).toContain('Desfazer');
    expect(conteudoDoPdf(t.orcamento)).toBe(conteudoDoPdf(primeiro.orcamento));
    const arquivo = conteudoDoPdf(primeiro.orcamento, true);
    expect(conteudoDoPdf(t.orcamento, true)).toBe(arquivo);
    expect(conteudoDoPdf(t.orcamento, false)).not.toBe(arquivo);
    expect(conteudoDoPdf({ ...t.orcamento, observacoes: 'Outra condição' }, true)).not.toBe(arquivo);
  });

  it('C13: a troca de provedor exige novo aviso de privacidade', () => {
    const visto = { ...lerConfig(), provedor: 'openai' as const, avisoIaVisto: true };
    expect(trocarProvedor(visto, 'openai').avisoIaVisto).toBe(true);
    expect(trocarProvedor(visto, 'anthropic').avisoIaVisto).toBe(false);
    expect(trocarProvedor(visto, null).avisoIaVisto).toBe(false);
  });

  it('avisa quando uma parte não foi entendida', () => {
    const t = turno(vazio(), resposta({ ignoradas: 1 }));
    expect(ultima(t.orcamento)?.recusados?.[0]).toContain('não entendi');
  });

  it('"desfaz" volta a obra e não guarda passo novo', () => {
    const primeiro = comQuarto();
    const t = turno(primeiro.orcamento, resposta({ acao: 'desfazer' }), primeiro.passo, [
      'p2',
      'i2',
    ]);
    expect(t.orcamento.ambientes).toEqual([]);
    expect(t.orcamento.conversa).toHaveLength(5);
    expect(ultima(t.orcamento)?.recusados).toEqual([DESFEITO]);
    expect(t.passo).toBeNull();
  });

  it('não desfaz por cima do que a pessoa mudou depois', () => {
    const primeiro = comQuarto();
    const mexido = { ...primeiro.orcamento, valorFinal: 100000 };
    const t = turno(mexido, resposta({ acao: 'desfazer' }), primeiro.passo, ['p2', 'i2']);
    expect(t.orcamento.valorFinal).toBe(100000);
    expect(ultima(t.orcamento)?.recusados).toEqual(['Não há o que desfazer.']);
  });
});

describe('pedidos da mensagem', () => {
  it('N7: não gera nem cota automaticamente após recusa ou mudança ignorada', () => {
    const o = turno(comCidade(), resposta({
      mudancas: [comodo('sala', 5, 4), comodo('quarto', 3, 3)],
    })).orcamento;
    const teto: Mudanca = {
      tipo: 'elementos', comodo: 'sala', nome: null, incluir: ['tetos'], tirar: [],
    };
    for (const parte of [{ mudancas: [teto] }, { ignoradas: 1 }]) {
      const pdf = turno(o, resposta({ ...parte, acao: 'gerar-pdf' }), null, ['p2', 'i2']);
      expect(pdf.abrir).toBe('conta');
      const notas = ultima(pdf.orcamento)?.recusados;
      expect(notas?.[0]).toMatch(/edição avançada|não entendi/);
      expect(notas).toContain(
        'Não gerei o PDF porque parte do pedido não entrou. Se estiver certo assim, toque em Gerar PDF.',
      );
      const cotacao = turno(o, resposta({ ...parte, acao: 'cotar' }), null, ['p2', 'i2']);
      expect(cotacao.cotar).toBe(false);
      expect(cotacao.abrir).toBe('conta');
      expect(cotacao.anuncio).toContain('toque em Cotar materiais');
    }
  });

  it('C1: explica por que não há cotação quando o cliente compra tudo', () => {
    const o = turno(comQuarto().orcamento, resposta({
      mudancas: [{ tipo: 'material', quem: 'cliente', itens: 'tudo' }],
    }), null, ['p2', 'i2']).orcamento;
    const pedido = turno(o, resposta({ acao: 'cotar' }), null, ['p3', 'i3']);
    expect(pedido.cotar).toBe(false);
    expect(ultima(pedido.orcamento)?.recusados).toEqual([
      'Todo o material está por conta do cliente. Não há o que cotar.',
    ]);
  });

  it('PDF sem nada no orçamento diz o que falta', () => {
    const t = turno(vazio(), resposta({ acao: 'gerar-pdf' }));
    expect(t.abrir).toBeNull();
    expect(ultima(t.orcamento)?.recusados?.[0]).toMatch(/^Para o PDF ainda falta: /);
  });

  it('P1: gera o PDF da conta pronta, mas antes mostra qualquer aviso da própria mensagem', () => {
    const o = comQuarto().orcamento;
    const pedido = resposta({ acao: 'gerar-pdf' });
    expect(turno(o, pedido).abrir).toBe('pdf');
    const comDesconto = resposta({
      acao: 'gerar-pdf',
      mudancas: [{ tipo: 'valor-final', reais: 1 }],
    });
    expect(turno(o, comDesconto).abrir).toBe('avisos');
  });

  it('C11: os dois botões avisam da umidade e do custo sem bloquear o PDF', () => {
    const o = comQuarto().orcamento;
    const g = o.guia;
    if (!g) throw new Error('Faltou o guia do quarto');
    const obra: Orcamento = {
      ...o,
      valorFinal: 100,
      guia: {
        ...g,
        consertoAntes: false,
        comodos: g.comodos.map((c): typeof c => ({
          ...c,
          diagnostico: { ...SEM_DIAGNOSTICO, condicoes: [{ condicao: 'umidade', parte: 100 }] },
        })),
      },
    };
    function Botoes() {
      const pdf = usePdf();
      const props = { pdf, o: obra, r: calcular(obra) };
      return [
        createElement(Pdf, { ...props, key: 'total', curto: { destaque: false } }),
        createElement(Pdf, { ...props, key: 'detalhes' }),
      ];
    }
    const html = renderToStaticMarkup(createElement(Botoes));
    expect(html.match(/consertar a umidade/g)).toHaveLength(2);
    expect(html.match(/não cobre os custos/g)).toHaveLength(2);
    expect(html.match(/Gerar PDF/g)).toHaveLength(2);
    expect(html.match(/Mostrar detalhes dos custos/g)).toHaveLength(1);
    expect(html).not.toContain('disabled');
  });

  it('lista de compras só quando há serviço', () => {
    expect(turno(vazio(), resposta({ acao: 'lista-de-compras' })).abrir).toBeNull();
    const o = comQuarto().orcamento;
    expect(turno(o, resposta({ acao: 'lista-de-compras' })).abrir).toBe('lista');
  });

  it('cota o material da própria mensagem e deixa a tela pedir a cidade se faltar', () => {
    const pedido = resposta({ acao: 'cotar', mudancas: [comodo('quarto', 3, 3)] });
    const semCidade = turno(vazio(), pedido);
    expect(semCidade.orcamento.regiao).toBeNull();
    expect(semCidade.cotar).toBe(true);
    expect(ultima(semCidade.orcamento)?.recusados).toBeUndefined();
    expect(turno(comCidade(), pedido).cotar).toBe(true);
    expect(comQuarto().cotar).toBe(false);
  });

  it('só continua ao receber a cidade por escrito se a cotação estava esperando por ela', () => {
    const pedido = turno(vazio(), resposta({ mudancas: [comodo('sala', 5, 4)], acao: 'cotar' }));
    const cidade = resposta({ mudancas: [{ tipo: 'cidade', cidade: 'Cidade Fictícia', uf: 'SP' }] });
    const chegada = fecharTurno({
      o: pedido.orcamento,
      mensagem: 'Cidade Fictícia, SP',
      resposta: cidade,
      perfil,
      passo: pedido.passo,
      ids: ['p2', 'i2'],
      aguardandoCidade: true,
    });
    expect(chegada.cotar).toBe(true);
    expect(turno(pedido.orcamento, cidade).cotar).toBe(false);
  });

  it('sem material do profissional, explica por que não iniciou a cotação', () => {
    const semMaterial = turno(comCidade(), resposta({ acao: 'cotar' }));
    expect(semMaterial.cotar).toBe(false);
    expect(ultima(semMaterial.orcamento)?.recusados?.[0]).toContain('material para cotar');
    const doCliente = turno(
      comQuarto().orcamento,
      resposta({ acao: 'cotar', mudancas: [{ tipo: 'material', quem: 'cliente', itens: 'tudo' }] }),
    );
    expect(haMaterialParaCotar(calcular(doCliente.orcamento))).toBe(false);
    expect(doCliente.cotar).toBe(false);
  });
});

// Preços simulados na revisão da cotação.
const opcao = (tamanho: number, centavos: number, marcado = true): Opcao => ({
  insumoId: 'sinapi:7356',
  nome: 'Tinta',
  produto: 'Tinta acrílica da página',
  tamanho,
  preco: { centavos, origem: { tipo: 'ia', provedor: 'openai', url: null, data: '2000-01-01' } },
  loja: 'Tintas Fictícias',
  url: null,
  data: '2000-01-01',
  marcado,
  motivoDesmarcado: null,
  distanciaM: null,
});

const cotacaoDe = (...opcoes: Opcao[]): Cotacao => ({
  materiais: [{ insumoId: 'sinapi:7356', nome: 'Tinta', unidade: 'L', consumo: 16.3423, opcoes }],
  lojasNoMapa: 0, semPreco: [], avisos: [], comBaseEm: [],
  buscas: 0, tokensEntrada: 0, tokensSaida: 0,
});

const cartao = (cotacao: Cotacao, o = comQuarto().orcamento) =>
  renderToStaticMarkup(createElement(Achados, {
    o, r: calcular(o), cotacao, cidade: 'Cidade Fictícia',
    alternar: () => {}, aoUsar: () => {}, aoDescartar: () => {},
  }));

describe('cotação', () => {
  it('C6: com valor fechado mostra também o custo de material antes e depois', () => {
    const o = { ...comQuarto().orcamento, valorFinal: 100000 };
    const galao = opcao(3.6, 9000);
    const antes = calcular(o);
    const depois = calcular(aplicarPrecos(o, [galao]));
    expect(depois.total).toBe(antes.total);
    expect(depois.subtotalMateriais).not.toBe(antes.subtotalMateriais);
    const html = cartao(cotacaoDe(galao), o);
    expect(html).toContain(
      `O custo do material vai de ${dinheiro(antes.subtotalMateriais)} para ${dinheiro(depois.subtotalMateriais)}.`,
    );
    expect(cartao(cotacaoDe(galao))).not.toContain('O custo do material vai de');
  });

  it('N12: a quarta oferta continua visível ao desmarcar sem abrir Ver mais', () => {
    const quatro = [0.9, 1, 3.6, 18].map((tamanho) => opcao(tamanho, 9000));
    const original = cotacaoDe(...quatro, opcao(3.6, 10800, false));
    const html = cartao(alternarOpcao(original, 'sinapi:7356', 3));
    expect(html.match(/type="checkbox"/g)).toHaveLength(4);
    expect(html.match(/checked=""/g)).toHaveLength(3);
    expect(html).toContain('18 L');
    expect(html).toContain('Ver mais');
  });

  it('N13: mesmo sem cartão da nova busca, o passo de preços válido oferece Desfazer', () => {
    const antes = comQuarto().orcamento;
    const o = aplicarPrecos(antes, [opcao(3.6, 9000)]);
    const ia = {
      passo: { id: 'precos', antes, depois: o }, podeDesfazer: true, cotacao: null, esperando: null,
      desfazer: () => {}, alternarPreco: () => {}, usarPrecos: () => {}, descartarCotacao: () => {},
    };
    const r = calcular(o);
    expect(renderToStaticMarkup(createElement(CartaoCotacao, { o, r, ia }))).toContain('Desfazer</button>');
    const invalido = { ...ia, podeDesfazer: false };
    expect(renderToStaticMarkup(createElement(CartaoCotacao, { o, r, ia: invalido }))).toBe('');
    const usados = { ...ia, cotacao: { estado: 'usados' as const, de: 'X', para: 'Y' } };
    expect(renderToStaticMarkup(createElement(CartaoCotacao, { o, r, ia: usados }))).toContain(
      'Pronto. Confira o total e gere o PDF.',
    );
  });

  it('B6: identifica o produto de cada página', () => {
    const html = cartao(cotacaoDe(opcao(3.6, 9000), {
      ...opcao(3.6, 10800, false), produto: 'Outra tinta acrílica',
    }));
    expect(html).toContain('Tinta acrílica da página');
    expect(html).toContain('Outra tinta acrílica');
  });

  it('C6: simula a compra escolhida sem gravar e mostra até a quarta opção marcada', () => {
    const o = comQuarto().orcamento;
    const antes = structuredClone(o);
    const galao = opcao(3.6, 9000);
    const cotacao = cotacaoDe(galao);
    const de = textoDoTotal(calcular(o));
    const para = textoDoTotal(calcular(aplicarPrecos(o, [galao])));
    expect(para).not.toBe(de);
    expect(cartao(cotacao, o)).toContain(`Com estes preços o total vai de ${de} para ${para}.`);
    const sem = alternarOpcao(cotacao, galao.insumoId, 0);
    expect(cartao(sem, o)).toContain(`Com estes preços o total vai de ${de} para ${de}.`);
    expect(o).toEqual(antes);
    const quatro = [0.9, 1, 3.6, 18].map((tamanho) => ({ ...galao, tamanho }));
    const html = cartao(cotacaoDe(...quatro, opcao(3.6, 10800, false)), o);
    expect(html.match(/checked=""/g)).toHaveLength(4);
    expect(html).toContain('Ver mais');
    expect(html.match(/Confira os preços antes de comprar./g)).toHaveLength(1);
  });

  it('P2: a escolha fica na cotação ao montar o cartão outra vez', () => {
    const original = cotacaoDe(opcao(1, 9000), opcao(3.6, 9000), opcao(3.6, 10800, false));
    const mudada = alternarOpcao(original, 'sinapi:7356', 2);
    const marcadas = (c: Cotacao) => c.materiais[0]?.opcoes.map((x) => x.marcado);
    expect(marcadas(original)).toEqual([true, true, false]);
    expect(marcadas(mudada)).toEqual([true, false, true]);
    const html = cartao(mudada);
    const ultimaOpcao = html.slice(html.lastIndexOf('<input'));
    expect(ultimaOpcao).toContain('checked=""');
    expect(ultimaOpcao).toContain('108,00');
    expect(marcadas(alternarOpcao(mudada, 'sinapi:7356', 2))).toEqual([true, false, false]);
  });

  it('mostra as ofertas primeiro, arredonda unidades para cima e reúne o que faltou', () => {
    const cotacao = cotacaoDe(opcao(3.6, 9000));
    const lixa = { insumoId: 'lixa', nome: 'Lixa nº 120', unidade: 'un' as const, consumo: 2.7374 };
    cotacao.materiais.unshift({ ...lixa, opcoes: [] });
    cotacao.materiais.push({
      ...lixa, insumoId: 'fita', nome: 'Fita', opcoes: [{ ...opcao(1, 9000), insumoId: 'fita' }],
    });
    cotacao.materiais.push({
      ...lixa, insumoId: 'massa', nome: 'Massa corrida para área interna', opcoes: [],
    });
    cotacao.avisos = ['Descartei 1 preço que não deu para conferir.'];
    const html = cartao(cotacao);
    expect(html).toContain('Precisa de 16,3 L');
    expect(html).toContain('Precisa de 3 un');
    expect(html).toContain('Sem preço online (2)');
    expect(html).toContain('<li>lixa</li><li>massa corrida</li>');
    expect(html.indexOf('Precisa de 3 un')).toBeLessThan(html.indexOf('Sem preço online'));
    expect(html).toContain(cotacao.avisos[0]);
  });

  it('simplifica o aviso técnico na sugestão e preserva as ressalvas', () => {
    const antigo = 'Itens da resposta da IA ignorados por estarem fora do formato ou passarem de 30 por lista: 1.';
    expect(avisoDaSugestao(antigo)).toBe('Deixei de fora o que não consegui conferir.');
    expect(avisoDaSugestao('Confira a embalagem.')).toBe('Confira a embalagem.');
  });

  it('C9: ao chegar a cidade preserva edições e ignora a pergunta cancelada', () => {
    const inicio = vazio();
    const regiao = { cidade: 'Cidade Fictícia', uf: 'SP', coords: null };
    const cliente = { ...inicio.cliente, nome: 'Cliente Fictício' };
    const edicao = { ...inicio, cliente, valorFinal: 100000 };
    const chegada = regiaoRecebida(edicao, regiao, 'cotar');
    expect(chegada).toMatchObject({ base: { cliente, valorFinal: 100000, regiao }, cotar: true });
    expect(regiaoRecebida(edicao, regiao, 'regiao')?.cotar).toBe(false);
    expect(regiaoRecebida(edicao, regiao, null)).toBeNull();
  });

  it('cidade, UF, consumo e edição do material invalidam os preços, cliente e valor final não', () => {
    const o = comQuarto().orcamento;
    const base = premissasDaCotacao(o);
    const regiao = { cidade: 'Outra Cidade', uf: 'SP', coords: null };
    expect(premissasDaCotacao({ ...o, regiao })).not.toBe(base);
    const outraUf = { cidade: 'Cidade Fictícia', uf: 'RJ', coords: null };
    expect(premissasDaCotacao({ ...o, regiao: outraUf })).not.toBe(base);
    const maior = turno(o, resposta({ mudancas: [comodo('sala', 5, 4)] })).orcamento;
    expect(premissasDaCotacao(maior)).not.toBe(base);
    const insumos = o.insumos.map((i) => ({ ...i, nome: `${i.nome} fosco` }));
    expect(premissasDaCotacao({ ...o, insumos })).not.toBe(base);
    const cliente = { ...o.cliente, nome: 'Cliente Fictício' };
    expect(premissasDaCotacao({ ...o, cliente, valorFinal: 100000 })).toBe(base);
  });

  it('marcadas aparecem antes sem alterar a ordem original das outras', () => {
    const a = { tamanho: 1, marcado: false };
    const b = { tamanho: 18, marcado: true };
    const c = { tamanho: 18, marcado: false };
    const opcoes = [a, b, c];
    expect(ordemDasOpcoes(opcoes)).toEqual([b, a, c]);
    expect(opcoes).toEqual([a, b, c]);
  });

  it('liga só para o primeiro número do mapa e ignora telefone ausente', () => {
    expect(linkTelefone('+55 (00) 0000-0000; 0000-1111')).toBe('tel:+550000000000');
    expect(linkTelefone('não informado')).toBeNull();
  });

  it('o destaque depende das embalagens usadas e desfazer repõe as de antes', () => {
    const antes = comQuarto().orcamento;
    const origem = { tipo: 'ia', provedor: 'openai', url: null, data: '2000-01-01' } as const;
    const insumos = antes.insumos.map((i) => ({
      ...i,
      embalagens: i.embalagens.map((e) =>
        e.preco.centavos === null ? e : { ...e, preco: { ...e.preco, origem } },
      ),
    }));
    const depois = { ...antes, insumos };
    expect(temPrecoCotado(calcular(antes))).toBe(false);
    expect(temPrecoCotado(calcular(depois))).toBe(true);
    const volta = desfazerPasso(depois, { id: 'precos', antes, depois }, 'i2');
    expect(volta.insumos).toEqual(antes.insumos);
    expect(ultima(volta)?.texto).toBe('Desfiz: os preços voltaram aos de antes.');
  });
});

describe('desfazer', () => {
  it('mantém o cliente e a conversa, e deixa dito o que fez', () => {
    const primeiro = comQuarto();
    const agora = {
      ...primeiro.orcamento,
      cliente: { ...primeiro.orcamento.cliente, nome: 'Cliente Fictício' },
    };
    const passo = primeiro.passo;
    expect(passo).not.toBeNull();
    if (!passo) return;
    const volta = desfazerPasso(agora, passo, 'i9');
    expect(temConta(volta)).toBe(false);
    expect(volta.cliente.nome).toBe('Cliente Fictício');
    expect(ultima(volta)).toEqual({ id: 'i9', de: 'ia', texto: DESFEITO });
    expect(voltarObra(agora, passo.antes).conversa).toBe(agora.conversa);
  });

  it('desfaz a soma e restaura as duas áreas e a primeira medida na edição avançada', () => {
    const g = responder(novasRespostas(), 'elementos', ['muro']);
    const o = montar(vazio(), {
      ...g,
      externas: [
        { id: 'muro', elemento: 'muro', nome: 'Muro', larguraM: null, alturaM: null, areaM2: null, diagnostico: null },
        { id: 'muro-2', elemento: 'muro', nome: 'Muro 2', larguraM: null, alturaM: null, areaM2: null, diagnostico: null },
      ],
    }, perfil);
    const antes: Orcamento = {
      ...o,
      ambientes: o.ambientes.map((a) => a.id === 'muro'
        ? { ...a, medidas: { tipo: 'area', areaM2: 16 } }
        : a),
    };
    const { mudancas } = lerMudancas([
      { tipo: 'area-externa', acao: 'mudar', area: 'muro', areaM2: 6 },
    ]);
    const t = turno(antes, resposta({ mudancas }));
    expect(t.orcamento.ambientes).toEqual([
      expect.objectContaining({ id: 'muro', medidas: { tipo: 'area', areaM2: 22 } }),
    ]);
    if (!t.passo) throw new Error('Faltou o passo da soma');
    const volta = desfazerPasso(t.orcamento, t.passo, 'i9');
    expect(volta.guia).toEqual(antes.guia);
    expect(volta.ambientes).toEqual(antes.ambientes);
    expect(volta.servicos).toEqual(antes.servicos);
    expect(volta.insumos).toEqual(antes.insumos);
  });

  it('nome digitado não conta como obra mudada; respostas contam', () => {
    const o = vazio();
    expect(mudouAObra(o, { ...o, cliente: { ...o.cliente, nome: 'Cliente' } })).toBe(false);
    expect(mudouAObra(o, { ...o, guia: novasRespostas() })).toBe(true);
  });
});

describe('o que vai para a IA', () => {
  it('a mensagem nova é a última e o histórico para em 12 falas', () => {
    const conversa = Array.from({ length: 20 }, (_, i) => ({
      id: String(i),
      de: i % 2 === 0 ? ('pessoa' as const) : ('ia' as const),
      texto: `fala ${i}`,
      anotado: ['não vai'],
    }));
    const p = pedidoDaConversa({ ...comCidade(), conversa }, 'mais uma', perfil);
    expect(p.historico).toHaveLength(12);
    expect(p.historico.at(-1)).toEqual({ de: 'pessoa', texto: 'mais uma' });
    expect(p.historico[0]).toEqual({ de: 'pessoa', texto: 'fala 10' });
    expect(p.historico.at(-2)).toEqual({ de: 'ia', texto: 'O que vai pintar?' });
    expect(p.faltam.length).toBeGreaterThan(0);
    expect(JSON.stringify(p)).not.toContain('Cidade Fictícia');
  });
});

describe('linhas da conversa', () => {
  it('junta as suposições em uma frase', () => {
    expect(linhaDoSuposto(['altura de 2,60 m.', 'paredes boas'])).toBe(
      'Supus: altura de 2,60 m; paredes boas. Se não for assim, é só escrever.',
    );
  });

  it('até três, sem as opcionais nem as respondidas, primeiro o que dá a conta', () => {
    const g = { ...novasRespostas(), respondidas: ['imovel'] };
    const lista = [
      pergunta('execucao', { grupo: 'execucao' }),
      pergunta('imovel', { grupo: 'obra' }),
      pergunta('cor', { grupo: 'estado', opcional: true }),
      pergunta('perfil-diaria', { grupo: 'voce' }),
      pergunta('elementos', { grupo: 'obra' }),
      pergunta('regiao', { grupo: 'final' }),
    ];
    expect(oQueFalta(g, lista).map((p) => p.id)).toEqual([
      'elementos',
      'perfil-diaria',
      'execucao',
    ]);
    expect(andamentoDaEntrevista([{ id: 'imovel' }, { id: 'elementos' }])).toBe(
      'Faltam 2 perguntas',
    );
    // O mesmo assunto em vários cômodos é uma pergunta só.
    const porComodo = ['tamanho:quarto-1', 'tamanho:quarto-2', 'tamanho:sala-1'];
    expect(andamentoDaEntrevista(porComodo.map((id) => ({ id })))).toBe('Falta 1 pergunta');
  });

  it('nome curto com o lugar certo', () => {
    const g = comQuarto().orcamento.guia;
    expect(g).toBeDefined();
    if (!g) return;
    const rotulo = (id: string, alvo?: string) =>
      rotuloDaPergunta(g, pergunta(id, alvo === undefined ? {} : { alvo }));
    expect(rotulo('tamanho:quarto-1', 'quarto-1')).toBe('Tamanho do quarto');
    expect(rotulo('peca:grades', 'grades')).toBe('Medidas das grades');
    expect(rotulo('estado')).toBe('Estado das paredes');
    expect(rotulo('desconhecida')).toBe('Pergunta desconhecida?');
  });

  it('o PDF completo não tem o que dizer', () => {
    const o = comQuarto().orcamento;
    const r = calcular(o);
    const g = o.guia ?? novasRespostas();
    expect(faltaParaOPdf(g, [], { ...r, total: 1000 }, true)).toBeNull();
    const pendencias = [{ itemId: 'tinta', descricao: 'Tinta: falta o preço', motivo: 'preco' as const }];
    expect(faltaParaOPdf(g, [], { ...r, total: null, pendencias }, true)).toBe(
      'Para o PDF ainda falta: Tinta: falta o preço.',
    );
    expect(faltaParaOPdf(g, [], r, false)).toBe(
      'Para o PDF ainda falta: dizer o que vai pintar.',
    );
  });
});

describe('desenho do cartão', () => {
  it('C5: o teto sozinho recebe a cor do cômodo e junto das paredes fica branco', () => {
    const o = comQuarto().orcamento;
    const g = o.guia;
    const parede = o.servicos.find((s) => s.catalogoId === 'pintura-parede-interna');
    if (!g || !parede) throw new Error('Faltou a pintura do quarto');
    const guia = { ...g, comodos: g.comodos.map((c) => ({ ...c, corNova: 'Azul céu' })) };
    const teto = { ...parede, id: 'teto', catalogoId: 'pintura-teto', superficie: 'teto' as const };
    const soTeto = desenhoDaMensagem({ ...o, guia, servicos: [teto] }, ['Quarto']);
    expect(soTeto).toMatchObject({ parede: 0, corTeto: 'Azul céu' });
    expect(premissasDaCotacao({ ...o, guia })).not.toBe(premissasDaCotacao(o));
    const ambos = desenhoDaMensagem({ ...o, guia, servicos: [parede, teto] }, ['Quarto']);
    expect(ambos).toMatchObject({ corNova: 'Azul céu', corTeto: 'branca' });
  });

  it('mostra o cômodo citado nas frases', () => {
    const o = turno(
      comCidade(),
      resposta({ mudancas: [comodo('quarto', 3, 3), comodo('sala', 5, 4)] }),
    ).orcamento;
    expect(desenhoDaMensagem(o, ['Sala: 5 × 4 m'])?.parede).toBeGreaterThan(0);
    expect(desenhoDaMensagem(vazio(), ['Cidade: X'])).toBeNull();
  });
});

describe('Enter', () => {
  const tecla = { key: 'Enter', shiftKey: false, isComposing: false };

  it('envia no computador e quebra linha no celular', () => {
    expect(enviaComEnter(tecla, false)).toBe(true);
    expect(enviaComEnter(tecla, true)).toBe(false);
    expect(enviaComEnter({ ...tecla, shiftKey: true }, false)).toBe(false);
    expect(enviaComEnter({ ...tecla, isComposing: true }, false)).toBe(false);
  });
});

it('pergunta a equipe e a cobrança depois do acesso e antes da compra de materiais', () => {
  const o = novoOrcamento('2026-12-29');
  const ids = filaDaEntrevista(o, perfil).map(p => p.id);
  expect(ids.slice(ids.indexOf('execucao'), ids.indexOf('materiais') + 1))
    .toEqual(['execucao', 'perfil-ajudante', 'modalidade', 'materiais']);
  const guia = responder(novasRespostas(), 'perfil-ajudante', null);
  expect(filaDaEntrevista({ ...o, guia }, perfil).some(p => p.grupo === 'voce')).toBe(false);
});

it('reabre o diagnóstico de um muro com respostas de alvenaria', () => {
  const guia = responder(novasRespostas(), 'elementos', ['muro']);
  const o = { ...vazio(), guia };
  const fila = filaDaEntrevista(o, perfil);
  const muro = fila.find(p => p.id.startsWith('estado:'));
  expect(muro).toBeDefined();
  const conversa = falasDaEntrevista({ ...o, conversa: [{
    id: 'ultima', de: 'ia', texto: '', perguntaId: muro!.id,
    pergunta: 'Muro: como está?', respostas: ['Boa', 'Com ferrugem'],
  }] }, fila);
  expect(conversa.at(-1)?.respostas).toEqual([
    'Pintura em bom estado', 'Sem pintura', 'Descascando', 'Mofo', 'Umidade',
  ]);
});
