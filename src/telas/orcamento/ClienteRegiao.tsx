import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { REFERENCIA, aplicarRegiao } from '../../padroes';
import {
  ErroRede,
  UFS,
  posicaoGps,
  regiaoPorCep,
  regiaoPorCidade,
  regiaoPorCoordenadas,
} from '../../regiao';
import type { Coordenadas, Orcamento, Regiao } from '../../tipos';
import { CampoEscolha, CampoTexto } from '../campos';
import { mensagemDeErro, useOnline } from '../comum';

/** 'cep' pode ser o ponto do CEP ou, sem ele, o centro da cidade. */
export type OrigemDaPosicao = 'gps' | 'cep' | 'cidade';

export function ClienteRegiao({
  o,
  mudar,
  aoLocalizar,
}: {
  o: Orcamento;
  mudar: (f: (o: Orcamento) => Orcamento) => void;
  aoLocalizar: (coords: Coordenadas | null, origem: OrigemDaPosicao) => void;
}) {
  const online = useOnline();
  const [cep, setCep] = useState('');
  const [cidade, setCidade] = useState(o.regiao?.cidade ?? '');
  const [uf, setUf] = useState(o.regiao?.uf ?? '');
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState('');
  const pedido = useRef<AbortController | null>(null);

  useEffect(() => () => pedido.current?.abort(), []);

  const usar = (regiao: Regiao, origem: OrigemDaPosicao, nota = '') => {
    mudar((atual) => aplicarRegiao(atual, regiao));
    aoLocalizar(regiao.coords, origem);
    setCidade(regiao.cidade);
    setUf(regiao.uf);
    setAviso(nota);
  };

  const buscar = async (tarefa: (sinal: AbortSignal) => Promise<void>) => {
    pedido.current?.abort();
    const controle = new AbortController();
    pedido.current = controle;
    setBuscando(true);
    setAviso('');
    try {
      await tarefa(controle.signal);
    } catch (erro) {
      if (!controle.signal.aborted) setAviso(mensagemDeErro(erro, 'Não foi possível localizar.'));
    } finally {
      if (pedido.current === controle) setBuscando(false);
    }
  };

  const porGps = () =>
    buscar(async (sinal) => {
      const coords = await posicaoGps();
      usar(await regiaoPorCoordenadas(coords, sinal), 'gps');
    });

  const porCep = (e: FormEvent) => {
    e.preventDefault();
    void buscar(async (sinal) => usar(await regiaoPorCep(cep, sinal), 'cep'));
  };

  // Sem rede ou sem resultado, a cidade e a UF digitadas bastam para os preços.
  const porCidade = (e: FormEvent) => {
    e.preventDefault();
    const digitada: Regiao = { cidade: cidade.trim(), uf, coords: null };
    if (!digitada.cidade || !digitada.uf) {
      setAviso('Informe a cidade e o estado.');
      return;
    }
    const semLojas = 'Região definida. Não localizamos a cidade no mapa, então a busca de lojas fica indisponível.';
    if (!online) {
      usar(digitada, 'cidade', semLojas);
      return;
    }
    void buscar(async (sinal) => {
      try {
        usar(await regiaoPorCidade(digitada.cidade, digitada.uf, sinal), 'cidade');
      } catch (erro) {
        if (!(erro instanceof ErroRede)) throw erro;
        usar(digitada, 'cidade', semLojas);
      }
    });
  };

  const cliente = (campo: keyof Orcamento['cliente']) => (valor: string) =>
    mudar((atual) => ({ ...atual, cliente: { ...atual.cliente, [campo]: valor } }));

  return (
    <section id="sec-regiao" className="bloco" tabIndex={-1} aria-labelledby="titulo-regiao">
      <h2 id="titulo-regiao">Cliente e região</h2>

      <div className="grade">
        <CampoTexto rotulo="Nome do cliente" valor={o.cliente.nome} aoMudar={cliente('nome')} autoComplete="off" />
        <CampoTexto rotulo="Contato do cliente" valor={o.cliente.contato} aoMudar={cliente('contato')} autoComplete="off" />
        <CampoTexto rotulo="Endereço da obra" valor={o.cliente.enderecoObra} aoMudar={cliente('enderecoObra')} autoComplete="off" />
      </div>

      {o.regiao ? (
        <p className="destaque">
          Região: <strong>{o.regiao.cidade} - {o.regiao.uf}</strong>. Preços de referência:{' '}
          {REFERENCIA.fonte}, {REFERENCIA.mes}.
        </p>
      ) : (
        <p>Escolha a região para preencher os preços de referência.</p>
      )}

      {!online ? (
        <p className="aviso">
          Sem internet: GPS e CEP não funcionam agora. Informe a cidade e o estado; o resto
          funciona normalmente.
        </p>
      ) : null}

      <button type="button" className="largo" onClick={() => void porGps()} disabled={!online || buscando}>
        Usar minha localização
      </button>

      <form className="linha" onSubmit={porCep}>
        <CampoTexto rotulo="CEP" valor={cep} aoMudar={setCep} inputMode="numeric" autoComplete="postal-code" />
        <button type="submit" disabled={!online || buscando}>Buscar CEP</button>
      </form>

      <form className="linha" onSubmit={porCidade}>
        <CampoTexto rotulo="Cidade" valor={cidade} aoMudar={setCidade} autoComplete="address-level2" />
        <CampoEscolha rotulo="Estado (UF)" valor={uf} aoMudar={setUf}>
          <option value="">Escolha</option>
          {UFS.map((sigla) => (
            <option key={sigla} value={sigla}>{sigla}</option>
          ))}
        </CampoEscolha>
        <button type="submit" disabled={buscando}>Usar cidade</button>
      </form>

      <p role="status" className={aviso ? 'aviso' : 'nota'}>
        {buscando ? 'Localizando…' : aviso}
      </p>
    </section>
  );
}
