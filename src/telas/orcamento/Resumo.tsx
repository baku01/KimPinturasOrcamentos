import { Cobranca } from '../Cobranca';
import { useId, useRef, useState } from 'react';
import { avisosDaProposta } from '../../guia/consistencia';
import { baixarArquivo, compartilhar, gerarPdf, podeCompartilhar, podeDetalhar } from '../../pdf';
import type { Orcamento, Resultado } from '../../tipos';
import { CampoArea, CampoNumero, CampoTexto } from '../campos';
import {
  anunciar,
  dinheiro,
  focar,
  hojeIso,
  irPara,
  mensagemDeErro,
  semFonte,
  textoDoTotal,
} from '../comum';
import { ListaCompras } from './ListaCompras';
import { conteudoDoPdf, gruposPendentes } from './regras';
import {
  linkWhatsapp,
  mensagemWhatsapp,
  telefoneLegivel,
  telefoneWhatsapp,
} from './whatsapp';

type Mudar = (f: (o: Orcamento) => Orcamento) => void;

/** Elemento da edição avançada onde a pendência se resolve. */
export function alvoDaPendencia(
  o: Orcamento,
  r: Resultado,
  { itemId, motivo }: Resultado['pendencias'][number],
): string {
  if (itemId === 'orcamento') return 'sec-servicos';
  if (itemId.startsWith('equipe:')) return 'item-equipe';
  // Sem área calculada, o problema está nas medidas do ambiente.
  const servico = o.servicos.find((s) => s.id === itemId);
  if (servico && motivo === 'dado' && !r.areas.some((a) => a.servicoId === itemId)) {
    return `item-${servico.ambienteId}`;
  }
  return `item-${itemId}`;
}

export function Resumo({ o, r, mudar }: { o: Orcamento; r: Resultado; mudar: Mudar }) {
  const pdf = usePdf();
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
    // Orçamento sem reserva continua com as mesmas linhas de antes.
    ...(r.reserva > 0 ? [['Reserva para imprevistos', r.reserva] as [string, number]] : []),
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
      <Cobranca o={o} r={r} />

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

      <Pdf o={o} r={r} pdf={pdf} />
      <ListaCompras o={o} r={r} />
    </section>
  );
}

// Os dois botões usam a mesma opção de custos e o mesmo arquivo.
export function usePdf() {
  const [detalhado, setDetalhado] = useState(false);
  const [gerando, setGerando] = useState(false);
  const ocupado = useRef(false); // dois toques no mesmo quadro ainda leem `gerando` falso
  const [resultado, setResultado] = useState<{
    de: string;
    curto: boolean;
    arquivo: File | null;
    texto: string;
  } | null>(null);

  const gerar = async (o: Orcamento, curto: boolean) => {
    if (ocupado.current) return;
    ocupado.current = true;
    const de = conteudoDoPdf(o, detalhado);
    setGerando(true);
    setResultado(null);
    try {
      const arquivo = await gerarPdf(o, hojeIso(), { detalhado });
      setResultado({ de, curto, arquivo, texto: 'PDF pronto.' });
    } catch (erro) {
      const texto = mensagemDeErro(erro, 'Não foi possível gerar o PDF.');
      setResultado({ de, curto, arquivo: null, texto });
    } finally {
      ocupado.current = false;
      setGerando(false);
    }
  };

  const aoFalhar = () => {
    setResultado((atual) =>
      atual ? { ...atual, texto: 'Não foi possível compartilhar. Use Baixar PDF.' } : null,
    );
  };

  return { detalhado, setDetalhado, gerando, gerar, resultado, aoFalhar };
}

export type EstadoPdf = ReturnType<typeof usePdf>;

