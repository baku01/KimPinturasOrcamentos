// Frases de pintor já convertidas em mudanças. Perfil, cidade e medidas são FICTÍCIOS.
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { calcular } from '../calculo';
import { listaDeCompras, textoDaLista } from '../compras';
import { INSTRUCOES_CONVERSA } from '../ia/conversa';
import { aplicarRegiao, novoOrcamento } from '../padroes';
import { gerarPdf, gerarPdfLista, montarDocumento, montarLista } from '../pdf';
import type { Orcamento, PerfilProfissional, Servico } from '../tipos';
import { verificar } from './consistencia';
import { pinturaDoComodo } from './diagnostico';
import {
  filaDaEntrevista,
  marcarPesquisa,
  pesquisaFeita,
  pular,
  supostasDoPulo,
} from './entrevista';
import { comAlturaSuposta } from './medidas';
import { montar } from './montar';
import { aplicarMudancas, lerMudancas, mudanca, obraParaIA, type Mudanca } from './mudancas';
import { MEDIDA_DITA, PULADA, novasRespostas, perguntas, proxima, responder, respostaEmTexto, superficiesUmidas } from './perguntas';
import type { Condicao, RespostasGuia, TipoComodo } from './tipos';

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

// --- Montagem das mudanças, como a IA as devolve: todos os campos, null no que não disse ---

type De<T extends Mudanca['tipo']> = Extract<Mudanca, { tipo: T }>;

const comodo = (tipo: TipoComodo, extra: Partial<De<'comodo'>> = {}): Mudanca => ({
  tipo: 'comodo',
  acao: 'incluir',
  comodo: tipo,
  nome: null,
  quantidade: null,
  comprimentoM: null,
  larguraM: null,
  alturaM: null,
  paredesM2: null,
  tetoM2: null,
  pisoM2: null,
  porte: null,
  portas: null,
  janelas: null,
  azulejoAteM: null,
  ...extra,
});

const medido = (tipo: TipoComodo, comprimentoM: number, larguraM: number): Mudanca =>
  comodo(tipo, { comprimentoM, larguraM });

const estado = (condicoes: Condicao[], extra: Partial<De<'estado'>> = {}): Mudanca => ({
  tipo: 'estado',
  onde: 'paredes',
  comodo: null,
  nome: null,
  area: null,
  condicoes,
  tirar: [],
  parte: null,
  brilho: null,
  liso: null,
  horasBuracos: null,
  ...extra,
});

const cor = (extra: Partial<De<'cor'>>): Mudanca => ({
  tipo: 'cor',
  comodo: null,
  nome: null,
  area: null,
  corNova: null,
  transicao: null,
  ...extra,
});

const demaos = (quantas: number, extra: Partial<De<'demaos'>> = {}): Mudanca => ({
  tipo: 'demaos',
  superficie: 'paredes',
  comodo: null,
  nome: null,
  demaos: quantas,
  ...extra,
});

const equipe = (extra: Partial<De<'equipe'>>): Mudanca => ({
  tipo: 'equipe',
  diariaReais: null,
  ajudantes: null,
  diariaAjudanteReais: null,
  transporteReais: null,
  alimentacaoReais: null,
  ...extra,
});

const portas: De<'peca'> = {
  tipo: 'peca',
  acao: 'incluir',
  peca: 'portas',
  quantidade: 4,
  material: 'madeira',
  acabamento: 'verniz',
  estado: null,
  forma: null,
  larguraM: null,
  alturaM: null,
};

const muro: De<'area-externa'> = {
  tipo: 'area-externa',
  acao: 'incluir',
  area: 'muro',
  larguraM: 12,
  alturaM: 2,
  areaM2: null,
  nome: null,
  novoNome: null,
  material: null,
  estadoPeca: null,
  acabamento: null,
  separada: null,
};

const cliente: De<'material'> = { tipo: 'material', quem: 'cliente', itens: 'tudo' };
const ambos: De<'elementos'> = {
  tipo: 'elementos',
  incluir: ['paredes-internas', 'tetos'],
  tirar: [],
  nome: null,
  comodo: null,
};
const fechado: Mudanca = { tipo: 'valor-final', reais: 2500 };

// --- Ajudas -------------------------------------------------------------------------------

const vazio = (): Orcamento =>
  aplicarRegiao(novoOrcamento('2000-01-01'), {
    cidade: 'Cidade Fictícia',
    uf: 'SP',
    coords: null,
  });

const aplicar = (m: Mudanca[], o: Orcamento = vazio()) => aplicarMudancas(o, m, perfil);

/** O quarto 3 × 3 e a sala 5 × 4 já anotados. */
const casa = (...mais: Mudanca[]): Orcamento =>
  aplicar([medido('quarto', 3, 3), medido('sala', 5, 4), ...mais]).orcamento;

const doLugar = (o: Orcamento, ambienteId: string, catalogoId: string): Servico | undefined =>
  o.servicos.find((s) => s.ambienteId === ambienteId && s.catalogoId === catalogoId);

const servicos = (o: Orcamento): string[] =>
  o.servicos
    .map((s) =>
      [s.ambienteId, s.superficie, s.catalogoId, s.demaos, s.parteArea, s.fatorHoras].join('|'),
    )
    .sort();

/** O que vale no orçamento, sem os ids sorteados. */
const resumo = (o: Orcamento) => ({
  ambientes: o.ambientes.map((a) => [a.id, a.nome, a.medidas]).sort(),
  servicos: servicos(o),
  equipe: o.equipe,
  valorFinal: o.valorFinal ?? null,
  materiaisPor: o.materiaisPor,
  recomendado: calcular(o).recomendado,
});

const guiado = (respostas: [string, unknown][]): Orcamento => {
  const r = respostas.reduce<RespostasGuia>(
    (atual, [id, valor]) => responder(atual, id, valor),
    novasRespostas(),
  );
  return montar(vazio(), r, perfil);
};

