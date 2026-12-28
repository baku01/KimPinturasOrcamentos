// O resultado da conversa: avisos, prazo, equipe, valores e proposta.
import { useState } from 'react';
import { lerConfig } from '../../armazenamento';
import { calcular } from '../../calculo';
import { verificar, type Alerta } from '../../guia/consistencia';
import { corDoComodo } from '../../guia/diagnostico';
import { avisosDoValor, efeitoDoValor } from '../../preco';
import type {
  Extra,
  Fornecedor,
  Insumo,
  Orcamento,
  PerfilProfissional,
  Resultado,
  Superficie,
} from '../../tipos';
import { CampoNumero, CampoTexto } from '../campos';
import {
  anunciar,
  dinheiro,
  focar,
  hojeIso,
  irPara,
  navegar,
  numero,
  textoDoTotal,
} from '../comum';
import { Icone } from '../icones';
import { ListaCompras } from '../orcamento/ListaCompras';
import { Pdf } from '../orcamento/Resumo';
import {
  composicaoDoPreco,
  definirCor,
  definirEmbalagem,
  incluirDoAviso,
} from '../orcamento/regras';
import { comAjudantes, precoDaEquipe, quantosAjudantes } from '../perfil';
import { Amostras, Contador, Formulario } from './Controles';
import { NOMES_DAS_TINTAS, tintaDe } from './cores';
import { Desenho } from './Desenho';

type Mudar = (f: (o: Orcamento) => Orcamento) => void;

const PINTURAS = ['pintura-parede-interna', 'pintura-teto', 'pintura-parede-externa'];

const emDias = (dias: number): string => `${numero(dias, 1)} ${dias === 1 ? 'dia' : 'dias'}`;
const emCentavos = (reais: number | null): number | null =>
  reais === null ? null : Math.round(reais * 100);

export function ResultadoDaConversa({
  o,
  r,
  perfil,
  mudar,
  abrirPergunta,
  aoSalvar,
  aviso,
}: {
  o: Orcamento;
  r: Resultado;
  perfil: PerfilProfissional;
  mudar: Mudar;
  abrirPergunta: (id: string) => boolean; // false: a pergunta não faz parte desta conversa
  aoSalvar: () => void;
  aviso: string;
}) {
  const temConta =
    o.servicos.length > 0 || o.extras.length > 0 || (o.horasFixas?.length ?? 0) > 0;
  const preliminar =
    r.incertezaPct > 0 ||
    [o.guia?.paredes, ...(o.guia?.comodos ?? []).map((c) => c.diagnostico)]
      .concat((o.guia?.externas ?? []).map((a) => a.diagnostico))
      .some((d) => d?.condicoes.some((c) => c.condicao === 'nao-sei'));

  return (
    <section className="resultado" aria-labelledby="titulo-resultado">
      <h2 id="titulo-resultado" tabIndex={-1}>
        Resultado
      </h2>

      <Alertas o={o} r={r} perfil={perfil} mudar={mudar} abrirPergunta={abrirPergunta} />

      {temConta ? (
        <>
          <Desenhos o={o} mudar={mudar} />

          <p className="nota">{r.total === null ? 'Total parcial' : 'Total'}</p>
          <p className="valor">{textoDoTotal(r)}</p>
          {preliminar ? (
            <p className="nota">Orçamento preliminar, sujeito à confirmação das medidas no local.</p>
          ) : null}

          {r.prazo ? (
            <>
              <h3>Prazo</h3>
              <dl className="medidas">
                <div>
                  <dt>Trabalho</dt>
                  <dd>{emDias(r.prazo.dias)}</dd>
                </div>
                <div>
                  <dt>Dias de obra</dt>
                  <dd>{emDias(r.prazo.visitas)}</dd>
                </div>
                <div>
                  <dt>Pessoas</dt>
                  <dd>{numero(r.prazo.pessoas, 0)}</dd>
                </div>
              </dl>
              {r.prazo.visitas > Math.ceil(r.prazo.dias) ? (
                <p className="nota">As demãos precisam secar, por isso a obra ocupa mais dias.</p>
              ) : null}
            </>
          ) : null}

          <Time o={o} perfil={perfil} mudar={mudar} />
          <Valores o={o} r={r} mudar={mudar} />
        </>
      ) : (
        <p className="aviso">Ainda não há serviço para somar. Mude uma resposta ou inclua um item.</p>
      )}

      <h3>Proposta</h3>
      <div className="grade">
        <CampoTexto
          rotulo="Nome do cliente"
          valor={o.cliente.nome}
          aoMudar={(nome) => mudar((a) => ({ ...a, cliente: { ...a.cliente, nome } }))}
        />
        <CampoTexto
          rotulo="Contato do cliente"
          valor={o.cliente.contato}
          aoMudar={(contato) => mudar((a) => ({ ...a, cliente: { ...a.cliente, contato } }))}
        />
      </div>
      <Pdf o={o} r={r} />
      <ListaCompras o={o} r={r} />

      <div className="acoes">
        <button type="button" className="solido" onClick={aoSalvar}>
          Salvar orçamento
        </button>
        <a className="botao" href={`#/orcamento/${o.id}`}>
          Abrir na edição avançada
        </a>
      </div>
      <p role="status" className="nota">
        {aviso}
      </p>
    </section>
  );
}

