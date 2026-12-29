// Indicadores de carregamento e resumos enviados pelo provedor.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
const MarkdownResumo = lazy(() => import('./MarkdownResumo'));

const TEMPO_MINIMO_DE_ETAPA = 1200;

const MENSAGENS_DE_ESPERA = [
  'Aguardando a resposta…',
  'O pedido continua em andamento.',
  'Os resultados aparecem aqui assim que chegarem.',
];

function Resumo({ texto }: { texto: string }) {
  return (
    <Suspense fallback={<p className="resumo-em-texto">{texto}</p>}>
      <MarkdownResumo texto={texto} />
    </Suspense>
  );
}

export function EsqueletoLinha({
  largura = '100%',
  altura = '0.875rem',
}: {
  largura?: string;
  altura?: string;
}) {
  return (
    <span
      className="esqueleto-linha"
      aria-hidden="true"
      style={{ '--largura': largura, '--altura': altura } as CSSProperties}
    />
  );
}

function TextoEmTransicao({ texto }: { texto: string }) {
  const [troca, setTroca] = useState({ atual: texto, anterior: '' });
  if (troca.atual !== texto) {
    setTroca({ atual: texto, anterior: troca.atual });
  }

  return (
    <span className="texto-de-progresso" data-troca={troca.anterior ? '' : undefined}>
      {troca.anterior ? (
        <span key={troca.anterior} className="texto-anterior" aria-hidden="true">
          {troca.anterior}
        </span>
      ) : null}
      <span key={troca.atual} className="texto-atual">{troca.atual}</span>
    </span>
  );
}

/** A etapa vem do pedido. O texto de espera é gerado no navegador. */
export function PensamentoModelo({
  titulo = 'Progresso da IA',
  inicio,
  mapa = false,
  etapa,
  pensamento,
  emAndamento = false,
}: {
  titulo?: string;
  inicio?: number;
  mapa?: boolean;
  etapa?: string;
  pensamento?: string;
  emAndamento?: boolean;
}) {
  const [partida] = useState(() => Date.now());
  const [segundos, contar] = useState(0);
  const [aberto, setAberto] = useState(false);
  const textoDaEtapa = etapa || titulo;
  const [etapaVisivel, setEtapaVisivel] = useState(() => ({
    texto: textoDaEtapa, desde: Date.now(),
  }));
  const textoRef = useRef<HTMLDivElement>(null);
  const resumo = pensamento?.trim();

  useEffect(() => {
    if (!emAndamento) return;
    const atualizar = () => contar(Math.max(0, Math.floor((Date.now() - (inicio ?? partida)) / 1000)));
    const timer = setInterval(atualizar, 1000);
    return () => clearInterval(timer);
  }, [emAndamento, inicio, partida]);

  // Eventos de busca podem chegar juntos. Mostra só o mais recente quando a etapa atual
  // já teve tempo de ser lida. A conclusão continua aparecendo assim que chega.
  useEffect(() => {
    if (!emAndamento || etapaVisivel.texto === textoDaEtapa) return;
    const espera = Math.max(0, TEMPO_MINIMO_DE_ETAPA - (Date.now() - etapaVisivel.desde));
    const timer = setTimeout(() => {
      setEtapaVisivel({ texto: textoDaEtapa, desde: Date.now() });
    }, espera);
    return () => clearTimeout(timer);
  }, [emAndamento, etapaVisivel, textoDaEtapa]);

  useEffect(() => {
    const texto = textoRef.current;
    if (emAndamento && texto) texto.scrollTop = texto.scrollHeight;
  }, [pensamento, emAndamento]);

  if (!emAndamento) {
    if (!resumo) return null;
    return (
      <details className="pensamento-concluido" onToggle={e => setAberto(e.currentTarget.open)}>
        <summary>Ver resumo do raciocínio</summary>
        {aberto ? <div className="pensamento-texto"><Resumo texto={resumo} /></div> : null}
      </details>
    );
  }

  const espera = mapa && segundos < 5
    ? 'Buscando lojas perto da obra.'
    : MENSAGENS_DE_ESPERA[Math.floor(segundos / 5) % MENSAGENS_DE_ESPERA.length];

  return (
    <div className="pensamento" role="group" aria-label={titulo}>
      <p className="etapa-real" role="status">
        <TextoEmTransicao texto={etapaVisivel.texto} />
      </p>
      <span className="pensamento-etapa" aria-hidden="true">
        {Math.floor(segundos / 60)}:{String(segundos % 60).padStart(2, '0')}
      </span>
      {resumo ? (
        <div className="pensamento-texto pensamento-ao-vivo" ref={textoRef}><Resumo texto={resumo} /></div>
      ) : (
        <p className="pensamento-espera" aria-hidden="true">
          <TextoEmTransicao texto={espera} />
        </p>
      )}
    </div>
  );
}

