import { useState } from 'react';
import type { FormEvent } from 'react';
import { CATALOGO, PRESETS, removerServico } from '../../padroes';
import type { Orcamento, Resultado, Servico } from '../../tipos';
import { CampoEscolha, CampoNumero, CampoPreco } from '../campos';
import { NOME_SUPERFICIE, anunciar, focar, numero, useAviso } from '../comum';
import { confirmar } from '../Dialogo';
import { animarSaida } from '../movimento';
import {
  TODOS,
  aplicarPlano,
  mensagemDoPlano,
  planejarServicos,
  precisaEscolherSuperficie,
  precosPerdidos,
  usaHorasDeParede,
} from './regras';
import type { Onde } from './regras';

type Mudar = (f: (o: Orcamento) => Orcamento) => void;

export function Servicos({ o, r, mudar }: { o: Orcamento; r: Resultado; mudar: Mudar }) {
  const [ambienteEscolhido, setAmbiente] = useState('');
  const [escolha, setEscolha] = useState('');
  const [superficie, setSuperficie] = useState<Onde>('paredes');
  const [aviso, avisar] = useAviso();

  // Com um ambiente só, ele já vem escolhido; com mais, nada vem marcado.
  const unico = o.ambientes.length === 1 ? o.ambientes[0]?.id : undefined;
  const existe =
    ambienteEscolhido === TODOS || o.ambientes.some((a) => a.id === ambienteEscolhido);
  const alvo = unico ?? (existe ? ambienteEscolhido : '');

  const preset = PRESETS.find((p) => `preset:${p.id}` === escolha);
  const ids = preset ? preset.servicos : CATALOGO.filter((c) => c.id === escolha).map((c) => c.id);
  const temComodo = o.ambientes.some(
    (a) => (alvo === TODOS || a.id === alvo) && a.medidas.tipo !== 'area',
  );
  const perguntarOnde = temComodo && precisaEscolherSuperficie(ids);

  const adicionar = async (e: FormEvent) => {
    e.preventDefault();
    if (!alvo || ids.length === 0) {
      avisar('Escolha o ambiente e o serviço.');
      return;
    }
    let plano = planejarServicos(o, alvo, ids, superficie);
    let incluirOferta = false;
    if (plano.oferta) {
      incluirOferta = await confirmar({
        titulo: 'Incluir preparo recomendado?',
        texto: plano.oferta,
        acao: 'Incluir também',
        cancelar: 'Seguir sem ele',
      });
      if (incluirOferta) plano = planejarServicos(o, alvo, ids, superficie, true);
    }
    if (plano.confirmar.length > 0) {
      const aceitou = await confirmar({
        titulo: 'Adicionar mesmo assim?',
        texto: plano.confirmar.join(' '),
        acao: 'Adicionar',
      });
      if (!aceitou) {
        avisar('Nada foi adicionado.');
        return;
      }
    }
    mudar((atual) => {
      const planoAtual = planejarServicos(atual, alvo, ids, superficie, incluirOferta);
      if (planoAtual.itens.length === 0) return atual;
      return aplicarPlano(atual, planoAtual.itens);
    });
    if (plano.itens.length > 0) {
      setEscolha('');
      setAmbiente('');
    }
    avisar(mensagemDoPlano(plano));
  };

  return (
    <section id="sec-servicos" className="bloco" tabIndex={-1} aria-labelledby="titulo-servicos">
      <h2 id="titulo-servicos" tabIndex={-1}>Serviços</h2>

      {o.ambientes.length === 0 ? (
        <p>Adicione um ambiente antes de escolher os serviços.</p>
      ) : (
        <form className="cartao" onSubmit={(e) => void adicionar(e)} aria-label="Adicionar serviço">
          <CampoEscolha rotulo="Ambiente" valor={alvo} aoMudar={setAmbiente}>
            {unico === undefined ? (
              <>
                <option value="">Escolha</option>
                <option value={TODOS}>Todos os ambientes</option>
              </>
            ) : null}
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
          {perguntarOnde ? (
            <CampoEscolha rotulo="Onde no cômodo" valor={superficie} aoMudar={(v) => setSuperficie(v as Onde)}>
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
          o={o}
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
  o,
  servico,
  ambiente,
  area,
  mudar,
}: {
  o: Orcamento;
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

  const remover = async () => {
    const perdas = precosPerdidos(o, removerServico(o, servico.id));
    if (perdas.length > 0) {
      const aceitou = await confirmar({
        titulo: `Remover "${titulo}"?`,
        texto: `Você vai perder: ${perdas.join('; ')}.`,
        acao: 'Remover',
        perigo: true,
      });
      if (!aceitou) return;
    }
    const el = document.getElementById(`item-${servico.id}`);
    if (el) await animarSaida(el);
    mudar((atual) => removerServico(atual, servico.id));
    anunciar(`Serviço removido: ${titulo}.`);
    focar('titulo-servicos');
  };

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
      {usaHorasDeParede(servico) ? (
        <>
          <p className="nota">
            No teto costuma demorar mais, e a tabela só traz a produtividade de parede.{' '}
            {servico.maoDeObra.modo === 'hora' ? 'Revise as horas.' : 'Considere isso no preço por m².'}
          </p>
          {servico.maoDeObra.modo === 'hora' ? (
            <div className="grade-curta">
              {servico.horas.map((h) => (
                <CampoNumero
                  key={h.funcaoId}
                  rotulo={`Horas de ${o.funcoes.find((f) => f.id === h.funcaoId)?.nome ?? 'trabalho'} por m² (${servico.demaosPadrao} ${servico.demaosPadrao === 1 ? 'demão' : 'demãos'})`}
                  valor={h.horasPorM2}
                  aoMudar={(v) =>
                    alterar({
                      horas: servico.horas.map((x) =>
                        x.funcaoId === h.funcaoId ? { ...x, horasPorM2: v ?? Number.NaN } : x,
                      ),
                    })
                  }
                />
              ))}
            </div>
          ) : null}
        </>
      ) : null}
      {servico.maoDeObra.modo === 'm2' ? (
        <>
          <CampoPreco rotulo="Preço da mão de obra por m² (R$)" preco={servico.maoDeObra.preco} aoMudar={(preco) => alterar({ maoDeObra: { modo: 'm2', preco } })} />
          <p className="nota">O seu preço por m² já deve incluir encargos e equipamentos de proteção.</p>
        </>
      ) : null}
      <button type="button" className="discreto" onClick={() => void remover()}>
        Remover serviço
      </button>
    </fieldset>
  );
}
