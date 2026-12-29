// O modo "Com IA": o campo de texto, as mensagens, a conta e o cartão da cotação.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { Cotacao, MaterialCotado, Opcao } from '../../ia/cotacao';
import type { Loja, MensagemConversa, Orcamento, Provedor, Resultado } from '../../tipos';
import {
  NOME_PROVEDOR,
  dataBr,
  dinheiro,
  dominio,
  linkSeguro,
  numero,
  textoDoTotal,
  useOnline,
} from '../comum';
import { Icone, Rolinho } from '../icones';
import { Pdf } from '../orcamento/Resumo';
import { tintaDe } from './cores';
import { Desenho } from './Desenho';
import {
  alternarOpcao,
  desenhoDaMensagem,
  enviaComEnter,
  haMaterialParaCotar,
  linhaDoSuposto,
  linkTelefone,
  ordemDasOpcoes,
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
}: {
  ia: IA;
  provedor: Provedor;
  destaque: boolean; // na tela inicial o campo é a primeira coisa a usar: grande e com nome à vista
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
          {ia.removidos === 1 ? '1 dado pessoal' : `${ia.removidos} dados pessoais`} (telefone,
          documento, CEP ou e-mail).
        </p>
      ) : null}
      <label htmlFor={CAMPO} className={destaque ? undefined : 'so-leitor'}>
        Conte a obra do seu jeito
      </label>
      <div className="linha-escrever">
        <textarea
          id={CAMPO}
          ref={campo}
          rows={destaque ? 3 : 1}
          value={ia.texto}
          maxLength={2000}
          placeholder={destaque ? 'Ex.: sala 5 por 4, pintar de branco' : 'Conte a obra'}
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

