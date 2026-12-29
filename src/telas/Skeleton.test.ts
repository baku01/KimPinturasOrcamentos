import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import MarkdownResumo from './MarkdownResumo';
import { EsqueletoConversa, EsqueletoLojas, EsqueletoSugestao, PensamentoModelo } from './Skeleton';

describe('Skeleton e PensamentoModelo', () => {
  it('mostra o pensamento ao vivo com etapa e raciocínio ou aviso de espera', () => {
    const semTexto = renderToStaticMarkup(
      createElement(PensamentoModelo, { emAndamento: true, etapa: 'Analisando…' }),
    );
    expect(semTexto).toContain('Progresso da IA');
    expect(semTexto).toContain('Analisando…');
    expect(semTexto).not.toContain('esqueleto-linha');
    expect(semTexto).toContain('Aguardando a resposta');

    const comTexto = renderToStaticMarkup(
      createElement(PensamentoModelo, {
        emAndamento: true,
        etapa: 'Estruturando…',
        pensamento: 'Somando duas demãos na sala.',
      }),
    );
    expect(comTexto).toContain('Somando duas demãos na sala.');
    expect(comTexto).not.toContain('esqueleto-linha');
  });

  it('mostra o resumo recolhível quando concluído com pensamento', () => {
    const html = renderToStaticMarkup(
      createElement(PensamentoModelo, { pensamento: 'Detalhes pensados.' }),
    );
    expect(html).toContain('Ver resumo do raciocínio');
    expect(html).not.toContain('Detalhes pensados.');
    expect(html).not.toContain('<svg');
  });

  it('formata o resumo como Markdown sem carregar imagens nem aceitar HTML', () => {
    const texto = '### Pesquisa\n\n- **Tinta disponível**\n- Prazo de 3 dias\n\n' +
      '![imagem](https://loja.example/imagem.png)\n\n[Loja](https://loja.example)\n\n<script>alert(1)</script>';
    const html = renderToStaticMarkup(createElement(MarkdownResumo, { texto }));
    expect(html).toContain('<h3>Pesquisa</h3>');
    expect(html).toContain('<strong>Tinta disponível</strong>');
    expect(html).toContain('<ul>');
    expect(html).toContain('Loja');
    expect(html).not.toMatch(/<img|<a |<script|loja\.example/);
  });

  it('omite quando não está em andamento nem tem pensamento', () => {
    expect(renderToStaticMarkup(createElement(PensamentoModelo, {}))).toBe('');
  });

  it('renderiza skeletons de conversa, cotação, sugestão e lojas', () => {
    expect(renderToStaticMarkup(createElement(EsqueletoConversa, { tipo: 'conversa' }))).toContain('esqueleto-turno');
    expect(renderToStaticMarkup(createElement(EsqueletoConversa, { tipo: 'cotacao' }))).toContain('esqueleto-cartao');
    expect(renderToStaticMarkup(createElement(EsqueletoSugestao))).toContain('esqueleto-cartao');
    expect(renderToStaticMarkup(createElement(EsqueletoLojas))).toContain('esqueleto-cartao');
  });
});
