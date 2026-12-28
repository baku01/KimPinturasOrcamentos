import { removerServico } from '../../padroes';
import type { Ambiente, Medidas, Orcamento, Servico, Vao } from '../../tipos';
import { CampoNumero, CampoTexto } from '../campos';

type Mudar = (f: (o: Orcamento) => Orcamento) => void;

export function Ambientes({ o, mudar }: { o: Orcamento; mudar: Mudar }) {
  const adicionar = () =>
    mudar((atual) => ({
      ...atual,
      ambientes: [
        ...atual.ambientes,
        {
          id: crypto.randomUUID(),
          nome: `Ambiente ${atual.ambientes.length + 1}`,
          medidas: { tipo: 'comodo', comprimentoM: 0, larguraM: 0, peDireitoM: 0 },
          vaos: [],
        },
      ],
    }));

  return (
    <section id="sec-ambientes" className="bloco" tabIndex={-1} aria-labelledby="titulo-ambientes">
      <h2 id="titulo-ambientes">Ambientes</h2>
      {o.ambientes.length === 0 ? (
        <p>Adicione cada cômodo, fachada ou peça que vai ser pintada.</p>
      ) : null}
      {o.ambientes.map((ambiente) => (
        <CartaoAmbiente key={ambiente.id} ambiente={ambiente} mudar={mudar} />
      ))}
      <button type="button" className="largo" onClick={adicionar}>
        Adicionar ambiente
      </button>
    </section>
  );
}

function CartaoAmbiente({ ambiente, mudar }: { ambiente: Ambiente; mudar: Mudar }) {
  const { id, medidas } = ambiente;

  const alterar = (f: (a: Ambiente) => Ambiente) =>
    mudar((o) => ({ ...o, ambientes: o.ambientes.map((a) => (a.id === id ? f(a) : a)) }));

  const medida = (
    parte: Partial<Record<'comprimentoM' | 'larguraM' | 'peDireitoM' | 'areaM2', number>>,
  ) =>
    alterar((a) => ({ ...a, medidas: { ...a.medidas, ...parte } as Medidas }));

  const vao = (vaoId: string, parte: Partial<Vao>) =>
    alterar((a) => ({
      ...a,
      vaos: a.vaos.map((v) => (v.id === vaoId ? { ...v, ...parte } : v)),
    }));

  // Trocar o jeito de medir também ajusta onde os serviços são aplicados.
  const trocarTipo = (tipo: Medidas['tipo']) =>
    mudar((o) => ({
      ...o,
      ambientes: o.ambientes.map((a): Ambiente =>
        a.id !== id
          ? a
          : {
              ...a,
              medidas:
                tipo === 'area'
                  ? { tipo, areaM2: 0 }
                  : { tipo, comprimentoM: 0, larguraM: 0, peDireitoM: 0 },
            },
      ),
      servicos: o.servicos.map((s): Servico => {
        if (s.ambienteId !== id) return s;
        if (tipo === 'area') return { ...s, superficie: 'area' };
        return { ...s, superficie: s.superficie === 'area' ? 'paredes' : s.superficie };
      }),
    }));

  const remover = () => {
    if (!window.confirm(`Remover "${ambiente.nome}" e os serviços dele?`)) return;
    mudar((o) => {
      const semServicos = o.servicos
        .filter((s) => s.ambienteId === id)
        .reduce((parcial, s) => removerServico(parcial, s.id), o);
      return { ...semServicos, ambientes: semServicos.ambientes.filter((a) => a.id !== id) };
    });
  };

  return (
    <fieldset className="cartao" id={`item-${id}`}>
      <legend>{ambiente.nome || 'Ambiente sem nome'}</legend>
      <CampoTexto
        rotulo="Nome do ambiente"
        valor={ambiente.nome}
        aoMudar={(nome) => alterar((a) => ({ ...a, nome }))}
      />

      <div className="opcoes" role="radiogroup" aria-label="Como medir">
        <label>
          <input type="radio" name={`tipo-${id}`} checked={medidas.tipo === 'comodo'} onChange={() => trocarTipo('comodo')} />
          Medidas do cômodo
        </label>
        <label>
          <input type="radio" name={`tipo-${id}`} checked={medidas.tipo === 'area'} onChange={() => trocarTipo('area')} />
          Área direta
        </label>
      </div>

      {medidas.tipo === 'comodo' ? (
        <div className="grade-curta">
          <CampoNumero rotulo="Comprimento (m)" valor={medidas.comprimentoM} zeroVazio aoMudar={(v) => medida({ comprimentoM: v ?? 0 })} />
          <CampoNumero rotulo="Largura (m)" valor={medidas.larguraM} zeroVazio aoMudar={(v) => medida({ larguraM: v ?? 0 })} />
          <CampoNumero rotulo="Pé-direito (m)" valor={medidas.peDireitoM} zeroVazio aoMudar={(v) => medida({ peDireitoM: v ?? 0 })} />
        </div>
      ) : (
        <CampoNumero rotulo="Área (m²)" valor={medidas.areaM2} zeroVazio aoMudar={(v) => medida({ areaM2: v ?? 0 })} />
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
            onClick={() => alterar((a) => ({ ...a, vaos: a.vaos.filter((x) => x.id !== v.id) }))}
          >
            Remover vão {i + 1}
          </button>
        </fieldset>
      ))}

      <div className="acoes">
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
        <button type="button" className="discreto" onClick={remover}>
          Remover ambiente
        </button>
      </div>
    </fieldset>
  );
}