describe('entrevista', () => {
  const novo = () => novoOrcamento('2000-01-01');
  const semPerfil = { ...perfil, diaria: null, transporteDia: 0, alimentacaoDia: 0 };
  const cidade: Mudanca = { tipo: 'cidade', cidade: 'Cidade Fictícia', uf: 'SP' };
  const profissional: Mudanca = { ...cliente, quem: 'profissional' };
  const fila = (o: Orcamento) => filaDaEntrevista(o, null).map((p) => p.id);

  const percorrer = (passos: [string, Mudanca][]) => {
    let o = novo();
    for (const [id, m] of passos) {
      expect(fila(o)[0]).toBe(id);
      const volta = aplicarMudancas(o, [m], semPerfil);
      expect(volta.recusadas).toEqual([]);
      o = volta.orcamento;
      expect(fila(o)).not.toContain(id);
    }
    expect(fila(o)).toEqual([]);
  };
  const equipeEMaterial: [string, Mudanca][] = [
    ['perfil-diaria', equipe({ diariaReais: 200 })],
    ['perfil-ajudante', equipe({ ajudantes: 0 })],
    ['perfil-gastos', equipe({ transporteReais: 10, alimentacaoReais: 20 })],
    ['modalidade', { tipo: 'modalidade', modalidade: 'diaria' }],
    ['materiais', profissional],
    ['regiao', cidade],
  ];

  it('percorre um apartamento, com paredes e teto, só com mudanças', () => {
    percorrer([
      ['elementos', ambos],
      ['imovel', { tipo: 'imovel', imovel: 'apartamento' }],
      ['comodos', comodo('cozinha')],
      ['tamanho:cozinha-1', comodo('cozinha', { acao: 'mudar', comprimentoM: 4, larguraM: 3 })],
      ['vaos:cozinha-1', comodo('cozinha', { acao: 'mudar', portas: 1, janelas: 2 })],
      ['azulejo:cozinha-1', comodo('cozinha', { acao: 'mudar', azulejoAteM: 1.5 })],
      ['estado', estado(['descascando'])],
      ['parte', estado([], { parte: '25' })],
      ['teto', estado(['mofo'], { onde: 'teto' })],
      ['parte-teto', estado([], { onde: 'teto', parte: 'pontos' })],
      ['cor', cor({ transicao: 'escura-clara' })],
      ['moveis', { tipo: 'moveis', moveis: 'poucos', horas: null }],
      ['proteger', { tipo: 'piso', areaM2: null, proteger: true }],
      ['execucao', { tipo: 'execucao', execucao: 'normal' }],
      ...equipeEMaterial,
    ]);
  });

  it('percorre uma casa com fachada, portas e piso, só com mudanças', () => {
    percorrer([
      ['elementos', { ...ambos, incluir: ['fachada', 'portas', 'pisos'] }],
      ['imovel', { tipo: 'imovel', imovel: 'casa' }],
      ['area:fachada', { ...muro, acao: 'mudar', area: 'fachada' }],
      ['peca:portas', portas],
      ['piso', { tipo: 'piso', areaM2: 20, proteger: null }],
      ['estado:fachada', estado(['conservada'], { onde: 'fora', area: 'fachada' })],
      ['cor:fachada', cor({ area: 'fachada', transicao: 'parecida' })],
      ['execucao', { tipo: 'execucao', execucao: 'dificil' }],
      ['andaime', { tipo: 'andaime', precisa: true, alturaM: 4, meses: 1 }],
      ...equipeEMaterial,
    ]);
  });

  it('não pergunta o perfil guardado, as opcionais nem o conserto da umidade', () => {
    const o = casa(estado(['umidade', 'buracos']), cor({ transicao: 'viva' }));
    const ids = filaDaEntrevista(o, perfil).map((p) => p.id);
    expect(ids).toEqual([
      'elementos', 'imovel', 'vaos:quarto-1', 'vaos:sala-1', 'parte', 'moveis', 'proteger',
      'execucao', 'perfil-ajudante', 'modalidade', 'materiais',
    ]);
  });

  it('a cidade sai se o cliente compra tudo e volta se o profissional compra tinta', () => {
    const o = aplicar([portas], novo()).orcamento;
    expect(fila(o).slice(-2)).toEqual(['materiais', 'regiao']);
    const dele = aplicar([cliente], o).orcamento;
    expect(fila(dele)).not.toContain('regiao');
    const tinta = aplicar([{ ...cliente, quem: 'profissional', itens: 'tinta' }], dele).orcamento;
    expect(fila(tinta)).toContain('regiao');
    expect(fila(aplicar([cidade], tinta).orcamento)).not.toContain('regiao');
  });

  it('pular tudo ainda exige o que pintar e os cômodos se não há nenhum', () => {
    let o = novo();
    const guia = pular(novasRespostas(), fila(o));
    o = montar(o, guia, semPerfil);
    expect(fila(o)).toEqual(['elementos']);
    const dentro = aplicarMudancas(o, [ambos], semPerfil).orcamento;
    const g = pular(dentro.guia ?? novasRespostas(), fila(dentro));
    expect(fila(montar(dentro, g, semPerfil))).toEqual(['comodos']);
  });

  it('fechar usa o tamanho médio e os padrões sem inventar diária ou cidade', () => {
    const elementos = responder(novasRespostas(), 'elementos', ambos.incluir);
    const guia = responder(elementos, 'comodos', { sala: 1 });
    const base = { ...novo(), guia };
    const g = pular(guia, fila(base));
    const fechado = montar(base, g, semPerfil);
    expect(fila(fechado)).toEqual([]);
    expect(fechado.regiao).toBeNull();
    expect(fechado.equipe?.voce).toBeNull();
    expect(calcular(fechado).total).toBeNull();
    expect(g).toMatchObject({
      materiais: 'profissional', execucao: 'normal', moveis: 'vazio', protegerPiso: false,
    });
    expect(g.comodos[0]?.tamanho).toEqual({ modo: 'olho', referencia: 'sala-m' });
    expect(fechado.ambientes[0]?.incerteza).toBeDefined();
    const tamanho = filaDaEntrevista(base, null).find((p) => p.tipo === 'tamanho');
    expect(tamanho && respostaEmTexto(g, tamanho)).toContain('Sala média');
    expect(g.respondidas).not.toContain('tamanho:sala-1');
    expect(guia.comodos[0]?.tamanho).toBeNull();
  });

  it('pular sobrevive a outra resposta e deixa o botão aberto até responder', () => {
    const paredes = responder(novasRespostas(), 'elementos', ['paredes-internas']);
    const r = pular(paredes, ['imovel']);
    const g = responder(r, 'elementos', ['paredes-internas', 'portas']);
    expect(fila({ ...novo(), guia: g })).not.toContain('imovel');
    expect(proxima(g, { perfil, temRegiao: false })?.id).toBe('imovel');
    const resposta = responder(g, 'imovel', 'casa');
    expect(resposta.respondidas).not.toContain(PULADA + 'imovel');
    expect(resposta.respondidas).toContain('imovel');
  });

  it('responder diária e cidade pela conversa retira as marcas das puladas', () => {
    const guia = pular(novasRespostas(), ['perfil-diaria', 'regiao']);
    const o = montar(novo(), guia, semPerfil);
    const volta = aplicarMudancas(o, [cidade, equipe({ diariaReais: 200 })], semPerfil).orcamento;
    expect(volta.guia?.respondidas.some((id) => id.startsWith(PULADA))).toBe(false);
    expect(fila(volta)).not.toContain('perfil-diaria');
    expect(fila(volta)).not.toContain('regiao');
  });

  it('a pergunta pulada acompanha a renumeração e sai com o cômodo', () => {
    const o = aplicar([comodo('quarto', { quantidade: 2 })]).orcamento;
    const g = pular(o.guia ?? novasRespostas(), ['vaos:quarto-2']);
    const tirar = comodo('quarto', { acao: 'tirar', nome: 'Quarto 1' });
    const um = aplicar([tirar], montar(o, g, perfil)).orcamento;
    expect(um.guia?.respondidas).toContain(PULADA + 'vaos:quarto-1');
    const fora = aplicar([tirar], um).orcamento;
    expect(fora.guia?.respondidas).not.toContain(PULADA + 'vaos:quarto-1');
    expect(fila(aplicar([comodo('quarto')], fora).orcamento)).toContain('vaos:quarto-1');
  });

  it('confirmar a transição de cor que já valia no cômodo responde à pergunta', () => {
    const o = casa(estado(['conservada'], { comodo: 'sala' }));
    expect(fila(o)).toContain('cor:sala-1');
    const igual = cor({ comodo: 'sala', transicao: 'parecida' });
    expect(fila(aplicar([igual], o).orcamento)).not.toContain('cor:sala-1');
    const sala = aplicar([medido('sala', 3, 4), estado(['conservada'])]).orcamento;
    expect(fila(sala)).toContain('cor');
    expect(fila(aplicar([igual], sala).orcamento).some((id) => id.startsWith('cor'))).toBe(false);
  });

  it('a marca de pesquisa é única e fica só neste orçamento após remontar', () => {
    const o = aplicar([medido('sala', 4, 3)], novo()).orcamento;
    const marcado = marcarPesquisa(o);
    expect(pesquisaFeita(o)).toBe(false);
    expect(pesquisaFeita(marcado)).toBe(true);
    expect(marcarPesquisa(marcado)).toBe(marcado);
    const alterado = aplicar([medido('quarto', 3, 3), cidade], marcado).orcamento;
    expect(pesquisaFeita(alterado)).toBe(true);
    expect(pesquisaFeita(novo())).toBe(false);
  });

  it('só abre a entrevista sem guia se ainda não há serviços', () => {
    expect(fila(novo())[0]).toBe('elementos');
    expect(fila({ ...casa(), guia: undefined })).toEqual([]);
  });

  it('marcar a pesquisa só cria um guia se não há serviços', () => {
    const avancado = { ...casa(), guia: undefined };
    expect(marcarPesquisa(avancado)).toBe(avancado);
    // "Desfazer" a primeira mensagem volta a um orçamento sem guia: a marca não pode sumir.
    expect(pesquisaFeita(marcarPesquisa(novo()))).toBe(true);
  });

  const comPulo = (o: Orcamento, ids: string[]): Orcamento =>
    montar(o, pular(o.guia ?? novasRespostas(), ids), perfil);
  const idsDa = (o: Orcamento) => filaDaEntrevista(o, perfil).map((p) => p.id);

  it('com ajudante sem diária, a fila pergunta a diária dele até responder ou pular', () => {
    const o = casa(equipe({ ajudantes: 1 }));
    expect(filaDaEntrevista(o, perfil).find((p) => p.id === 'perfil-ajudante')).toMatchObject({
      texto: 'Qual a diária do ajudante?', opcoes: [],
    });
    const dita = aplicar([equipe({ diariaAjudanteReais: 90 })], o).orcamento;
    expect(idsDa(dita)).not.toContain('perfil-ajudante');
    const fora = comPulo(o, ['perfil-ajudante']);
    expect(idsDa(fora)).not.toContain('perfil-ajudante');
    expect(calcular(fora).pendencias.map((p) => p.itemId)).toContain('ajudante');
    expect(supostasDoPulo(o.guia ?? novasRespostas(), ['perfil-ajudante'])).toEqual([]);
  });

  it('pergunta um gasto por vez, aceita zero e pula os dois que faltarem', () => {
    const gastos = (o: Orcamento) =>
      filaDaEntrevista(o, null).filter((p) => p.id === 'perfil-gastos').map((p) => p.texto);
    const transporte = 'Quanto gasta por dia com transporte?';
    const alimentacao = 'E com alimentação, quanto por dia?';
    expect(gastos(novo())).toEqual([transporte]);
    const um = aplicarMudancas(novo(), [equipe({ transporteReais: 0 })], semPerfil).orcamento;
    expect(gastos(um)).toEqual([alimentacao]);
    const dois = aplicarMudancas(um, [equipe({ alimentacaoReais: 30 })], semPerfil).orcamento;
    expect(gastos(dois)).toEqual([]);

    const guia = um.guia ?? novasRespostas();
    expect(supostasDoPulo(guia, ['perfil-gastos'])).toEqual(['sem gasto com alimentação']);
    expect(gastos({ ...um, guia: pular(guia, ['perfil-gastos']) })).toEqual([]);
    expect(gastos({ ...novo(), guia: pular(novasRespostas(), ['perfil-gastos']) })).toEqual([]);
    // O formulário dos botões responde os dois de uma vez.
    expect(gastos({ ...um, guia: responder(guia, 'perfil-gastos', null) })).toEqual([]);
  });

  it('o pulo não supõe ajudante guardado no perfil e diz o gasto que a conta usa', () => {
    const pulando = (p: PerfilProfissional) => {
      const o = aplicarMudancas(novo(), [medido('sala', 4, 3)], p).orcamento;
      const ids = filaDaEntrevista(o, p)
        .map((q) => q.id)
        .filter((id) => id === 'perfil-ajudante' || id === 'perfil-gastos');
      const guia = o.guia ?? novasRespostas();
      const { equipe } = montar(o, pular(guia, ids), p);
      return { equipe, supostas: supostasDoPulo(guia, ids, equipe) };
    };
    const zero = { transporteDia: 0, alimentacaoDia: 0, ajudantes: 1 };

    // Um perfil antigo guardava quantos ajudantes: agora isso se responde em cada obra.
    const comASua = pulando({ ...perfil, ...zero, diaria: 30000, diariaAjudante: null });
    expect(comASua.equipe?.outros).toEqual([]);
    expect(comASua.supostas).toEqual(['sem ajudante']);

    // Perfil sem a sua diária: o app pergunta tudo, mas a conta usa o que está guardado.
    const semASua = pulando({
      ...perfil, ...zero, diaria: null, transporteDia: 5000, diariaAjudante: 15000,
    });
    expect(semASua.equipe).toMatchObject({
      transporteDia: 5000, alimentacaoDia: 0, outros: [],
    });
    expect(semASua.supostas).toEqual([
      'R$ 50,00 por dia de transporte',
      'sem gasto com alimentação',
      'sem ajudante',
    ]);
  });

  it('com um cômodo diferente, o pulo diz para quem vale o geral', () => {
    const paredes = casa(estado(['descascando'], { comodo: 'quarto', parte: '25' }));
    expect(supostasDoPulo(paredes.guia ?? novasRespostas(), ['estado', 'cor'])).toEqual([
      'Sala: paredes em bom estado',
      'Sala: cor parecida com a de hoje (2 demãos)',
    ]);
    const teto = casa(ambos, estado(['mofo'], { onde: 'teto', comodo: 'quarto' }));
    expect(supostasDoPulo(teto.guia ?? novasRespostas(), ['teto'])).toEqual([
      'Sala: teto em bom estado',
    ]);
  });

  it('a cor pulada continua pulada quando o cômodo ganha um estado só dele', () => {
    const o = comPulo(aplicar([medido('quarto', 3, 3)]).orcamento, ['cor']);
    const descascando = estado(['descascando'], { comodo: 'quarto', parte: '25' });
    const depois = aplicar([descascando], o).orcamento;
    expect(idsDa(depois).filter((id) => id.startsWith('cor'))).toEqual([]);
  });

  it('o pulado no cômodo continua pulado quando ele vira o único, pelos botões', () => {
    const o = casa(estado(['conservada'], { comodo: 'sala' }));
    const guia = pular(o.guia ?? novasRespostas(), ['cor:sala-1']);
    const so = responder(guia, 'comodos', { sala: 1 });
    expect(so.respondidas).toContain(PULADA + 'cor');
  });

  it('pular antes de tirar outro cômodo acerta o cômodo certo', () => {
    const tres = aplicar([comodo('quarto', { quantidade: 3 })]).orcamento;
    const o = comPulo(tres, ['tamanho:quarto-2']);
    const dois = aplicar([comodo('quarto', { acao: 'tirar', nome: 'Quarto 1' })], o).orcamento;
    expect(idsDa(dois)).not.toContain('tamanho:quarto-1');
    expect(idsDa(dois)).toContain('tamanho:quarto-2');
  });

  it('o pulo diz tudo o que assumiu e mexe no preço, junto por assunto', () => {
    const entram = [comodo('quarto'), comodo('cozinha')];
    const o = aplicarMudancas(novo(), entram, semPerfil).orcamento;
    const guia = o.guia ?? novasRespostas();
    const ids = fila(o);
    const supostas = supostasDoPulo(guia, ids);
    const esperadas = [
      'vai pintar só paredes de dentro',
      'Quarto: tamanho no olho (quarto médio)',
      'Cozinha: tamanho no olho (cozinha média)',
      '1 porta e 1 janela em cada cômodo',
      'Cozinha: sem azulejo',
      'paredes em bom estado',
      'cor parecida com a de hoje (2 demãos)',
      'lugar sem móveis',
      'sem proteção de piso',
      'acesso normal',
      'sem ajudante',
      'sem gasto com transporte e alimentação',
      'você compra o material',
    ];
    expect(supostas).toEqual(expect.arrayContaining(esperadas));
    expect(supostas).toHaveLength(esperadas.length);
    expect(supostasDoPulo(pular(guia, ids), ids)).toEqual([]);

    const dentro = responder(novasRespostas(), 'elementos', ambos.incluir);
    const teto = responder(dentro, 'comodos', { sala: 1 });
    const fachada = responder(teto, 'elementos', [...ambos.incluir, 'fachada']);
    expect(supostasDoPulo(fachada, ['teto', 'andaime'])).toEqual([
      'teto em bom estado',
      'sem andaime',
    ]);
  });

  it('só o pé-direito não responde o tamanho, nem desfaz o pulo', () => {
    const altura = aplicar([comodo('quarto', { alturaM: 2.6 })]).orcamento;
    expect(idsDa(altura)).toContain('tamanho:quarto-1');
    const porte = aplicar([comodo('quarto', { porte: 'grande', alturaM: 2.6 })]).orcamento;
    expect(idsDa(porte)).not.toContain('tamanho:quarto-1');
    const mudarAltura = comodo('quarto', { acao: 'mudar', alturaM: 2.8 });
    expect(idsDa(aplicar([mudarAltura], porte).orcamento)).not.toContain('tamanho:quarto-1');
    const pulado = comPulo(aplicar([comodo('quarto')]).orcamento, ['tamanho:quarto-1']);
    expect(idsDa(aplicar([mudarAltura], pulado).orcamento)).not.toContain('tamanho:quarto-1');
  });

  it('citar cômodos não responde o que pintar; dizer ou pular responde', () => {
    const o = aplicar([comodo('quarto'), comodo('sala')], novo()).orcamento;
    expect(o.guia?.elementos).toEqual(['paredes-internas']);
    expect(fila(o)).toContain('elementos');
    const paredes = { ...ambos, incluir: ['paredes-internas' as const] };
    expect(fila(aplicar([paredes], o).orcamento)).not.toContain('elementos');
    expect(fila(aplicar([portas], o).orcamento)).not.toContain('elementos');
    const pulado = { ...o, guia: pular(o.guia ?? novasRespostas(), ['elementos']) };
    expect(fila(pulado)).not.toContain('elementos');
  });

  it('a equipe dita num orçamento avançado não abre a entrevista', () => {
    const avancado = { ...casa(), guia: undefined };
    const dito = aplicar([equipe({ diariaReais: 300 })], avancado).orcamento;
    expect(dito.guia).toBeDefined();
    expect(filaDaEntrevista(dito, perfil)).toEqual([]);
  });

  it('a marca preserva a conta e a lista de compras com ou sem guia', () => {
    const duasCores = casa(
      cor({ comodo: 'sala', corNova: 'azul' }),
      cor({ comodo: 'quarto', corNova: 'areia' }),
    );
    for (const o of [duasCores, { ...duasCores, guia: undefined }]) {
      const antes = calcular(o);
      const lista = listaDeCompras(o, antes);
      const marcado = marcarPesquisa(o);
      const depois = calcular(marcado);
      expect(depois).toEqual(antes);
      expect(listaDeCompras(marcado, depois)).toEqual(lista);
    }
  });
});

// --- Frases -------------------------------------------------------------------------------

interface Frase {
  frase: string;
  antes: Mudanca[];
  mudancas: Mudanca[];
  feitas: string[];
  conferir: (o: Orcamento) => void;
}

const QUARTO_E_SALA = [medido('quarto', 3, 3), medido('sala', 5, 4)];

const FRASES: Frase[] = [
  {
    frase: 'quarto 3x3 e sala 5x4, descascando num canto',
    antes: [],
    mudancas: [...QUARTO_E_SALA, estado(['descascando'], { parte: 'pontos' })],
    feitas: ['Quarto: 3 × 3 m', 'Sala: 5 × 4 m', 'Paredes: descascando em alguns pontos'],
    conferir: (o) => {
      expect(o.ambientes.map((a) => a.nome)).toEqual(['Quarto', 'Sala']);
      expect(doLugar(o, 'quarto-1', 'raspagem')?.parteArea).toBe(0.05);
      expect(doLugar(o, 'sala-1', 'raspagem')?.parteArea).toBe(0.05);
    },
  },
  {
    frase: 'tira a cozinha',
    antes: [medido('quarto', 3, 3), medido('cozinha', 3, 2)],
    mudancas: [comodo('cozinha', { acao: 'tirar' })],
    feitas: ['Cozinha saiu'],
    conferir: (o) => {
      expect(o.ambientes.map((a) => a.id)).toEqual(['quarto-1']);
      expect(o.servicos.every((s) => s.ambienteId === 'quarto-1')).toBe(true);
    },
  },
  {
    frase: 'na verdade a sala é 6 por 4',
    antes: QUARTO_E_SALA,
    mudancas: [comodo('sala', { acao: 'mudar', nome: 'a sala', comprimentoM: 6, larguraM: 4 })],
    feitas: ['Sala: 6 × 4 m'],
    conferir: (o) => {
      const sala = o.ambientes.find((a) => a.id === 'sala-1');
      expect(sala?.medidas).toMatchObject({ comprimentoM: 6, larguraM: 4 });
      expect(o.ambientes).toHaveLength(2);
    },
  },
  {
    frase: 'o teto do banheiro tá mofado',
    antes: [medido('quarto', 3, 3), medido('banheiro', 2, 1.5)],
    mudancas: [estado(['mofo'], { onde: 'teto', comodo: 'banheiro' })],
    feitas: ['Banheiro, teto: mofo'],
    conferir: (o) => {
      expect(doLugar(o, 'banheiro-1', 'tratamento-mofo')?.superficie).toBe('teto');
      expect(doLugar(o, 'quarto-1', 'tratamento-mofo')).toBeUndefined();
      expect(doLugar(o, 'quarto-1', 'pintura-teto')).toBeDefined();
      expect(
        o.servicos.filter((s) => s.catalogoId === 'tratamento-mofo' && s.superficie === 'paredes'),
      ).toEqual([]);
    },
  },
  {
    frase: 'pinta a sala de verde sálvia, 3 demãos',
    antes: QUARTO_E_SALA,
    mudancas: [cor({ comodo: 'sala', corNova: 'verde sálvia' }), demaos(3, { comodo: 'sala' })],
    feitas: ['Sala: Verde sálvia', 'Sala: 3 demãos (paredes)'],
    conferir: (o) => {
      expect(o.guia?.comodos.map((c) => c.corNova)).toEqual([undefined, 'Verde sálvia']);
      expect(doLugar(o, 'sala-1', 'pintura-parede-interna')?.demaos).toBe(3);
      expect(doLugar(o, 'quarto-1', 'pintura-parede-interna')?.demaos).toBe(2);
    },
  },
  {
    frase: 'o cliente compra todo o material',
    antes: QUARTO_E_SALA,
    mudancas: [cliente],
    feitas: ['O cliente compra todo o material.'],
    conferir: (o) => {
      expect(o.materiaisPor).toBe('cliente');
      expect(o.insumos.every((i) => i.fornecedor === 'cliente')).toBe(true);
    },
  },
  {
    frase: 'quero ganhar 300 por dia e levo um ajudante a 150',
    antes: QUARTO_E_SALA,
    mudancas: [equipe({ diariaReais: 300, ajudantes: 1, diariaAjudanteReais: 150 })],
    feitas: ['Sua diária: R$ 300,00', 'Ajudantes: 1 a R$ 150,00 por dia'],
    conferir: (o) => {
      expect(o.equipe?.voce).toBe(30000);
      expect(o.equipe?.outros).toEqual([
        { id: 'ajudante', funcao: 'ajudante', quantidade: 1, diaria: 15000 },
      ]);
    },
  },
  {
    frase: 'fecha em 2.500',
    antes: QUARTO_E_SALA,
    mudancas: [fechado],
    feitas: ['Valor fechado: R$ 2.500,00'],
    conferir: (o) => expect(o.valorFinal).toBe(250000),
  },
  {
    frase: '4 portas de madeira com verniz',
    antes: [],
    mudancas: [portas],
    feitas: ['Portas: 4 de madeira, verniz'],
    conferir: (o) => {
      expect(o.servicos.map((s) => s.catalogoId)).toEqual([
        'lixamento-madeira',
        'verniz-madeira',
      ]);
    },
  },
  {
    frase: 'muro de 12 por 2',
    antes: [],
    mudancas: [muro],
    feitas: ['Muro: 12 × 2 m'],
    conferir: (o) => {
      expect(o.ambientes[0]?.medidas).toEqual({ tipo: 'area', areaM2: 24 });
      expect(doLugar(o, 'muro', 'pintura-parede-externa')).toBeDefined();
    },
  },
];

