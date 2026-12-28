// Valores fictícios, conferidos à mão.
import { describe, expect, it } from 'vitest';
import { calcular } from './calculo';
import { diariaDoPerfil, diasDeSecagem } from './equipe';
import type {
  EntradaCalculo,
  Equipe,
  Extra,
  PerfilProfissional,
  Pessoa,
  Servico,
  Superficie,
} from './tipos';

const SEM_PRECO = { centavos: null, origem: null };
const digitado = (centavos: number) => ({
  centavos,
  origem: { tipo: 'digitado', data: '2027-01-01' } as const,
});

const servico = (mudancas: Partial<Servico> = {}): Servico => ({
  id: 's',
  catalogoId: 'pintura-parede-interna',
  nome: 'Pintura fictícia',
  ambienteId: 'a',
  superficie: 'area',
  demaos: 2,
  demaosPadrao: 2,
  consumos: [],
  horas: [
    { funcaoId: 'sinapi:88310', horasPorM2: 0.2 },
    { funcaoId: 'sinapi:88316', horasPorM2: 0.05 },
  ],
  maoDeObra: { modo: 'hora' },
  ...mudancas,
});

const equipe = (mudancas: Partial<Equipe> = {}): Equipe => ({
  voce: 20_000,
  outros: [],
  transporteDia: 1000,
  alimentacaoDia: 1500,
  despesasDia: 0,
  jornadaH: 8,
  rendimentoExtraPct: 80,
  diasInformados: null,
  ...mudancas,
});

const pintores = (quantidade: number): Pessoa => ({
  id: 'pintores',
  funcao: 'pintor',
  quantidade,
  diaria: 18_000,
});
const ajudantes = (quantidade: number): Pessoa => ({
  id: 'ajudantes',
  funcao: 'ajudante',
  quantidade,
  diaria: 10_000,
});

/** Um pano de `areaM2`: 0,2 h de pintor e 0,05 h de servente por m². */
const obra = (
  mudancas: Partial<Equipe> = {},
  parte: Partial<EntradaCalculo> = {},
  areaM2 = 100,
): EntradaCalculo => ({
  ambientes: [{ id: 'a', nome: 'Pano fictício', medidas: { tipo: 'area', areaM2 }, vaos: [] }],
  servicos: [servico()],
  insumos: [],
  funcoes: [
    { id: 'sinapi:88310', nome: 'Pintor', precoHora: SEM_PRECO },
    { id: 'sinapi:88316', nome: 'Servente', precoHora: SEM_PRECO },
  ],
  extras: [],
  percentuais: { despesasPct: 4, impostoPct: 0, lucroPct: 7.4, reservaPct: 10 },
  equipe: equipe(mudancas),
  ...parte,
});

const prazo = (e: EntradaCalculo) => calcular(e).prazo;

