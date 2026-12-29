// Localização por GPS, CEP ou cidade, usada na obra e no local de saída.
import { useLayoutEffect, useRef, useState } from 'react';
import type { InputEvent, SubmitEvent } from 'react';
import {
  ErroRede,
  UFS,
  posicaoGps,
  regiaoPorCep,
  regiaoPorCidade,
  regiaoPorCoordenadas,
} from '../regiao';
import type { Regiao } from '../tipos';
import { CampoEscolha, CampoTexto } from './campos';
import { desmarcarFalta, irAoQueFalta, levarAoCampo, mensagemDeErro, useOnline } from './comum';
import { Rolinho } from './icones';
import { EsqueletoLinha } from './Skeleton';

/** 'cep' pode ter caído no centro da cidade: quem diz é `regiao.centroDaCidade`. */
export type OrigemDaPosicao = 'gps' | 'cep' | 'cidade';

export function Localizar({
  atual,
  semPosicao,
  aoEscolher,
}: {
  atual: Regiao | null;
  semPosicao: string; // aviso quando o local fica sem posição no mapa
  aoEscolher: (regiao: Regiao, origem: OrigemDaPosicao) => void;
}) {
  const online = useOnline();
  const [cep, setCep] = useState('');
  const [cidade, setCidade] = useState(atual?.cidade ?? '');
  const [uf, setUf] = useState(atual?.uf ?? '');
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState('');
  const pedido = useRef<AbortController | null>(null);

  // Enquanto o GPS procura, o orçamento ou a pergunta podem mudar.
  const escolher = useRef(aoEscolher);
  useLayoutEffect(() => {
    escolher.current = aoEscolher;
  }, [aoEscolher]);
  useLayoutEffect(() => () => pedido.current?.abort(), []);

  const usar = (regiao: Regiao, origem: OrigemDaPosicao) => {
    escolher.current(regiao, origem);
    setCidade(regiao.cidade);
    setUf(regiao.uf);
    setAviso(regiao.coords ? '' : semPosicao);
  };

  const buscar = async (
    origem: OrigemDaPosicao,
    tarefa: (sinal: AbortSignal) => Promise<Regiao>,
  ) => {
    pedido.current?.abort();
    const controle = new AbortController();
    pedido.current = controle;
    setBuscando(true);
    setAviso('');
    try {
      const regiao = await tarefa(controle.signal);
      if (!controle.signal.aborted && pedido.current === controle) usar(regiao, origem);
    } catch (erro) {
      if (!controle.signal.aborted) setAviso(mensagemDeErro(erro, 'Não foi possível localizar.'));
    } finally {
      if (pedido.current === controle) setBuscando(false);
    }
  };

  const porGps = () =>
    buscar('gps', async (sinal) => {
      const coords = await posicaoGps();
      return regiaoPorCoordenadas(coords, sinal);
    });

  /** Faltando algo no formulário, diz o que é e leva até lá. */
  const incompleto = (formulario: HTMLElement): boolean => {
    const falta = irAoQueFalta(formulario);
    if (falta) setAviso(falta);
    return falta !== '';
  };

  const corrigindo = (e: InputEvent<HTMLFormElement>) => {
    desmarcarFalta(e.currentTarget);
    setAviso('');
  };

  const porCep = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (incompleto(e.currentTarget)) return;
    if (cep.replace(/\D/g, '').length !== 8) {
      setAviso('O CEP tem 8 números. Confira o que foi digitado.');
      const campo = e.currentTarget.querySelector('input');
      if (campo) levarAoCampo(campo);
      return;
    }
    void buscar('cep', (sinal) => regiaoPorCep(cep, sinal));
  };

  // Sem rede ou sem resultado, a cidade e a UF digitadas bastam para os preços.
  const porCidade = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (incompleto(e.currentTarget)) return;
    const digitada: Regiao = { cidade: cidade.trim(), uf, coords: null };
    if (!online) {
      usar(digitada, 'cidade');
      return;
    }
    void buscar('cidade', async (sinal) => {
      try {
        return await regiaoPorCidade(digitada.cidade, digitada.uf, sinal);
      } catch (erro) {
        if (!(erro instanceof ErroRede)) throw erro;
        return digitada;
      }
    });
  };

  return (
    <>
      {!online ? (
        <p className="aviso">
          Sem internet: GPS e CEP não funcionam agora. Informe a cidade e o estado; o resto
          funciona normalmente.
        </p>
      ) : null}

      <p className="nota">
        O CEP vai para a BrasilAPI. A localização, o CEP, a rua do CEP e a cidade vão para o
        Nominatim, serviço de busca do OpenStreetMap.
      </p>

      <button type="button" className="largo" onClick={() => void porGps()} disabled={!online || buscando}>
        Usar minha localização
      </button>

      <form className="linha" onSubmit={porCep} onInput={corrigindo}>
        <CampoTexto rotulo="CEP" valor={cep} aoMudar={setCep} inputMode="numeric" autoComplete="postal-code" />
        <button type="submit" disabled={!online || buscando}>Buscar CEP</button>
      </form>

      <form className="linha" onSubmit={porCidade} onInput={corrigindo}>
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
        {buscando ? (
          <span className="carregando-inline">
            <Rolinho />
            <span>Localizando…</span>
          </span>
        ) : (
          aviso
        )}
      </p>
      {buscando ? (
        <div className="esqueleto-pilha" aria-hidden="true">
          <EsqueletoLinha largura="65%" altura="0.8125rem" />
        </div>
      ) : null}
    </>
  );
}