describe('frases do pintor', () => {
  it.each(FRASES)('$frase', ({ antes, mudancas, feitas, conferir }) => {
    const inicial = aplicar(antes).orcamento;
    const volta = aplicar(mudancas, inicial);
    expect(volta.recusadas).toEqual([]);
    expect(volta.feitas).toEqual(expect.arrayContaining(feitas));
    conferir(volta.orcamento);

    // Aplicar de novo não muda nada, menos com "incluir", que sempre cria (testado adiante).
    if (!mudancas.some((m) => 'acao' in m && m.acao === 'incluir')) {
      expect(aplicar(mudancas, volta.orcamento).orcamento).toEqual(volta.orcamento);
    }
    // A ordem em que a IA listou não importa.
    const aoContrario = aplicar([...mudancas].reverse(), inicial).orcamento;
    expect(resumo(aoContrario)).toEqual(resumo(volta.orcamento));
  });

  it('uma mensagem inteira dá o mesmo em qualquer ordem', () => {
    const mensagem = [
      ...QUARTO_E_SALA,
      medido('banheiro', 2, 1.5),
      estado(['mofo'], { onde: 'teto', comodo: 'banheiro' }),
      estado(['buracos'], { parte: '25' }),
      demaos(3, { comodo: 'sala' }),
      equipe({ diariaReais: 300 }),
      muro,
      portas,
      cliente,
      fechado,
    ];
    const ida = aplicar(mensagem);
    const volta = aplicar([...mensagem].reverse());
    expect(ida.recusadas).toEqual([]);
    expect(resumo(volta.orcamento)).toEqual(resumo(ida.orcamento));
  });
});

describe('o mesmo resultado do guia', () => {
  it('cômodos com medidas e um problema', () => {
    const conversa = aplicar([
      ...QUARTO_E_SALA,
      estado(['descascando'], { parte: 'pontos' }),
    ]).orcamento;
    const guia = guiado([
      ['elementos', ['paredes-internas']],
      ['comodos', { quarto: 1, sala: 1 }],
      ['tamanho:quarto-1', { modo: 'medidas', comprimentoM: 3, larguraM: 3, alturaM: 2.6 }],
      ['tamanho:sala-1', { modo: 'medidas', comprimentoM: 5, larguraM: 4, alturaM: 2.6 }],
      ['estado', ['descascando']],
      ['parte', { descascando: 'pontos' }],
    ]);
    expect(servicos(conversa)).toEqual(servicos(guia));
    expect(calcular(conversa).recomendado).toBe(calcular(guia).recomendado);
    expect(calcular(conversa).total).toBe(calcular(guia).total);
    expect(calcular(guia).recomendado).toBeGreaterThan(0);
  });

  it('muro e portas', () => {
    const conversa = aplicar([portas, muro]).orcamento;
    const guia = guiado([
      ['elementos', ['muro', 'portas']],
      ['area:muro', { larguraM: 12, alturaM: 2, areaM2: null }],
      [
        'peca:portas',
        {
          quantidade: 4,
          larguraM: 0.8,
          alturaM: 2.1,
          material: 'madeira',
          forma: 'com-batente',
          estado: 'boa',
          acabamento: 'verniz',
        },
      ],
    ]);
    expect(servicos(conversa)).toEqual(servicos(guia));
    expect(calcular(conversa).recomendado).toBe(calcular(guia).recomendado);
  });
});

describe('sem medida, o app supõe e avisa', () => {
  it('cômodo sem tamanho fica no olho, médio', () => {
    const volta = aplicar([comodo('sala')]);
    expect(volta.orcamento.guia?.comodos[0]?.tamanho).toEqual({
      modo: 'olho',
      referencia: 'sala-m',
    });
    expect(volta.supostas).toContain('Sala: tamanho no olho (sala média)');
    expect(volta.feitas).toContain('Sala: Sala média (5,45 × 3,4 m)');
  });

  it('o porte dito escolhe a referência', () => {
    const volta = aplicar([comodo('quarto', { porte: 'grande' })]);
    expect(volta.orcamento.guia?.comodos[0]?.tamanho).toMatchObject({ referencia: 'quarto-g' });
  });

  it('pé-direito e medida de porta supostos aparecem', () => {
    expect(aplicar([medido('quarto', 3, 3)]).supostas).toContain('Quarto: pé-direito de 2,6 m');
    expect(aplicar([portas]).supostas).toEqual([
      'Portas: medida comum de 0,8 × 2,1 m',
      'Portas: em bom estado',
    ]);
  });

  it('área de fora sem medida fica pendente', () => {
    const semMedida = { ...muro, larguraM: null, alturaM: null } as Mudanca;
    const volta = aplicar([semMedida]);
    expect(volta.feitas).toContain('Muro: falta o tamanho');
    expect(calcular(volta.orcamento).pendencias).toContainEqual(
      expect.objectContaining({ motivo: 'dado', descricao: expect.stringContaining('Muro') }),
    );
  });
});

describe('qual cômodo', () => {
  const doisQuartos = (): Orcamento =>
    aplicar([medido('quarto', 3, 3), medido('quarto', 4, 3)]).orcamento;

  it('dois quartos ditos juntos viram dois', () => {
    expect(doisQuartos().ambientes.map((a) => a.nome)).toEqual(['Quarto 1', 'Quarto 2']);
  });

  it('com dois quartos, "o quarto" vira pergunta e nada muda', () => {
    const o = doisQuartos();
    const volta = aplicar([comodo('quarto', { acao: 'mudar', porte: 'grande' })], o);
    expect(volta.recusadas).toEqual(['Qual quarto: Quarto 1 ou Quarto 2?']);
    expect(volta.orcamento).toBe(o);
  });

  it.each(['Quarto 2', 'o quarto 2', 'QUARTO 2'])('"%s" acha o segundo', (nome) => {
    const volta = aplicar(
      [comodo('quarto', { acao: 'mudar', nome, comprimentoM: 5 })],
      doisQuartos(),
    );
    expect(volta.recusadas).toEqual([]);
    expect(volta.feitas).toContain('Quarto 2: 5 × 3 m');
  });

  it('com um quarto só, o apelido vale para ele', () => {
    const volta = aplicar(
      [comodo('quarto', { acao: 'mudar', nome: 'quarto do casal', comprimentoM: 5 })],
      casa(),
    );
    expect(volta.feitas).toContain('Quarto: 5 × 3 m');
    expect(volta.orcamento.ambientes).toHaveLength(2);
  });

  it('com "mudar", quantidade diz quantos são ao todo', () => {
    const tres = aplicar([comodo('quarto', { quantidade: 3 })]).orcamento;
    expect(tres.ambientes.map((a) => a.nome)).toEqual(['Quarto 1', 'Quarto 2', 'Quarto 3']);
    const dois = aplicar([comodo('quarto', { acao: 'mudar', quantidade: 2 })], tres).orcamento;
    expect(dois.ambientes.map((a) => a.nome)).toEqual(['Quarto 1', 'Quarto 2']);
    expect(dois.servicos.some((s) => s.ambienteId.includes('~'))).toBe(false);
  });

  it('tirar o primeiro leva os ajustes do segundo junto', () => {
    const base = doisQuartos();
    const ajustado = {
      ...base,
      servicos: base.servicos.map((s) =>
        s.ambienteId === 'quarto-2' && s.catalogoId === 'pintura-parede-interna'
          ? { ...s, demaos: 4 }
          : s,
      ),
    };
    const id = doLugar(ajustado, 'quarto-2', 'pintura-parede-interna')?.id;
    const volta = aplicar([comodo('quarto', { acao: 'tirar', nome: 'quarto 1' })], ajustado);
    expect(volta.feitas).toEqual(['Quarto 1 saiu']);
    expect(volta.orcamento.ambientes.map((a) => [a.id, a.nome])).toEqual([['quarto-1', 'Quarto']]);
    expect(volta.orcamento.ambientes[0]?.medidas).toMatchObject({ comprimentoM: 4 });
    expect(doLugar(volta.orcamento, 'quarto-1', 'pintura-parede-interna')).toMatchObject({
      id,
      demaos: 4,
    });
  });

  it('tirar os dois pelo nome, na mesma mensagem', () => {
    const volta = aplicar(
      [
        comodo('quarto', { acao: 'tirar', nome: 'quarto 1' }),
        comodo('quarto', { acao: 'tirar', nome: 'quarto 2' }),
      ],
      doisQuartos(),
    );
    expect(volta.recusadas).toEqual([]);
    expect(volta.orcamento.ambientes).toEqual([]);
    expect(volta.orcamento.servicos).toEqual([]);
  });

  it('o que não existe não sai', () => {
    const o = casa();
    const volta = aplicar([comodo('cozinha', { acao: 'tirar' })], o);
    expect(volta.recusadas).toEqual(['Não há cozinha no orçamento.']);
    expect(volta.orcamento).toBe(o);
  });
});

describe('incluir sempre cria um cômodo novo', () => {
  const um = (): Orcamento => aplicar([medido('quarto', 3, 4)]).orcamento;
  const medidas = (o: Orcamento) =>
    o.ambientes.map((a) =>
      a.medidas.tipo === 'comodo'
        ? [a.nome, a.medidas.comprimentoM, a.medidas.larguraM]
        : [a.nome],
    );

  it('mais um quarto não mexe no que existe', () => {
    const volta = aplicar([medido('quarto', 3, 3)], um());
    expect(medidas(volta.orcamento)).toEqual([
      ['Quarto 1', 3, 4],
      ['Quarto 2', 3, 3],
    ]);
  });

  it('dois na mesma mensagem, cada um com a sua medida', () => {
    const volta = aplicar([medido('quarto', 3, 3), medido('quarto', 2, 2)], um());
    expect(medidas(volta.orcamento)).toEqual([
      ['Quarto 1', 3, 4],
      ['Quarto 2', 3, 3],
      ['Quarto 3', 2, 2],
    ]);
  });

  it('mais dois: a quantidade é a que entra agora', () => {
    const volta = aplicar([comodo('quarto', { quantidade: 2 })], um());
    expect(volta.orcamento.ambientes).toHaveLength(3);
    expect(medidas(volta.orcamento)[0]).toEqual(['Quarto 1', 3, 4]);
    expect(volta.supostas).toContain('Quarto 2: tamanho no olho (quarto médio)');
    expect(volta.supostas).toContain('Quarto 3: tamanho no olho (quarto médio)');
  });

  it('do zero, três quartos 3 × 3', () => {
    const volta = aplicar([comodo('quarto', { quantidade: 3, comprimentoM: 3, larguraM: 3 })]);
    expect(medidas(volta.orcamento)).toEqual([
      ['Quarto 1', 3, 3],
      ['Quarto 2', 3, 3],
      ['Quarto 3', 3, 3],
    ]);
  });

  it('repetir "quarto 3x3 e sala 5x4" inclui mais um de cada', () => {
    const volta = aplicar(QUARTO_E_SALA, casa());
    expect(volta.orcamento.ambientes).toHaveLength(4);
  });

  it('um número já usado com outra medida vira pergunta', () => {
    const o = aplicar([medido('quarto', 3, 3), medido('quarto', 3, 4)]).orcamento;
    const volta = aplicar(
      [comodo('quarto', { nome: 'Quarto 2', comprimentoM: 5, larguraM: 5 })],
      o,
    );
    expect(volta.recusadas).toEqual([
      'Já existe Quarto 2 (3 × 4 m). É outro quarto ou mudou a medida?',
    ]);
    expect(volta.orcamento).toBe(o);
  });

  it('um número que ainda não tem tamanho é completado', () => {
    const semTamanho = guiado([
      ['elementos', ['paredes-internas']],
      ['comodos', { quarto: 2 }],
    ]);
    const volta = aplicar(
      [comodo('quarto', { nome: 'quarto 2', comprimentoM: 3, larguraM: 3 })],
      semTamanho,
    );
    expect(volta.recusadas).toEqual([]);
    expect(medidas(volta.orcamento)).toEqual([['Quarto 1'], ['Quarto 2', 3, 3]]);
    expect(calcular(volta.orcamento).total).toBeNull();
  });

  it('os ajustes à mão do primeiro ficam', () => {
    const base = um();
    const ajustado: Orcamento = {
      ...base,
      servicos: base.servicos.map((s) => ({ ...s, demaos: 4 })),
      ambientes: base.ambientes.map((a) =>
        a.medidas.tipo === 'comodo' ? { ...a, medidas: { ...a.medidas, peDireitoM: 2.9 } } : a,
      ),
    };
    const id = doLugar(ajustado, 'quarto-1', 'pintura-parede-interna')?.id;
    const o = aplicar([medido('quarto', 3, 3)], ajustado).orcamento;
    expect(doLugar(o, 'quarto-1', 'pintura-parede-interna')).toMatchObject({ id, demaos: 4 });
    expect(o.ambientes[0]?.medidas).toMatchObject({ comprimentoM: 3, peDireitoM: 2.9 });
    expect(doLugar(o, 'quarto-2', 'pintura-parede-interna')?.demaos).toBe(2);
  });

  it.each([
    ['incluir', comodo('quarto', { quantidade: 20 })],
    ['mudar', comodo('quarto', { acao: 'mudar', quantidade: 21 })],
  ])('passar de 20 ao %s é recusado, sem cortar', (_, pedido) => {
    const o = um();
    const volta = aplicar([pedido], o);
    expect(volta.recusadas).toEqual(['O app vai até 20 de cada tipo (quarto): não anotei.']);
    expect(volta.orcamento).toBe(o);
  });
});

