// Negociação: o que um valor cobrado significa para quem cobra (contrato, seção 3).
import { arredondar, dividir, fracao, inteiroMaisProximo, vezes } from './calculo';
import type { Centavos, Orcamento, Resultado } from './tipos';

export interface Efeito {
  liquido: Centavos; // valor − imposto sobre o valor
  sobra: Centavos; // liquido − custo direto − despesas; negativa = falta
  cobreCustos: boolean; // paga tudo menos a sua diária
  remuneracaoDia: Centavos | null; // null: não há diária sua (sem equipe ou sem o valor)
  prejuizo: Centavos; // o que sai do bolso, mesmo sem receber nada pelo trabalho
  reserva: Centavos; // a sobra enche primeiro a reserva, depois vira lucro
  lucro: Centavos;
  reducaoLucro: Centavos; // lucro do recomendado − lucro neste valor, no mínimo 0
  margemPct: number; // lucro ÷ valor
  diferencaDiaria: Centavos | null; // remuneracaoDia − desejada
  desconto: Centavos; // recomendado − valor (negativo = acima)
}

export interface Aviso {
  nivel: 'bom' | 'atencao' | 'ruim';
  texto: string;
}

/** `r` é o resultado de `calcular(o)`; `valor`, centavos inteiros não negativos. */
export function efeitoDoValor(o: Orcamento, r: Resultado, valor: Centavos): Efeito {
  const { impostoPct } = o.percentuais;
  const taxa =
    impostoPct >= 0 && impostoPct < 100 ? dividir(fracao(impostoPct), fracao(100)) : fracao(0);
  const liquido = valor - inteiroMaisProximo(vezes(fracao(valor), taxa));
  const sobra = liquido - r.custoDireto - r.despesas;

  // Sem equipe não há diária sua: tudo o que é custo precisa ser pago.
  const desejada = o.equipe?.voce ?? null;
  const suaParte = o.equipe ? (r.maoDeObra.find((l) => l.id === 'voce')?.subtotal ?? 0) : 0;
  const dias = r.prazo?.dias ?? 0;
  const recebido = Math.max(0, suaParte + sobra);
  let remuneracaoDia = desejada;
  if (desejada !== null && sobra < 0) {
    remuneracaoDia =
      dias > 0 ? inteiroMaisProximo(dividir(fracao(recebido), fracao(dias))) : 0;
  }

  const reserva = Math.min(Math.max(0, sobra), r.reserva);
  const lucro = Math.max(0, sobra) - reserva;
  return {
    liquido,
    sobra,
    cobreCustos: sobra + suaParte >= 0,
    remuneracaoDia,
    prejuizo: Math.max(0, -(sobra + suaParte)),
    reserva,
    lucro,
    reducaoLucro: Math.max(0, r.lucro - lucro),
    margemPct: valor > 0 ? arredondar(dividir(fracao(lucro * 100), fracao(valor)), 2) : 0,
    diferencaDiaria:
      remuneracaoDia === null || desejada === null ? null : remuneracaoDia - desejada,
    desconto: r.recomendado - valor,
  };
}

const dinheiro = (centavos: Centavos): string =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function avisosDoValor(e: Efeito): Aviso[] {
  const avisos: Aviso[] = [];
  const avisar = (nivel: Aviso['nivel'], texto: string) => avisos.push({ nivel, texto });

  if (!e.cobreCustos) {
    avisar('ruim', 'Esse valor não cobre todos os custos previstos.');
    avisar('ruim', `Você tiraria ${dinheiro(e.prejuizo)} do próprio bolso.`);
  }
  const temDiaria = e.remuneracaoDia !== null;
  if (e.sobra < 0 && e.remuneracaoDia !== null) {
    const nivel = e.cobreCustos ? 'atencao' : 'ruim';
    avisar(nivel, `Nesse valor, sua remuneração diária será de ${dinheiro(e.remuneracaoDia)}.`);
    avisar(nivel, 'Nesse valor, você receberá menos do que deseja ganhar por dia.');
  } else if (e.sobra >= 0) {
    avisar(
      'bom',
      temDiaria
        ? 'Esse valor cobre os custos e mantém sua remuneração desejada.'
        : 'Esse valor cobre os custos.',
    );
  }
  // Abaixo do custo os avisos de cima já dizem o que importa.
  if (e.reducaoLucro > 0 && e.cobreCustos) {
    avisar('atencao', `Esse desconto reduzirá seu lucro em ${dinheiro(e.reducaoLucro)}.`);
  }
  return avisos;
}
