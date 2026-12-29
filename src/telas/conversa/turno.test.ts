// O fechamento de cada mensagem da conversa. Perfil, cidade, nomes e medidas são FICTÍCIOS.
import { describe, expect, it } from 'vitest';
import { calcular } from '../../calculo';
import type { Mudanca } from '../../guia/mudancas';
import { novasRespostas, type Pergunta } from '../../guia/perguntas';
import type { RespostaConversa } from '../../ia/conversa';
import { aplicarRegiao, novoOrcamento } from '../../padroes';
import type { Orcamento, PerfilProfissional } from '../../tipos';
import {
  DESFEITO,
  alternarOpcao,
  desenhoDaMensagem,
  desfazerPasso,
  enviaComEnter,
  faltaParaOPdf,
  fecharTurno,
  haMaterialParaCotar,
  linhaDoQueFalta,
  linhaDoSuposto,
  linkTelefone,
  mudouAObra,
  oQueFalta,
  ordemDasOpcoes,
  pedidoDaConversa,
  premissasDaCotacao,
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
  tetoM2: null,
  porte: null,
  portas: null,
  janelas: null,
  azulejoAteM: null,
});

const resposta = (extra: Partial<RespostaConversa> = {}): RespostaConversa => ({
  texto: 'Anotado.',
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

describe('uma mensagem', () => {
  it('grava as duas falas, o que foi anotado e o passo que se desfaz', () => {
    const t = turno(
      vazio(),
      resposta({ mudancas: [comodo('quarto', 3, 3)], suposicoes: ['altura de 2,60 m'] }),
    );
    expect(t.orcamento.conversa?.map((m) => [m.id, m.de])).toEqual([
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
    expect(ultima(t.orcamento)).toEqual({ id: 'i2', de: 'ia', texto: 'Está no resumo.' });
    expect(t.passo).toBe(primeiro.passo);
    expect(mudouAObra(primeiro.orcamento, t.orcamento)).toBe(false);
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
    expect(t.orcamento.conversa).toHaveLength(4);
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
  it('PDF sem nada no orçamento diz o que falta', () => {
    const t = turno(vazio(), resposta({ acao: 'gerar-pdf' }));
    expect(t.abrir).toBeNull();
    expect(ultima(t.orcamento)?.recusados?.[0]).toMatch(/^Para o PDF ainda falta: /);
  });

  it('PDF com a conta completa abre a proposta', () => {
    const o = comQuarto().orcamento;
    const t = turno(o, resposta({ acao: 'gerar-pdf' }), null, ['p2', 'i2']);
    expect(t.abrir).toBe(calcular(o).total === null ? null : 'proposta');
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
      resposta({ acao: 'cotar', mudancas: [{ tipo: 'material', quem: 'cliente' }] }),
    );
    expect(haMaterialParaCotar(calcular(doCliente.orcamento))).toBe(false);
    expect(doCliente.cotar).toBe(false);
  });
});

describe('cotação', () => {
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
    const novas = alternarOpcao([true, true, false], opcoes, 2);
    expect(novas).toEqual([true, false, true]);
    expect(alternarOpcao(novas, opcoes, 2)).toEqual([true, false, false]);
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
    expect(p.historico[0]).toEqual({ de: 'ia', texto: 'fala 9' });
    expect(p.faltam.length).toBeGreaterThan(0);
    expect(JSON.stringify(p)).not.toContain('Cidade Fictícia');
  });
});

describe('linhas da conversa', () => {
  it('junta as suposições em uma frase e omite a linha se não faltar nada', () => {
    expect(linhaDoSuposto(['altura de 2,60 m.', 'paredes boas'])).toBe(
      'Supus: altura de 2,60 m; paredes boas. Se não for assim, é só escrever.',
    );
    expect(linhaDoQueFalta(novasRespostas(), [])).toBeNull();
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
    expect(linhaDoQueFalta(g, lista)).toBe(
      'Ainda falta: o que pintar, sua diária, como é trabalhar lá.',
    );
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