describe('a equipe dita na conversa', () => {
  const comPerfil: PerfilProfissional = { ...perfil, diaria: 25000, lucroPct: 12 };
  const semPerfil: PerfilProfissional = { ...perfil, diaria: null };
  const diz300 = equipe({ diariaReais: 300 });

  /** Como a tela: cada botão responde e monta de novo, com o perfil guardado. */
  const tocar = (o: Orcamento, p: PerfilProfissional, id: string, valor: unknown): Orcamento =>
    montar(o, responder(o.guia ?? novasRespostas(), id, valor), p);

  const pelosBotoes = (o: Orcamento, p: PerfilProfissional): Orcamento =>
    (
      [
        ['imovel', 'casa'],
        ['elementos', ['paredes-internas']],
        ['comodos', { quarto: 1 }],
        ['tamanho:quarto-1', { modo: 'medidas', comprimentoM: 3, larguraM: 3, alturaM: 2.6 }],
      ] as const
    ).reduce((atual, [id, valor]) => tocar(atual, p, id, valor), o);

  const faltaDoPerfil = (o: Orcamento, p: PerfilProfissional | null): string[] =>
    perguntas(o.guia ?? novasRespostas(), { perfil: p, temRegiao: true })
      .filter((q) => q.grupo === 'voce' && !o.guia?.respondidas.includes(q.id))
      .map((q) => q.id);

  it.each([
    ['com perfil de 250', comPerfil],
    ['sem perfil', semPerfil],
  ])('%s, os botões não trazem a diária antiga de volta', (_, p) => {
    const dito = aplicarMudancas(vazio(), [diz300], p).orcamento;
    const o = pelosBotoes(dito, p);
    expect(o.equipe?.voce).toBe(30000);
    expect(o.percentuais).toMatchObject({ lucroPct: p.lucroPct, reservaPct: p.reservaPct });
    const esperado = pelosBotoes(vazio(), { ...p, diaria: 30000 });
    expect(calcular(o).recomendado).toBe(calcular(esperado).recomendado);
  });

  it('sem perfil, a diária não é perguntada de novo; o resto sim', () => {
    const o = aplicarMudancas(vazio(), [diz300], semPerfil).orcamento;
    expect(faltaDoPerfil(o, null)).toEqual(['perfil-gastos', 'perfil-ajudante']);
    expect(proxima(o.guia ?? novasRespostas(), { perfil: null, temRegiao: true })?.id).toBe(
      'perfil-gastos',
    );
    // Depois que a tela guarda o perfil, as outras duas continuam neste orçamento.
    expect(faltaDoPerfil(o, comPerfil)).toEqual(['perfil-gastos', 'perfil-ajudante']);
  });

  it('com perfil, dizer uma coisa não faz o guia perguntar as outras, só os ajudantes da obra', () => {
    const dito = aplicarMudancas(vazio(), [diz300], comPerfil).orcamento;
    const o = pelosBotoes(dito, comPerfil);
    expect(faltaDoPerfil(o, comPerfil)).toEqual(['perfil-ajudante']);
    const reaberta = tocar(o, comPerfil, 'perfil-diaria', null);
    expect(faltaDoPerfil(reaberta, comPerfil)).toEqual(['perfil-ajudante']);
    // O valor que o botão grava na equipe é o que as próximas montagens respeitam.
    const trocada = reaberta.equipe && { ...reaberta.equipe, voce: 35000 };
    const depois = tocar({ ...reaberta, equipe: trocada }, comPerfil, 'proteger', 'sim');
    expect(depois.equipe?.voce).toBe(35000);
  });

  it('cada valor cobre a sua pergunta', () => {
    const o = aplicarMudancas(
      vazio(),
      [equipe({ ajudantes: 1, transporteReais: 20 })],
      semPerfil,
    ).orcamento;
    expect(faltaDoPerfil(o, null)).toEqual(['perfil-diaria']);
  });
});

describe('o que a mensagem não pediu fica como está', () => {
  it('ajustes à mão continuam', () => {
    const base = casa();
    const ajustado: Orcamento = {
      ...base,
      servicos: base.servicos.map((s) =>
        s.ambienteId === 'sala-1' ? { ...s, demaos: 4, fatorHoras: 1.5 } : s,
      ),
      ambientes: base.ambientes.map((a) =>
        a.id === 'quarto-1' && a.medidas.tipo === 'comodo'
          ? { ...a, medidas: { ...a.medidas, comprimentoM: 3.2 } }
          : a,
      ),
    };
    const o = aplicar([medido('cozinha', 3, 2), cliente], ajustado).orcamento;
    expect(doLugar(o, 'sala-1', 'pintura-parede-interna')).toMatchObject({
      demaos: 4,
      fatorHoras: 1.5,
    });
    expect(o.ambientes.find((a) => a.id === 'quarto-1')?.medidas).toMatchObject({
      comprimentoM: 3.2,
    });
  });

  it('a equipe dita antes dos cômodos não volta para a do perfil', () => {
    const primeiro = aplicar([equipe({ diariaReais: 300 })]).orcamento;
    const depois = aplicar(QUARTO_E_SALA, primeiro).orcamento;
    expect(depois.equipe?.voce).toBe(30000);
  });

  it('umidade nunca marca o conserto', () => {
    const volta = aplicar([medido('quarto', 3, 3), estado(['umidade'])]);
    expect(volta.orcamento.guia?.consertoAntes).toBe(false);
    expect(doLugar(volta.orcamento, 'quarto-1', 'pintura-parede-interna')).toBeUndefined();
    expect(volta.feitas).toContain('Paredes: umidade (sem o conserto não entra pintura)');
  });

  it('G3: inclui muro mesmo se o imóvel anterior era apartamento', () => {
    const apto = aplicar([ambos, { tipo: 'imovel', imovel: 'apartamento' }]).orcamento;
    const volta = aplicar([muro], apto);
    expect(volta.recusadas).toEqual([]);
    expect(volta.orcamento.guia).toMatchObject({
      elementos: [...ambos.incluir, 'muro'],
      imovel: null,
      externas: [{ elemento: 'muro', larguraM: 12, alturaM: 2 }],
    });
    expect(filaDaEntrevista(volta.orcamento, perfil)[0]?.id).toBe('imovel');
    expect(filaDaEntrevista(volta.orcamento, perfil)[0]?.opcoes.map((o) => o.valor)).not.toContain('apartamento');
  });

  it('cor sem nada para pintar não é anotada', () => {
    const o = vazio();
    const volta = aplicar([cor({ corNova: 'branco' })], o);
    expect(volta.feitas).toEqual([]);
    expect(volta.recusadas).toHaveLength(1);
    expect(volta.orcamento).toBe(o);
  });
});

