import { describe, expect, it } from 'vitest';
import { novoOrcamento } from '../../padroes';
import {
  linkWhatsapp,
  mensagemWhatsapp,
  telefoneLegivel,
  telefoneWhatsapp,
} from './whatsapp';

// Telefones, nomes e endereço são fictícios.
describe('telefoneWhatsapp', () => {
  it('reconhece os formatos usados no Brasil, com texto em volta', () => {
    for (const contato of [
      '(11) 98765-4321',
      '(11)98765-4321',
      '11 9 8765-4321',
      '11.98765.4321',
      '11987654321',
      '5511987654321',
      '+55 11 98765-4321',
      '+55 (11) 98765-4321',
      '(+55) 11 98765-4321',
      '11 98765\u20114321',
      'Zap da Pessoa Fictícia: (11) 98765-4321, à tarde',
      'Rua 10, tel. 11 98765-4321.',
      '(11) 98765-4321 ap 12',
      'CPF 123.456.789-09 / (11) 98765-4321',
    ]) {
      expect(telefoneWhatsapp(contato), contato).toBe('5511987654321');
    }
    expect(telefoneWhatsapp('(11) 3456-7890')).toBe('551134567890');
    expect(telefoneWhatsapp('(11) 3456-7890 ramal 12')).toBe('551134567890');
    expect(telefoneWhatsapp('(55) 98765-4321')).toBe('5555987654321');
  });

  it('na dúvida, fica sem número', () => {
    for (const contato of [
      '',
      'cliente@exemplo.invalid',
      '98765-4321',
      '98765-4321 ap 12',
      '+1 415 555 2671',
      '+1 555 010 0000 00',
      '123.456.789-09',
      '987.654.321-00',
      '12345678909',
      '12.345.678/0001-90',
      '(01) 98765-4321',
      '(20) 98765-4321',
      '(11) 98765-4321 / (21) 91234-5678',
      '(11) 98765-4321 ou 91234-5678',
      '11987654321 11912345678',
    ]) {
      expect(telefoneWhatsapp(contato), contato).toBeNull();
    }
  });

  it('mostra o número de um jeito conferível', () => {
    expect(telefoneLegivel('5511987654321')).toBe('+55 (11) 98765-4321');
    expect(telefoneLegivel('551134567890')).toBe('+55 (11) 3456-7890');
  });
});

describe('linkWhatsapp', () => {
  const mensagem = 'Olá! Orçamento & condições:\nTotal: 10% de ação + já.';

  it('leva o número e a mensagem com acentos e quebras de linha', () => {
    const link = new URL(linkWhatsapp('(11) 98765-4321', mensagem));
    expect(`${link.origin}${link.pathname}`).toBe('https://wa.me/5511987654321');
    expect(link.searchParams.get('text')).toBe(mensagem);
    expect(link.href).toContain('%0A');
  });

  it('abre sem número quando o contato não é telefone', () => {
    const link = new URL(linkWhatsapp('cliente@exemplo.invalid', mensagem));
    expect(link.pathname).toBe('/');
    expect(link.searchParams.get('text')).toBe(mensagem);
  });
});

describe('mensagemWhatsapp', () => {
  it('traz prestador, total e validade, sem o endereço da obra', () => {
    const base = novoOrcamento('2000-01-01');
    const texto = mensagemWhatsapp(
      {
        ...base,
        validadeDias: 15,
        prestador: { ...base.prestador, nome: 'Prestador Fictício' },
        cliente: { ...base.cliente, enderecoObra: 'Rua Inventada, 0' },
      },
      123456,
    );
    expect(texto).toContain('Prestador Fictício');
    expect(texto).toContain('1.234,56');
    expect(texto).toContain('15 dias');
    expect(texto).not.toContain('Inventada');
  });
});