describe('prazo da equipe', () => {
  it('sozinho, as horas do servente também são suas', () => {
    // 25 h ÷ 8 = 3,13 → 3,5
    expect(prazo(obra())).toEqual({
      horasPintor: 25,
      horasAjudante: 0,
      dias: 3.5,
      visitas: 4,
      pessoas: 1,
      pessoasUteis: 1,
    });
  });

  it('com ajudante, o pintor não faz menos que as horas dele', () => {
    // pintor: 20 h ÷ 8 = 2,5; os dois: 25 h ÷ 14,4 = 1,74
    expect(prazo(obra({ outros: [ajudantes(1)] }))).toMatchObject({
      horasPintor: 20,
      horasAjudante: 5,
      dias: 2.5,
      visitas: 3,
    });
  });

  it('dobrar a equipe não corta o prazo à metade', () => {
    expect(prazo(obra())?.dias).toBe(3.5);
    expect(prazo(obra({ outros: [pintores(1)] }))?.dias).toBe(2); // 25 ÷ 14,4 = 1,74
    expect(prazo(obra({ outros: [ajudantes(1)] }))?.dias).toBe(2.5);
    // 20 ÷ 14,4 = 1,39 → 1,5, mais que a metade de 2,5
    expect(prazo(obra({ outros: [pintores(1), ajudantes(2)] }))?.dias).toBe(1.5);
  });

  it('quem não cabe na área é pago e não adianta o prazo', () => {
    // 40 m² → cabem 2. 10 h: sozinho 1,25 → 1,5; dois ou três, 0,69 → 1
    expect(prazo(obra({}, {}, 40))?.dias).toBe(1.5);
    expect(prazo(obra({ outros: [pintores(1)] }, {}, 40))?.dias).toBe(1);
    expect(prazo(obra({ outros: [pintores(2)] }, {}, 40))).toMatchObject({
      dias: 1,
      pessoas: 3,
      pessoasUteis: 2,
    });
  });

  it('cômodo conta pelo piso; sem piso conhecido, pelas paredes', () => {
    const cinco = { outros: [pintores(4)] };
    const paredes = [servico({ superficie: 'paredes' })];
    const em = (medidas: EntradaCalculo['ambientes'][number]['medidas']) =>
      prazo(
        obra(cinco, {
          ambientes: [{ id: 'a', nome: 'Cômodo fictício', medidas, vaos: [] }],
          servicos: paredes,
        }),
      )?.pessoasUteis;

    // piso 20 m² → 2; paredes 100 m² sem piso → 5
    expect(em({ tipo: 'comodo', comprimentoM: 5, larguraM: 4, peDireitoM: 2.5 })).toBe(2);
    expect(em({ tipo: 'direto', paredesM2: 100, tetoM2: null })).toBe(5);
  });

  it('os dias informados substituem os calculados', () => {
    expect(prazo(obra({ diasInformados: 2 }))).toMatchObject({ dias: 2, visitas: 2 });
  });

  it('jornada zero é pendência, sem dividir por zero', () => {
    const r = calcular(obra({ jornadaH: 0 }));
    expect(r.prazo?.dias).toBe(0);
    expect(r.total).toBeNull();
  });
});

describe('secagem', () => {
  const em = (catalogoId: string, superficie: Superficie, demaos = 2, ambienteId = 'a') =>
    servico({ catalogoId, superficie, demaos, ambienteId });

  it('parede e teto secam juntos, e um ambiente não espera o outro', () => {
    const quarto = [
      em('massa-corrida', 'paredes'), // 1
      em('selador-interno', 'paredes', 1), // 0,5
      em('pintura-parede-interna', 'paredes'), // 2 × 0,5
      em('pintura-teto', 'teto'), // 1
    ];
    expect(diasDeSecagem(quarto)).toBe(3); // 2,5 para cima
    expect(diasDeSecagem([...quarto, em('pintura-parede-interna', 'paredes', 2, 'b')])).toBe(3);
  });

  it('esmalte conta um dia por demão; limpeza não espera', () => {
    expect(diasDeSecagem([em('esmalte-metal', 'area', 3)])).toBe(3);
    expect(diasDeSecagem([em('limpeza-final', 'piso', 1)])).toBe(0);
  });
});

