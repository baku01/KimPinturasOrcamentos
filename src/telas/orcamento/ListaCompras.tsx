// Lista de compras na tela, por WhatsApp (só texto, sem preço) e em PDF.
import { useState } from 'react';
import { GRUPOS_DA_LISTA, detalhesDasPecas, listaDeCompras, textoDaLista } from '../../compras';
import { baixarArquivo, compartilhar, gerarPdfLista, podeCompartilhar } from '../../pdf';
import type { Orcamento, Resultado } from '../../tipos';
import { hojeIso, mensagemDeErro } from '../comum';
import { conteudoDoPdf } from './regras';
import { linkWhatsapp } from './whatsapp';

export function ListaCompras({ o, r }: { o: Orcamento; r: Resultado }) {
  const [pronto, setPronto] = useState<{ arquivo: File; de: string } | null>(null);
  const [gerando, setGerando] = useState(false);
  const [aviso, setAviso] = useState({ texto: '', de: '' });
  const conteudo = conteudoDoPdf(o);
  const arquivo = pronto?.de === conteudo ? pronto.arquivo : null;
  const avisar = (texto: string) => setAviso({ texto, de: conteudo });

  const lista = listaDeCompras(o, r);
  const pecas = detalhesDasPecas(o);
  const grupos = GRUPOS_DA_LISTA.filter(([chave]) => lista[chave].length > 0);
  // Faltando medida ou quantidade, a lista sairia errada.
  const comQuantidade = new Set([...o.servicos, ...o.insumos].map((x) => x.id));
  const incompleta = r.pendencias.some((p) => p.motivo === 'dado' && comQuantidade.has(p.itemId));

  const gerar = async () => {
    setGerando(true);
    avisar('');
    try {
      setPronto({ arquivo: await gerarPdfLista(o, hojeIso()), de: conteudo });
      avisar('Lista pronta.');
    } catch (erro) {
      avisar(mensagemDeErro(erro, 'Não foi possível gerar a lista.'));
    } finally {
      setGerando(false);
    }
  };

  const enviar = (f: File) =>
    void compartilhar(f).catch(() => avisar('Não foi possível compartilhar. Use Baixar lista.'));

  return (
    <details>
      <summary>Lista de compras</summary>
      {pecas.length ? (
        <ul>
          {pecas.map(({ id, nome, detalhes }) => (
            <li key={id}>{nome} — {detalhes}</li>
          ))}
        </ul>
      ) : null}
      {grupos.length === 0 ? <p>A lista aparece quando houver serviços.</p> : null}
      {grupos.map(([chave, titulo]) => (
        <div key={chave}>
          <h4>{titulo}</h4>
          <ul>
            {lista[chave].map((item) => (
              <li key={item.nome}>
                {item.nome}: {item.quantidade}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {incompleta ? (
        <p className="aviso">Confira as medidas e as quantidades antes de enviar a lista.</p>
      ) : grupos.length > 0 ? (
        <>
          <div className="acoes">
            <a
              className="botao"
              href={linkWhatsapp('', textoDaLista(o, r))}
              target="_blank"
              rel="noopener noreferrer"
            >
              Enviar lista pelo WhatsApp
            </a>
            <button
              type="button"
              className="com-icone"
              disabled={gerando}
              aria-busy={gerando || undefined}
              onClick={() => void gerar()}
            >
              {gerando ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  Gerando…
                </>
              ) : (
                'Gerar PDF da lista'
              )}
            </button>
            {arquivo ? (
              <button type="button" onClick={() => baixarArquivo(arquivo)}>
                Baixar lista
              </button>
            ) : null}
            {arquivo && podeCompartilhar(arquivo) ? (
              <button type="button" onClick={() => enviar(arquivo)}>
                Compartilhar lista
              </button>
            ) : null}
          </div>
          <p className="nota">A lista não leva preços. No WhatsApp, você escolhe a conversa.</p>
          <p role="status" className="nota">
            {aviso.de === conteudo ? aviso.texto : ''}
          </p>
        </>
      ) : null}
    </details>
  );
}
