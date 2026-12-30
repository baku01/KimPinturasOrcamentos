import { Cobranca } from '../Cobranca';
import { comDiarias, diariasDaEquipe } from '../../ajudantes';
// O resultado da conversa, na ordem do que o pintor quer saber: preço, dias e equipe; avisos;
// quanto cobrar; equipe; cômodos; composição; e a proposta.
import { useState } from 'react';
import type { CSSProperties } from 'react';
import { lerConfig, salvarConfig } from '../../armazenamento';
import { calcular } from '../../calculo';
import { verificar, type Alerta } from '../../guia/consistencia';
import { comAlturaSuposta } from '../../guia/medidas';
import { CATALOGO } from '../../padroes';
import { avisosDoValor, efeitoDoValor } from '../../preco';
import type {
  Extra,
  Fornecedor,
  Insumo,
  Orcamento,
  PerfilProfissional,
  Resultado,
  Servico,
  Superficie,
} from '../../tipos';
import { CampoNumero, CampoTexto } from '../campos';
import {
  anunciar,
  dinheiro,
  focar,
  hojeIso,
  mensagemDeErro,
  navegar,
  numero,
  textoDoTotal,
} from '../comum';
import { Icone } from '../icones';
import { ValorAnimado } from '../ValorAnimado';
import { ListaCompras } from '../orcamento/ListaCompras';
import { Pdf, type EstadoPdf } from '../orcamento/Resumo';
import {
  composicaoDoPreco,
  definirCor,
  definirEmbalagem,
  desfazerResolvido,
  incluirDoAviso,
  resolvidos,
} from '../orcamento/regras';
import { comAjudantes, precoDaEquipe, quantosAjudantes } from '../perfil';
import { Amostras, Contador, Formulario } from './Controles';
import { NOMES_DAS_TINTAS, tintaDe } from './cores';
import { Desenho } from './Desenho';
import { desenhoDoLugar, temConta } from './turno';

type Mudar = (f: (o: Orcamento) => Orcamento) => void;

const PREPAROS = new Set(CATALOGO.filter((c) => c.categoria === 'preparo').map((c) => c.id));

/** A ordem da obra: cobrir o piso, preparar, pintar e, por último, limpar. */
const etapa = ({ catalogoId }: Servico): number => {
  if (catalogoId === 'protecao-piso') return 0;
  if (catalogoId === 'limpeza-final') return 3;
  return PREPAROS.has(catalogoId ?? '') ? 1 : 2;
};

const emDias = (dias: number): string => `${numero(dias, 1)} ${dias === 1 ? 'dia' : 'dias'}`;
const emDemaos = (n: number): string => `${String(n)} ${n === 1 ? 'demão' : 'demãos'}`;
const emCentavos = (reais: number | null): number | null =>
  reais === null ? null : Math.round(reais * 100);

