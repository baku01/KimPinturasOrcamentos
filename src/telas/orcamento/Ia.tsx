import { AvisoPesquisa, notificarFim } from '../AvisoPesquisa';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { lerChave, lerConfig } from '../../armazenamento';
import { calcular } from '../../calculo';
import { ErroIA, MODELO, aplicarSugestao, montarPedido, pedirSugestao } from '../../ia';
import type { RespostaIA, Sugestao } from '../../ia';
import type { Loja, Orcamento, Preco, Provedor } from '../../tipos';
import { CampoArea, CampoEscolha } from '../campos';
import {
  NOME_PROVEDOR,
  dinheiro,
  dominio,
  focar,
  hojeIso,
  marcarPedidoIa,
  mensagemDeErro,
  numero,
  semFonte,
  useOnline,
  useAviso,
} from '../comum';
import { PensamentoModelo } from '../Skeleton';
import { compararSugestao } from './comparar';

/** A resposta vale para a região em que foi pedida. */
type Resposta = RespostaIA & { provedor: Provedor; cidade: string; uf: string };

export function Ia({
  o,
  lojas,
  mudar,
}: {
  o: Orcamento;
  lojas: Loja[];
  mudar: (f: (o: Orcamento) => Orcamento) => void;
}) {
  const online = useOnline();
  const config = lerConfig();
  const comChave = (['anthropic', 'openai'] as const).filter((p) => lerChave(p) !== null);
  const [escolha, setEscolha] = useState<Provedor | null>(config.provedor);
  const provedor = comChave.find((p) => p === escolha) ?? comChave[0];
  const [descricao, setDescricao] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [pensamento, setPensamento] = useState('');
  const [etapa, setEtapa] = useState('');
  const [resposta, setResposta] = useState<Resposta | null>(null);
  const [aviso, avisar] = useAviso();
  const pedido = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      pedido.current?.abort();
      pedido.current = null;
      marcarPedidoIa(false);
    },
    [],
  );

  const mudouRegiao =
    resposta !== null &&
    (resposta.cidade !== o.regiao?.cidade || resposta.uf !== o.regiao?.uf);

  const fechar = (texto: string) => {
    setResposta(null);
    avisar(texto);
    focar('titulo-ia');
  };

  const enviar = async () => {
    if (pedido.current) return; // dois toques valem um pedido
    const chave = provedor ? lerChave(provedor) : null;
    if (!provedor || !chave) return;
    if (!o.regiao || o.ambientes.length === 0 || !descricao.trim()) {
      avisar('Informe a região, pelo menos um ambiente e a descrição do serviço.');
      return;
    }
    const controle = new AbortController();
    pedido.current = controle;
    setResposta(null);
    setPensamento('');
    setEtapa('Analisando detalhes da obra…');
    avisar('');
    setOcupado(true);
    marcarPedidoIa(true);
    const { cidade, uf } = o.regiao;
    try {
      const volta = await pedirSugestao({
        provedor,
        chave,
        modelo: MODELO[provedor].id,
        pedido: montarPedido(o, lojas, descricao.trim()),
        sinal: controle.signal,
        aoPensar: (texto) => {
          if (pedido.current === controle) setPensamento(texto);
        },
        aoEtapa: (novaEtapa) => {
          if (pedido.current === controle) setEtapa(novaEtapa);
        },
      });
      if (pedido.current !== controle) return; // a tela fechou
      if (controle.signal.aborted) throw new ErroIA('cancelado');
      void notificarFim('Sugestão pronta. Confira antes de aplicar.');
      setResposta({ ...volta, provedor, cidade, uf });
      avisar('Sugestão pronta. Confira antes de aplicar.');
    } catch (erro) {
      if (pedido.current !== controle) return;
      if (!controle.signal.aborted) void notificarFim('Não foi possível concluir a sugestão.');
      avisar(mensagemDeErro(erro, 'Não foi possível consultar a IA.'));
    } finally {
      if (pedido.current === controle) {
        pedido.current = null;
        setOcupado(false);
        marcarPedidoIa(false);
      }
    }
  };

  return (
    <section className="bloco" aria-labelledby="titulo-ia">
      <h2 id="titulo-ia" tabIndex={-1}>Ajuda da IA (opcional)</h2>
      {!provedor ? (
        <p>
          Para a IA sugerir serviços e procurar preços, informe sua chave em{' '}
          <a href="#/config">Configurações</a>. O orçamento funciona sem ela.
        </p>
      ) : (
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void enviar();
          }}
          aria-label="Pedir sugestão à IA"
        >
          {!online ? <p className="aviso">Sem internet: a IA precisa de conexão.</p> : null}
          <CampoArea rotulo="Descrição do serviço para a IA" valor={descricao} aoMudar={setDescricao} />
          <CampoEscolha rotulo="Provedor de IA" valor={provedor} aoMudar={(v) => setEscolha(v as Provedor)}>
            {comChave.map((p) => (
              <option key={p} value={p}>{NOME_PROVEDOR[p]}</option>
            ))}
          </CampoEscolha>
          <p className="nota">
            A cidade, a descrição, os itens e as lojas vão para o provedor. Não escreva dados do
            cliente. Cada pedido é cobrado na sua conta.
          </p>
          {ocupado ? (
            <div className="ia-espera">
              <progress aria-label="Consultando a IA" />
              <PensamentoModelo emAndamento etapa={etapa} pensamento={pensamento} />
              <AvisoPesquisa />
              <button
                type="button"
                onClick={() => {
                  pedido.current?.abort();
                  focar('titulo-ia');
                }}
              >
                Cancelar pedido
              </button>
            </div>
          ) : (
            <button type="submit" className="principal" disabled={!online}>
              Pedir sugestão à IA
            </button>
          )}
        </form>
      )}
      <p role="status" className={aviso ? 'aviso' : 'nota'}>{aviso}</p>

      {resposta && mudouRegiao ? (
        <div className="cartao" role="group" aria-label="Sugestão de outra região">
          <p className="alerta">
            Esta sugestão foi pedida para {resposta.cidade} - {resposta.uf} e a região do
            orçamento mudou. Os preços podem não valer, então ela não pode ser aplicada.
          </p>
          <div className="acoes">
            <button
              type="button"
              className="principal"
              disabled={!online || ocupado}
              onClick={() => {
                focar('titulo-ia');
                void enviar();
              }}
            >
              Pedir de novo
            </button>
            <button type="button" onClick={() => fechar('Sugestão descartada.')}>
              Descartar sugestão
            </button>
          </div>
        </div>
      ) : resposta ? (
        <Previa
          o={o}
          sugestao={resposta.sugestao}
          provedor={resposta.provedor}
          pensamento={resposta.pensamento}
          consumo={`${resposta.buscas} buscas, ${numero(resposta.tokensEntrada)} tokens de entrada e ${numero(resposta.tokensSaida)} de saída.`}
          aoAplicar={() => {
            mudar((atual) => aplicarSugestao(atual, resposta.sugestao, resposta.provedor, hojeIso()));
            fechar('Sugestão aplicada.');
          }}
          aoDescartar={() => fechar('Sugestão descartada.')}
        />
      ) : null}
    </section>
  );
}