describe('correções na mesma obra', () => {
  it('B1: nem tirar mofo nem trocar o que pintar libera a umidade do teto', () => {
    const sala = medido('sala', 4, 3);
    const molhada = aplicar([ambos, sala, estado(['umidade'], { onde: 'teto' })]).orcamento;
    const tirarMofo = estado([], { onde: 'teto', tirar: ['mofo'] });
    const depois = aplicar([tirarMofo], molhada).orcamento;
    expect(depois.guia?.teto).toBe('umidade');
    const apenasTeto = aplicar([{ ...ambos, tirar: ['paredes-internas'] }], depois).orcamento;
    const g = apenasTeto.guia ?? novasRespostas();
    expect(g.paredes?.condicoes).toContainEqual({ condicao: 'umidade', parte: 100 });
    expect(doLugar(apenasTeto, 'sala-1', 'pintura-teto')).toBeUndefined();
    const tirar = aplicar([estado([], { onde: 'teto', tirar: ['umidade'] })], apenasTeto);
    expect(tirar.recusadas[0]).toMatch(/conserto.*botão/i);
    expect(tirar.orcamento).toBe(apenasTeto);
    const dois = responder(g, 'elementos', ambos.incluir);
    expect(dois.teto).toBe('umidade');
    const confirmou = montar(apenasTeto, responder(g, 'conserto-umidade', 'sim'), perfil);
    expect(doLugar(confirmou, 'sala-1', 'pintura-teto')).toBeDefined();
    const paredes = aplicar([sala, estado(['umidade'])]).orcamento;
    expect(aplicar([estado([], { tirar: ['umidade'] })], paredes).orcamento).toBe(paredes);

    const local = guiado([
      ['elementos', ambos.incluir],
      ['comodos', { sala: 1, quarto: 1 }],
      ['tamanho:sala-1', { modo: 'olho', referencia: 'sala-m' }],
      ['tamanho:quarto-1', { modo: 'olho', referencia: 'quarto-m' }],
      ['diferente', ['sala-1']],
      ['teto:sala-1', 'umidade'],
      ['elementos', ['tetos']],
    ]);
    expect(doLugar(local, 'sala-1', 'pintura-teto')).toBeUndefined();
    expect(doLugar(local, 'quarto-1', 'pintura-teto')).toBeDefined();
  });

  it('B1: umidade fica na superfície certa ao tirar e recolocar paredes ou teto', () => {
    const sala = medido('sala', 4, 3);
    const semTeto: Mudanca = { ...ambos, incluir: [], tirar: ['tetos'] };
    const semParedes: Mudanca = { ...ambos, incluir: [], tirar: ['paredes-internas'] };
    const inicial = aplicar([
      ambos, sala, muro, estado(['conservada']), estado(['umidade'], { onde: 'teto' }),
    ]).orcamento;
    const paredes = aplicar([semTeto], inicial).orcamento;
    expect(doLugar(paredes, 'sala-1', 'pintura-parede-interna')).toBeDefined();
    const volta = aplicar([ambos], paredes).orcamento;
    expect(doLugar(volta, 'sala-1', 'pintura-teto')).toBeUndefined();
    expect(doLugar(volta, 'sala-1', 'pintura-parede-interna')).toBeDefined();
    const teto = aplicar([semParedes], inicial).orcamento;
    const deNovo = aplicar([ambos], teto).orcamento;
    expect(deNovo.guia?.paredes?.condicoes).toEqual([{ condicao: 'conservada', parte: 100 }]);
    expect(doLugar(deNovo, 'sala-1', 'pintura-parede-interna')).toBeDefined();
    expect(doLugar(deNovo, 'sala-1', 'pintura-teto')).toBeUndefined();

    const molhada = aplicar([sala, muro, estado(['umidade'])]).orcamento;
    const soTeto = aplicar([semParedes, { ...ambos, incluir: ['tetos'] }], molhada).orcamento;
    expect(doLugar(soTeto, 'sala-1', 'pintura-teto')).toBeDefined();
    expect(doLugar(aplicar([ambos], soTeto).orcamento, 'sala-1', 'pintura-parede-interna'))
      .toBeUndefined();
    const g = responder(molhada.guia ?? novasRespostas(), 'conserto-umidade', 'sim');
    expect(g.consertoAntes).toBe(true);
    const fora = aplicar([semParedes], montar(molhada, g, perfil)).orcamento;
    const dentro = aplicar([ambos], fora).orcamento;
    expect(dentro.guia?.comodos).toEqual([]);
    expect(dentro.guia?.consertoAntes).toBe(false);
    expect(dentro.guia?.respondidas).not.toContain('estado');
    expect(calcular(dentro).total).toBeNull();
    const salaDeNovo = aplicar([sala], dentro).orcamento;
    expect(salaDeNovo.guia?.consertoAntes).toBe(false);
    expect(salaDeNovo.guia?.respondidas).not.toContain('estado');
  });

  it('B3: teto e piso sem área e muro só com largura impedem as duas propostas e a lista', async () => {
    const o = aplicar([
      { ...ambos, incluir: [...ambos.incluir, 'pisos'] },
      comodo('sala', { paredesM2: 30 }),
      { ...muro, alturaM: null },
      cliente,
    ]).orcamento;
    const r = calcular(o);
    expect(r.total).toBeNull();
    const faltas = r.pendencias.filter((x) => x.motivo === 'dado').map((x) => x.descricao);
    for (const lugar of ['teto de Sala', 'piso de Sala', 'Muro']) {
      expect(faltas.some((x) => x.includes(lugar) && x.includes('medidas'))).toBe(true);
    }
    expect(o.guia?.respondidas).not.toContain('area:muro');
    expect(o.guia?.respondidas).not.toContain('tamanho:sala-1');
    for (const detalhado of [false, true]) {
      await expect(gerarPdf(o, '2000-01-01', { detalhado })).rejects.toThrow(/pendentes/);
    }
    await expect(gerarPdfLista(o, '2000-01-01')).rejects.toThrow(/medidas/);
    const completo = aplicar([
      comodo('sala', { acao: 'mudar', tetoM2: 10 }),
      { ...muro, acao: 'mudar', larguraM: null },
    ], o).orcamento;
    expect(calcular(completo).total).not.toBeNull();
    const semLote = aplicar([{ ...ambos, incluir: ['portas'] }], completo).orcamento;
    expect(calcular(semLote).pendencias.some((x) => x.descricao.includes('Portas'))).toBe(true);
    expect(calcular(aplicar([portas], semLote).orcamento).total).not.toBeNull();
  });

  it('B4: mais portas e mais muro somam, mudar e tirar respeitam cada lote', () => {
    const ferro: De<'peca'> = { ...portas, quantidade: 2, material: 'ferro', acabamento: null };
    const antes = aplicar([portas, muro]).orcamento;
    const { orcamento: o, feitas } = aplicar([ferro, { ...muro, larguraM: 5 }], antes);
    expect(o.guia?.pecas).toMatchObject([
      { quantidade: 4, material: 'madeira', acabamento: 'verniz' },
      { quantidade: 2, material: 'ferro', acabamento: 'esmalte' },
    ]);
    expect(o.ambientes.find((a) => a.id === 'muro')?.medidas).toMatchObject({ areaM2: 34 });
    expect(feitas).toContain('Muro: 34 m²');
    const parcial = aplicar([{ ...muro, larguraM: 5, alturaM: null }], antes).orcamento;
    expect(calcular(parcial).pendencias.some((x) => x.descricao.includes('Muro 2'))).toBe(true);
    const completo = aplicar([{ ...muro, acao: 'mudar', larguraM: null }], parcial);
    expect(completo.feitas).toContain('Muro: 34 m²');
    const duvida = aplicar([{ ...ferro, acao: 'mudar', material: null }], o);
    expect(duvida.recusadas[0]).toContain('Qual lote');
    expect(duvida.orcamento).toBe(o);
    const novo = aplicar([
      { ...ferro, acao: 'mudar', quantidade: 3 },
      { ...portas, acao: 'tirar', quantidade: null },
      { ...muro, acao: 'mudar', areaM2: 25 },
    ], o).orcamento;
    expect(novo.guia?.pecas).toMatchObject([{ quantidade: 3, material: 'ferro' }]);
    expect(novo.guia?.externas[0]?.areaM2).toBe(25);
    expect(doLugar(novo, 'portas-1', 'repintura-metal')?.id).toBe(
      doLugar(o, 'portas-2', 'repintura-metal')?.id,
    );
  });

  it('C1: só tinta, verniz e esmalte passam ao cliente, mesmo ao remontar', () => {
    const tinta: Mudanca = { ...cliente, itens: 'tinta' };
    const volta = aplicar([tinta], casa(estado(['descascando']), portas));
    expect(volta.feitas).toContain('O cliente compra as tintas, os vernizes e os esmaltes.');
    const novo = aplicar([{ ...portas, acabamento: 'esmalte', estado: 'nova' }], volta.orcamento);
    const materiais = calcular(novo.orcamento).materiais;
    const de = (id: number) => materiais.find((x) => x.insumoId === `sinapi:${id}`)?.fornecedor;
    for (const id of [7356, 10481, 7311]) expect(de(id)).toBe('cliente');
    for (const id of [12815, 3767, 38122, 43626]) expect(de(id)).toBe('profissional');
  });

  it('C1: eu compro só as tintas e o restante continua com o cliente', () => {
    const base = casa(estado(['descascando']), portas, cliente);
    const tinta: Mudanca = { tipo: 'material', itens: 'tinta', quem: 'profissional' };
    const eu = aplicar([tinta], base).orcamento;
    const novo = aplicar([{ ...portas, acabamento: 'esmalte', estado: 'nova' }], eu).orcamento;
    const g = novo.guia ?? novasRespostas();
    expect(obraParaIA(g)).toMatchObject({ materiais: 'cliente', tintasDoCliente: false });
    expect(perguntas(g, { perfil, temRegiao: false }).some((p) => p.id === 'regiao')).toBe(true);
    const materiais = calcular(montar(novo, g, perfil)).materiais;
    const de = (id: number) => materiais.find((x) => x.insumoId === `sinapi:${id}`)?.fornecedor;
    for (const id of [7356, 10481, 7311]) expect(de(id)).toBe('profissional');
    for (const id of [12815, 3767, 38122, 43626]) expect(de(id)).toBe('cliente');
    const volta = aplicar([{ ...cliente, itens: 'tinta' }], novo).orcamento;
    expect(volta.insumos.every((i) => i.fornecedor === 'cliente')).toBe(true);
  });

  it('C2: tirar a janela preserva o comprimento ajustado à mão no mesmo quarto', () => {
    const o = aplicar([medido('quarto', 3, 3)]).orcamento;
    const medidas = { tipo: 'comodo' as const, comprimentoM: 3.2, larguraM: 3, peDireitoM: 2.6 };
    const ajustado = { ...o, ambientes: o.ambientes.map((a) => ({ ...a, medidas })) };
    const novo = aplicar([comodo('quarto', { acao: 'mudar', janelas: 0 })], ajustado).orcamento;
    const id = doLugar(novo, 'quarto-1', 'pintura-parede-interna')?.id;
    expect(novo.ambientes[0]?.medidas).toEqual(medidas);
    expect(calcular(novo).areas.find((a) => a.servicoId === id)?.areaM2).toBe(30.56);
  });

  it('C3: o quarto 2 recebe as demãos mesmo ao sair o quarto 1 na mesma fala', () => {
    const o = aplicar([comodo('quarto', { quantidade: 3 })]).orcamento;
    const volta = aplicar([
      comodo('quarto', { acao: 'tirar', nome: 'quarto 1' }),
      demaos(3, { nome: 'quarto 2' }),
      cor({ nome: 'quarto 2', corNova: 'areia' }),
    ], o);
    expect(volta.recusadas).toEqual([]);
    expect(doLugar(volta.orcamento, 'quarto-1', 'pintura-parede-interna')).toMatchObject({
      id: doLugar(o, 'quarto-2', 'pintura-parede-interna')?.id,
      demaos: 3,
    });
    expect(pinturaDoComodo(volta.orcamento, 'quarto-1').paredes).toBe('Areia');
    expect(doLugar(volta.orcamento, 'quarto-2', 'pintura-parede-interna')?.demaos).toBe(2);
  });

  it('C4: o mofo fica na sala, somado aos preparos que já valiam para ela', () => {
    const mofo = estado(['mofo'], { comodo: 'sala', parte: 'pontos' });
    const sala = aplicar([medido('sala', 5, 4), mofo]).orcamento;
    const novo = aplicar([medido('quarto', 3, 3)], sala).orcamento;
    expect(doLugar(novo, 'quarto-1', 'tratamento-mofo')).toBeUndefined();
    expect(doLugar(novo, 'sala-1', 'tratamento-mofo')?.parteArea).toBe(0.05);
    const dois = casa(estado(['descascando'], { parte: '25' }));
    const depois = aplicar([mofo], dois).orcamento;
    expect(doLugar(depois, 'sala-1', 'raspagem')?.parteArea).toBe(0.25);
    expect(doLugar(depois, 'sala-1', 'tratamento-mofo')?.parteArea).toBe(0.05);
  });

  it('C5: só o teto recebe a cor e pedidos de superfícies por cômodo são recusados', () => {
    const teto: De<'elementos'> = { ...ambos, incluir: ['tetos'], comodo: 'sala' };
    const o = aplicar([teto, medido('sala', 4, 3), cor({ corNova: 'azul céu' })]).orcamento;
    expect(pinturaDoComodo(o, 'sala-1')).toEqual({ paredes: null, teto: 'Azul céu' });
    const dois = casa();
    const volta = aplicar([
      { ...teto, comodo: 'sala' },
      { ...ambos, comodo: 'quarto', incluir: ['paredes-internas'] },
    ], dois);
    expect(volta.orcamento).toBe(dois);
    expect(volta.recusadas[0]).toContain('todos os cômodos');
  });

  it('C7: a mudança de cidade retira os preços cotados e avisa', () => {
    const o = casa();
    const origem = { tipo: 'ia', provedor: 'openai', url: null, data: '2000-01-01' } as const;
    const cotado = {
      ...o,
      insumos: o.insumos.map((i) => ({
        ...i,
        embalagens: i.embalagens.map((e) => ({ ...e, preco: { ...e.preco, origem } })),
      })),
    };
    const volta = aplicar([{ tipo: 'cidade', cidade: 'Outra cidade', uf: 'SP' }], cotado);
    expect(volta.feitas).toContain('Os preços cotados saíram: cote de novo.');
    expect(volta.orcamento.insumos.some((i) =>
      i.embalagens.some((e) => e.preco.origem?.tipo === 'ia'),
    )).toBe(false);
  });

  it('C12: mantém a folga e aponta o lado estimado até a outra medida chegar', () => {
    const o = aplicar([comodo('quarto', { porte: 'medio' })]).orcamento;
    const volta = aplicar([comodo('quarto', { acao: 'mudar', comprimentoM: 4 })], o);
    expect(volta.supostas).toContain('largura de 2,8 m (Quarto)');
    expect(volta.orcamento.guia?.comodos[0]?.tamanho).toMatchObject({
      modo: 'olho', ajuste: { comprimentoM: 4, larguraM: 2.8 },
    });
    expect(calcular(volta.orcamento).incertezaPct).toBeGreaterThan(0);
    const exato = aplicar([comodo('quarto', { acao: 'mudar', larguraM: 3 })], volta.orcamento);
    expect(calcular(exato.orcamento).incertezaPct).toBe(0);
  });

  it('N4: repetir a retirada ou mudar ferro inexistente preserva a madeira', () => {
    const ferro: De<'peca'> = { ...portas, material: 'ferro', acabamento: 'esmalte' };
    const tirar: De<'peca'> = { ...ferro, acao: 'tirar', quantidade: null };
    const madeira = aplicar([tirar], casa(portas, ferro)).orcamento;
    expect(madeira.guia?.pecas).toMatchObject([{ material: 'madeira' }]);
    for (const acao of ['tirar', 'mudar'] as const) {
      const volta = aplicar([{ ...ferro, acao }], madeira);
      expect(volta.recusadas[0]).toContain('ferro');
      expect(volta.orcamento).toBe(madeira);
    }
  });

  it('N5: outro muro conserva a pendência do primeiro e soma sobre a área ajustada', () => {
    const segundo = { ...muro, larguraM: 5 };
    const primeiro = aplicar([{ ...muro, alturaM: null }]).orcamento;
    const dois = aplicar([segundo], primeiro).orcamento;
    expect(dois.guia?.externas).toMatchObject([
      { larguraM: 12, alturaM: null }, { larguraM: 5, alturaM: 2 },
    ]);
    expect(calcular(dois).total).toBeNull();
    const pronto = aplicar([{ ...muro, acao: 'mudar', larguraM: null }], dois);
    expect(pronto.feitas).toContain('Muro: 34 m²');
    expect(pronto.orcamento.guia?.externas).toHaveLength(1);

    const o = aplicar([muro]).orcamento;
    const medidas = { tipo: 'area' as const, areaM2: 25 };
    const ajustado = { ...o, ambientes: o.ambientes.map((a) => ({ ...a, medidas })) };
    const soma = aplicar([segundo], ajustado);
    expect(soma.feitas).toContain('Muro: 35 m²');
    expect(soma.orcamento.ambientes[0]?.medidas).toMatchObject({ areaM2: 35 });
  });

  it('N5: a soma igual à área original corrige o ajuste na conta e no PDF', () => {
    const o = aplicar([muro, cliente]).orcamento;
    const medidas = { tipo: 'area' as const, areaM2: 14 };
    const ajustado = { ...o, ambientes: o.ambientes.map((a) => ({ ...a, medidas })) };
    const { orcamento, feitas } = aplicar([{ ...muro, larguraM: 5 }], ajustado);
    expect(feitas).toContain('Muro: 24 m²');
    const r = calcular(orcamento);
    const id = doLugar(orcamento, 'muro', 'pintura-parede-externa')?.id;
    expect(r.areas.find((a) => a.servicoId === id)?.areaM2).toBe(24);
    const pdf = montarDocumento(orcamento, r, '2000-01-01', { detalhado: true });
    expect(JSON.stringify(pdf.content)).toContain('"text":"Área informada: 24\u00a0m²"');
  });

  it('N6: problema geral alcança a sala sem apagar o mofo local', () => {
    const sala = aplicar([
      medido('sala', 4, 3), estado(['mofo'], { comodo: 'sala', parte: 'pontos' }),
    ]).orcamento;
    const dois = aplicar([medido('quarto', 3, 3)], sala).orcamento;
    const preparo = aplicar([estado(['descascando'], { parte: '25' })], dois).orcamento;
    expect(doLugar(preparo, 'sala-1', 'raspagem')?.parteArea).toBe(0.25);
    expect(doLugar(preparo, 'sala-1', 'tratamento-mofo')?.parteArea).toBe(0.05);
    expect(doLugar(preparo, 'quarto-1', 'tratamento-mofo')).toBeUndefined();
    const umido = aplicar([estado(['umidade'])], preparo).orcamento;
    expect(umido.servicos.some((s) => s.superficie === 'paredes')).toBe(false);
    const g = responder(umido.guia ?? novasRespostas(), 'conserto-umidade', 'sim');
    expect(doLugar(montar(umido, g, perfil), 'sala-1', 'tratamento-mofo')?.parteArea).toBe(0.05);

    const tetos = casa(ambos, estado(['mofo'], { onde: 'teto', comodo: 'sala', parte: '25' }));
    const todos = aplicar([estado(['umidade'], { onde: 'teto' })], tetos).orcamento;
    expect(todos.servicos.some((s) => s.superficie === 'teto')).toBe(false);
    const sim = responder(todos.guia ?? novasRespostas(), 'conserto-umidade', 'sim');
    expect(doLugar(montar(todos, sim, perfil), 'sala-1', 'tratamento-mofo')?.parteArea).toBe(0.25);
  });

  it('N15: só pede de novo o estado perdido se a volta não trouxer a resposta', () => {
    const sala = medido('sala', 4, 3);
    const paredes: De<'elementos'> = { ...ambos, incluir: ['paredes-internas'] };
    const teto: De<'elementos'> = { ...ambos, incluir: ['tetos'] };
    const nova = estado(['nova']);
    const inicial = aplicar([
      ambos, sala, nova, estado(['conservada'], { onde: 'teto' }), cliente,
    ]).orcamento;
    const soTeto = aplicar([{ ...teto, tirar: ['paredes-internas'] }], inicial).orcamento;
    expect(aplicar([paredes], soTeto).recusadas).toEqual([
      'As paredes voltaram ao orçamento. Diga de novo como elas estão.',
    ]);
    const resposta = aplicar([paredes, nova], soTeto);
    expect(resposta.recusadas).toEqual([]);
    expect(doLugar(resposta.orcamento, 'sala-1', 'selador-interno')).toBeDefined();

    const tetoNovo = aplicar([teto, sala, estado(['nova'], { onde: 'teto' })]).orcamento;
    const primeira = aplicar([{ ...paredes, tirar: ['tetos'] }], tetoNovo);
    expect(primeira.recusadas).toEqual([]);
    expect(aplicar([teto], primeira.orcamento).recusadas).toEqual([
      'Os tetos voltaram ao orçamento. Diga de novo como eles estão.',
    ]);
  });

  it('N15: ao voltar, avisa se a resposta curta guardou só parte do estado', () => {
    const voltar = (marcadas: string[]) => {
      const soTeto = guiado([
        ['elementos', ambos.incluir],
        ['comodos', { sala: 1 }],
        ['tamanho:sala-1', { modo: 'medidas', comprimentoM: 4, larguraM: 3, alturaM: 2.6 }],
        ['estado', marcadas],
        ['teto', 'bom'],
        ['materiais', 'cliente'],
        ['elementos', ['tetos']],
      ]);
      return aplicar([ambos], soTeto);
    };
    const aviso = ['As paredes voltaram ao orçamento. Diga de novo como elas estão.'];
    expect(voltar(['liso']).recusadas).toEqual(aviso);
    expect(voltar(['brilho']).recusadas).toEqual(aviso);
    const mofo = voltar(['mofo', 'descascando']);
    expect(mofo.recusadas).toEqual(aviso);
    expect(doLugar(mofo.orcamento, 'sala-1', 'tratamento-mofo')).toBeDefined();
    const umida = voltar(['umidade', 'mofo']);
    expect(umida.recusadas).toEqual(aviso);
    expect(doLugar(umida.orcamento, 'sala-1', 'pintura-parede-interna')).toBeUndefined();
    const inteira = voltar(['descascando']);
    expect(inteira.recusadas).toEqual([]);
    expect(doLugar(inteira.orcamento, 'sala-1', 'raspagem')).toBeDefined();
  });

  it('N9: repetir a medida do guia corrige só o lado citado na conversa', () => {
    const o = aplicar([medido('quarto', 3, 3)]).orcamento;
    const medidas = { tipo: 'comodo' as const, comprimentoM: 3.2, larguraM: 4, peDireitoM: 2.8 };
    const ajustado = { ...o, ambientes: o.ambientes.map((a) => ({ ...a, medidas })) };
    const corrigido = aplicar([comodo('quarto', { acao: 'mudar', comprimentoM: 3 })], ajustado);
    expect(corrigido.orcamento.ambientes[0]?.medidas).toEqual({ ...medidas, comprimentoM: 3 });
    expect(corrigido.feitas).toContain('Quarto: 3 × 4 m, altura 2,8 m');
    const g = responder(o.guia ?? novasRespostas(), 'tamanho:quarto-1', {
      modo: 'medidas', comprimentoM: 3, larguraM: 3, alturaM: 2.6,
    });
    expect(montar(ajustado, g, perfil).ambientes[0]?.medidas).toMatchObject({
      comprimentoM: 3, larguraM: 3, peDireitoM: 2.6,
    });
  });

  it.each<[NonNullable<De<'estado'>['parte']>, string]>([
    ['pontos', 'em alguns pontos'],
    ['25', 'em um quarto da área'],
    ['50', 'em metade da área'],
    ['75', 'em três quartos da área'],
  ])('parte %s em palavras, sem parênteses', (parte, texto) => {
    const volta = aplicar([
      medido('quarto', 3, 3),
      estado(['descascando'], { comodo: 'quarto', parte }),
    ]);
    expect(volta.feitas).toContain(`Quarto: descascando ${texto}`);
  });
});