export function ResultadoDaConversa({
  pdf,
  o,
  r,
  perfil,
  cor,
  mudar,
  aoEscolherCor,
  abrirPergunta,
  aoSalvar,
  aoEditar,
  aoRevisar,
  aviso,
}: {
  o: Orcamento;
  r: Resultado;
  perfil: PerfilProfissional;
  cor: string | undefined; // a última tinta escolhida
  mudar: Mudar;
  aoEscolherCor: (nome: string) => void;
  abrirPergunta: (id: string) => boolean; // false: a pergunta não faz parte desta conversa
  aoSalvar: () => void;
  /** Abre a edição avançada no item indicado; ausente enquanto a IA responde. */
  aoEditar: ((item: string) => void) | undefined;
  aoRevisar: () => void;
  aviso: string;
  pdf: EstadoPdf;
}) {
  const haConta = temConta(o);
  const [base] = useState(() => lerConfig().base?.coords ?? null);
  const alertas = verificar(o, r, base);

  return (
    <section className="resultado" aria-labelledby="titulo-resultado">
      <h2 id="titulo-resultado" tabIndex={-1}>
        Resultado
      </h2>

      {haConta ? (
        <Preco o={o} r={r} cor={cor} />
      ) : (
        <p className="aviso">Ainda não há serviço para somar. Mude uma resposta ou inclua um item.</p>
      )}

      <Alertas
        alertas={alertas}
        o={o}
        r={r}
        perfil={perfil}
        mudar={mudar}
        abrirPergunta={abrirPergunta}
        aoEditar={aoEditar}
      />
      <Resolvidos o={o} r={r} mudar={mudar} />

      {haConta ? (
        <>
          <QuantoCobrar o={o} r={r} mudar={mudar} />
          <Time o={o} perfil={perfil} mudar={mudar} />
        </>
      ) : null}

      <Lugares o={o} mudar={mudar} aoEscolherCor={aoEscolherCor} />

      {haConta ? <Composicao o={o} r={r} /> : null}

      <h3 id="titulo-proposta" tabIndex={-1}>
        Proposta
      </h3>
      <Pdf o={o} r={r} pdf={pdf} avisosVisiveis={alertas.map((a) => a.texto)} aoRevisar={aoRevisar} />
      <details className="dados-opcionais">
        <summary>Dados do cliente ou da empresa (opcional)</summary>
        <SeusDados o={o} mudar={mudar} />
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
      </details>
      <div id="lista-de-compras">
        <ListaCompras o={o} r={r} />
      </div>

      <div className="acoes">
        <button type="button" disabled={!aoEditar} onClick={() => aoEditar?.('')}>
          Abrir edição avançada
        </button>
      </div>
      <details className="dados-opcionais">
        <summary>Versão para exportar</summary>
        <p className="nota">
          A conversa é guardada automaticamente. Use esta opção para incluir a versão atual do
          orçamento na cópia de segurança das Configurações.
        </p>
        <div className="acoes">
          <button type="button" onClick={aoSalvar}>Guardar versão para exportar</button>
        </div>
        <p role="status" className="nota">{aviso}</p>
      </details>
    </section>
  );
}