function Fonte({ preco }: { preco: Preco }) {
  const { origem } = preco;
  if (semFonte(origem)) {
    return <strong className="alerta">Atenção: preço da IA sem fonte verificada</strong>;
  }
  if (origem?.tipo === 'ia' && origem.url) {
    return (
      <a href={origem.url} target="_blank" rel="noopener noreferrer">
        Fonte: {dominio(origem.url)}
      </a>
    );
  }
  return origem?.tipo === 'referencia' ? <span className="nota">Tabela de referência</span> : null;
}

export const avisoDaSugestao = (texto: string): string =>
  texto.startsWith('Itens da resposta da IA ignorados por estarem fora do formato')
    ? 'Deixei de fora o que não consegui conferir.'
    : texto;

function Previa({
  o,
  sugestao,
  provedor,
  pensamento,
  consumo,
  aoAplicar,
  aoDescartar,
}: {
  o: Orcamento;
  sugestao: Sugestao;
  provedor: Provedor;
  pensamento?: string;
  consumo: string;
  aoAplicar: () => void;
  aoDescartar: () => void;
}) {
  // Simula a aplicação e mostra só a diferença.
  const depois = aplicarSugestao(o, sugestao, provedor, hojeIso());
  const { mudancas, mantidos } = compararSugestao(o, depois, sugestao);
  const resultado = calcular(depois);

  return (
    <div className="cartao previa" role="group" aria-label="Prévia da sugestão">
      <h3>Prévia da sugestão</h3>
      {mudancas.length === 0 ? (
        <p>Aplicar não muda nada neste orçamento.</p>
      ) : (
        <>
          <p>
            Se aplicar, o {resultado.total === null ? 'total parcial' : 'total'} passa a{' '}
            <strong>{dinheiro(resultado.parcial)}</strong>.
          </p>
          <ul>
            {mudancas.map((m) => (
              <li key={m.chave}>
                {m.texto}. {m.preco ? <Fonte preco={m.preco} /> : null}
              </li>
            ))}
          </ul>
        </>
      )}
      {mantidos.length > 0 ? (
        <p className="nota">Mantido o que você já tinha informado: {mantidos.join(', ')}.</p>
      ) : null}
      {sugestao.avisos.length > 0 ? (
        <ul className="aviso">
          {sugestao.avisos.map((a, i) => (
            <li key={i}>{avisoDaSugestao(a)}</li>
          ))}
        </ul>
      ) : null}
      <p className="nota">{consumo}</p>
      {pensamento ? <PensamentoModelo pensamento={pensamento} /> : null}
      <div className="acoes">
        <button type="button" className="principal" onClick={aoAplicar} disabled={mudancas.length === 0}>
          Aplicar sugestão
        </button>
        <button type="button" onClick={aoDescartar}>Descartar sugestão</button>
      </div>
    </div>
  );
}