describe('o que vai e o que volta da IA', () => {
  it('os exemplos das instruções passam com os campos omitidos', () => {
    const listas = [...INSTRUCOES_CONVERSA.matchAll(/-> (?:mudancas: )?(\[\{.*?\}\])/g)];
    expect(listas).toHaveLength(11);
    const itens = listas.flatMap(
      (achado) => JSON.parse(achado[1] ?? '[]') as unknown[],
    );
    expect(itens.length).toBeGreaterThanOrEqual(10);
    const lidas = lerMudancas(itens);
    expect(lidas.ignoradas).toBe(0);
    expect(lidas.mudancas).toEqual(expect.arrayContaining([
      expect.objectContaining({
        tipo: 'peca', acao: 'incluir', peca: 'portoes', quantidade: 1,
        material: 'ferro', larguraM: 3, alturaM: 2, estado: 'ferrugem',
      }),
      expect.objectContaining({
        tipo: 'area-externa', acao: 'incluir', area: 'outros', nome: 'Pergolado',
        material: 'madeira', areaM2: 12, estadoPeca: 'boa', acabamento: 'verniz',
      }),
    ]));
  });

  it('omitido dá o mesmo que completo, e chave desconhecida só é retirada', () => {
    const omitidos = [
      { tipo: 'comodo', acao: 'incluir', comodo: 'quarto', comprimentoM: 3, larguraM: 4 },
      { tipo: 'estado', onde: 'paredes', comodo: 'quarto', condicoes: ['descascando'] },
      { tipo: 'cor', comodo: 'quarto', corNova: 'branco' },
      { tipo: 'equipe', diariaReais: 300 },
      { tipo: 'material', quem: 'cliente', itens: 'tudo', observacao: 'sem chave no formato' },
    ];
    expect(lerMudancas(omitidos)).toEqual({
      mudancas: [
        medido('quarto', 3, 4),
        estado(['descascando'], { comodo: 'quarto' }),
        cor({ comodo: 'quarto', corNova: 'branco' }),
        equipe({ diariaReais: 300 }),
        cliente,
      ],
      ignoradas: 0,
    });
  });

  it('obrigatório ausente ou valor fora da faixa continua derrubando o item', () => {
    const lidas = lerMudancas([
      { tipo: 'comodo', comodo: 'quarto' },
      { tipo: 'comodo', acao: 'incluir' },
      { tipo: 'peca', peca: 'portas' },
      { tipo: 'demaos', superficie: 'paredes' },
      { tipo: 'demaos', superficie: 'paredes', demaos: 40 },
      { tipo: 'comodo', acao: 'incluir', comodo: 'quarto', comprimentoM: -3 },
    ]);
    expect(lidas).toEqual({ mudancas: [], ignoradas: 6 });
  });

  it('item fora do formato cai sozinho', () => {
    const lidas = lerMudancas([
      cliente,
      { tipo: 'conserto-umidade', valor: 'sim' },
      { ...demaos(3), demaos: 40 },
      { tipo: 'material' },
      fechado,
    ]);
    expect(lidas).toEqual({ mudancas: [cliente, fechado], ignoradas: 3 });
  });

  it('a obra não leva ids, equipe nem valores', () => {
    const o = casa(equipe({ diariaReais: 300 }), fechado, muro, portas);
    const texto = JSON.stringify(obraParaIA(o.guia ?? novasRespostas()));
    expect(texto).toContain('3 × 3 m');
    expect(texto).not.toMatch(/quarto-1|sala-1|portas-1|diaria|30000|2500|gerado|equipe-dita/);
  });

  it('o JSON Schema serve aos dois provedores', () => {
    const texto = JSON.stringify(z.toJSONSchema(mudanca));
    expect(texto).not.toMatch(/"(oneOf|minimum|maximum|minLength|maxLength|maxItems|\$ref)"/);
    const conferir = (no: unknown): void => {
      if (typeof no !== 'object' || no === null) return;
      const objeto = no as Record<string, unknown>;
      if (objeto.type === 'object') {
        expect(objeto.additionalProperties).toBe(false);
        expect(objeto.required).toEqual(Object.keys(objeto.properties as object));
      }
      Object.values(objeto).forEach(conferir);
    };
    conferir(z.toJSONSchema(mudanca));
  });
});