function Preco({ o, r, cor }: { o: Orcamento; r: Resultado; cor: string | undefined }) {
  const preliminar =
    r.incertezaPct > 0 ||
    comAlturaSuposta(o).length > 0 ||
    [o.guia?.paredes, ...(o.guia?.comodos ?? []).map((c) => c.diagnostico)]
      .concat((o.guia?.externas ?? []).map((a) => a.diagnostico))
      .some((d) => d?.condicoes.some((c) => c.condicao === 'nao-sei'));
  const temValor = r.total !== null || r.parcial > 0;

  return (
    <div className="cartao preco-alto">
      <div
        className="passada"
        aria-hidden="true"
        style={cor ? ({ '--cor': cor } as CSSProperties) : undefined}
      >
        <i />
        <span className="passa">
          <Icone nome="roller" />
        </span>
      </div>
      <p className="nota">{r.total === null ? 'Total parcial' : 'Total'}</p>
      {temValor ? (
        <p className="valor">
          <ValorAnimado centavos={r.parcial} inline />
          <span className="so-leitor">{textoDoTotal(r)}</span>
        </p>
      ) : (
        <p className="valor-pendente">
          Ainda faltam valores para calcular o total
        </p>
      )}
      <Cobranca o={o} r={r} />
      {preliminar ? (
        <p className="nota">Orçamento preliminar, sujeito à confirmação das medidas no local.</p>
      ) : null}
      {r.prazo ? (
        <>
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
    </div>
  );
}

function Alertas({
  alertas,
  o,
  r,
  perfil,
  mudar,
  abrirPergunta,
  aoEditar,
}: {
  alertas: Alerta[];
  o: Orcamento;
  r: Resultado;
  perfil: PerfilProfissional;
  mudar: Mudar;
  abrirPergunta: (id: string) => boolean;
  aoEditar: ((item: string) => void) | undefined;
}) {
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
        if (alvo.startsWith('perfil-')) navegar('/config');
        else aoEditar?.('');
      }
    } else if (alvo === 'valor') {
      focar('campo-valor');
    } else if (alvo === 'dias') {
      mudar((a) => (a.equipe ? { ...a, equipe: { ...a.equipe, diasInformados: null } } : a));
      anunciar('Prazo recalculado.');
      focar('titulo-resultado');
    } else {
      aoEditar?.(`item-${alvo}`);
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
      <h3 id="titulo-avisos" tabIndex={-1}>Antes da proposta</h3>
      <ul className="alertas">
        {alertas.map((alerta) => {
          const { acao } = alerta;
          return (
            <li key={alerta.id} className={alerta.nivel === 'indispensavel' ? 'alerta' : 'aviso'}>
              <span>
                {alerta.nivel === 'sugestao' ? <strong className="tipo-aviso">Sugestão</strong> : null}
                {alerta.texto}
              </span>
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
            <span>{extras.length === 1 ? 'Falta o preço de um extra.' : `Faltam os preços de ${extras.length} extras.`}</span>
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

/** O que saiu dos avisos ("O cliente compra", "Já tenho", preço digitado), com volta. */
function Resolvidos({ o, r, mudar }: { o: Orcamento; r: Resultado; mudar: Mudar }) {
  const itens = resolvidos(o, r);
  if (itens.length === 0) return null;

  const desfazer = (id: string) => {
    const pede = calcular(desfazerResolvido(o, id)).pendencias.some(
      (p) => p.motivo === 'preco' && p.itemId === id,
    );
    mudar((a) => desfazerResolvido(a, id));
    anunciar('Desfeito.');
    focar(pede ? `falta-${id}` : 'titulo-resultado');
  };

  return (
    <>
      <h3>Resolvido por você</h3>
      <ul className="resolvidos">
        {itens.map(({ id, nome, como }) => (
          <li key={id}>
            <span>
              {nome}: {como}
            </span>
            <button
              type="button"
              className="discreto"
              aria-label={`Desfazer: ${nome}`}
              onClick={() => desfazer(id)}
            >
              Desfazer
            </button>
          </li>
        ))}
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
    <fieldset className="preco-pendente" id={`falta-${id}`}>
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

/** Do mínimo ao alto da faixa, com o valor escolhido. Só desenho: os números vêm abaixo. */
function Regua({ r, valor }: { r: Resultado; valor: number }) {
  const menor = Math.min(r.minimo, valor);
  const maior = Math.max(r.faixa.ate, valor);
  if (maior <= 0) return null;
  // A folga dos lados mantém o marcador inteiro dentro da régua.
  const folga = (maior - menor) * 0.08 || maior * 0.08;
  const em = (v: number): number => ((v - menor + folga) / (maior - menor + 2 * folga)) * 100;
  return (
    <div aria-hidden="true">
      <div className="regua-preco">
        <span className="regua-trilho" />
        <span
          className="regua-faixa"
          style={{ left: `${em(r.faixa.de)}%`, width: `${em(r.faixa.ate) - em(r.faixa.de)}%` }}
        />
        <span className="regua-minimo" style={{ left: `${em(r.minimo)}%` }} />
        <span className="regua-valor" style={{ left: `${em(valor)}%` }} />
      </div>
      <p className="regua-legenda">
        <span className="de-minimo">mínimo</span>
        <span className="de-faixa">faixa</span>
        <span className="de-valor">seu valor</span>
      </p>
    </div>
  );
}

function QuantoCobrar({ o, r, mudar }: { o: Orcamento; r: Resultado; mudar: Mudar }) {
  const final = o.valorFinal ?? null;
  const valor = final ?? r.recomendado;
  const efeito = efeitoDoValor(o, r, valor);
  const { falta } = composicaoDoPreco(o, r);

  return (
    <>
      <h3>Quanto cobrar</h3>
      <Regua r={r} valor={valor} />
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
    </>
  );
}

function Time({ o, perfil, mudar }: { o: Orcamento; perfil: PerfilProfissional; mudar: Mudar }) {
  const e = o.equipe;
  if (!e) return null;
  const quantos = quantosAjudantes(e);
  const diarias = diariasDaEquipe(e);

  // O mesmo orçamento sem ajudante e com ajudante, nos dias calculados.
  const comparados = [0, Math.max(1, quantos)].map((n) => {
    const equipe = { ...comAjudantes(e, n, perfil.diariaAjudante), diasInformados: null };
    return { n, equipe, v: calcular({ ...o, equipe, valorFinal: null }) };
  });

  return (
    <fieldset id="equipe-da-obra">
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
      <p className="nota">Com o mesmo gasto de condução e comida por dia.</p>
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
        {diarias.map((valor, i) => (
          <div key={i} id={i === 0 ? 'campo-diaria-ajudante' : undefined}>
            <CampoNumero
              rotulo={quantos === 1 ? 'Diária do ajudante (R$)' : `Diária do ajudante ${i + 1} (R$)`}
              valor={valor === null ? null : valor / 100}
              casas={2}
              reais
              aoMudar={(v) => mudar((a) => {
                if (!a.equipe) return a;
                const valores = diariasDaEquipe(a.equipe);
                valores[i] = emCentavos(v);
                return { ...a, equipe: comDiarias(a.equipe, valores) };
              })}
            />
          </div>
        ))}
      </div>
    </fieldset>
  );
}

/** Um cartão por cômodo ou área: o desenho com a cor nova e o que vai ser feito. */
function Lugares({
  o,
  mudar,
  aoEscolherCor,
}: {
  o: Orcamento;
  mudar: Mudar;
  aoEscolherCor: (nome: string) => void;
}) {
  const lugares = o.ambientes.flatMap(({ id, nome }) => {
    const servicos = o.servicos.filter((s) => s.ambienteId === id);
    if (servicos.length === 0) return [];
    const pintura = desenhoDoLugar(o, id);
    const emOrdem = [...servicos].sort((a, b) => etapa(a) - etapa(b));
    const feitos = new Map<string, Set<string>>();
    for (const s of emOrdem) {
      const motivos = feitos.get(s.nome) ?? new Set();
      if (s.motivo) motivos.add(s.motivo);
      feitos.set(s.nome, motivos);
    }
    return [{ id, nome, pintura, feitos: [...feitos] }];
  });
  if (lugares.length === 0) return null;

  return (
    <>
      <h3>O que vai ser feito</h3>
      <div className="grade">
        {lugares.map(({ id, nome, pintura, feitos }, i) => (
          <div key={id} className="cartao lugar">
            {pintura ? (
              <Desenho
                fachada={pintura.fachada}
                parede={pintura.parede}
                teto={pintura.teto}
                portas={pintura.portas}
                janelas={pintura.janelas}
                cor={tintaDe(pintura.corNova)}
                corTeto={tintaDe(pintura.corTeto)}
                atraso={Math.min(i, 3) * 500}
              />
            ) : null}
            <p>
              <strong>{nome}</strong>
            </p>
            {pintura ? (
              <p className="nota">
                {pintura.fachada
                  ? emDemaos(pintura.parede)
                  : [
                      pintura.parede > 0 ? `paredes: ${emDemaos(pintura.parede)}` : '',
                      pintura.teto > 0 ? `teto: ${emDemaos(pintura.teto)}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              </p>
            ) : null}
            <ul>
              {feitos.map(([feito, motivos]) => (
                <li key={feito}>
                  <span>{feito}</span>
                  {motivos.size > 0 ? <span className="nota motivo">{[...motivos].join(' ')}</span> : null}
                </li>
              ))}
            </ul>
            {pintura ? (
              <details>
                <summary>{`Cor de ${nome}: ${pintura.corNova || 'definir depois'}`}</summary>
                <Amostras
                  nomes={[...NOMES_DAS_TINTAS, 'Definir depois']}
                  marcada={pintura.corNova || 'Definir depois'}
                  aoTocar={(escolhida) => {
                    const nova = escolhida === 'Definir depois' ? '' : escolhida;
                    aoEscolherCor(nova);
                    mudar((a) => definirCor(a, id, nova));
                  }}
                />
              </details>
            ) : null}
          </div>
        ))}
      </div>
    </>
  );
}

function Composicao({ o, r }: { o: Orcamento; r: Resultado }) {
  return (
    <details>
      <summary>Composição do preço</summary>
      <dl className="totais">
        {composicaoDoPreco(o, r).linhas.map(([nome, texto]) => (
          <div key={nome}>
            <dt>{nome}</dt>
            <dd>{texto}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** Dados opcionais do prestador no PDF; se preencher, guarda para os próximos. */
function SeusDados({ o, mudar }: { o: Orcamento; mudar: Mudar }) {
  const guardar = (campo: 'nome' | 'contato') => (valor: string) => {
    mudar((a) => ({ ...a, prestador: { ...a.prestador, [campo]: valor } }));
    try {
      const config = lerConfig();
      salvarConfig({ ...config, prestador: { ...config.prestador, [campo]: valor } });
    } catch (erro) {
      anunciar(mensagemDeErro(erro, 'Não foi possível guardar os seus dados.'));
    }
  };

  return (
    <div className="grade">
      <CampoTexto
        rotulo="Seu nome ou empresa"
        valor={o.prestador.nome}
        aoMudar={guardar('nome')}
        autoComplete="organization"
      />
      <CampoTexto
        rotulo="Seu telefone"
        valor={o.prestador.contato}
        aoMudar={guardar('contato')}
        type="tel"
        autoComplete="tel"
      />
    </div>
  );
}
