// O modo "Com IA": o campo de texto, as mensagens, a conta e o cartão da cotação.
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { calcular } from '../../calculo';
import type { Pergunta } from '../../guia/perguntas';
import { aplicarPrecos, type Cotacao, type MaterialCotado, type Opcao } from '../../ia/cotacao';
import type { Loja, MensagemConversa, Orcamento, Provedor, Resultado } from '../../tipos';
import {
  NOME_PROVEDOR,
  dataBr,
  dinheiro,
  dominio,
  irAte,
  linkSeguro,
  numero,
  textoDoTotal,
  useOnline,
} from '../comum';
import { Icone, Rolinho } from '../icones';
import { Pdf, type EstadoPdf } from '../orcamento/Resumo';
import { CreditoMapa } from '../Privacidade';
import { tintaDe } from './cores';
import { Desenho } from './Desenho';
import {
  FECHAR,
  andamentoDaEntrevista,
  conviteParaCotar,
  desenhoDaMensagem,
  enviaComEnter,
  falasDaEntrevista,
  haMaterialParaCotar,
  linhaDoSuposto,
  linkTelefone,
  pendenciasDoPdf,
  temPrecoCotado,
} from './turno';
import type { IA } from './useIA';

const CAMPO = 'campo-conversa';
const OPCOES_A_VISTA = 3;

export function Compositor({
  ia,
  provedor,
  destaque,
  conta,
}: {
  ia: Pick<IA, 'esperando' | 'aviso' | 'avisoPendente' | 'removidos' | 'texto' | 'setTexto' | 'enviar'>;
  provedor: Provedor;
  conta: Resultado | null;
  destaque: boolean;
}) {
  const online = useOnline();
  const campo = useRef<HTMLTextAreaElement>(null);
  const ocupado = ia.esperando !== null;

  // O campo cresce com o texto; a folha de estilos segura em cinco linhas.
  useEffect(() => {
    const el = campo.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  }, [ia.texto, destaque]);

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (!online || ocupado) return;
    campo.current?.focus({ preventScroll: true });
    void ia.enviar();
  };

  const tecla = (e: KeyboardEvent) => {
    const toque = window.matchMedia('(pointer: coarse)').matches;
    const { key, shiftKey } = e;
    if (!enviaComEnter({ key, shiftKey, isComposing: e.nativeEvent.isComposing }, toque)) return;
    e.preventDefault();
    if (online) void ia.enviar();
  };

  return (
    <form className="compositor" aria-label="Conversar com a IA" onSubmit={enviar}>
      <p role="status" className={ia.aviso ? 'aviso' : undefined}>
        {ia.aviso}
      </p>
      {online ? null : (
        <p className="aviso">
          Sem internet: a IA precisa de conexão. Os botões continuam funcionando.
        </p>
      )}
      {ia.removidos > 0 ? (
        <p className="nota">
          Tirei do texto antes de enviar:{' '}
          {ia.removidos === 1 ? '1 dado pessoal' : `${ia.removidos} dados pessoais`}.
        </p>
      ) : null}
      {conta ? (
        <button type="button" className="discreto atalho-total" onClick={() => irAte('conta')}>
          {conta.total === null ? 'Total parcial' : 'Total'} <strong>{textoDoTotal(conta)}</strong>
        </button>
      ) : null}
      <label htmlFor={CAMPO} className={destaque ? undefined : 'so-leitor'}>
        Conte a obra do seu jeito
      </label>
      <div className="linha-escrever">
        <textarea
          id={CAMPO}
          ref={campo}
          rows={1}
          value={ia.texto}
          maxLength={2000}
          placeholder={destaque ? 'Ex.: um portão de ferro ou as paredes da sala' : 'Escreva sua resposta'}
          aria-describedby={ia.avisoPendente ? 'aviso-ia' : undefined}
          onChange={(e) => ia.setTexto(e.target.value)}
          onKeyDown={tecla}
        />
        <button
          type="submit"
          className="icone enviar"
          aria-label="Enviar"
          title="Enviar"
          disabled={ocupado || !online || !ia.texto.trim()}
        >
          <Icone nome="enviar" />
        </button>
      </div>
      {ia.avisoPendente ? (
        <p id="aviso-ia" className="nota">
          O que você escrever aqui vai para {NOME_PROVEDOR[provedor]}, com a sua chave. Não escreva
          dados do cliente.
        </p>
      ) : null}
    </form>
  );
}