function Alertas({
  o,
  r,
  perfil,
  mudar,
  abrirPergunta,
}: {
  o: Orcamento;
  r: Resultado;
  perfil: PerfilProfissional;
  mudar: Mudar;
  abrirPergunta: (id: string) => boolean;
}) {
  const [base] = useState(() => lerConfig().base?.coords ?? null);
  const alertas = verificar(o, r, base);
  const semPreco = new Set(
    r.pendencias.filter((p) => p.motivo === 'preco').map((p) => p.itemId),
  );
  const materiais = o.insumos.filter((i) => semPreco.has(i.id));
  const extras = o.extras.filter((x) => semPreco.has(x.id));
  if (alertas.length === 0 && extras.length === 0) return null;

  const agir = ({ tipo, alvo }: NonNullable<Alerta['acao']>) => {
    if (tipo === 'incluir-servico') {
      const [servico = '', ambiente = '', superficie = ''] = alvo.split(':');
      mudar((a) => incluirDoAviso(a, servico, ambiente, superficie as Superficie, perfil));
      anunciar('Serviço incluído.');
      focar('titulo-resultado');
    } else if (tipo === 'abrir-pergunta') {
      // A diária que falta se preenche aqui: a resposta do perfil refaria a equipe inteira.
      if (alvo === 'perfil-ajudante' && document.getElementById('campo-diaria-ajudante')) {
        focar('campo-diaria-ajudante');
      } else if (!abrirPergunta(alvo)) {
        navegar(alvo.startsWith('perfil-') ? '/config' : `/orcamento/${o.id}`);
      }
    } else if (alvo === 'valor') {
      focar('campo-valor');
    } else if (alvo === 'dias') {
      mudar((a) => (a.equipe ? { ...a, equipe: { ...a.equipe, diasInformados: null } } : a));
      anunciar('Prazo recalculado.');
      focar('titulo-resultado');
    } else {
      navegar(`/orcamento/${o.id}`);
      // A edição avançada só existe depois da troca de endereço.
      setTimeout(() => irPara(`item-${alvo}`), 200);
    }
  };

  const descartar = (id: string) => {
    mudar((a) =>
      a.guia ? { ...a, guia: { ...a.guia, descartados: [...a.guia.descartados, id] } } : a,
    );
    anunciar('Aviso descartado.');
    focar('titulo-resultado');
  };

  // O item resolvido some da lista: o foco segue para o próximo que falta.
  const resolvido = (id: string) => {
    const proximo = [...materiais, ...extras].find((x) => x.id !== id);
    focar(proximo ? `falta-${proximo.id}` : 'titulo-resultado');
  };
  const informar = (item: Insumo | Extra, centavos: number) => {
    const preco = { centavos, origem: { tipo: 'digitado' as const, data: hojeIso() } };
    mudar((a) => ({
      ...a,
      insumos: a.insumos.map((i) =>
        i.id === item.id ? definirEmbalagem(i, i.embalagens[0]?.tamanho ?? 1, preco) : i,
      ),
      extras: a.extras.map((x) => (x.id === item.id ? { ...x, preco } : x)),
    }));
    anunciar('Preço guardado.');
    resolvido(item.id);
  };
  const fornecer = (item: Insumo, fornecedor: Fornecedor) => {
    mudar((a) => ({
      ...a,
      versao: 2,
      insumos: a.insumos.map((i) => (i.id === item.id ? { ...i, fornecedor } : i)),
    }));
    anunciar(fornecedor === 'cliente' ? 'O cliente compra este item.' : 'Item que você já tem.');
    resolvido(item.id);
  };

  return (
    <>
      <h3>Antes da proposta</h3>
      <ul className="alertas">
        {alertas.map((alerta) => {
          const { acao } = alerta;
          return (
            <li key={alerta.id} className={alerta.nivel === 'indispensavel' ? 'alerta' : 'aviso'}>
              <span>{alerta.texto}</span>
              <span className="acoes">
                {acao && alerta.id !== 'precos' ? (
                  <button
                    type="button"
                    aria-label={`${acao.rotulo}: ${alerta.texto}`}
                    onClick={() => agir(acao)}
                  >
                    {acao.rotulo}
                  </button>
                ) : null}
                {alerta.nivel === 'sugestao' ? (
                  <button
                    type="button"
                    className="discreto"
                    aria-label={`Descartar: ${alerta.texto}`}
                    onClick={() => descartar(alerta.id)}
                  >
                    Descartar
                  </button>
                ) : null}
              </span>
              {alerta.id === 'precos' ? (
                <div className="faltas">
                  {materiais.map((i) => {
                    const tamanho = i.embalagens[0]?.tamanho ?? 1;
                    const unidade = i.unidade === 'un' ? 'unidade' : i.unidade;
                    return (
                      <PrecoQueFalta
                        key={i.id}
                        id={i.id}
                        nome={i.nome}
                        rotulo={
                          tamanho === 1
                            ? `Preço de 1 ${unidade} (R$)`
                            : `Preço da embalagem de ${numero(tamanho)} ${unidade} (R$)`
                        }
                        aoInformar={(centavos) => informar(i, centavos)}
                        aoFornecer={(f) => fornecer(i, f)}
                      />
                    );
                  })}
                </div>
              ) : null}
            </li>
          );
        })}
        {extras.length > 0 ? (
          <li className="alerta">
            <span>Falta o preço de um extra.</span>
            <div className="faltas">
              {extras.map((x) => (
                <PrecoQueFalta
                  key={x.id}
                  id={x.id}
                  nome={x.descricao}
                  rotulo={`Preço por ${x.unidade ?? 'unidade'} (R$)`}
                  aoInformar={(centavos) => informar(x, centavos)}
                />
              ))}
            </div>
          </li>
        ) : null}
      </ul>
    </>
  );
}