/** Skeleton da resposta da conversa ou da cotação enquanto a IA processa. */
export function EsqueletoConversa({ tipo }: { tipo: 'conversa' | 'cotacao' }) {
  if (tipo === 'cotacao') {
    return (
      <div className="cartao esqueleto-cartao" aria-hidden="true">
        <div className="esqueleto-cabeca">
          <EsqueletoLinha largura="38%" altura="1.125rem" />
          <EsqueletoLinha largura="68%" altura="0.8125rem" />
        </div>
        <div className="esqueleto-bloco">
          <EsqueletoLinha largura="52%" altura="0.9375rem" />
          <EsqueletoLinha largura="84%" altura="0.8125rem" />
          <EsqueletoLinha largura="64%" altura="0.8125rem" />
        </div>
        <div className="esqueleto-bloco">
          <EsqueletoLinha largura="46%" altura="0.9375rem" />
          <EsqueletoLinha largura="78%" altura="0.8125rem" />
          <EsqueletoLinha largura="58%" altura="0.8125rem" />
        </div>
      </div>
    );
  }

  return (
    <div className="esqueleto-turno" aria-hidden="true">
      <div className="esqueleto-pilha">
        <EsqueletoLinha largura="82%" altura="0.9375rem" />
        <EsqueletoLinha largura="60%" altura="0.9375rem" />
      </div>
      <div className="cartao esqueleto-cartao">
        <EsqueletoLinha largura="28%" altura="0.875rem" />
        <EsqueletoLinha largura="90%" altura="0.8125rem" />
        <EsqueletoLinha largura="74%" altura="0.8125rem" />
      </div>
      <div className="esqueleto-pilulas">
        <EsqueletoLinha largura="5.5rem" altura="2.25rem" />
        <EsqueletoLinha largura="6.5rem" altura="2.25rem" />
        <EsqueletoLinha largura="4.5rem" altura="2.25rem" />
      </div>
    </div>
  );
}

/** Skeleton da prévia de sugestão na edição avançada. */
export function EsqueletoSugestao() {
  return (
    <div className="cartao esqueleto-cartao" aria-hidden="true">
      <EsqueletoLinha largura="44%" altura="1.125rem" />
      <EsqueletoLinha largura="76%" altura="0.9375rem" />
      <div className="esqueleto-pilha">
        <EsqueletoLinha largura="92%" altura="0.8125rem" />
        <EsqueletoLinha largura="84%" altura="0.8125rem" />
        <EsqueletoLinha largura="68%" altura="0.8125rem" />
      </div>
    </div>
  );
}

/** Skeleton da lista de lojas próximas. */
export function EsqueletoLojas() {
  return (
    <ul className="lojas" aria-hidden="true">
      {[0, 1, 2].map((n) => (
        <li key={n} className="cartao esqueleto-cartao">
          <EsqueletoLinha largura="58%" altura="1.125rem" />
          <EsqueletoLinha largura="42%" altura="0.875rem" />
          <EsqueletoLinha largura="78%" altura="0.8125rem" />
          <div className="esqueleto-pilulas">
            <EsqueletoLinha largura="6rem" altura="1rem" />
            <EsqueletoLinha largura="5.5rem" altura="1rem" />
          </div>
        </li>
      ))}
    </ul>
  );
}