export function Falas({ o, ia }: { o: Orcamento; ia: IA }) {
  const conversa = o.conversa ?? [];
  const ultima = conversa.at(-1)?.id;
  const ultimaAnotada = conversa.findLast((m) => m.anotado?.length)?.id;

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
        {desenho ? <Desenho {...desenho} cor={tintaDe(desenho.corNova)} /> : null}
      </div>
    );
  };

  return (
    <ol className="falas" aria-label="Conversa">
      {conversa.map((m) =>
        m.de === 'pessoa' ? (
          <li key={m.id} className="msg minha">
            <p>{m.texto}</p>
          </li>
        ) : (
          <li key={m.id} className="msg">
            <p>{m.texto}</p>
            {m.anotado?.length ? anotei(m, m.anotado) : null}
            {m.supostos?.length ? <p className="suposto">{linhaDoSuposto(m.supostos)}</p> : null}
            {m.recusados?.map((r) => (
              <p key={r} className="recusado">
                {r}
              </p>
            ))}
            {ia.podeDesfazer && ia.passo?.id === m.id && m.id === ultima ? (
              <div>
                <button type="button" className="discreto com-icone" onClick={ia.desfazer}>
                  <Icone nome="desfazer" />
                  Desfazer
                </button>
              </div>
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
export function Conta({ o, r, ia }: { o: Orcamento; r: Resultado; ia: IA }) {
  const online = useOnline();
  const temMaterial = haMaterialParaCotar(r);
  const cotado = temPrecoCotado(r);
  const valor = textoDoTotal(r);

  return (
    <div className="cartao conta" role="region" aria-label="Total do orçamento">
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
            className={cotado ? 'largo com-icone' : 'principal largo com-icone'}
            disabled={!online || ia.esperando !== null}
            onClick={() => ia.pedirCotacao()}
          >
            <Icone nome="busca" />
            Cotar materiais{o.regiao?.cidade.trim() ? ` em ${o.regiao.cidade}` : ''}
          </button>
          <p className="nota">Usa a internet e a sua chave.</p>
        </>
      ) : null}
      <Pdf o={o} r={r} curto={{ destaque: cotado || !temMaterial }} />
      {r.total === null ? <p className="nota">{pendenciasDoPdf(r)}</p> : null}
    </div>
  );
}

export function CartaoCotacao({ ia }: { ia: IA }) {
  const { cotacao } = ia;
  if (!cotacao) return null;
  if (cotacao.estado === 'usados') {
    return (
      <div className="cartao cotacao" role="group" aria-label="Cotação">
        <p>
          Preços aplicados. O total foi de {cotacao.de} para {cotacao.para}.
        </p>
        {ia.podeDesfazer && ia.passo?.id === 'precos' ? (
          <button type="button" className="com-icone" onClick={ia.desfazer}>
            <Icone nome="desfazer" />
            Desfazer
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <Achados
      cotacao={cotacao.cotacao}
      cidade={cotacao.cidade}
      aoUsar={ia.esperando ? null : ia.usarPrecos}
      aoDescartar={ia.descartarCotacao}
    />
  );
}

const distancia = (metros: number): string => `a ${numero(metros / 1000, 1)} km`;

function Achados({
  cotacao,
  cidade,
  aoUsar,
  aoDescartar,
}: {
  cotacao: Cotacao;
  cidade: string;
  aoUsar: ((itens: Opcao[]) => void) | null;
  aoDescartar: () => void;
}) {
  const [materiais] = useState(() =>
    cotacao.materiais.map((m) => ({ ...m, opcoes: ordemDasOpcoes(m.opcoes) })),
  );
  const [marcadas, setMarcadas] = useState(() =>
    materiais.map((m) => m.opcoes.map((x) => x.marcado)),
  );
  const escolhidas = materiais.flatMap((m, i) => m.opcoes.filter((_, n) => marcadas[i]?.[n]));

  return (
    <div className="cartao cotacao" role="group" aria-label="Cotação">
      <h2>Cotação</h2>
      {materiais.map((m, i) => (
        <Material
          key={m.insumoId}
          material={m}
          cidade={cidade}
          marcadas={marcadas[i] ?? []}
          alternar={(n) =>
            setMarcadas((todas) =>
              todas.map((deste, j) => (j === i ? alternarOpcao(deste, m.opcoes, n) : deste)),
            )
          }
        />
      ))}
      {cotacao.semPreco.length > 0 ? <SemPreco lojas={cotacao.semPreco} /> : null}
      {cotacao.avisos.map((a) => (
        <p key={a} className="nota">
          {a}
        </p>
      ))}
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
  marcadas,
  alternar,
}: {
  material: MaterialCotado;
  cidade: string;
  marcadas: boolean[];
  alternar: (n: number) => void;
}) {
  const [todas, setTodas] = useState(false);
  const { nome, consumo, unidade, opcoes } = material;
  const aVista = todas ? opcoes : opcoes.slice(0, OPCOES_A_VISTA);

  return (
    <section>
      <h3>{nome}</h3>
      <p className="nota">
        Precisa de {numero(consumo, 4)} {unidade}
      </p>
      {opcoes.length === 0 ? <p>Não achei preço na internet</p> : null}
      <ul>
        {aVista.map((x, n) => {
          const link = x.url === null ? null : linkSeguro(x.url);
          return (
            <li key={`${x.tamanho}:${x.loja ?? ''}:${n}`}>
              <label className="marcar">
                <input type="checkbox" checked={marcadas[n] ?? false} onChange={() => alternar(n)} />
                <span>
                  <strong>
                    {x.preco.centavos === null ? 'Sem preço' : dinheiro(x.preco.centavos)}
                  </strong>{' '}
                  {numero(x.tamanho, 3)} {unidade}, {x.loja ?? 'loja não informada'}
                </span>
              </label>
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
              {!marcadas[n] && x.motivoDesmarcado ? (
                <p className="nota">{x.motivoDesmarcado}</p>
              ) : null}
            </li>
          );
        })}
      </ul>
      {aVista.length < opcoes.length ? (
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