/** O preço só vale ao tocar no botão: a cada tecla, o item sairia da lista no meio. */
function PrecoQueFalta({
  id,
  nome,
  rotulo,
  aoInformar,
  aoFornecer,
}: {
  id: string;
  nome: string;
  rotulo: string;
  aoInformar: (centavos: number) => void;
  aoFornecer?: (fornecedor: Fornecedor) => void; // só material
}) {
  const [reais, setReais] = useState<number | null>(null);
  return (
    <fieldset id={`falta-${id}`}>
      <legend>{nome}</legend>
      <Formulario
        pode={reais !== null && reais > 0}
        rotulo="Usar este preço"
        aoEnviar={() => aoInformar(Math.round((reais ?? 0) * 100))}
      >
        <CampoNumero
          rotulo={rotulo}
          valor={reais}
          casas={2}
          reais
          vazioSeRecusado
          aoMudar={setReais}
        />
      </Formulario>
      {aoFornecer ? (
        <div className="atalhos">
          <button type="button" onClick={() => aoFornecer('cliente')}>
            O cliente compra
          </button>
          <button type="button" onClick={() => aoFornecer('jatem')}>
            Já tenho
          </button>
        </div>
      ) : null}
    </fieldset>
  );
}

function Desenhos({ o, mudar }: { o: Orcamento; mudar: Mudar }) {
  const g = o.guia;
  const comParedes = g?.elementos.includes('paredes-internas') ?? false;
  const lugares = [
    ...(g?.comodos ?? []).map((c) => ({
      id: c.id,
      nome: c.nome,
      fachada: false,
      portas: c.portas.quantidade,
      janelas: c.janelas.quantidade,
      corNova: g && corDoComodo(g, c),
    })),
    ...(g?.externas ?? []).map((a) => ({
      id: a.id,
      nome: a.nome,
      fachada: true,
      portas: 0,
      janelas: 0,
      corNova: a.diagnostico?.corNova,
    })),
  ];
  const pintados = lugares
    .map((lugar) => {
      const demaos = (superficie: Superficie): number =>
        Math.max(
          0,
          ...o.servicos
            .filter(
              (s) =>
                s.ambienteId === lugar.id &&
                s.superficie === superficie &&
                PINTURAS.includes(s.catalogoId ?? ''),
            )
            .map((s) => s.demaos),
        );
      const parede = demaos(lugar.fachada ? 'area' : 'paredes');
      return { ...lugar, parede, teto: lugar.fachada ? 0 : demaos('teto') };
    })
    .filter((lugar) => lugar.parede > 0 || lugar.teto > 0);
  if (pintados.length === 0) return null;

  return (
    <div className="grade">
      {pintados.map(({ id, nome, parede, teto, corNova, ...lugar }) => (
        <div key={id} className="cartao">
          <Desenho parede={parede} teto={teto} cor={tintaDe(corNova)} {...lugar} />
          <p>
            <strong>{nome}</strong>
          </p>
          <p className="nota">
            {[
              parede > 0 ? `${lugar.fachada ? 'área' : 'paredes'}: ${String(parede)} demão(s)` : '',
              teto > 0 ? `teto: ${String(teto)} demão(s)` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {parede > 0 || !comParedes ? (
            <details>
              <summary>{`Cor de ${nome}: ${corNova || 'definir depois'}`}</summary>
              <Amostras
                nomes={[...NOMES_DAS_TINTAS, 'Definir depois']}
                marcada={corNova || 'Definir depois'}
                aoTocar={(cor) =>
                  mudar((a) => definirCor(a, id, cor === 'Definir depois' ? '' : cor))
                }
              />
            </details>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function Time({ o, perfil, mudar }: { o: Orcamento; perfil: PerfilProfissional; mudar: Mudar }) {
  const e = o.equipe;
  if (!e) return null;
  const quantos = quantosAjudantes(e);
  const ajudante = e.outros.find((p) => p.funcao === 'ajudante');

  // O mesmo orçamento sem ajudante e com ajudante, nos dias calculados.
  const comparados = [0, Math.max(1, quantos)].map((n) => {
    const equipe = { ...comAjudantes(e, n, perfil.diariaAjudante), diasInformados: null };
    return { n, equipe, v: calcular({ ...o, equipe, valorFinal: null }) };
  });

  return (
    <fieldset>
      <legend>Equipe</legend>
      <Contador
        rotulo="Ajudante"
        icone="pintor"
        valor={quantos}
        maximo={10}
        aoMudar={(n) =>
          mudar((a) =>
            a.equipe
              ? { ...a, equipe: comAjudantes(a.equipe, n, perfil.diariaAjudante) }
              : a,
          )
        }
      />
      <dl className="medidas">
        {comparados.map(({ n, equipe, v }) => (
          <div key={n}>
            <dt>{n === 0 ? 'Sem ajudante' : `Com ${String(n)} ajudante${n > 1 ? 's' : ''}`}</dt>
            <dd>
              {v.prazo ? `${emDias(v.prazo.dias)} · ` : ''}
              {precoDaEquipe(equipe, v)}
            </dd>
          </div>
        ))}
      </dl>
      <div className="grade-curta">
        <CampoNumero
          rotulo="Sua diária (R$)"
          valor={e.voce === null ? null : e.voce / 100}
          casas={2}
          reais
          aoMudar={(v) =>
            mudar((a) =>
              a.equipe ? { ...a, equipe: { ...a.equipe, voce: emCentavos(v) } } : a,
            )
          }
        />
        {ajudante && quantos > 0 ? (
          <div id="campo-diaria-ajudante">
            <CampoNumero
              rotulo="Diária do ajudante (R$)"
              valor={ajudante.diaria === null ? null : ajudante.diaria / 100}
              casas={2}
              reais
              aoMudar={(v) =>
                mudar((a) =>
                  a.equipe
                    ? {
                        ...a,
                        equipe: {
                          ...a.equipe,
                          outros: a.equipe.outros.map((p) =>
                            p.id === ajudante.id ? { ...p, diaria: emCentavos(v) } : p,
                          ),
                        },
                      }
                    : a,
                )
              }
            />
          </div>
        ) : null}
      </div>
    </fieldset>
  );
}

function Valores({ o, r, mudar }: { o: Orcamento; r: Resultado; mudar: Mudar }) {
  const final = o.valorFinal ?? null;
  const efeito = efeitoDoValor(o, r, final ?? r.recomendado);
  const { linhas, falta } = composicaoDoPreco(o, r);

  return (
    <>
      <h3>Valores</h3>
      <dl className="medidas">
        <div>
          <dt>Mínimo</dt>
          <dd>{dinheiro(r.minimo)}</dd>
        </div>
        <div>
          <dt>Faixa</dt>
          <dd>
            {dinheiro(r.faixa.de)} a {dinheiro(r.faixa.ate)}
          </dd>
        </div>
        <div>
          <dt>Recomendado</dt>
          <dd>{dinheiro(r.recomendado)}</dd>
        </div>
      </dl>
      <p className="nota">
        O mínimo cobre custos e despesas, sem reserva nem lucro. A faixa vai do preço sem reserva
        para imprevistos ao preço com a reserva e com folga de medida.
        {r.pendencias.length > 0 ? ' Há pendências: estes valores ainda vão mudar.' : ''}
      </p>

      <div id="campo-valor">
        <CampoNumero
          rotulo="Valor final (R$)"
          valor={final === null ? null : final / 100}
          casas={2}
          reais
          aoMudar={(v) => mudar((a) => ({ ...a, valorFinal: emCentavos(v) }))}
          descricao={`Em branco, vale o recomendado: ${dinheiro(r.recomendado)}.`}
        />
      </div>
      {final !== null ? (
        <button
          type="button"
          onClick={() => {
            mudar((a) => ({ ...a, valorFinal: null }));
            focar('campo-valor');
          }}
        >
          Usar o recomendado
        </button>
      ) : null}
      {falta > 0 ? <p className="alerta">Falta {dinheiro(falta)} para cobrir o custo.</p> : null}
      {r.pendencias.length === 0 ? (
        <ul className="avisos-valor" aria-live="polite">
          {avisosDoValor(efeito).map((a) => (
            <li key={a.texto} className={a.nivel}>
              <Icone nome={a.nivel === 'bom' ? 'check' : 'x'} />
              <span>{a.texto}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="nota">Resolva as pendências para ver o efeito do valor.</p>
      )}

      <details>
        <summary>Composição do preço</summary>
        <dl className="totais">
          {linhas.map(([nome, texto]) => (
            <div key={nome}>
              <dt>{nome}</dt>
              <dd>{texto}</dd>
            </div>
          ))}
        </dl>
      </details>
    </>
  );
}