describe('outra coisa por área', () => {
  const area = (mudancas: Partial<De<'area-externa'>>): De<'area-externa'> => ({
    ...muro, area: 'outros', larguraM: null, alturaM: null, ...mudancas,
  });

  const duas = () => aplicar([
    area({ nome: 'Pérgolado', material: 'madeira', areaM2: 12, acabamento: 'verniz' }),
    area({ nome: 'Estrutura do telhado', material: 'ferro', areaM2: 8 }),
  ]).orcamento;

  const guiaLegado = (): RespostasGuia => {
    const diagnostico = {
      condicoes: [{ condicao: 'descascando', parte: 25 }],
      brilho: false, liso: false, cor: 'parecida',
    } as const;
    return {
      ...novasRespostas(),
      imovel: 'casa',
      elementos: ['outros'],
      externas: [
        {
          id: 'outros', elemento: 'outros', nome: 'Outra área',
          larguraM: null, alturaM: null, areaM2: 12,
          diagnostico: { ...diagnostico, condicoes: [...diagnostico.condicoes] },
        },
        {
          id: 'outros-2', elemento: 'outros', nome: 'Outra área 2',
          larguraM: null, alturaM: null, areaM2: null, diagnostico: null,
        },
      ],
      execucao: 'normal', materiais: 'cliente', andaime: 'nao',
      modalidade: undefined, // ainda não existia
      respondidas: [
        'imovel', 'elementos', 'area:outros', 'estado:outros', 'parte:outros', 'cor:outros',
        'execucao', 'andaime', 'materiais',
      ],
    };
  };

  it.each(['botões', 'IA'] as const)('completa o rascunho publicado como antes por %s', (modo) => {
    const guia = guiaLegado();
    const p = { ...perfil, transporteDia: 0, alimentacaoDia: 0, reservaPct: 0, lucroPct: 0 };
    const base = vazio();
    const o = montar({ ...base, percentuais: { ...base.percentuais, despesasPct: 0 } }, guia, p);
    const contexto = { perfil: p, temRegiao: true };
    // Contrato de origin/main: só a primeira área tem diagnóstico. Com 12 m² e
    // 25% de preparo, a diária de R$ 200 rende 1,5 dia; a medida pendente bloqueia o total.
    expect(perguntas(guia, contexto).map((q) => q.id)).toEqual([
      'imovel', 'elementos', 'area:outros', 'estado:outros', 'parte:outros', 'cor:outros',
      'area:outros-2', 'execucao', 'andaime', 'materiais',
    ]);
    expect(calcular(o)).toMatchObject({ parcial: 30_000, total: null });
    const pronto = modo === 'IA'
      ? aplicarMudancas(o, [area({ acao: 'mudar', areaM2: 8 })], p).orcamento
      : montar(o, responder(guia, 'area:outros-2', {
        areaM2: 8, larguraM: null, alturaM: null, nome: 'Outra área 2',
        material: 'alvenaria', estadoPeca: 'boa', acabamento: 'esmalte',
      }), p);
    expect(pronto.guia?.externas).toEqual([{ ...guia.externas[0], areaM2: 20 }]);
    expect(pronto.ambientes).toEqual([{
      id: 'outros', nome: 'Outra área', medidas: { tipo: 'area', areaM2: 20 }, vaos: [],
    }]);
    expect(pronto.servicos.map((servico) => [servico.catalogoId, servico.parteArea ?? 1])).toEqual([
      ['raspagem', 0.25], ['fundo-preparador', 0.25], ['massa-acrilica', 0.25],
      ['pintura-parede-externa', 1],
    ]);
    // Na versão publicada, 5 m² de preparo e 20 m² de pintura dão 15,869 horas.
    expect(calcular(pronto)).toMatchObject({ prazo: { dias: 2, horasPintor: 15.87 }, total: 40_000 });
  });

  describe.each([
    ['Outra área', 'outros', false],
    ['Outra área com pergolado', 'outros', true],
    ['Muro', 'muro', false],
    ['Fachada', 'fachada', false],
  ] as const)('medida vigente em %s', (rotulo, elemento, misto) => {
    const nome = elemento === 'outros' ? 'Outra área' : rotulo;
    function comMedidaAvancada(primeiraM2: number | null): Orcamento {
      const legado = guiaLegado();
      const o = montar(vazio(), {
        ...legado,
        elementos: [elemento],
        externas: legado.externas.map((a, i) => ({
          ...a,
          id: i === 0 ? elemento : `${elemento}-2`,
          elemento,
          nome: i === 0 ? nome : `${nome} 2`,
          areaM2: i === 0 ? primeiraM2 : null,
        })),
      }, perfil);
      const avancado: Orcamento = {
        ...o,
        ambientes: o.ambientes.map((a) => a.id === elemento
          ? { ...a, medidas: { tipo: 'area', areaM2: 16 } }
          : a),
      };
      return misto ? aplicar([area({ nome: 'Pergolado', material: 'madeira', areaM2: 10 })], avancado).orcamento
        : avancado;
    }

    it('A: seleciona a segunda quando os 16 m² da primeira só estão na edição avançada', () => {
      const o = comMedidaAvancada(null);
      const volta = aplicar([area({ area: elemento, acao: 'mudar', areaM2: 6 })], o);
      expect(volta.recusadas).toEqual([]);
      expect(volta.orcamento.ambientes.find((a) => a.id === elemento)?.medidas).toEqual({
        tipo: 'area', areaM2: 22,
      });
      expect(volta.orcamento.ambientes.some((a) => a.id === `${elemento}-2`)).toBe(false);
      if (misto) expect(volta.orcamento.guia?.externas.find((a) => a.nome === 'Pergolado')?.areaM2).toBe(10);

      const antes = volta.orcamento;
      if (!antes.guia) throw new Error('Faltou o guia somado');
      const umaVez = montar(antes, antes.guia, perfil);
      if (!umaVez.guia) throw new Error('Faltou o guia após remontar');
      const duasVezes = montar(umaVez, umaVez.guia, perfil);
      for (const r of [antes, umaVez, duasVezes]) {
        expect(r.guia?.externas.find((a) => a.id === elemento)?.areaM2).toBe(22);
        expect(r.guia?.respondidas.some((id) => id.startsWith(MEDIDA_DITA))).toBe(false);
      }
    });

    it.each([false, true])('B: 12 m² repetidos na mesma fala valem sobre os 16 ajustados (segunda primeiro: %s)', (inverter) => {
      const o = comMedidaAvancada(12);
      const primeira = area({ area: elemento, acao: 'mudar', nome, areaM2: 12 });
      const segunda = area({
        area: elemento, acao: 'mudar', nome: elemento === 'outros' ? `${nome} 2` : null, areaM2: 6,
      });
      const volta = aplicar(inverter ? [segunda, primeira] : [primeira, segunda], o);
      expect(volta.recusadas).toEqual([]);
      expect(volta.orcamento.guia?.externas.find((a) => a.id === elemento)?.areaM2).toBe(18);
      expect(volta.orcamento.ambientes.find((a) => a.id === elemento)?.medidas).toEqual({
        tipo: 'area', areaM2: 18,
      });
      expect(volta.orcamento.ambientes.some((a) => a.id === `${elemento}-2`)).toBe(false);
      if (misto) expect(volta.orcamento.guia?.externas.find((a) => a.nome === 'Pergolado')?.areaM2).toBe(10);
    });
  });

  describe.each([false, true])('duas áreas legadas com pergolado (%s)', (misto) => {
    function obra(primeiraM2: number | null, segundaM2: number | null): Orcamento {
      const guia = guiaLegado();
      const o = montar(vazio(), {
        ...guia,
        externas: guia.externas.map((a) => ({
          ...a, areaM2: a.id === 'outros' ? primeiraM2 : segundaM2,
        })),
      }, perfil);
      return misto ? aplicar([area({
        nome: 'Pergolado', material: 'madeira', areaM2: 10, acabamento: 'verniz',
      })], o).orcamento : o;
    }

    function medir(o: Orcamento, id: string, areaM2: number, modo: 'IA' | 'botões'): Orcamento {
      const alvo = o.guia?.externas.find((a) => a.id === id);
      if (!o.guia || !alvo) throw new Error('Faltou a área legada');
      if (modo === 'IA') {
        const volta = aplicar([area({ acao: 'mudar', nome: alvo.nome, areaM2 })], o);
        expect(volta.recusadas).toEqual([]);
        return volta.orcamento;
      }
      return montar(o, responder(o.guia, `area:${id}`, {
        areaM2, larguraM: null, alturaM: null, nome: alvo.nome, material: 'alvenaria',
      }), perfil);
    }

    it.each([
      ['IA', null, 8, 'outros', 12], ['botões', null, 8, 'outros', 12],
      ['IA', 12, null, 'outros-2', 8], ['botões', 12, null, 'outros-2', 8],
    ] as const)('soma 20 m² por %s ao completar as medidas %s e %s', (modo, primeira, segunda, id, medida) => {
      const o = obra(primeira, segunda);
      const pronto = medir(o, id, medida, modo);
      expect(pronto.guia?.externas.filter((a) => a.material === undefined)).toEqual([
        expect.objectContaining({ id: 'outros', areaM2: 20 }),
      ]);
      const r = calcular(pronto);
      const raspagem = doLugar(pronto, 'outros', 'raspagem');
      expect(raspagem).toBeDefined();
      expect(r.areas.find((a) => a.servicoId === raspagem?.id)?.areaM2).toBe(5);
      if (misto) expect(pronto.guia?.externas.find((a) => a.nome === 'Pergolado')?.areaM2).toBe(10);
    });

    it.each([
      ['Outra área', 'outros-2', 'Outra área 2'],
      ['Outra área 2', 'outros', 'Outra área'],
    ] as const)('tirar %s preserva o serviço e os ajustes da sobrevivente', (retirada, id, nome) => {
      const o = obra(12, 6);
      const servico = doLugar(o, id, 'pintura-parede-externa');
      if (!servico) throw new Error('Faltou o serviço da área sobrevivente');
      const ajustado: Orcamento = {
        ...o,
        ambientes: o.ambientes.map((a) => a.id === id
          ? { ...a, medidas: { tipo: 'area', areaM2: 16 } }
          : a),
        servicos: o.servicos.map((s) => s.id === servico.id ? { ...s, demaos: 4 } : s),
      };
      const volta = aplicar([area({ acao: 'tirar', nome: retirada })], ajustado);
      expect(volta.recusadas).toEqual([]);
      const pronto = volta.orcamento;
      if (!pronto.guia) throw new Error('Faltou o guia após a retirada');
      const sobrevivente = pronto.guia.externas.find((a) => a.nome === nome);
      expect(sobrevivente).toEqual(o.guia?.externas.find((a) => a.nome === nome));
      expect(pronto.guia.externas.some((a) => a.nome === retirada)).toBe(false);
      const fila = perguntas(pronto.guia, { perfil, temRegiao: true }).map((p) => p.id);
      expect(fila).toEqual(expect.arrayContaining([`estado:${id}`, `cor:${id}`]));
      expect(pronto.ambientes.find((a) => a.id === id)?.medidas).toEqual({ tipo: 'area', areaM2: 16 });
      expect(doLugar(pronto, id, 'pintura-parede-externa')).toMatchObject({ id: servico.id, demaos: 4 });
      if (misto) expect(pronto.guia.externas.find((a) => a.nome === 'Pergolado')?.areaM2).toBe(10);
    });

    it.each(['IA', 'botões'] as const)('mede a sobrevivente por %s e soma a próxima inclusão', (modo) => {
      const o = obra(12, null);
      const retirado = aplicar([area({ acao: 'tirar', nome: 'Outra área' })], o).orcamento;
      const medido = medir(retirado, 'outros-2', 6, modo);
      const volta = aplicar([area({ areaM2: 8 })], medido);
      expect(volta.recusadas).toEqual([]);
      expect(volta.feitas).toContain('Outra área 2: 14 m²');
      expect(volta.orcamento.guia?.externas.filter((a) => a.material === undefined)).toEqual([
        expect.objectContaining({ id: 'outros-2', nome: 'Outra área 2', areaM2: 14 }),
      ]);
      if (misto) expect(volta.orcamento.guia?.externas.find((a) => a.nome === 'Pergolado')?.areaM2).toBe(10);
    });
  });

  it('soma a medida avançada à segunda área legada mesmo com uma peça nova na obra', () => {
    const guia = guiaLegado();
    const o = montar(vazio(), guia, perfil);
    const ajustado: Orcamento = {
      ...o,
      ambientes: o.ambientes.map((a) => a.id === 'outros'
        ? { ...a, medidas: { tipo: 'area', areaM2: 16 } }
        : a),
    };
    const misto = aplicar([area({
      nome: 'Pergolado', material: 'madeira', acabamento: 'verniz', areaM2: 10,
    })], ajustado).orcamento;
    const pergolado = misto.guia?.externas.find((a) => a.nome === 'Pergolado');
    expect(pergolado).toBeDefined();
    expect(misto.ambientes.find((a) => a.id === 'outros')?.medidas).toEqual({ tipo: 'area', areaM2: 16 });

    const volta = aplicar([area({ acao: 'mudar', nome: 'Outra área 2', areaM2: 6 })], misto);
    expect(volta.recusadas).toEqual([]);
    expect(volta.orcamento.guia?.externas).toEqual([{ ...guia.externas[0], areaM2: 22 }, pergolado]);
    expect(volta.orcamento.ambientes.find((a) => a.id === 'outros')?.medidas).toEqual({
      tipo: 'area', areaM2: 22,
    });
  });

  it('corrige só a primeira área legada quando ela é nomeada', () => {
    const guia = guiaLegado();
    const o = montar(vazio(), guia, perfil);
    const volta = aplicar([area({ acao: 'mudar', nome: 'Outra área', areaM2: 15 })], o);
    expect(volta.recusadas).toEqual([]);
    expect(volta.orcamento.guia?.externas).toEqual([{ ...guia.externas[0], areaM2: 15 }, guia.externas[1]]);
    expect(volta.orcamento.ambientes.find((a) => a.id === 'outros')?.medidas).toEqual({
      tipo: 'area', areaM2: 15,
    });
    expect(volta.orcamento.ambientes.find((a) => a.id === 'outros-2')?.medidas).toEqual(
      o.ambientes.find((a) => a.id === 'outros-2')?.medidas,
    );
  });

  it('retira só a segunda área legada e conserva a medida, o diagnóstico e os serviços da primeira', () => {
    const guia = guiaLegado();
    const o = montar(vazio(), guia, perfil);
    const volta = aplicar([area({ acao: 'tirar', nome: 'Outra área 2' })], o);
    expect(volta.recusadas).toEqual([]);
    expect(volta.orcamento.guia?.externas).toEqual([guia.externas[0]]);
    expect(volta.orcamento.ambientes).toEqual(o.ambientes.filter((a) => a.id === 'outros'));
    expect(volta.orcamento.servicos).toEqual(o.servicos.filter((s) => s.ambienteId === 'outros'));
  });

  it('pede qual área legada deve tirar quando o nome falta', () => {
    const o = montar(vazio(), guiaLegado(), perfil);
    const volta = aplicar([area({ acao: 'tirar' })], o);
    expect(volta.orcamento).toBe(o);
    expect(volta.recusadas).toEqual(['Qual área você quer alterar: Outra área ou Outra área 2?']);
  });

  it('dar nome próprio à segunda área pelo cartão separa seu diagnóstico', () => {
    const guia = guiaLegado();
    const g = responder(guia, 'area:outros-2', {
      nome: 'Fundos', material: 'alvenaria', estadoPeca: 'boa', acabamento: 'esmalte',
      larguraM: null, alturaM: null, areaM2: 8,
    });
    expect(g.externas).toEqual([
      guia.externas[0],
      expect.objectContaining({ id: 'outros-2', nome: 'Fundos', areaM2: 8, material: 'alvenaria' }),
    ]);
    expect(perguntas(g, { perfil, temRegiao: true })).toContainEqual(expect.objectContaining({
      id: 'estado:outros-2', texto: 'Fundos: como está?',
    }));
  });

  it.each([false, true])('retira o cartão vazio ao preencher a peça nova (inclusão primeiro: %s)', (incluirPrimeiro) => {
    const o = montar(vazio(), responder(novasRespostas(), 'elementos', ['outros']), perfil);
    const incluir = area({ nome: 'Pergolado', material: 'madeira', acabamento: 'verniz', areaM2: 12 });
    const tirar = area({ acao: 'tirar' });
    const volta = aplicar(incluirPrimeiro ? [incluir, tirar] : [tirar, incluir], o);
    expect(volta.recusadas).toEqual([]);
    expect(volta.orcamento.guia?.externas).toEqual([
      expect.objectContaining({ id: 'outros', nome: 'Pergolado', material: 'madeira', areaM2: 12 }),
    ]);
    expect(volta.orcamento.ambientes).toEqual([
      expect.objectContaining({ id: 'outros', nome: 'Pergolado', medidas: { tipo: 'area', areaM2: 12 } }),
    ]);
  });

  it('preenche o cartão de Outra coisa vazio que veio dos botões', () => {
    const guia = responder(novasRespostas(), 'elementos', ['outros']);
    const o = montar(vazio(), guia, perfil);
    const volta = aplicar([area({
      nome: 'Pergolado', material: 'madeira', acabamento: 'verniz', areaM2: 12,
    })], o);
    expect(volta.recusadas).toEqual([]);
    expect(volta.orcamento.guia?.externas).toEqual([
      expect.objectContaining({ id: 'outros', nome: 'Pergolado', areaM2: 12 }),
    ]);
    expect(volta.orcamento.ambientes.map((a) => a.id)).toEqual(['outros']);
  });

  it.each([false, true])('substitui a única área com nova identidade (inclusão primeiro: %s)', (incluirPrimeiro) => {
    const incluir = area({ nome: 'Banco', material: 'madeira', acabamento: 'verniz', areaM2: 8 });
    const tirar = area({ acao: 'tirar' }); // A obra original só tinha um item.
    const o = aplicar([area({
      nome: 'Pergolado', material: 'madeira', acabamento: 'verniz', areaM2: 12,
    })]).orcamento;
    if (!o.guia) throw new Error('Faltou o guia');
    const [antiga] = o.guia.externas;
    if (!antiga) throw new Error('Faltou a área');
    const ajustado: Orcamento = {
      ...o,
      guia: {
        ...o.guia,
        externas: [{
          ...antiga, diagnostico: {
            condicoes: [{ condicao: 'umidade', parte: 100 }],
            brilho: false, liso: false, cor: 'parecida',
          },
        }],
        descartados: ['serv:outros:area:lixamento-madeira'],
      },
      ambientes: o.ambientes.map((a) => ({
        ...a, nome: 'Ajuste antigo', medidas: { tipo: 'area' as const, areaM2: 50 },
      })),
      servicos: o.servicos
        .filter((s) => s.catalogoId !== 'lixamento-madeira')
        .map((s) => ({ ...s, demaos: 6 })),
    };
    const volta = aplicar(incluirPrimeiro ? [incluir, tirar] : [tirar, incluir], ajustado);
    expect(volta.recusadas).toEqual([]);
    const novas = volta.orcamento.guia?.externas ?? [];
    expect(novas).toEqual([expect.objectContaining({ nome: 'Banco', areaM2: 8, diagnostico: null })]);
    expect(novas[0]?.id).not.toBe(antiga.id);
    expect(volta.orcamento.ambientes).toEqual([
      expect.objectContaining({ nome: 'Banco', medidas: { tipo: 'area', areaM2: 8 } }),
    ]);
    expect(volta.orcamento.servicos.map((s) => [s.catalogoId, s.demaos])).toEqual([
      ['lixamento-madeira', 1], ['verniz-madeira', 2],
    ]);
  });

  it.each(['Quadra', 'Pátio'])('atribui estado e cor a “%s” quando renomeia no mesmo turno', (nome) => {
    const o = aplicar([
      area({ nome: 'Quadra', material: 'alvenaria', areaM2: 20 }),
      area({ nome: 'Banco', material: 'alvenaria', areaM2: 8 }),
    ]).orcamento;
    const volta = aplicar([
      area({ acao: 'mudar', nome: 'Quadra', novoNome: 'Pátio' }),
      estado(['descascando'], { onde: 'fora', area: 'outros', nome, parte: '25' }),
      cor({ area: 'outros', nome, corNova: 'cinza' }),
    ], o);
    expect(volta.recusadas).toEqual([]);
    expect(volta.orcamento.guia?.externas).toEqual([
      expect.objectContaining({
        nome: 'Pátio',
        diagnostico: expect.objectContaining({ condicoes: [{ condicao: 'descascando', parte: 25 }], corNova: 'Cinza' }),
      }),
      expect.objectContaining({ nome: 'Banco', diagnostico: null }),
    ]);
  });

  it('combina inclusão, mudança, retirada, estado e cor sem trocar os alvos', () => {
    const o = aplicar([
      area({ nome: 'Quadra', material: 'alvenaria', areaM2: 20 }),
      area({ nome: 'Banco', material: 'alvenaria', areaM2: 8 }),
    ]).orcamento;
    const volta = aplicar([
      estado(['descascando'], { onde: 'fora', area: 'outros', nome: 'Mureta' }),
      area({ acao: 'mudar', nome: 'Mureta', areaM2: 9 }),
      area({ acao: 'tirar', nome: 'Banco' }),
      cor({ area: 'outros', nome: 'Quadra', corNova: 'cinza' }),
      area({ acao: 'mudar', nome: 'Pátio', areaM2: 22 }),
      area({ acao: 'mudar', nome: 'Quadra', novoNome: 'Pátio' }),
      area({ nome: 'Mureta', material: 'alvenaria', areaM2: 6 }),
    ], o);
    expect(volta.recusadas).toEqual([]);
    expect(volta.orcamento.guia?.externas).toEqual([
      expect.objectContaining({
        nome: 'Pátio', areaM2: 22,
        diagnostico: expect.objectContaining({ condicoes: [], corNova: 'Cinza' }),
      }),
      expect.objectContaining({
        nome: 'Mureta', areaM2: 9,
        diagnostico: expect.objectContaining({ condicoes: [{ condicao: 'descascando', parte: 100 }] }),
      }),
    ]);
  });

  it('uma retirada nomeada não torna inequívoca outra retirada sem nome no mesmo turno', () => {
    const volta = aplicar([
      area({ acao: 'tirar', nome: 'Pérgolado' }),
      area({ acao: 'tirar' }),
    ], duas());
    expect(volta.recusadas[0]).toContain('Qual área você quer alterar');
    expect(volta.orcamento.guia?.externas.map((a) => a.nome)).toEqual(['Estrutura do telhado']);
  });

  it.each(['Pérgolado', 'Estrutura do telhado', '  peRGoLado  ', ' ESTRUTURA  DO   TELHADO '])(
    'corrige só a área identificada por “%s”', (nome) => {
      const o = duas();
      const alvo = nome.toLowerCase().includes('estrutura') ? 'Estrutura do telhado' : 'Pérgolado';
      const volta = aplicar([area({ acao: 'mudar', nome, areaM2: 15 })], o);
      expect(volta.recusadas).toEqual([]);
      expect(volta.orcamento.guia?.externas).toEqual(o.guia?.externas.map((a) =>
        a.nome === alvo ? { ...a, areaM2: 15 } : a,
      ));
      expect(volta.orcamento.ambientes).toEqual(o.ambientes.map((a) =>
        a.nome === alvo ? { ...a, medidas: { tipo: 'area', areaM2: 15 } } : a,
      ));
    },
  );

  it.each(['Pérgolado', 'Estrutura do telhado'])('retira só “%s”', (nome) => {
    const o = duas();
    const ficam = o.ambientes.filter((a) => a.nome !== nome);
    const volta = aplicar([area({ acao: 'tirar', nome })], o);
    expect(volta.recusadas).toEqual([]);
    expect(volta.orcamento.guia?.elementos).toEqual(['outros']);
    expect(volta.orcamento.guia?.externas).toEqual(o.guia?.externas.filter((a) => a.nome !== nome));
    expect(volta.orcamento.ambientes).toEqual(ficam);
    expect(volta.orcamento.servicos).toEqual(o.servicos.filter((s) =>
      ficam.some((a) => a.id === s.ambienteId),
    ));
  });

  it.each(['mudar', 'tirar'] as const)('pede o nome para %s quando há mais de uma área', (acao) => {
    const o = duas();
    const volta = aplicar([area({ acao })], o);
    expect(volta.orcamento).toBe(o);
    expect(volta.recusadas).toEqual(['Qual área você quer alterar: Pérgolado ou Estrutura do telhado?']);
  });

  it('não corrige nem remove uma área quando o nome informado não existe', () => {
    const o = duas();
    for (const acao of ['mudar', 'tirar'] as const) {
      const volta = aplicar([area({ acao, nome: 'Quadra' })], o);
      expect(volta.orcamento).toBe(o);
      expect(volta.recusadas[0]).toContain('Não encontrei “Quadra”');
    }
  });

  it('não escolhe entre dois registros com o mesmo nome normalizado', () => {
    const o = aplicar([
      area({ nome: 'Pérgolado', material: 'madeira', areaM2: 12 }),
      area({ nome: 'Pergolado', material: 'ferro', areaM2: 8 }),
    ]).orcamento;
    const volta = aplicar([area({ acao: 'tirar', nome: 'pergolado' })], o);
    expect(volta.orcamento).toBe(o);
    expect(volta.recusadas[0]).toContain('Mais de uma área tem esse nome');
  });

  it('uma área só pode ser corrigida, renomeada e retirada sem repetir o nome', () => {
    const o = aplicar([area({ nome: 'Pérgolado', material: 'madeira', areaM2: 12 })]).orcamento;
    const mudada = aplicar([area({ acao: 'mudar', novoNome: 'Cobertura', areaM2: 15 })], o).orcamento;
    expect(mudada.guia?.externas).toEqual([expect.objectContaining({ nome: 'Cobertura', areaM2: 15 })]);
    expect(aplicar([area({ acao: 'tirar' })], mudada).orcamento.guia?.externas).toEqual([]);
  });

  it('renomeia pelo nome atual e aceita uma terceira área independente', () => {
    const o = duas();
    const volta = aplicar([
      area({ acao: 'mudar', nome: 'pergolado', novoNome: 'Cobertura' }),
      area({ nome: 'Quadra', material: 'alvenaria', areaM2: 40 }),
    ], o);
    expect(volta.recusadas).toEqual([]);
    expect(volta.orcamento.guia?.externas.map((a) => [a.nome, a.areaM2])).toEqual([
      ['Cobertura', 12], ['Estrutura do telhado', 8], ['Quadra', 40],
    ]);
  });

  it('uma retirada por nome prevalece sobre a retirada redundante do grupo', () => {
    const o = duas();
    const volta = aplicar([
      { ...ambos, incluir: [], tirar: ['outros'] },
      area({ acao: 'tirar', nome: 'Pergolado' }),
    ], o);
    expect(volta.recusadas).toEqual([]);
    expect(volta.orcamento.guia?.externas.map((a) => a.nome)).toEqual(['Estrutura do telhado']);
  });

  it('diagnostica cada área de alvenaria e gera só o preparo que cabe a cada uma', () => {
    const o = aplicar([
      area({ nome: 'Banco', material: 'alvenaria', areaM2: 12 }),
      area({ nome: 'Quadra', material: 'alvenaria', areaM2: 40 }),
    ]).orcamento;
    const [banco, quadra] = o.guia?.externas ?? [];
    if (!banco || !quadra || !o.guia) throw new Error('Faltaram as duas áreas');
    const perguntasDaObra = perguntas(o.guia, { perfil, temRegiao: true }).map((p) => p.id);
    expect(perguntasDaObra).toEqual(expect.arrayContaining([
      `estado:${banco.id}`, `cor:${banco.id}`, `estado:${quadra.id}`, `cor:${quadra.id}`,
    ]));
    const volta = aplicar([
      estado(['descascando'], { onde: 'fora', area: 'outros', nome: 'Banco', parte: '25' }),
      estado(['umidade'], { onde: 'fora', area: 'outros', nome: 'Quadra' }),
    ], o);
    expect(volta.recusadas).toEqual([]);
    expect(volta.orcamento.guia?.externas.map((a) => a.diagnostico?.condicoes)).toEqual([
      [{ condicao: 'descascando', parte: 25 }],
      [{ condicao: 'umidade', parte: 100 }],
    ]);
    expect(doLugar(volta.orcamento, banco.id, 'raspagem')?.parteArea).toBe(0.25);
    expect(doLugar(volta.orcamento, banco.id, 'pintura-parede-externa')).toBeDefined();
    expect(volta.orcamento.servicos.some((s) => s.ambienteId === quadra.id)).toBe(false);
  });

  it.each([
    ['alvenaria', 'Quadra', 'boa', 'esmalte', ['pintura-parede-externa']],
    ['ferro', 'Estrutura do telhado', 'ferrugem', 'esmalte',
      ['remocao-metal', 'repintura-fundo-metal', 'repintura-metal']],
    ['madeira', 'Pergolado', 'nova', 'verniz', ['lixamento-madeira', 'verniz-madeira']],
  ] as const)('G5: usa a área e os serviços de %s', (material, nome, estadoPeca, acabamento, ids) => {
    const o = guiado([
      ['elementos', ['outros']],
      ['area:outros', { nome, material, estadoPeca, acabamento, areaM2: 12, larguraM: null, alturaM: null }],
    ]);
    const r = calcular(o);
    expect(o.ambientes).toEqual([
      expect.objectContaining({ id: 'outros', nome, medidas: { tipo: 'area', areaM2: 12 } }),
    ]);
    expect(o.servicos.map((s) => s.catalogoId)).toEqual(ids);
    expect(r.areas).toHaveLength(ids.length);
    expect(r.areas.every((a) => a.areaM2 === 12)).toBe(true);
    expect(textoDaLista(o, r)).toContain(nome);
    expect(JSON.stringify(montarLista(o, r, '2000-01-01'))).toContain(nome);
    expect(JSON.stringify(montarDocumento(o, r, '2000-01-01'))).toContain(nome);
  });

  it('G5: entende outra coisa no texto e deixa preços sem referência pendentes', () => {
    const lida = lerMudancas([{
      tipo: 'area-externa', acao: 'incluir', area: 'outros', nome: 'Pergolado',
      material: 'madeira', estadoPeca: 'nova', acabamento: 'verniz', areaM2: 12,
    }]);
    expect(lida.ignoradas).toBe(0);
    const o = aplicar(lida.mudancas, novoOrcamento('2000-01-01')).orcamento;
    expect(o.guia?.externas[0]).toMatchObject({ nome: 'Pergolado', material: 'madeira', areaM2: 12 });
    expect(filaDaEntrevista(o, perfil).map((p) => p.id)).not.toContain('area:outros');
    expect(calcular(o).total).toBeNull();
    expect(calcular(o).pendencias).toContainEqual(expect.objectContaining({ motivo: 'preco' }));
  });

  it('G7: aceita mudança de área sem nenhum dos campos novos', () => {
    const lida = lerMudancas([{
      tipo: 'area-externa', acao: 'incluir', area: 'muro', larguraM: 12, alturaM: 2,
    }]);
    expect(lida).toEqual({ mudancas: [muro], ignoradas: 0 });
  });
});

