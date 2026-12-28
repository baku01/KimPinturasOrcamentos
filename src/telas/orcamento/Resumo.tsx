import { useState } from 'react';
import { baixarArquivo, compartilhar, gerarPdf, podeCompartilhar } from '../../pdf';
import type { Orcamento, Resultado } from '../../tipos';
import { CampoArea, CampoNumero, CampoTexto } from '../campos';
import { dinheiro, hojeIso, irPara, mensagemDeErro, semFonte, textoDoTotal } from '../comum';
import { gruposPendentes } from './regras';

type Mudar = (f: (o: Orcamento) => Orcamento) => void;

/** Elemento da tela onde a pendência se resolve. */
function alvoDaPendencia(
  o: Orcamento,
  r: Resultado,
  { itemId, motivo }: Resultado['pendencias'][number],
): string {
  if (itemId === 'orcamento') return 'sec-servicos';
  // Sem área calculada, o problema está nas medidas do ambiente.
  const servico = o.servicos.find((s) => s.id === itemId);
  if (servico && motivo === 'dado' && !r.areas.some((a) => a.servicoId === itemId)) {
    return `item-${servico.ambienteId}`;
  }
  return `item-${itemId}`;
}

export function Resumo({ o, r, mudar }: { o: Orcamento; r: Resultado; mudar: Mudar }) {
  const texto =
    (campo: 'condicoesPagamento' | 'inicioPrevisto' | 'terminoPrevisto' | 'observacoes') =>
    (valor: string) =>
      mudar((a) => ({ ...a, [campo]: valor }));
  const prestador = (campo: keyof Orcamento['prestador']) => (valor: string) =>
    mudar((a) => ({ ...a, prestador: { ...a.prestador, [campo]: valor } }));

  const pendente = gruposPendentes(o, r);
  const linhas: [string, number | null][] = [
    ['Materiais', pendente.materiais ? null : r.subtotalMateriais],
    ['Mão de obra', pendente.maoDeObra ? null : r.subtotalMaoDeObra],
    ['Extras', pendente.extras ? null : r.subtotalExtras],
    ['Custo direto', r.custoDireto],
    ['Despesas', r.despesas],
    ['Lucro', r.lucro],
    ['Imposto', r.imposto],
  ];
  const precos = [
    ...o.insumos.flatMap((i) => i.embalagens.map((e) => e.preco)),
    ...o.funcoes.map((f) => f.precoHora),
    ...o.extras.map((x) => x.preco),
    ...o.servicos.flatMap((s) => (s.maoDeObra.modo === 'm2' ? [s.maoDeObra.preco] : [])),
  ];
  const semFonteVerificada = precos.some((p) => semFonte(p.origem));
  const emBranco = [
    o.condicoesPagamento.trim() ? '' : 'condições de pagamento',
    o.inicioPrevisto.trim() ? '' : 'início previsto',
    o.terminoPrevisto.trim() ? '' : 'término previsto',
  ].filter(Boolean);

  return (
    <section id="sec-resumo" className="bloco" tabIndex={-1} aria-labelledby="titulo-resumo">
      <h2 id="titulo-resumo">Resumo</h2>

      <dl className="totais">
        {linhas.map(([nome, valor]) => (
          <div key={nome}>
            <dt>{nome}</dt>
            <dd>{valor === null ? 'Pendente' : dinheiro(valor)}</dd>
          </div>
        ))}
        <div className="total">
          <dt>{r.total === null ? 'Total parcial' : 'Total'}</dt>
          <dd>{textoDoTotal(r)}</dd>
        </div>
      </dl>
      <p className="nota">Confira despesas, lucro e imposto antes de enviar ao cliente.</p>
      {semFonteVerificada ? (
        <p className="alerta">
          Há preço da IA sem fonte verificada. Confira antes de enviar ao cliente.
        </p>
      ) : null}

      {r.pendencias.length > 0 ? (
        <div className="pendencias">
          <h3>Pendências</h3>
          <ul>
            {r.pendencias.map((p) => (
              <li key={`${p.motivo}:${p.itemId}`}>
                <span>{p.descricao}</span>
                <button
                  type="button"
                  aria-label={`Resolver: ${p.descricao}`}
                  onClick={() => irPara(alvoDaPendencia(o, r, p))}
                >
                  Resolver
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <h3>Condições</h3>
      <div className="grade">
        <CampoNumero rotulo="Validade (dias)" valor={o.validadeDias} casas={0} zeroVazio aoMudar={(v) => mudar((a) => ({ ...a, validadeDias: Math.round(v ?? 0) }))} />
        <CampoTexto rotulo="Condições de pagamento" valor={o.condicoesPagamento} aoMudar={texto('condicoesPagamento')} />
        <CampoTexto rotulo="Início previsto" valor={o.inicioPrevisto} aoMudar={texto('inicioPrevisto')} />
        <CampoTexto rotulo="Término previsto" valor={o.terminoPrevisto} aoMudar={texto('terminoPrevisto')} />
        <CampoArea rotulo="Observações" valor={o.observacoes} aoMudar={texto('observacoes')} />
      </div>
      {emBranco.length > 0 ? (
        <p className="aviso">
          Em branco: {emBranco.join(', ')}. O PDF sai assim mesmo, mas é bom preencher.
        </p>
      ) : null}

      <details>
        <summary>Seus dados no PDF</summary>
        <div className="grade">
          <CampoTexto rotulo="Seu nome ou empresa" valor={o.prestador.nome} aoMudar={prestador('nome')} />
          <CampoTexto rotulo="Seu CPF ou CNPJ" valor={o.prestador.documento} aoMudar={prestador('documento')} />
          <CampoTexto rotulo="Seu contato" valor={o.prestador.contato} aoMudar={prestador('contato')} />
        </div>
      </details>

      <Pdf o={o} bloqueado={r.total === null} />
    </section>
  );
}

// Gera primeiro e oferece Compartilhar depois: o compartilhamento exige um toque recente.
function Pdf({ o, bloqueado }: { o: Orcamento; bloqueado: boolean }) {
  const [pronto, setPronto] = useState<{ arquivo: File; de: string } | null>(null);
  const [gerando, setGerando] = useState(false);
  const [aviso, setAviso] = useState({ texto: '', de: '' });
  // Depois de qualquer edição o arquivo gerado deixa de valer; salvar não é edição.
  const conteudo = JSON.stringify({ ...o, atualizadoEm: '' });
  const arquivo = pronto?.de === conteudo && !bloqueado ? pronto.arquivo : null;
  const avisar = (texto: string) => setAviso({ texto, de: conteudo });

  const gerar = async () => {
    setGerando(true);
    avisar('');
    try {
      setPronto({ arquivo: await gerarPdf(o, hojeIso()), de: conteudo });
      avisar('PDF pronto.');
    } catch (erro) {
      // As mensagens de pdf.ts já vêm em português.
      avisar(mensagemDeErro(erro, 'Não foi possível gerar o PDF.'));
    } finally {
      setGerando(false);
    }
  };

  return (
    <div className="pdf">
      <h3>PDF para o cliente</h3>
      {bloqueado ? <p className="nota">Resolva as pendências para gerar o PDF.</p> : null}
      <button type="button" className="principal largo" disabled={bloqueado || gerando} onClick={() => void gerar()}>
        {gerando ? 'Gerando…' : 'Gerar PDF'}
      </button>
      {arquivo ? (
        <div className="acoes">
          {podeCompartilhar(arquivo) ? (
            <button
              type="button"
              onClick={() =>
                void compartilhar(arquivo).catch(() =>
                  avisar('Não foi possível compartilhar. Use Baixar PDF.'),
                )
              }
            >
              Compartilhar PDF
            </button>
          ) : null}
          <button type="button" onClick={() => baixarArquivo(arquivo)}>Baixar PDF</button>
        </div>
      ) : null}
      <p role="status" className="nota">{aviso.de === conteudo ? aviso.texto : ''}</p>
    </div>
  );
}
