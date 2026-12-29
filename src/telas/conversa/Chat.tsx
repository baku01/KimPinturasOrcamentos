import { Cobranca } from '../Cobranca';
import { AvisoPesquisa } from '../AvisoPesquisa';
// O modo "Com IA": o campo de texto, as mensagens, a conta e o cartão da cotação.
import { Fragment, lazy, Suspense, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent, type KeyboardEvent } from 'react';
import { calcular } from '../../calculo';
import { PARTES_POR_COMODO } from '../../guia/mudancas';
import type { Pergunta } from '../../guia/perguntas';
import { ETAPA_DA_VISITA } from './Controles';
import { aplicarPrecos, type Cotacao, type MaterialCotado, type Opcao } from '../../ia/cotacao';
import type { MensagemConversa, Orcamento, Provedor, Resultado } from '../../tipos';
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
import { ValorAnimado } from '../ValorAnimado';
import { Pdf, type EstadoPdf } from '../orcamento/Resumo';
import { ContatoLoja } from '../ContatoLoja';
import { PensamentoModelo } from '../Skeleton';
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
  ia: Pick<IA, 'esperando' | 'aviso' | 'avisoPendente' | 'removidos' | 'lerTexto' | 'observarTexto' | 'setTexto' | 'enviar'>;
  provedor: Provedor;
  conta: Resultado | null;
  destaque: boolean;
}) {
  const online = useOnline();
  const campo = useRef<HTMLTextAreaElement>(null);
  const ocupado = ia.esperando !== null;
  const texto = useSyncExternalStore(ia.observarTexto, ia.lerTexto, ia.lerTexto);

  const ajustarAltura = () => {
    const el = campo.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  };

  useLayoutEffect(ajustarAltura, [texto, destaque]);
  useEffect(() => {
    const el = campo.current;
    if (!el) return;
    let largura = el.clientWidth;
    const observador = new ResizeObserver(() => {
      if (largura === el.clientWidth) return;
      largura = el.clientWidth;
      ajustarAltura();
    });
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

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
      {conta && (conta.total !== null || conta.parcial > 0) ? (
        <button type="button" className="atalho-total" onClick={() => irAte('conta')}>
          {conta.total === null ? 'Total parcial' : 'Total'} <strong>{textoDoTotal(conta)}</strong>
          <Icone nome="chevR" />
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
          value={texto}
          maxLength={2000}
          placeholder={destaque ? 'Ex.: um portão de ferro' : 'Escreva sua resposta'}
          aria-describedby={ia.avisoPendente && destaque ? 'aviso-ia' : undefined}
          onChange={(e) => ia.setTexto(e.target.value)}
          onKeyDown={tecla}
        />
        <button
          type="submit"
          className="icone enviar"
          aria-label="Enviar"
          title="Enviar"
          disabled={ocupado || !online || !texto.trim()}
        >
          <Icone nome="enviar" />
        </button>
      </div>
      {ia.avisoPendente && destaque ? (
        <p id="aviso-ia" className="nota">
          O que você escrever aqui vai para {NOME_PROVEDOR[provedor]}, com a sua chave. Não escreva
          dados do cliente.
        </p>
      ) : null}
    </form>
  );
}

export function Falas({ o, ia, fila, editando, aoEditar }: {
  o: Orcamento;
  ia: Pick<IA, 'passo' | 'podeDesfazer' | 'desfazer' | 'esperando' | 'enviar' | 'fechar'> & {
    pensamentoDe?: (id: string) => string | undefined;
  };
  fila: Pergunta[];
  editando: boolean;
  aoEditar?: () => void;
}) {
  const online = useOnline();
  const conversa = editando ? (o.conversa ?? []) : falasDaEntrevista(o, fila);
  const atual = !editando && fila.length ? conversa.at(-1) : null;
  const idAtual = atual?.perguntaId;
  const perguntaAtual = fila.find((p) => p.id === idAtual);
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
          {frases.map((f, i) => (
            <li key={`${i}:${f}`}>{f}</li>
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
            <PensamentoModelo pensamento={ia.pensamentoDe?.(m.id)} />
            {m.anotado?.length ? anotei(m, m.anotado) : null}
            {m.supostos?.length ? <p className="suposto">{linhaDoSuposto(m.supostos)}</p> : null}
            {m.recusados?.map((r, i) => (
              <Fragment key={`${i}:${r}`}>
                <p className="aviso">{r}</p>
                {r === PARTES_POR_COMODO && aoEditar ? (
                  <div>
                    <button type="button" onClick={aoEditar}>Abrir edição avançada</button>
                  </div>
                ) : null}
              </Fragment>
            ))}
            {ia.podeDesfazer && ia.passo?.id === m.id ? (
              <div>
                <button type="button" className="discreto com-icone" onClick={ia.desfazer}>
                  <Icone nome="desfazer" />
                  Desfazer
                </button>
              </div>
            ) : null}
            {m === atual ? (
              <div className="pergunta em-foco">
                {comecou && perguntaAtual && (
                  <p className="etapa-visita">{ETAPA_DA_VISITA[perguntaAtual.grupo]}</p>
                )}
                <h2 className="pergunta-ia" tabIndex={-1}>{m.pergunta}</h2>
                {idAtual === 'comodos' ? <p className="nota">Se for mais de um, escreva todos juntos.</p> : null}
                {perguntaAtual?.tipo === 'tamanho' ? (
                  <p className="nota">Escreva as medidas ou escolha um tamanho aproximado.</p>
                ) : null}
                <div className={idAtual === 'elementos' ? 'atalhos superficies' : 'atalhos'} role="group" aria-label={m.pergunta}>
                  {[...new Set([...(m.respostas ?? []), 'Não sei'])].map((opcao, i) => (
                    <button
                      key={opcao}
                      type="button"
                      style={{ '--indice': Math.min(i, 7) } as CSSProperties}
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
              </div>
            ) : m.pergunta ? <p className="pergunta-anterior">{m.pergunta}</p> : null}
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
  const rotulo =
    esperando.tipo === 'conversa'
      ? 'Anotando…'
      : esperando.etapa === 'lojas'
        ? 'Procurando lojas perto…'
        : 'Pesquisando preços…';
  return (
    <div className="espera-bloco">
      <div className="espera">
        <Rolinho />
        <p role="status">{rotulo}</p>
        <button type="button" className="com-icone" onClick={ia.parar}>
          <Icone nome="parar" />
          Parar
        </button>
      </div>
      <PensamentoModelo
        emAndamento
        inicio={esperando.tipo === 'cotacao' ? ia.inicioPesquisa : undefined}
        mapa={esperando.tipo === 'cotacao' && esperando.etapa === 'lojas'}
        titulo={esperando.tipo === 'cotacao' ? 'Progresso da cotação' : 'Progresso da conversa'}
        etapa={ia.etapa || rotulo}
        pensamento={ia.pensamento}
      />
      {esperando.tipo === 'cotacao' ? <AvisoPesquisa /> : null}
    </div>
  );
}

/** O total e as duas coisas que se fazem com ele. */
export function Conta({ o, r, ia, pdf, entrevistando, aoRevisar }: {
  o: Orcamento;
  r: Resultado;
  ia: Pick<IA, 'esperando' | 'pedirCotacao' | 'cotacao'>;
  pdf: EstadoPdf;
  entrevistando: boolean;
  aoRevisar: () => void;
}) {
  const online = useOnline();
  const temMaterial = haMaterialParaCotar(r);
  const cotado = temPrecoCotado(r);
  const valor = textoDoTotal(r);
  const temValor = r.total !== null || r.parcial > 0;
  // Com a cotação aberta, a ação principal é "Usar estes preços".
  const escolhendo = ia.cotacao?.estado === 'resultado';

  return (
    <section id="conta" tabIndex={-1} aria-label="Total do orçamento">
      <div className={temValor ? 'cartao conta' : 'cartao conta conta-pendente'}>
        <p className="nota">{r.total === null ? 'Total parcial' : 'Total'}</p>
        {temValor ? (
          <p className="valor" aria-live="polite" aria-atomic="true">
            <ValorAnimado centavos={r.parcial} pincel={valor} />
            <strong className="so-leitor">{valor}</strong>
          </p>
        ) : (
          <p className="valor-pendente" aria-live="polite">
            Ainda faltam valores para calcular o total
          </p>
        )}
        <Cobranca o={o} r={r} />
      </div>
      <div className="cartao acoes-orcamento" role="group" aria-label="Ações do orçamento">
        {temMaterial ? (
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
        ) : null}
        <Pdf
          o={o}
          r={r}
          pdf={pdf}
          curto={{ destaque: !entrevistando && !escolhendo && (cotado || !temMaterial) }}
        />
        {r.total === null && !entrevistando ? (
          <div className="aviso aviso-proposta">
            <p>Resolva as pendências para gerar o PDF.</p>
            <button type="button" onClick={aoRevisar}>Revisar pendências</button>
          </div>
        ) : null}
      </div>
    </section>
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
        <PensamentoModelo pensamento={cotacao.pensamento} />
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

const MarkdownDaCotacao = lazy(() => import('../MarkdownResumo'));

const emDias = (dias: number) => `${numero(dias)} ${dias === 1 ? 'dia' : 'dias'}`;

function ResumoDaCotacao({ cotacao, prazo }: { cotacao: Cotacao; prazo: Resultado['prazo'] }) {
  const estimativa = cotacao.estimativa;
  if (!estimativa) return null;
  const comparados = estimativa.materiais.flatMap(item => {
    const base = cotacao.materiais.find(m => m.insumoId === item.insumoId);
    return base ? [{ ...item, base }] : [];
  });
  return (
    <section className="resumo-cotacao" aria-label="Prazo e materiais estimados pela IA">
      <h3>Prazo de trabalho</h3>
      <dl className="dados-cotacao">
        {prazo ? (
          <div>
            <dt>Cálculo do app</dt>
            <dd>{emDias(prazo.dias)}</dd>
            {prazo.visitas !== prazo.dias ? <dd className="nota">{emDias(prazo.visitas)} de obra</dd> : null}
          </div>
        ) : null}
        <div>
          <dt>Estimativa da IA</dt>
          <dd>{estimativa.dias === null ? 'Sem estimativa' : emDias(estimativa.dias)}</dd>
        </div>
      </dl>
      {estimativa.justificativa.trim() ? (
        <div className="nota-da-cotacao">
          <h4>Pontos de atenção</h4>
          <div className="markdown-cotacao">
            <Suspense fallback={<p className="nota">Carregando detalhes…</p>}>
              <MarkdownDaCotacao texto={estimativa.justificativa} fontes={cotacao.fontesResumo} />
            </Suspense>
          </div>
        </div>
      ) : null}
      {comparados.length > 0 ? (
        <details className="quantidades-cotacao">
          <summary>Comparar quantidades de materiais</summary>
          <ul>
            {comparados.map(({ insumoId, base, quantidade }) => (
              <li key={insumoId}>
                <strong>{base.nome}</strong>
                <dl className="dados-cotacao">
                  <div><dt>Cálculo do app</dt><dd>{numero(base.consumo)}&nbsp;{base.unidade}</dd></div>
                  <div><dt>Estimativa da IA</dt><dd>{numero(quantidade)}&nbsp;{base.unidade}</dd></div>
                </dl>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <p className="nota">Aplicar preços mantém os prazos e as quantidades do app.</p>
    </section>
  );
}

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
      <p className="cotacao-cobertura">
        <strong>{comPreco.length} de {cotacao.materiais.length}</strong> materiais com preço online
      </p>
      <ResumoDaCotacao cotacao={cotacao} prazo={r.prazo} />
      {comPreco.length ? <p className="nota">Confira os preços antes de comprar.</p> : null}
      {comPreco.map((m) => (
        <Material
          key={m.insumoId}
          material={m}
          cidade={cidade}
          alternar={(n) => alternar(m.insumoId, n)}
        />
      ))}
      {semPreco.length ? (
        <details className="sem-oferta">
          <summary>Sem preço online ({semPreco.length})</summary>
          <ul>{[...new Set(semPreco)].map(nome => <li key={nome}>{nome}</li>)}</ul>
        </details>
      ) : null}
      <SemPreco cotacao={cotacao} />
      {cotacao.lojasNoMapa > 0 ? (
        <a className="credito-mapa" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>
      ) : null}
      {cotacao.avisos.map((a, i) => (
        <p key={`${i}:${a}`} className="nota">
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
      <PensamentoModelo pensamento={cotacao.pensamento} />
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
      <ul className="ofertas">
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
                  {numero(x.tamanho, 3)} {unidade}
                  <span className="nome-loja">{x.loja ?? (link ? dominio(link) : 'Loja não informada')}</span>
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
              <ContatoLoja {...x.contato} site={x.contato?.site ?? (link ? new URL(link).origin : null)} />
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

function SemPreco({ cotacao }: { cotacao: Cotacao }) {
  const [todas, mostrar] = useState(false);
  const locais = [...cotacao.semPreco, ...(todas ? cotacao.maisLojas ?? [] : [])];
  if (!locais.length && !cotacao.lojasWeb?.length) return null;
  return (
    <section>
      <h3>Consultar lojas</h3>
      <ul className="ofertas lista-contatos">
        {locais.map(loja => (
          <li key={loja.id}>
            <div className="cabeca-loja">
              <strong>{loja.nome ?? 'Loja de materiais'}</strong>
              <span>{distancia(loja.distanciaM)}</span>
            </div>
            {loja.endereco ? <p className="nota">{loja.endereco}</p> : null}
            <ContatoLoja {...loja} />
          </li>
        ))}
        {cotacao.lojasWeb?.map((loja, i) => (
          <li key={i}>
            <div className="cabeca-loja">
              <strong>{loja.nome}</strong>
              <span>Web</span>
            </div>
            <ContatoLoja {...loja} />
          </li>
        ))}
      </ul>
      {!todas && cotacao.maisLojas?.length ? (
        <button type="button" className="largo" onClick={() => mostrar(true)}>Mostrar mais lojas</button>
      ) : null}
    </section>
  );
}