describe('custo da equipe', () => {
  it('diárias por pessoa e gastos por visita', () => {
    const r = calcular(obra({ outros: [ajudantes(1)] }));
    expect(r.maoDeObra.map((l) => [l.id, l.quantidade, l.unidade, l.subtotal])).toEqual([
      ['voce', 2.5, 'dia', 50_000],
      ['ajudantes', 2.5, 'dia', 25_000],
    ]);
    expect(r.extras.map((l) => [l.id, l.quantidade, l.subtotal])).toEqual([
      ['transporte-equipe', 3, 3000],
      ['alimentacao-equipe', 3, 4500],
    ]);
    // CD 825; F 4% = 33; R 82,50; lucro 7,4% de 940,50 = 69,60
    expect(r).toMatchObject({
      custoDireto: 82_500,
      despesas: 3300,
      reserva: 8250,
      minimo: 85_800,
      recomendado: 101_010,
      faixa: { de: 92_149, ate: 101_010 },
      total: 101_010,
      pendencias: [],
    });
  });

  it('despesas cadastradas substituem o percentual', () => {
    expect(calcular(obra({ despesasDia: 1000 })).despesas).toBe(3500); // 3,5 dias
  });

  it('com deslocamento no orçamento, o transporte da equipe não entra', () => {
    const deslocamento: Extra = {
      id: 'd',
      catalogoId: 'deslocamento',
      descricao: 'Deslocamento',
      quantidade: 4,
      preco: digitado(3000),
    };
    const r = calcular(obra({}, { extras: [deslocamento] }));
    expect(r.extras.map((l) => l.id)).toEqual(['d', 'alimentacao-equipe']);
  });

  it('o extra por visita acompanha o prazo, só com equipe', () => {
    const porVisita: Extra = {
      id: 'v',
      descricao: 'Estacionamento',
      quantidade: 1,
      preco: digitado(500),
      porVisita: true,
    };
    const e = obra({}, { extras: [porVisita] });
    expect(calcular(e).extras[0]).toMatchObject({ quantidade: 4, subtotal: 2000 });
    expect(calcular({ ...e, equipe: undefined }).extras[0]).toMatchObject({ quantidade: 1 });
  });

  it('sem a sua diária há pendência, nunca zero', () => {
    for (const e of [obra({ voce: null }), obra({ voce: null }, { servicos: [] })]) {
      const r = calcular({ ...e, extras: [] });
      expect(r.total).toBeNull();
      expect(r.pendencias).toContainEqual(
        expect.objectContaining({ itemId: 'voce', motivo: 'preco' }),
      );
    }
  });

  it('mão de obra por m² soma à parte e não entra nas horas', () => {
    const porM2 = servico({ maoDeObra: { modo: 'm2', preco: digitado(1000) } });
    const r = calcular(obra({}, { servicos: [porM2] }));
    expect(r.prazo).toMatchObject({ horasPintor: 0, dias: 0 });
    expect(r.maoDeObra.map((l) => [l.unidade, l.subtotal])).toEqual([['m²', 100_000]]);
    expect(r.horasPorServico).toEqual([]);
  });

  it('as horas fixas entram no prazo sem precisar de preço por hora', () => {
    const horasFixas = [{ id: 'm', descricao: 'Móveis', horasPintor: 3, horasAjudante: 1 }];
    const r = calcular(obra({}, { horasFixas }));
    expect(r.prazo?.horasPintor).toBe(29);
    expect(r.pendencias).toEqual([]);
  });

  it('sem equipe, nada muda: paga por hora e não há prazo', () => {
    const e = obra({}, { equipe: undefined });
    e.funcoes = e.funcoes.map((f) => ({ ...f, precoHora: digitado(3000) }));
    const r = calcular(e);
    expect(r.prazo).toBeNull();
    expect(r.maoDeObra.map((l) => [l.quantidade, l.unidade])).toEqual([
      [20, 'h'],
      [5, 'h'],
    ]);
    expect(r.extras).toEqual([]);
  });
});

describe('diária do perfil', () => {
  const perfil = (mudancas: Partial<PerfilProfissional>): PerfilProfissional => ({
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
    ...mudancas,
  });

  it('a digitada vence; senão, renda ÷ dias', () => {
    expect(diariaDoPerfil(perfil({ diaria: 25_000, rendaMensal: 400_000 }))).toBe(25_000);
    expect(diariaDoPerfil(perfil({ rendaMensal: 400_000 }))).toBe(20_000);
    expect(diariaDoPerfil(perfil({ rendaMensal: 100_000, diasMes: 3 }))).toBe(33_333);
  });

  it('sem valores ou com zero dias, é null', () => {
    expect(diariaDoPerfil(perfil({}))).toBeNull();
    expect(diariaDoPerfil(perfil({ rendaMensal: 400_000, diasMes: 0 }))).toBeNull();
  });
});
