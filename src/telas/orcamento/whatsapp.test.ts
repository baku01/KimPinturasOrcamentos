import { describe, expect, it } from 'vitest';
import { novoOrcamento } from '../../padroes';
import { linkWhatsapp, mensagemWhatsapp, telefoneWhatsapp } from './whatsapp';

// Telefones, nomes e endereço são fictícios.
describe('telefoneWhatsapp', () => {
  it('reconhece os formatos usados no Brasil', () => {
    for (const contato of [
      '(11) 98765-4321',
      '+55 11 98765-4321',
      '11987654321',
      'Zap da Pessoa Fictícia: (11) 98765-4321, à tarde',
    ]) {
      expect(telefoneWhatsapp(contato), contato).toBe('5511987654321');
    }
    expect(telefoneWhatsapp('(11) 3456-7890')).toBe('551134567890');
  });

  it('não inventa número', () => {
    for (const contato of ['', 'cliente@exemplo.invalid', '98765-4321', '+1 555 010 0000 00']) {
      expect(telefoneWhatsapp(contato), contato).toBeNull();
    }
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
