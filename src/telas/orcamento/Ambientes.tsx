import type { Ambiente, Medidas, Orcamento, Vao } from '../../tipos';
import { CampoNumero, CampoTexto } from '../campos';
import { NOME_SUPERFICIE, anunciar, focar } from '../comum';
import { confirmar } from '../Dialogo';
import { animarSaida } from '../movimento';
import {
  nomeNovoAmbiente,
  precosPerdidos,
  removerAmbiente,
  temMedidas,
  trocarMedida,
} from './regras';

type Mudar = (f: (o: Orcamento) => Orcamento) => void;

export function Ambientes({ o, mudar }: { o: Orcamento; mudar: Mudar }) {
  const adicionar = () =>
    mudar((atual) => ({
      ...atual,
      ambientes: [
        ...atual.ambientes,
        {
          id: crypto.randomUUID(),
          nome: nomeNovoAmbiente(atual.ambientes),
          medidas: { tipo: 'comodo', comprimentoM: 0, larguraM: 0, peDireitoM: 0 },
          vaos: [],
        },
      ],
    }));

  return (
    <section id="sec-ambientes" className="bloco" tabIndex={-1} aria-labelledby="titulo-ambientes">
      <h2 id="titulo-ambientes" tabIndex={-1}>Ambientes</h2>
      {o.ambientes.length === 0 ? (
        <p>Adicione cada cômodo, fachada ou peça que vai ser pintada.</p>
      ) : null}
      {o.ambientes.map((ambiente) => (
        <CartaoAmbiente key={ambiente.id} o={o} ambiente={ambiente} mudar={mudar} />
      ))}
      <button type="button" className="largo" onClick={adicionar}>
        Adicionar ambiente
      </button>
    </section>
  );
}

