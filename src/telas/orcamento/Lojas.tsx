import { useEffect, useRef, useState } from 'react';
import { buscarLojas, linkBuscaPreco } from '../../lojas';
import type { Coordenadas, Loja, Orcamento } from '../../tipos';
import { CampoEscolha } from '../campos';
import { ContatoLoja } from '../ContatoLoja';
import { focar, mensagemDeErro, numero, useOnline } from '../comum';
import type { OrigemDaPosicao } from '../Localizar';
import { CreditoMapa } from '../Privacidade';
import { EsqueletoLojas } from '../Skeleton';

const RAIOS_KM = [5, 10, 20];

const DE_ONDE = {
  gps: 'a partir da sua localização',
  cidade: 'a partir do centro da cidade',
  cep: 'a partir do CEP',
  desconhecida: 'a partir do GPS ou do CEP; sem eles, do centro da cidade',
};

export function Lojas({
  o,
  lojas,
  origem,
  aoAchar,
}: {
  o: Orcamento;
  lojas: Loja[] | null;
  origem: OrigemDaPosicao | null;
  aoAchar: (lojas: Loja[]) => void;
}) {
  const online = useOnline();
  const [raio, setRaio] = useState('5');
  const [termo, setTermo] = useState('');
  const [limite, setLimite] = useState(10);
  // A busca vale para a posição em que foi pedida: mudou a posição, ela some da tela.
  const [busca, setBusca] = useState<{ de: Coordenadas; andamento: boolean; aviso: string } | null>(null);
  const pedido = useRef<AbortController | null>(null);
  const coords = o.regiao?.coords ?? null;
  const peloCentro = coords !== null && o.regiao?.centroDaCidade === true;

  const { andamento: buscando, aviso } =
    busca && busca.de === coords ? busca : { andamento: false, aviso: '' };

  useEffect(
    () => () => {
      pedido.current?.abort();
      pedido.current = null;
    },
    [coords],
  );

  const buscar = async () => {
    if (!coords || pedido.current) return;
    const controle = new AbortController();
    pedido.current = controle;
    setBusca({ de: coords, andamento: true, aviso: '' });
    const terminar = (texto: string) => {
      if (pedido.current !== controle) return;
      pedido.current = null;
      setBusca({ de: coords, andamento: false, aviso: texto });
    };
    try {
      const achadas = await buscarLojas(coords, Number(raio) * 1000, controle.signal);
      if (pedido.current !== controle) return;
      aoAchar(achadas);
      setLimite(10);
      terminar(
        achadas.length === 0
          ? 'Nenhuma loja no mapa dentro desse raio. Tente um raio maior.'
          : `Lojas encontradas: ${achadas.length}.`,
      );
    } catch (erro) {
      terminar(
        controle.signal.aborted
          ? 'Busca cancelada.'
          : mensagemDeErro(erro, 'Não foi possível buscar as lojas.'),
      );
    }
  };

  const termoAtual = termo || o.insumos[0]?.nome || 'tinta';

  return (
    <section className="bloco" aria-labelledby="titulo-lojas">
      <h2 id="titulo-lojas" tabIndex={-1}>Lojas próximas</h2>
      {!online ? (
        <p className="aviso">Sem internet: a busca de lojas precisa de conexão.</p>
      ) : !coords ? (
        <p>Informe o CEP, a cidade ou use a localização para buscar lojas.</p>
      ) : null}
      {peloCentro ? (
        <p className="nota">Posição pelo centro da cidade: as distâncias são aproximadas.</p>
      ) : null}

      <div className="linha">
        <CampoEscolha rotulo="Raio da busca" valor={raio} aoMudar={setRaio}>
          {RAIOS_KM.map((km) => (
            <option key={km} value={km}>{km} km</option>
          ))}
        </CampoEscolha>
        {buscando ? (
          <button
            type="button"
            onClick={() => {
              pedido.current?.abort();
              focar('titulo-lojas');
            }}
          >
            Cancelar busca
          </button>
        ) : (
          <button type="button" onClick={() => void buscar()} disabled={!online || !coords}>
            Buscar lojas
          </button>
        )}
      </div>
      <p className="nota">A busca de lojas envia a localização ao Overpass, serviço de mapas.</p>
      <p role="status" className="nota">{buscando ? 'Buscando lojas…' : aviso}</p>
      {buscando ? <EsqueletoLojas /> : null}

      {lojas && lojas.length > 0 ? (
        <>
          {o.insumos.length > 0 ? (
            <CampoEscolha rotulo="Buscar preço de" valor={termoAtual} aoMudar={setTermo}>
              {o.insumos.map((i) => (
                <option key={i.id} value={i.nome}>{i.nome}</option>
              ))}
            </CampoEscolha>
          ) : null}
          {o.insumos.length > 0 ? (
            <p className="nota">Buscar preço abre o DuckDuckGo e pode enviar a cidade.</p>
          ) : null}
          <p className="nota">
            Distâncias em linha reta, {DE_ONDE[peloCentro ? 'cidade' : (origem ?? 'desconhecida')]}.
          </p>
          <ul className="lojas">
            {lojas.slice(0, limite).map((loja) => {
              const nome = loja.nome ?? 'Loja sem nome no mapa';
              return (
                <li key={loja.id} className="cartao">
                  <h3>{nome}</h3>
                  <p>
                    {loja.categoria === 'tinta' ? 'Loja de tintas' : 'Material de construção'},{' '}
                    {numero(loja.distanciaM / 1000, 1)} km
                  </p>
                  {loja.endereco ? <p className="nota">{loja.endereco}</p> : null}
                  <ContatoLoja {...loja} />
                  <p className="links">
                    <a href={linkBuscaPreco(loja, termoAtual, o.regiao?.cidade ?? '')} target="_blank" rel="noopener noreferrer" aria-label={`Buscar preço em ${nome}`}>
                      Buscar preço
                    </a>
                    <a href={loja.osmUrl} target="_blank" rel="noopener noreferrer" aria-label={`Ver ${nome} no mapa`}>
                      Ver no mapa
                    </a>
                  </p>
                </li>
              );
            })}
          </ul>
          {lojas.length > limite ? (
            <button type="button" className="largo" onClick={() => setLimite(limite + 10)}>
              Mostrar mais lojas
            </button>
          ) : null}
        </>
      ) : null}

      <p className="nota">
        Dados das lojas: <CreditoMapa />
      </p>
    </section>
  );
}