// O compartilhamento exige um toque recente, depois da geração.
export function Pdf({ o, r, pdf, curto, avisosVisiveis = [], aoRevisar }: {
  o: Orcamento;
  r: Resultado;
  pdf: EstadoPdf;
  curto?: { destaque: boolean };
  avisosVisiveis?: string[];
  aoRevisar?: () => void; // leva ao que falta para o PDF sair
}) {
  const { total } = r;
  const bloqueado = total === null;
  const { detalhado, setDetalhado, gerando, gerar, resultado } = pdf;
  const pronto =
    !bloqueado && resultado?.curto === Boolean(curto) && resultado.de === conteudoDoPdf(o, detalhado)
      ? resultado
      : null;
  const arquivo = pronto?.arquivo;
  const avisos = avisosDaProposta(o, r).filter((texto) => !avisosVisiveis.includes(texto));

  return (
    <div className="pdf" id={curto ? 'pdf-total' : 'pdf-proposta'} tabIndex={-1}>
      {curto ? null : (
        <>
          <h3>PDF para o cliente</h3>
          {!bloqueado ? null : aoRevisar ? (
            <div className="aviso aviso-proposta">
              <p>Resolva as pendências para gerar o PDF.</p>
              <button type="button" onClick={aoRevisar}>Ir para o que falta</button>
            </div>
          ) : (
            <p className="nota">Resolva as pendências para gerar o PDF.</p>
          )}
          <label className="marcar">
            <input type="checkbox" checked={detalhado} onChange={(e) => setDetalhado(e.target.checked)} />
            Mostrar detalhes dos custos
          </label>
          {!bloqueado && !podeDetalhar(o, r) ? (
            <p className="aviso">
              Esse valor não cobre materiais e extras, então não dá para detalhar: sai só a proposta.
            </p>
          ) : null}
        </>
      )}
      {avisos.map((texto, i) => (
        <p className="aviso" key={`${i}:${texto}`}>{texto}</p>
      ))}
      <button
        type="button"
        className={arquivo || curto?.destaque === false ? 'largo com-icone' : 'principal largo com-icone'}
        disabled={bloqueado || gerando}
        aria-busy={gerando || undefined}
        onClick={() => void gerar(o, Boolean(curto))}
      >
        {gerando ? (
          <>
            <span className="spinner" aria-hidden="true" />
            Gerando…
          </>
        ) : (
          'Gerar PDF'
        )}
      </button>
      {arquivo && total !== null ? (
        <Envio
          key={arquivo.name} // outro arquivo: o que se disse do anterior não vale
          arquivo={arquivo}
          contato={o.cliente.contato}
          mensagem={mensagemWhatsapp(o, total)}
          aoFalhar={pdf.aoFalhar}
        />
      ) : null}
      <p role="status" className="nota">{pronto?.texto}</p>
    </div>
  );
}

/** Com compartilhamento de arquivo, o PDF vai anexado; sem ele, baixa e abre a conversa. */
function Envio({
  arquivo,
  contato,
  mensagem,
  aoFalhar,
}: {
  arquivo: File;
  contato: string;
  mensagem: string;
  aoFalhar: () => void;
}) {
  // Quando mostrar o link: o PDF acabou de ser baixado, ou a lista foi fechada ou falhou.
  const [conversa, setConversa] = useState<'baixado' | 'nao-enviado' | null>(null);
  const anexa = podeCompartilhar(arquivo);
  const idWhatsapp = useId();
  const telefone = telefoneWhatsapp(contato);

  const enviar = () => {
    if (anexa) {
      setConversa(null);
      void compartilhar(arquivo).then(
        (enviado) => setConversa(enviado ? null : 'nao-enviado'),
        () => {
          setConversa('nao-enviado');
          aoFalhar();
        },
      );
      return;
    }
    baixarArquivo(arquivo);
    setConversa('baixado');
    anunciar('PDF baixado. Abra a conversa no WhatsApp e anexe o arquivo.');
    focar(idWhatsapp);
  };

  return (
    <>
      <div className="acoes">
        <button type="button" className="principal" onClick={enviar}>Enviar pelo WhatsApp</button>
        <button
          type="button"
          onClick={() => {
            baixarArquivo(arquivo);
            if (conversa) setConversa('baixado');
          }}
        >
          Baixar PDF
        </button>
      </div>
      {anexa ? <p className="nota">Na lista que abrir, escolha o WhatsApp e o cliente.</p> : null}
      {conversa ? (
        <>
          <p>
            {conversa === 'baixado'
              ? `PDF baixado agora. Abra a conversa e anexe o arquivo ${arquivo.name}.`
              : `Para mandar pela conversa, toque em Baixar PDF e anexe o arquivo ${arquivo.name}.`}
          </p>
          {telefone ? (
            <p>Número usado: {telefoneLegivel(telefone)}. Confira antes de abrir.</p>
          ) : null}
          {/* Link de verdade: janela aberta por código seria bloqueada. */}
          <p id={idWhatsapp}>
            <a href={linkWhatsapp(contato, mensagem)} target="_blank" rel="noopener noreferrer">
              Abrir conversa no WhatsApp
            </a>
          </p>
          {telefone === null ? (
            <p className="nota">
              Não há um número reconhecível em “Contato do cliente”: o WhatsApp abre sem número e
              você escolhe a conversa.
            </p>
          ) : null}
        </>
      ) : null}
    </>
  );
}
