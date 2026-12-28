// Custo de deslocamento diário até a obra (R13, decisão 18).
import { lerConfig } from '../../armazenamento';
import type { Orcamento, Resultado } from '../../tipos';
import { sugerirDias } from '../../deslocamento';
import { CampoNumero } from '../campos';
import { anunciar, dinheiro, focar, hojeIso, navegar, numero } from '../comum';
import {
  acharDeslocamento,
  calcularViagem,
  custoDigitado,
  dadosDaViagem,
  editarDeslocamento,
  kmEstimadoPara,
  mudancasDaViagem,
} from './regras';

export function Deslocamento({
  o,
  r,
  mudar,
  semRascunho,
}: {
  o: Orcamento;
  r: Resultado;
  mudar: (f: (o: Orcamento) => Orcamento) => void;
  semRascunho: boolean;
}) {
  const config = lerConfig();
  const hoje = hojeIso();
  const x = acharDeslocamento(o);
  const dados = dadosDaViagem(x);
  const calculado = calcularViagem(o, r, config, hoje);
  const mudancas = calculado ? mudancasDaViagem(x, calculado.extra) : [];
  const jaCalculado = dados.precoLitro > 0;
  const oferecer = calculado !== null && (!jaCalculado || mudancas.length > 0);
  const estimado = kmEstimadoPara(o, config.base);
  const sugerido = sugerirDias(r);
  const subtotal = r.extras.find((l) => l.id === x?.id)?.subtotal ?? null;
  const porDia = x?.preco.centavos ?? null;

  const base = config.base?.coords;
  const obra = o.regiao?.coords;
  const rota =
    base && obra
      ? `https://www.openstreetmap.org/directions?${new URLSearchParams({
          engine: 'fossgis_osrm_car',
          route: `${base.lat},${base.lon};${obra.lat},${obra.lon}`,
        }).toString()}`
      : null;

  const faltaNoEstimar = !config.base
    ? 'Para estimar os km, informe de onde você sai em Configurações.'
    : !o.regiao
      ? 'Escolha a região da obra para estimar os km.'
      : !base || !obra
        ? 'Sem a posição dos dois lugares no mapa, digite os km.'
        : estimado === null
          ? 'Os dois pontos estão perto demais para estimar: digite os km.'
          : null;

  const editar = (parte: Parameters<typeof editarDeslocamento>[1]) =>
    mudar((a) => editarDeslocamento(a, parte, hoje));

  const usarConfiguracoes = () => {
    if (!calculado) return;
    const preenchido = x && (x.preco.centavos !== null || dados.kmIdaVolta > 0 || x.quantidade > 0);
    if (preenchido && mudancas.length > 0) {
      const pergunta = `Atualizar o deslocamento?\n\n- ${mudancas.join('\n- ')}`;
      if (!window.confirm(pergunta)) return;
    }
    mudar((a) => calcularViagem(a, r, config, hoje)?.orcamento ?? a);
    anunciar('Deslocamento calculado. É uma estimativa: confira os valores.');
    focar('km-deslocamento');
  };

  const configurar = () => {
    const pergunta =
      'O rascunho não está sendo guardado neste aparelho: ao sair desta tela, as alterações se perdem. Sair mesmo assim?';
    if (semRascunho && !window.confirm(pergunta)) return;
    navegar(`/config/${o.id}`);
  };

  const remover = () => {
    const digitou = custoDigitado(x) || (!dados.kmEstimado && dados.kmIdaVolta > 0);
    if (digitou && !window.confirm('Remover o deslocamento? Os valores que você digitou serão perdidos.')) return;
    mudar((a) => ({ ...a, extras: a.extras.filter((e) => e.id !== x?.id) }));
    anunciar('Deslocamento removido.');
    focar('titulo-deslocamento');
  };

  return (
    <>
      <h3 id="titulo-deslocamento" tabIndex={-1}>Deslocamento</h3>
      <fieldset className="cartao" id={x ? `item-${x.id}` : undefined}>
        <legend>Ida e volta até a obra</legend>
        <p className="aviso">
          Estimativa: confira a rota e os valores. A hora da tabela SINAPI já inclui um valor
          básico de transporte do trabalhador; não cobre duas vezes.
        </p>

        {!calculado ? (
          <p>Para calcular sozinho, informe o consumo e o preço do combustível em Configurações.</p>
        ) : null}
        {faltaNoEstimar ? <p className="nota">{faltaNoEstimar}</p> : null}
        <div className="acoes">
          {oferecer ? (
            <button type="button" className="principal" onClick={usarConfiguracoes}>
              {jaCalculado ? 'Recalcular' : 'Usar minhas configurações'}
            </button>
          ) : null}
          <button type="button" onClick={configurar}>Configurar deslocamento</button>
        </div>

        <div className="grade-curta">
          <div id="km-deslocamento">
            <CampoNumero
              rotulo="Km de ida e volta"
              valor={dados.kmIdaVolta}
              casas={1}
              aoMudar={(v) => editar({ km: v ?? Number.NaN })}
              descricao={
                dados.kmEstimado
                  ? 'Estimativa: linha reta × 1,3, ida e volta.'
                  : estimado !== null && dados.kmIdaVolta > 0 && dados.kmIdaVolta !== estimado
                    ? `Digitado. A estimativa pela posição atual é ${numero(estimado)} km; para usá-la, apague e recalcule.`
                    : undefined
              }
            />
          </div>
          <CampoNumero
            rotulo="Dias de deslocamento"
            valor={x?.quantidade ?? null}
            zeroVazio
            aoMudar={(v) => editar({ dias: v ?? 0 })}
            descricao={
              sugerido === null
                ? 'Sem horas nos serviços: informe os dias.'
                : `Sugestão: ${numero(sugerido)} (função com mais horas, em dias de 8 horas).`
            }
          />
          <CampoNumero
            rotulo="Custo por dia (R$)"
            valor={porDia === null ? null : porDia / 100}
            casas={2}
            reais
            aoMudar={(v) => editar({ centavos: v === null ? null : Math.round(v * 100) })}
            descricao={
              custoDigitado(x)
                ? 'Valor digitado por você.'
                : porDia !== null
                  ? 'Estimativa: km ÷ consumo × preço do litro + outros gastos.'
                  : undefined
            }
          />
        </div>

        {x ? (
          <p>
            Total do deslocamento (estimativa):{' '}
            <strong>{subtotal === null ? 'Pendente' : dinheiro(subtotal)}</strong>
          </p>
        ) : null}
        {rota ? (
          <>
            <p>
              <a href={rota} target="_blank" rel="noopener noreferrer">Abrir a rota no mapa</a>
            </p>
            <p className="nota">O link envia os dois pontos ao OpenStreetMap.</p>
          </>
        ) : null}
        {x ? (
          <button type="button" className="discreto" onClick={remover}>Remover deslocamento</button>
        ) : null}
      </fieldset>
    </>
  );
}