function CartaoAmbiente({
  o,
  ambiente,
  mudar,
}: {
  o: Orcamento;
  ambiente: Ambiente;
  mudar: Mudar;
}) {
  const { id, medidas } = ambiente;

  const alterar = (f: (a: Ambiente) => Ambiente) =>
    mudar((o) => ({ ...o, ambientes: o.ambientes.map((a) => (a.id === id ? f(a) : a)) }));

  const medida = (
    parte: Partial<
      Record<'comprimentoM' | 'larguraM' | 'peDireitoM' | 'areaM2', number> &
        Record<'paredesM2' | 'tetoM2' | 'pisoM2', number | null>
    >,
  ) =>
    alterar((a) => ({ ...a, medidas: { ...a.medidas, ...parte } as Medidas }));

  const vao = (vaoId: string, parte: Partial<Vao>) =>
    alterar((a) => ({
      ...a,
      vaos: a.vaos.map((v) => (v.id === vaoId ? { ...v, ...parte } : v)),
    }));

  const avisoDePerdas = (depois: Orcamento) => {
    const perdas = precosPerdidos(o, depois);
    return perdas.length > 0 ? `\n\nVocê vai perder: ${perdas.join('; ')}.` : '';
  };

  const servicos = o.servicos
    .filter((s) => s.ambienteId === id)
    .map((s) => `${s.nome} (${NOME_SUPERFICIE[s.superficie]})`);

  // Só troca sem perguntar quando não há nada a perder.
  const trocarTipo = async (tipo: Medidas['tipo']) => {
    const perde = [
      servicos.length > 0 ? `Serão removidos os serviços: ${servicos.join('; ')}.` : '',
      temMedidas(ambiente) ? 'As medidas digitadas serão apagadas.' : '',
    ].filter(Boolean);
    if (perde.length > 0) {
      const aviso = avisoDePerdas(trocarMedida(o, id, tipo));
      const aceitou = await confirmar({
        titulo: `Trocar o jeito de medir "${ambiente.nome}"?`,
        texto: `${perde.join(' ')}${aviso}`,
        acao: 'Trocar',
        perigo: true,
      });
      if (!aceitou) return;
    }
    mudar((atual) => trocarMedida(atual, id, tipo));
    if (perde.length > 0) {
      anunciar(`Jeito de medir "${ambiente.nome}" trocado. Informe as medidas.`);
      focar(`item-${id}`);
    }
  };

  const remover = async () => {
    const aviso = avisoDePerdas(removerAmbiente(o, id));
    const aceitou = await confirmar({
      titulo: `Remover "${ambiente.nome}"?`,
      texto: `Os serviços desse ambiente também serão removidos.${aviso}`,
      acao: 'Remover',
      perigo: true,
    });
    if (!aceitou) return;
    const el = document.getElementById(`item-${id}`);
    if (el) await animarSaida(el);
    mudar((atual) => removerAmbiente(atual, id));
    anunciar(`"${ambiente.nome}" removido.`);
    focar('titulo-ambientes');
  };

  return (
    <fieldset className="cartao" id={`item-${id}`} tabIndex={-1}>
      <legend>{ambiente.nome || 'Ambiente sem nome'}</legend>
      <CampoTexto
        rotulo="Nome do ambiente"
        valor={ambiente.nome}
        aoMudar={(nome) => alterar((a) => ({ ...a, nome }))}
      />

      <div className="segmentado" role="radiogroup" aria-label="Como medir">
        <label>
          <input type="radio" name={`tipo-${id}`} checked={medidas.tipo === 'comodo'} onChange={() => void trocarTipo('comodo')} />
          <span>Medidas do cômodo</span>
        </label>
        <label>
          <input type="radio" name={`tipo-${id}`} checked={medidas.tipo === 'area'} onChange={() => void trocarTipo('area')} />
          <span>Área direta</span>
        </label>
        <label>
          <input type="radio" name={`tipo-${id}`} checked={medidas.tipo === 'direto'} onChange={() => void trocarTipo('direto')} />
          <span>m² de parede e teto</span>
        </label>
      </div>

      {medidas.tipo === 'comodo' ? (
        <div className="grade-curta">
          <CampoNumero rotulo="Comprimento (m)" valor={medidas.comprimentoM} zeroVazio aoMudar={(v) => medida({ comprimentoM: v ?? 0 })} />
          <CampoNumero rotulo="Largura (m)" valor={medidas.larguraM} zeroVazio aoMudar={(v) => medida({ larguraM: v ?? 0 })} />
          <CampoNumero rotulo="Pé-direito (m)" valor={medidas.peDireitoM} zeroVazio aoMudar={(v) => medida({ peDireitoM: v ?? 0 })} />
        </div>
      ) : medidas.tipo === 'area' ? (
        <CampoNumero rotulo="Área (m²)" valor={medidas.areaM2} zeroVazio aoMudar={(v) => medida({ areaM2: v ?? 0 })} />
      ) : (
        <>
          <div className="grade-curta">
            <CampoNumero rotulo="Paredes (m²)" valor={medidas.paredesM2} zeroVazio aoMudar={(v) => medida({ paredesM2: v })} />
            <CampoNumero rotulo="Teto (m²)" valor={medidas.tetoM2} zeroVazio aoMudar={(v) => medida({ tetoM2: v })} />
            {medidas.tetoM2 === null ? (
              <CampoNumero rotulo="Piso (m²)" valor={medidas.pisoM2 ?? null} zeroVazio aoMudar={(v) => medida({ pisoM2: v })} />
            ) : null}
          </div>
          <p className="nota">Informe a área já sem portas e janelas.</p>
        </>
      )}

      {ambiente.vaos.map((v, i) => (
        <fieldset key={v.id} className="vao" id={`item-${v.id}`}>
          <legend>Vão {i + 1}</legend>
          <div className="grade-curta">
            <CampoNumero rotulo="Largura do vão (m)" valor={v.larguraM} zeroVazio aoMudar={(n) => vao(v.id, { larguraM: n ?? 0 })} />
            <CampoNumero rotulo="Altura do vão (m)" valor={v.alturaM} zeroVazio aoMudar={(n) => vao(v.id, { alturaM: n ?? 0 })} />
            <CampoNumero rotulo="Quantidade de vãos" valor={v.quantidade} casas={0} zeroVazio aoMudar={(n) => vao(v.id, { quantidade: Math.round(n ?? 0) })} />
          </div>
          <button
            type="button"
            className="discreto"
            onClick={() => {
              alterar((a) => ({ ...a, vaos: a.vaos.filter((x) => x.id !== v.id) }));
              anunciar(`Vão ${i + 1} removido.`);
              focar(`item-${id}`);
            }}
          >
            Remover vão {i + 1}
          </button>
        </fieldset>
      ))}

      <div className="acoes">
        {medidas.tipo === 'direto' ? null : (
          <button
            type="button"
            onClick={() =>
              alterar((a) => ({
                ...a,
                vaos: [...a.vaos, { id: crypto.randomUUID(), larguraM: 0, alturaM: 0, quantidade: 1 }],
              }))
            }
          >
            Descontar porta ou janela
          </button>
        )}
        <button type="button" className="discreto" onClick={() => void remover()}>
          Remover ambiente
        </button>
      </div>
    </fieldset>
  );
}
