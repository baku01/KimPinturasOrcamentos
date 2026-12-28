// Orçamento guiado: uma pergunta por vez, cada resposta vira uma bolha que dá para mudar.
// As perguntas e a montagem do orçamento são de src/guia; aqui só se mostra e se grava.
import { useEffect, useRef, useState } from 'react';
import {
  apagarRascunho,
  gravarRascunho,
  lerConfig,
  lerRascunho,
  obter,
  salvar,
  salvarConfig,
} from '../../armazenamento';
import { calcular } from '../../calculo';
import { montar } from '../../guia/montar';
import {
  novasRespostas,
  perguntas,
  proxima,
  responder,
  respostaEmTexto,
  type Pergunta,
} from '../../guia/perguntas';
import type { RespostasGuia } from '../../guia/tipos';
import { aplicarRegiao, novoOrcamento } from '../../padroes';
import type { Orcamento, PerfilProfissional, Regiao } from '../../tipos';
import {
  anunciar,
  dinheiro,
  hojeIso,
  marcarSemRascunho,
  medirBarra,
  mensagemDeErro,
  textoDoTotal,
  trocarEndereco,
  useAviso,
} from '../comum';
import { Icone, Lata } from '../icones';
import { PERFIL_INICIAL, equipeComResposta, perfilDoOrcamento, quantosAjudantes } from '../perfil';
import { guardarConversa, lerConversa } from './atual';
import { Resposta } from './Respostas';
import { ResultadoDaConversa } from './Resultado';

/** A conversa aberta reabre de onde parou; o orçamento novo só é gravado na primeira resposta. */
function carregar(nova: boolean): Orcamento {
  if (nova) guardarConversa(null);
  const id = lerConversa();
  const guardado = id === null ? null : (lerRascunho(id) ?? obter(id));
  return guardado ?? { ...novoOrcamento(hojeIso(), lerConfig().prestador), versao: 2 };
}

/** O perfil e a cidade não ficam nas respostas: vêm do orçamento. */
function textoDaResposta(o: Orcamento, g: RespostasGuia, p: Pergunta): string {
  const e = o.equipe;
  switch (p.id) {
    case 'perfil-diaria': {
      const sua = e?.voce ?? null;
      return sua === null ? 'Não informado' : `${dinheiro(sua)} por dia`;
    }
    case 'perfil-gastos':
      return `Condução ${dinheiro(e?.transporteDia ?? 0)}, comida ${dinheiro(e?.alimentacaoDia ?? 0)}`;
    case 'perfil-ajudante': {
      const quantos = e ? quantosAjudantes(e) : 0;
      if (quantos === 0) return 'Trabalho sozinho';
      const diaria = e?.outros.find((x) => x.funcao === 'ajudante')?.diaria ?? null;
      const cada = diaria === null ? '' : `, ${dinheiro(diaria)} por dia cada`;
      return `${String(quantos)} ajudante${quantos > 1 ? 's' : ''}${cada}`;
    }
    case 'regiao':
      return o.regiao ? `${o.regiao.cidade} - ${o.regiao.uf}` : '';
    default:
      return respostaEmTexto(g, p);
  }
}