export function Falas({ o, ia, fila, editando }: {
  o: Orcamento;
  ia: Pick<IA, 'passo' | 'podeDesfazer' | 'desfazer' | 'esperando' | 'enviar' | 'fechar'>;
  fila: Pergunta[];
  editando: boolean;
}) {
  const online = useOnline();
  const conversa = editando ? (o.conversa ?? []) : falasDaEntrevista(o, fila);
  const atual = !editando && fila.length ? conversa.at(-1) : null;
  const idAtual = atual?.perguntaId;
  const opcoesAtuais = idAtual === 'elementos' || idAtual === 'imovel'
    ? fila.find((p) => p.id === idAtual)?.opcoes.map((o) => o.rotulo)
    : atual?.respostas;
  // Na abertura não há contagem nem "Fechar": vêm depois da primeira resposta.
  const comecou = o.guia !== undefined || (o.conversa?.length ?? 0) > 0;
  const ultimaAnotada = conversa.findLast((m) => m.anotado?.length)?.id;
  // Fila fechada: a última pergunta já não espera resposta, e o convite não é gravado.
  const encerrada = !editando && fila.length === 0;
  const convite = encerrada && !ia.esperando ? conviteParaCotar(o) : null;
  const exibidas: MensagemConversa[] = convite
    ? [...conversa, { id: 'convite', de: 'ia', texto: convite }]
    : conversa;

  const anotei = (m: MensagemConversa, frases: string[]) => {
    const desenho = m.id === ultimaAnotada ? desenhoDaMensagem(o, frases) : null;
    return (
      <div className="cartao anotei" role="group" aria-label="Anotei">
        <p className="titulo">
          <Icone nome="check" />
          Anotei
        </p>
        <ul>
          {frases.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        {desenho ? (
          <Desenho {...desenho} cor={tintaDe(desenho.corNova)} corTeto={tintaDe(desenho.corTeto)} />
        ) : null}
      </div>
    );
  };

  return (
    <ol className="falas" aria-label="Conversa">
      {exibidas.map((m) =>
        m.de === 'pessoa' ? (
          <li key={m.id} className="msg minha">
            <p>{m.texto}</p>
          </li>
        ) : (
          // Sem pergunta aberta, é a última fala que recebe o foco.
          <li
            key={m.id}
            className="msg"
            tabIndex={!atual && m === exibidas.at(-1) ? -1 : undefined}
          >
            {m.texto ? <p>{m.texto}</p> : null}
            {m.anotado?.length ? anotei(m, m.anotado) : null}
            {m.supostos?.length ? <p className="suposto">{linhaDoSuposto(m.supostos)}</p> : null}
            {m.recusados?.map((r) => (
              <p key={r} className="recusado">
                {r}
              </p>
            ))}
            {ia.podeDesfazer && ia.passo?.id === m.id ? (
              <div>
                <button type="button" className="discreto com-icone" onClick={ia.desfazer}>
                  <Icone nome="desfazer" />
                  Desfazer
                </button>
              </div>
            ) : null}
            {!m.pergunta ? null : encerrada && m === conversa.at(-1) ? (
              <p>{m.pergunta}</p>
            ) : (
              <p className="pergunta-ia" tabIndex={m === atual ? -1 : undefined}>
                <strong>{m.pergunta}</strong>
              </p>
            )}
            {m === atual ? (
              <>
                <div className="atalhos" role="group" aria-label={m.pergunta}>
                  {[...new Set([...(opcoesAtuais ?? []), 'Não sei'])].map((opcao) => (
                    <button
                      key={opcao}
                      type="button"
                      disabled={!online || ia.esperando !== null}
                      onClick={() => void ia.enviar(opcao)}
                    >
                      {opcao}
                    </button>
                  ))}
                </div>
                {comecou ? (
                  <div className="andamento-ia">
                    <span className="nota">{andamentoDaEntrevista(fila)}</span>
                    <button
                      type="button"
                      className="discreto"
                      disabled={ia.esperando !== null}
                      onClick={ia.fechar}
                    >
                      {FECHAR}
                    </button>
                  </div>
                ) : null}
              </>
            ) : null}
          </li>
        ),
      )}
      {ia.esperando?.tipo === 'conversa' ? (
        <li className="msg minha">
          <p>{ia.esperando.texto}</p>
        </li>
      ) : null}
    </ol>
  );
}

export function Espera({ ia }: { ia: IA }) {
  const { esperando } = ia;
  if (!esperando) return null;
  return (
    <div className="espera">
      <Rolinho />
      <p role="status">
        {esperando.tipo === 'conversa'
          ? 'Anotando…'
          : esperando.etapa === 'lojas'
            ? 'Procurando lojas perto…'
            : 'Pesquisando preços…'}
      </p>
      <button type="button" className="com-icone" onClick={ia.parar}>
        <Icone nome="parar" />
        Parar
      </button>
    </div>
  );
}

/** O total e as duas coisas que se fazem com ele. */
export function Conta({ o, r, ia, pdf, entrevistando }: {
  o: Orcamento;
  r: Resultado;
  ia: Pick<IA, 'esperando' | 'pedirCotacao' | 'cotacao'>;
  pdf: EstadoPdf;
  entrevistando: boolean;
}) {
  const online = useOnline();
  const temMaterial = haMaterialParaCotar(r);
  const cotado = temPrecoCotado(r);
  const valor = textoDoTotal(r);
  // Com a cotação aberta, a ação principal é "Usar estes preços".
  const escolhendo = ia.cotacao?.estado === 'resultado';

  return (
    <div id="conta" tabIndex={-1} className="cartao conta" role="region" aria-label="Total do orçamento">
      <p className="nota">{r.total === null ? 'Total parcial' : 'Total'}</p>
      <p className="valor" aria-live="polite" aria-atomic="true">
        <strong key={valor} className="pincel">
          {valor}
        </strong>
      </p>
      {temMaterial ? (
        <>
          <button
            type="button"
            className={
              entrevistando || cotado || escolhendo ? 'largo com-icone' : 'principal largo com-icone'
            }
            disabled={!online || ia.esperando !== null}
            onClick={() => ia.pedirCotacao()}
          >
            <Icone nome="busca" />
            Cotar materiais{o.regiao?.cidade.trim() ? ` em ${o.regiao.cidade}` : ''}
          </button>
          <p className="nota">
            Usa a sua chave. A cidade vai para o provedor de IA e pode ir ao Nominatim.
            A localização vai ao Overpass para buscar lojas.
          </p>
        </>
      ) : null}
      <Pdf
        o={o}
        r={r}
        pdf={pdf}
        curto={{ destaque: !entrevistando && !escolhendo && (cotado || !temMaterial) }}
      />
      {r.total === null ? <p className="nota">{pendenciasDoPdf(r)}</p> : null}
    </div>
  );
}

export function CartaoCotacao({ ia, o, r }: {
  ia: Pick<
    IA,
    | 'cotacao'
    | 'passo'
    | 'podeDesfazer'
    | 'desfazer'
    | 'alternarPreco'
    | 'esperando'
    | 'usarPrecos'
    | 'descartarCotacao'
  >;
  o: Orcamento;
  r: Resultado;
}) {
  const { cotacao } = ia;
  const desfazer = ia.podeDesfazer && ia.passo?.id === 'precos' ? (
    <button type="button" className="com-icone" title="Desfazer preços aplicados" onClick={ia.desfazer}>
      <Icone nome="desfazer" />
      Desfazer
    </button>
  ) : null;
  if (!cotacao) return desfazer;
  if (cotacao.estado === 'usados') {
    return (
      <div className="cartao cotacao" role="group" aria-label="Cotação">
        <p>
          Preços aplicados. O total foi de {cotacao.de} para {cotacao.para}.
        </p>
        <p>Pronto. Confira o total e gere o PDF.</p>
        {desfazer}
      </div>
    );
  }
  return (
    <>
      <Achados
        o={o}
        r={r}
        alternar={ia.alternarPreco}
        cotacao={cotacao.cotacao}
        cidade={cotacao.cidade}
        aoUsar={ia.esperando ? null : ia.usarPrecos}
        aoDescartar={ia.descartarCotacao}
      />
      {desfazer}
    </>
  );
}

const distancia = (metros: number): string => `a ${numero(metros / 1000, 1)} km`;

const nomeCurto = (nome: string) =>
  nome.toLocaleLowerCase('pt-BR').replace(/^(lixa|fundo preparador|massa corrida)\b.*/, '$1');

export function Achados({
  o,
  r,
  alternar,
  cotacao,
  cidade,
  aoUsar,
  aoDescartar,
}: {
  o: Orcamento;
  r: Resultado;
  alternar: (insumoId: string, n: number) => void;
  cotacao: Cotacao;
  cidade: string;
  aoUsar: ((itens: Opcao[]) => void) | null;
  aoDescartar: () => void;
}) {
  const comPreco = cotacao.materiais.filter((m) => m.opcoes.length > 0);
  const semPreco = cotacao.materiais.filter((m) => !m.opcoes.length).map((m) => nomeCurto(m.nome));
  const escolhidas = useMemo(
    () => cotacao.materiais.flatMap((m) => m.opcoes.filter((x) => x.marcado)),
    [cotacao],
  );
  const previsao = useMemo(() => calcular(aplicarPrecos(o, escolhidas)), [o, escolhidas]);

  return (
    <div className="cartao cotacao" role="group" aria-label="Cotação">
      <h2>Cotação</h2>
      <p className="nota">Preços lidos pela IA nas páginas. Confira antes de comprar.</p>
      {comPreco.map((m) => (
        <Material
          key={m.insumoId}
          material={m}
          cidade={cidade}
          alternar={(n) => alternar(m.insumoId, n)}
        />
      ))}
      {semPreco.length ? <p>Não achei na internet: {[...new Set(semPreco)].join(', ')}.</p> : null}
      {cotacao.semPreco.length > 0 ? <SemPreco lojas={cotacao.semPreco} /> : null}
      {cotacao.semPreco.length || comPreco.some((m) => m.opcoes.some((x) => x.distanciaM !== null)) ? (
        <p className="nota">Dados das lojas do mapa: <CreditoMapa /></p>
      ) : null}
      {cotacao.avisos.map((a) => (
        <p key={a} className="nota">
          {a}
        </p>
      ))}
      {comPreco.length ? (
        <div aria-live="polite" aria-atomic="true">
          <p>Com estes preços o total vai de {textoDoTotal(r)} para {textoDoTotal(previsao)}.</p>
          {o.valorFinal !== undefined && o.valorFinal !== null ? (
            <p>
              O custo do material vai de {dinheiro(r.subtotalMateriais)} para{' '}
              {dinheiro(previsao.subtotalMateriais)}.
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="acoes">
        <button
          type="button"
          className="principal"
          disabled={!aoUsar || escolhidas.length === 0}
          onClick={() => aoUsar?.(escolhidas)}
        >
          Usar estes preços
        </button>
        <button type="button" onClick={aoDescartar}>
          Descartar
        </button>
      </div>
    </div>
  );
}

function Material({
  material,
  cidade,
  alternar,
}: {
  material: MaterialCotado;
  cidade: string;
  alternar: (n: number) => void;
}) {
  const [todas, setTodas] = useState(false);
  const produto = useId();
  const { nome, consumo, unidade, opcoes } = material;
  const visivel = (x: Opcao, n: number) =>
    todas || n < OPCOES_A_VISTA || x.marcado || 'exibida' in x;
  const quantidade = unidade === 'un' ? Math.ceil(consumo) : consumo;

  return (
    <section>
      <h3>{nome}</h3>
      <p className="nota">
        Precisa de {numero(quantidade, 1)} {unidade}
      </p>
      <ul>
        {opcoes.map((x, n) => {
          if (!visivel(x, n)) return null;
          const link = x.url === null ? null : linkSeguro(x.url);
          return (
            <li key={`${x.tamanho}:${x.loja ?? ''}:${n}`}>
              <label className="marcar">
                <input
                  type="checkbox"
                  checked={x.marcado}
                  aria-describedby={`${produto}-${n}`}
                  onChange={() => alternar(n)}
                />
                <span>
                  <strong>
                    {x.preco.centavos === null ? 'Sem preço' : dinheiro(x.preco.centavos)}
                  </strong>{' '}
                  {numero(x.tamanho, 3)} {unidade}, {x.loja ?? 'loja não informada'}
                </span>
              </label>
              <p id={`${produto}-${n}`}>{x.produto}</p>
              <p className="nota">
                {x.distanciaM === null ? `Confirme se atende ${cidade}` : distancia(x.distanciaM)}
                {' · '}
                {dataBr(x.data)}
              </p>
              {link ? (
                <a href={link} target="_blank" rel="noopener noreferrer">
                  Ver página em {dominio(link)}
                </a>
              ) : null}
              {!x.marcado && x.motivoDesmarcado ? (
                <p className="nota">{x.motivoDesmarcado}</p>
              ) : null}
            </li>
          );
        })}
      </ul>
      {opcoes.some((x, n) => !visivel(x, n)) ? (
        <button type="button" className="discreto" onClick={() => setTodas(true)}>
          Ver mais
        </button>
      ) : null}
    </section>
  );
}

function SemPreco({ lojas }: { lojas: Loja[] }) {
  return (
    <section>
      <h3>Sem preço na internet: ligue e pergunte</h3>
      <ul>
        {lojas.map((loja) => {
          const telefone = loja.telefone === null ? null : linkTelefone(loja.telefone);
          const site = loja.site === null ? null : linkSeguro(loja.site);
          return (
            <li key={loja.id}>
              <p>
                {loja.nome ?? 'Loja sem nome no mapa'}, {distancia(loja.distanciaM)}
              </p>
              {telefone ? <a href={telefone}>Ligar: {loja.telefone}</a> : null}
              {site ? (
                <a href={site} target="_blank" rel="noopener noreferrer">
                  Site: {dominio(site)}
                </a>
              ) : (
                <span className="nota">Sem site informado</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
