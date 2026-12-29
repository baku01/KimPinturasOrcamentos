// Custo de deslocamento diário até a obra (R13, decisão 18).
import { useState } from 'react';
import { lerConfig } from '../../armazenamento';
import type { Extra, Orcamento, Resultado } from '../../tipos';
import { sugerirDias } from '../../deslocamento';
import { CampoNumero } from '../campos';
import { anunciar, dinheiro, focar, hojeIso, navegar, numero } from '../comum';
import { confirmar } from '../Dialogo';
import {
  acharDeslocamento,
  alertaDeKm,
  calcularViagem,
  custoDigitado,
  dadosDaViagem,
  editarDeslocamento,
  kmDesatualizado,
  kmEstimadoPara,
  mudancasDaViagem,
  perguntaDeRecalculo,
  restaurarDeslocamento,
} from './regras';

export function Deslocamento({
  o,
  r,
  mudar,
}: {
  o: Orcamento;
  r: Resultado;
  mudar: (f: (o: Orcamento) => Orcamento) => void;
}) {
  const config = lerConfig();
  const hoje = hojeIso();
  const x = acharDeslocamento(o);
  const dados = dadosDaViagem(x);
  const calculado = calcularViagem(o, r, config, hoje);
  // Acompanhando o prazo, valem as visitas da conta, e não o número guardado.
  const linha = r.extras.find((l) => l.id === x?.id);
  const dias = (x?.porVisita ? linha?.quantidade : x?.quantidade) ?? null;
  const atual = x && dias !== null ? { ...x, quantidade: dias } : x;
  const mudancas = calculado ? mudancasDaViagem(atual, calculado.extra) : [];
  const jaCalculado = dados.precoLitro > 0;
  const oferecer = calculado !== null && (!jaCalculado || mudancas.length > 0);
  const estimado = kmEstimadoPara(o, config.base);
  const sugerido = sugerirDias(r);
  const subtotal = linha?.subtotal ?? null;
  const porDia = x?.preco.centavos ?? null;
  const kmVelho = kmDesatualizado(x, estimado);
  // Como estava o bloco quando o campo recebeu o foco, para desfazer um número não entendido.
  const [antes, setAntes] = useState<Extra | undefined>(undefined);
  const guardar = () => setAntes(x);
  const restaurar = () => mudar((a) => restaurarDeslocamento(a, antes));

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
        : estimado !== null
          ? null
          : config.base.centroDaCidade || o.regiao.centroDaCidade
            ? 'Posição pelo centro da cidade: digite os km.'
            : 'Os dois pontos estão perto demais para estimar: digite os km.';

  const editar = (parte: Parameters<typeof editarDeslocamento>[1]) =>
    mudar((a) => editarDeslocamento(a, parte, hoje));

  const usarConfiguracoes = async () => {
    if (!calculado) return;
    const preenchido = x && (x.preco.centavos !== null || dados.kmIdaVolta > 0 || x.quantidade > 0);
    const pergunta = perguntaDeRecalculo(atual, calculado.extra);
    if (
      preenchido &&
      mudancas.length > 0 &&
      !(await confirmar({
        titulo: 'Recalcular o deslocamento?',
        texto: pergunta,
        acao: 'Recalcular',
      }))
    ) {
      return;
    }
    mudar((a) => calcularViagem(a, r, lerConfig(), hoje)?.orcamento ?? a);
    anunciar('Deslocamento calculado. É uma estimativa: confira os valores.');
    focar('km-deslocamento');
  };

  const remover = async () => {
    const digitou = custoDigitado(x) || (!dados.kmEstimado && dados.kmIdaVolta > 0);
    if (
      digitou &&
      !(await confirmar({
        titulo: 'Remover o deslocamento?',
        texto: 'Os valores que você digitou serão perdidos.',
        acao: 'Remover',
        perigo: true,
      }))
    ) {
      return;
    }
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
            <button type="button" className="principal" onClick={() => void usarConfiguracoes()}>
              {jaCalculado ? 'Recalcular' : 'Usar minhas configurações'}
            </button>
          ) : null}
          <button type="button" onClick={() => navegar(`/config/${o.id}`)}>Configurar deslocamento</button>
        </div>

        <div className="grade-curta">
          <div id="km-deslocamento">
            <CampoNumero
              rotulo="Km de ida e volta"
              valor={dados.kmIdaVolta}
              casas={1}
              aoMudar={(v) => editar({ km: v ?? Number.NaN })}
              aoFocar={guardar}
              aoRestaurar={restaurar}
              descricao={
                kmVelho ? (
                  <span className="alerta" role="alert">
                    {alertaDeKm(estimado, calculado !== null)}
                  </span>
                ) : dados.kmEstimado ? (
                  'Estimativa: linha reta × 1,3, ida e volta.'
                ) : estimado !== null && dados.kmIdaVolta > 0 && dados.kmIdaVolta !== estimado ? (
                  `Digitado. A estimativa pela posição atual é ${numero(estimado)} km; para usá-la, apague e recalcule.`
                ) : undefined
              }
            />
          </div>
          <CampoNumero
            rotulo="Dias de deslocamento"
            valor={dias}
            zeroVazio
            aoMudar={(v) => editar({ dias: v ?? 0 })}
            aoFocar={guardar}
            aoRestaurar={restaurar}
            descricao={
              x?.porVisita && r.prazo
                ? 'Acompanha o prazo da equipe. Se você digitar, vale o seu número.'
                : sugerido !== null
                ? `Sugestão: ${numero(sugerido)} (${r.prazo ? 'dias de obra pelo prazo da equipe' : 'função com mais horas, em dias de 8 horas'}).`
                : r.maoDeObra.some((l) => l.unidade === 'm²')
                  ? 'Sem sugestão: há mão de obra por m², de prazo desconhecido. Informe os dias.'
                  : 'Sem horas nos serviços: informe os dias.'
            }
          />
          <CampoNumero
            rotulo="Custo por dia (R$)"
            valor={porDia === null ? null : porDia / 100}
            casas={2}
            reais
            aoMudar={(v) => editar({ centavos: v === null ? null : Math.round(v * 100) })}
            aoFocar={guardar}
            aoRestaurar={restaurar}
            descricao={
              custoDigitado(x)
                ? calculado
                  ? 'Valor digitado por você. Para voltar ao calculado, apague e toque em Recalcular.'
                  : 'Valor digitado por você.'
                : porDia === null
                  ? undefined
                  : kmVelho
                    ? 'Calculado com os km anteriores.'
                    : 'Estimativa: km ÷ consumo × preço do litro + pedágio e estacionamento.'
            }
          />
        </div>

        {x ? (
          <p>
            Total do deslocamento ({kmVelho ? 'com os km anteriores' : 'estimativa'}):{' '}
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
          <button type="button" className="discreto" onClick={() => void remover()}>Remover deslocamento</button>
        ) : null}
      </fieldset>
    </>
  );
}