export function TelaConversa({ nova }: { nova: boolean }) {
  const [o, setO] = useState(() => carregar(nova));
  const [perfil, setPerfil] = useState(() => lerConfig().perfil);
  const [editando, setEditando] = useState<string | null>(null);
  const [semRascunho, setSemRascunho] = useState(false);
  const [aviso, avisar] = useAviso();

  const g = o.guia ?? novasRespostas();
  const contexto = { perfil, temRegiao: o.regiao !== null };
  const lista = perguntas(g, contexto);
  const pendente = proxima(g, contexto);
  const ativa = lista.find((p) => p.id === editando) ?? pendente;
  const respondidas = lista.filter((p) => g.respondidas.includes(p.id)).length;
  const r = calcular(o);
  const temConta =
    o.servicos.length > 0 || o.extras.length > 0 || (o.horasFixas?.length ?? 0) > 0;
  const valor = temConta ? textoDoTotal(r) : '—';

  // A nova pergunta recebe o foco, e é assim que o leitor de tela a anuncia.
  const foco = ativa ? `pergunta-${ativa.id}` : 'titulo-resultado';
  const focoAnterior = useRef(foco);
  const retomada = useRef(o.guia !== undefined);
  useEffect(() => {
    if (focoAnterior.current === foco) return;
    focoAnterior.current = foco;
    document.getElementById(foco)?.focus();
  }, [foco]);
  useEffect(() => {
    if (retomada.current) {
      document.getElementById(focoAnterior.current)?.scrollIntoView({ block: 'start' });
    }
  }, []);
  useEffect(() => {
    if (nova) trocarEndereco('/');
  }, [nova]);
  useEffect(() => () => marcarSemRascunho(false), []);

  const guardar = (novo: Orcamento) => {
    setO(novo);
    const gravou = gravarRascunho(novo);
    guardarConversa(novo.id);
    marcarSemRascunho(!gravou);
    setSemRascunho(!gravou);
    avisar('');
  };

  const aplicar = (
    p: Pergunta,
    resposta: unknown,
    base: Orcamento,
    doPerfil: PerfilProfissional,
  ) => {
    const respostas = responder(base.guia ?? novasRespostas(), p.id, resposta);
    let novo = montar(base, respostas, doPerfil);
    if (p.grupo === 'voce' && novo.equipe) {
      novo = { ...novo, equipe: equipeComResposta(novo.equipe, p.id, doPerfil) };
    }
    guardar(novo);
    setEditando(null);
  };

  // Só o que a pergunta mudou vai para o perfil: o resto pode ser deste orçamento apenas.
  const aoPerfil = (p: Pergunta, mudanca: Partial<PerfilProfissional>) => {
    const novoPerfil = { ...(perfil ?? PERFIL_INICIAL), ...mudanca };
    try {
      salvarConfig({ ...lerConfig(), perfil: novoPerfil });
    } catch (erro) {
      anunciar(mensagemDeErro(erro, 'Não foi possível guardar o seu perfil.'));
    }
    setPerfil(novoPerfil);
    aplicar(p, null, o, novoPerfil);
  };

  const aoRegiao = (p: Pergunta, regiao: Regiao) =>
    aplicar(p, null, aplicarRegiao(o, regiao), perfil ?? PERFIL_INICIAL);

  const abrirPergunta = (id: string): boolean => {
    if (!lista.some((p) => p.id === id)) return false;
    if (ativa?.id === id) document.getElementById(`pergunta-${id}`)?.focus();
    else setEditando(id);
    return true;
  };

  const aoSalvar = () => {
    const guardado = obter(o.id);
    if (
      !guardado &&
      o.atualizadoEm.includes('T') &&
      !window.confirm('Este orçamento foi excluído em outra aba. Salvar vai criá-lo de novo. Continuar?')
    ) {
      return;
    }
    if (
      guardado &&
      guardado.atualizadoEm !== o.atualizadoEm &&
      !window.confirm(
        'Este orçamento foi alterado em outra aba depois que você o abriu. Salvar substitui aquela versão. Salvar mesmo assim?',
      )
    ) {
      return;
    }
    const versao = { ...o, atualizadoEm: new Date().toISOString() };
    try {
      salvar(versao);
      apagarRascunho(o.id);
      guardarConversa(o.id);
      setO(versao);
      setSemRascunho(false);
      marcarSemRascunho(false);
      // Pede ao navegador para não descartar os dados quando faltar espaço.
      if (!guardado) void navigator.storage?.persist?.().catch(() => undefined);
      avisar('Orçamento salvo neste aparelho.');
    } catch (erro) {
      avisar(mensagemDeErro(erro, 'Não foi possível salvar.'));
    }
  };

  return (
    <div className="conversa">
      <div className="heroi">
        <img src="icones/icone-192.png" alt="" width={56} height={56} />
        <h1 tabIndex={-1}>Que pintura vamos orçar?</h1>
        <p className="nota">Uma pergunta por vez. Dá para mudar qualquer resposta.</p>
      </div>

      {semRascunho ? (
        <p className="aviso" role="alert">
          O rascunho não está sendo guardado neste aparelho (sem espaço ou bloqueado): sair desta
          tela ou fechar perde as respostas.
        </p>
      ) : null}

      <ol>
        {lista.map((p) => {
          const feita = g.respondidas.includes(p.id);
          if (ativa?.id === p.id) {
            return (
              <li key={p.id} className="turno pergunta entra">
                <h2 id={`pergunta-${p.id}`} tabIndex={-1}>
                  {p.texto}
                </h2>
                {p.ajuda ? <p className="nota">{p.ajuda}</p> : null}
                <Resposta
                  p={p}
                  g={g}
                  regiao={o.regiao}
                  perfil={perfilDoOrcamento(perfil ?? PERFIL_INICIAL, o.equipe)}
                  respondida={feita}
                  aoResponder={(resposta) => aplicar(p, resposta, o, perfil ?? PERFIL_INICIAL)}
                  aoPerfil={(mudanca) => aoPerfil(p, mudanca)}
                  aoRegiao={(regiao) => aoRegiao(p, regiao)}
                />
                {feita ? (
                  <div>
                    <button type="button" className="discreto" onClick={() => setEditando(null)}>
                      Deixar como estava
                    </button>
                  </div>
                ) : null}
              </li>
            );
          }
          if (!feita) return null;
          return (
            <li key={p.id} className="turno">
              <p className="fala">{p.texto}</p>
              <div className="resposta">
                <button
                  type="button"
                  className="discreto com-icone"
                  aria-label={`Mudar: ${p.texto}`}
                  onClick={() => setEditando(p.id)}
                >
                  <Icone nome="pencil" />
                  Mudar
                </button>
                <p>{textoDaResposta(o, g, p)}</p>
              </div>
            </li>
          );
        })}
      </ol>

      {pendente === null ? (
        <ResultadoDaConversa
          o={o}
          r={r}
          perfil={perfil ?? PERFIL_INICIAL}
          mudar={(f) => guardar(f(o))}
          abrirPergunta={abrirPergunta}
          aoSalvar={aoSalvar}
          aviso={aviso}
        />
      ) : null}

      <div className="total-fixo" role="region" aria-label="Total do orçamento" ref={medirBarra}>
        <div>
          <Lata cheia={lista.length > 0 ? respondidas / lista.length : 0} />
          <p>
            <span>{r.total === null ? 'Total parcial' : 'Total'}</span>
            {pendente === null ? 'Tudo respondido' : `${respondidas} de ${lista.length} respondidas`}
          </p>
          <span aria-live="polite" aria-atomic="true">
            <strong key={valor} className="pincel">
              {valor}
            </strong>
          </span>
        </div>
        {temConta && r.pendencias.length > 0 ? (
          <details>
            <summary>
              {r.pendencias.length === 1 ? '1 pendência' : `${r.pendencias.length} pendências`}
            </summary>
            <ul>
              {r.pendencias.map((x) => (
                <li key={`${x.motivo}:${x.itemId}`}>{x.descricao}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </div>
  );
}