it('mantém as diárias individuais ao alterar apenas a condução', () => {
  const base = aplicar([{ tipo: 'diarias-ajudantes', valores: [150, 180] }]).orcamento;
  const depois = aplicar([equipe({ transporteReais: 25 })], base).orcamento;
  expect(depois.equipe?.outros.map(p => p.diaria)).toEqual([15000, 18000]);
});

describe('o que a obra tem de diferente em cada lugar', () => {
  const guia = (o: Orcamento): RespostasGuia => o.guia ?? novasRespostas();
  const novamente: De<'area-externa'> = { ...muro, larguraM: 5 };

  it('altura não dita usa a comum e avisa que falta medir; dita ou corrigida, não', () => {
    const o = casa(ambos);
    expect(comAlturaSuposta(o).map((c) => c.nome)).toEqual(['Quarto', 'Sala']);
    expect(verificar(o, calcular(o)).find((a) => a.id.startsWith('altura'))?.texto)
      .toMatch(/2,6 m de altura sem medida \(Quarto, Sala\)/);
    expect(JSON.stringify(montarDocumento(o, calcular(o), '2000-01-01'))).toMatch(/preliminar/i);

    const medida = aplicar([comodo('quarto', { acao: 'mudar', alturaM: 2.6 })], o).orcamento;
    expect(comAlturaSuposta(medida).map((c) => c.nome)).toEqual(['Sala']);
    const outra = aplicar([comodo('quarto', { acao: 'mudar', comprimentoM: 4, larguraM: 3 })], medida);
    expect(comAlturaSuposta(outra.orcamento).map((c) => c.nome)).toEqual(['Sala']);
  });

  it('só com a área das paredes, pede o chão para proteger e calcula com ele', () => {
    const proteger: Mudanca = { tipo: 'piso', proteger: true, areaM2: null };
    const o = aplicar([comodo('quarto', { paredesM2: 40 }), estado(['conservada']), proteger]).orcamento;
    const id = guia(o).comodos[0]!.id;
    expect(filaDaEntrevista(o, perfil).map((p) => p.id)).toContain(`piso:${id}`);
    expect(o.servicos.some((s) => s.superficie === 'piso')).toBe(true);
    expect(calcular(o).total).toBeNull();

    const r = aplicar([comodo('quarto', { acao: 'mudar', pisoM2: 9 })], o);
    expect(r.recusadas).toEqual([]);
    expect(r.feitas).toContain('Quarto: chão de 9 m²');
    const piso = r.orcamento.servicos.find((s) => s.superficie === 'piso')!;
    expect(calcular(r.orcamento).areas.find((a) => a.servicoId === piso.id)?.areaM2).toBe(9);
    expect(filaDaEntrevista(r.orcamento, perfil).map((p) => p.id)).not.toContain(`piso:${id}`);
  });

  it('a umidade é confirmada em cada superfície, e a nova volta a perguntar', () => {
    const o = casa(
      ambos,
      estado(['umidade'], { comodo: 'quarto' }),
      estado(['umidade'], { comodo: 'sala' }),
    );
    const g = guia(o);
    const [quarto, sala] = g.comodos.map((c) => c.id) as [string, string];
    const pergunta = perguntas(g, { perfil, temRegiao: true }).find((p) => p.id === 'conserto-umidade');
    expect(pergunta?.tipo).toBe('varias');
    expect(pergunta?.opcoes.map((x) => x.valor)).toEqual([`${quarto}:paredes`, `${sala}:paredes`]);

    const depois = responder(g, 'conserto-umidade', [`${quarto}:paredes`]);
    const pronto = montar(o, depois, perfil);
    expect(doLugar(pronto, quarto, 'pintura-parede-interna')).toBeDefined();
    expect(doLugar(pronto, sala, 'pintura-parede-interna')).toBeUndefined();
    expect(respostaEmTexto(depois, pergunta!)).toBe('Quarto: paredes');

    const todas = responder(g, 'conserto-umidade', 'sim');
    const nova = aplicar([estado(['umidade'], { onde: 'teto' })], montar(o, todas, perfil));
    const estados = superficiesUmidas(guia(nova.orcamento));
    expect(estados.filter((x) => x.vai).map((x) => x.nome)).toEqual(['Quarto: paredes', 'Sala: paredes']);
    expect(estados.filter((x) => !x.vai).map((x) => x.nome)).toEqual(['Quarto: teto', 'Sala: teto']);
    expect(guia(nova.orcamento).respondidas).not.toContain('conserto-umidade');
  });

  it('outro muro com estado próprio não soma e recebe só o preparo dele', () => {
    const o = aplicar([muro, estado(['conservada'], { onde: 'fora', area: 'muro' })]).orcamento;
    const r = aplicar([
      { ...novamente, separada: true },
      estado(['descascando'], { onde: 'fora', area: 'muro', nome: 'Muro 2', parte: '100' }),
    ], o);
    expect(r.recusadas).toEqual([]);
    const [um, dois] = guia(r.orcamento).externas;
    expect([um?.nome, dois?.nome]).toEqual(['Muro', 'Muro 2']);
    expect(dois?.separada).toBe(true);
    expect(doLugar(r.orcamento, um!.id, 'raspagem')).toBeUndefined();
    const raspagem = doLugar(r.orcamento, dois!.id, 'raspagem');
    expect(raspagem).toBeDefined();
    const dele = r.orcamento.servicos.filter((s) => s.ambienteId === dois!.id).map((s) => s.id);
    const areas = calcular(r.orcamento).areas.filter((a) => dele.includes(a.servicoId));
    expect(areas.length).toBeGreaterThan(0);
    expect(areas.every((a) => a.areaM2 === 10)).toBe(true);

    // Sem nome, medir não sabe qual; com nome, tira só a que foi dita.
    expect(aplicar([{ ...muro, acao: 'mudar' }], r.orcamento).recusadas[0]).toMatch(/Qual área/);
    const sem = aplicar([{ ...muro, acao: 'tirar', nome: 'Muro 2', larguraM: null, alturaM: null }], r.orcamento);
    expect(guia(sem.orcamento).externas.map((a) => a.nome)).toEqual(['Muro']);
  });

  it('muros do mesmo jeito continuam somando, e o nome de um deles não separa sozinho', () => {
    const o = aplicar([muro]).orcamento;
    const somado = aplicar([novamente], o).orcamento;
    expect(guia(somado).externas.some((a) => a.separada)).toBe(false);
    const r = aplicar([estado(['mofo'], { onde: 'fora', area: 'muro', nome: 'Muro 2' })], somado);
    expect(r.recusadas[0]).toMatch(/somado em Muro/);
  });

  it('as horas dos buracos entram sem repetir o estado, e só onde há buraco', () => {
    const o = casa(ambos, estado(['buracos']));
    const r = aplicar([estado([], { horasBuracos: 3 })], o);
    expect(r.feitas).toContain('Fechar os buracos: 3 h');
    expect(guia(r.orcamento).horasBuracos).toBe(3);
    const sem = aplicar([estado([], { horasBuracos: 3 })], casa(ambos, estado(['conservada'])));
    expect(sem.recusadas).toEqual(['Diga onde há buracos para eu somar as horas de fechar.']);
  });
});
