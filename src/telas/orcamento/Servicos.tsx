import { useState } from 'react';
import type { FormEvent } from 'react';
import { CATALOGO, PRESETS, adicionarServico, removerServico } from '../../padroes';
import type { Orcamento, Resultado, Servico, Superficie } from '../../tipos';
import { CampoEscolha, CampoNumero, CampoPreco } from '../campos';
import { NOME_SUPERFICIE, numero } from '../comum';

type Mudar = (f: (o: Orcamento) => Orcamento) => void;

const TODOS = 'todos';

export function Servicos({ o, r, mudar }: { o: Orcamento; r: Resultado; mudar: Mudar }) {
  const [onde, setOnde] = useState(TODOS);
  const [escolha, setEscolha] = useState('');
  const [superficie, setSuperficie] = useState<'paredes' | 'teto'>('paredes');
  const [aviso, setAviso] = useState('');

  // O ambiente escolhido pode ter sido removido.
  const alvo = o.ambientes.some((a) => a.id === onde) ? onde : TODOS;
  const alvos = o.ambientes.filter((a) => alvo === TODOS || a.id === alvo);
  const temComodo = alvos.some((a) => a.medidas.tipo === 'comodo');

  const adicionar = (e: FormEvent) => {
    e.preventDefault();
    const preset = PRESETS.find((p) => `preset:${p.id}` === escolha);
    const ids = preset ? preset.servicos : CATALOGO.filter((c) => c.id === escolha).map((c) => c.id);
    if (ids.length === 0 || alvos.length === 0) {
      setAviso('Escolha um serviço e tenha pelo menos um ambiente.');
      return;
    }
    mudar((atual) => {
      let novo = atual;
      for (const ambiente of alvos) {
        for (const catalogoId of ids) {
          const local: Superficie =
            ambiente.medidas.tipo === 'area'
              ? 'area'
              : catalogoId === 'pintura-teto'
                ? 'teto'
                : superficie;
          const repetido = novo.servicos.some(
            (s) =>
              s.catalogoId === catalogoId &&
              s.ambienteId === ambiente.id &&
              s.superficie === local,
          );
          if (!repetido) novo = adicionarServico(novo, catalogoId, ambiente.id, local);
        }
      }
      return novo;
    });
    setAviso('Serviço adicionado.');
    setEscolha('');
  };

  return (
    <section id="sec-servicos" className="bloco" tabIndex={-1} aria-labelledby="titulo-servicos">
      <h2 id="titulo-servicos">Serviços</h2>

      {o.ambientes.length === 0 ? (
        <p>Adicione um ambiente antes de escolher os serviços.</p>
      ) : (
        <form className="cartao" onSubmit={adicionar} aria-label="Adicionar serviço">
          <CampoEscolha rotulo="Ambiente" valor={alvo} aoMudar={setOnde}>
            <option value={TODOS}>Todos os ambientes</option>
            {o.ambientes.map((a) => (
              <option key={a.id} value={a.id}>{a.nome || 'Ambiente sem nome'}</option>
            ))}
          </CampoEscolha>
          <CampoEscolha rotulo="Serviço ou conjunto pronto" valor={escolha} aoMudar={setEscolha}>
            <option value="">Escolha</option>
            <optgroup label="Conjuntos prontos">
              {PRESETS.map((p) => (
                <option key={p.id} value={`preset:${p.id}`}>{p.nome}</option>
              ))}
            </optgroup>
            {(['acabamento', 'preparo'] as const).map((categoria) => (
              <optgroup key={categoria} label={categoria === 'acabamento' ? 'Acabamentos' : 'Preparos'}>
                {CATALOGO.filter((c) => c.categoria === categoria).map((c) => (
                  <option key={c.id} value={c.id}>{c.nome}</option>
                ))}
              </optgroup>
            ))}
          </CampoEscolha>
          {temComodo ? (
            <CampoEscolha rotulo="Onde no cômodo" valor={superficie} aoMudar={(v) => setSuperficie(v as 'paredes' | 'teto')}>
              <option value="paredes">Paredes</option>
              <option value="teto">Teto</option>
            </CampoEscolha>
          ) : null}
          <button type="submit" className="principal">Adicionar serviço</button>
          <p role="status" className="nota">{aviso}</p>
        </form>
      )}

      {o.servicos.map((s) => (
        <CartaoServico
          key={s.id}
          servico={s}
          ambiente={o.ambientes.find((a) => a.id === s.ambienteId)?.nome ?? 'ambiente removido'}
          area={r.areas.find((a) => a.servicoId === s.id)?.areaM2}
          mudar={mudar}
        />
      ))}
    </section>
  );
}

function CartaoServico({
  servico,
  ambiente,
  area,
  mudar,
}: {
  servico: Servico;
  ambiente: string;
  area: number | undefined;
  mudar: Mudar;
}) {
  const alterar = (parte: Partial<Servico>) =>
    mudar((o) => ({
      ...o,
      servicos: o.servicos.map((s) => (s.id === servico.id ? { ...s, ...parte } : s)),
    }));
  const titulo = `${servico.nome}: ${ambiente}, ${NOME_SUPERFICIE[servico.superficie]}`;

  return (
    <fieldset className="cartao" id={`item-${servico.id}`}>
      <legend>{titulo}</legend>
      {area === undefined ? null : <p className="nota">Área calculada: {numero(area)} m²</p>}
      <div className="grade-curta">
        <CampoNumero rotulo="Demãos" valor={servico.demaos} casas={0} zeroVazio aoMudar={(v) => alterar({ demaos: Math.round(v ?? 0) })} />
        <CampoEscolha
          rotulo="Cobrar mão de obra"
          valor={servico.maoDeObra.modo}
          aoMudar={(modo) =>
            alterar({
              maoDeObra:
                modo === 'm2'
                  ? { modo: 'm2', preco: { centavos: null, origem: null } }
                  : { modo: 'hora' },
            })
          }
        >
          <option value="hora">Por hora</option>
          <option value="m2">Por m²</option>
        </CampoEscolha>
      </div>
      {servico.maoDeObra.modo === 'm2' ? (
        <>
          <CampoPreco rotulo="Preço da mão de obra por m² (R$)" preco={servico.maoDeObra.preco} aoMudar={(preco) => alterar({ maoDeObra: { modo: 'm2', preco } })} />
          <p className="nota">O seu preço por m² já deve incluir encargos e equipamentos de proteção.</p>
        </>
      ) : null}
      <button type="button" className="discreto" onClick={() => mudar((o) => removerServico(o, servico.id))}>
        Remover serviço
      </button>
    </fieldset>
  );
}
