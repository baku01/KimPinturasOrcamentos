import { useState } from 'react';
import type { FormEvent } from 'react';
import { EXTRAS_SUGERIDOS, novoExtra } from '../../padroes';
import type {
  Equipe,
  Extra,
  Fornecedor,
  Insumo,
  LinhaMaterial,
  Orcamento,
  Percentuais,
  Preco,
  Resultado,
} from '../../tipos';
import { CampoEscolha, CampoNumero, CampoPreco, CampoTexto } from '../campos';
import {
  NOME_FORNECEDOR,
  anunciar,
  dinheiro,
  focar,
  hojeIso,
  linkSeguro,
  numero,
  semFonte,
  useAviso,
} from '../comum';
import { Deslocamento } from './Deslocamento';
import {
  acharDeslocamento,
  definirEmbalagem,
  pareceLataNoCampoPorUnidade,
  referenciaPorUnidade,
} from './regras';

type Mudar = (f: (o: Orcamento) => Orcamento) => void;

const TAMANHOS_DE_LATA_L = [18, 3.6, 0.9];

const EXPLICACOES: Record<string, string> = {
  'andaime-fachada-aluguel':
    'm² x mês: a área do andaime vezes os meses de aluguel. Exemplo: 60 m² por 2 meses são 120.',
  'andaime-torre-aluguel':
    'm de altura x mês: a altura da torre vezes os meses de aluguel. Exemplo: 4 m por 2 meses são 8.',
};

// A montagem é oferecida junto do aluguel; o deslocamento tem bloco próprio.
const BOTOES_DE_EXTRA = EXTRAS_SUGERIDOS.filter(
  (e) => !e.id.endsWith('-montagem') && e.id !== 'deslocamento',
);

export function Custos({ o, r, mudar }: { o: Orcamento; r: Resultado; mudar: Mudar }) {
  // A linha do deslocamento aparece só no bloco dela.
  const viagem = acharDeslocamento(o);
  const outrosExtras = o.extras.filter((x) => x.id !== viagem?.id);
  const extra = (id: string, parte: Partial<Extra>) =>
    mudar((a) => ({ ...a, extras: a.extras.map((x) => (x.id === id ? { ...x, ...parte } : x)) }));

  const incluir = (novo: Extra, campo: string) => {
    mudar((a) => ({ ...a, extras: [...a.extras, novo] }));
    anunciar('Extra incluído.');
    focar(campo);
  };

  const incluirSugerido = (extraId: string) => {
    const novo = novoExtra(extraId, o.regiao?.uf ?? null);
    incluir(novo, `qtd-${novo.id}`);
  };

  const incluirOutro = () => {
    const id = crypto.randomUUID();
    incluir({ id, descricao: '', quantidade: 1, preco: { centavos: null, origem: null } }, `item-${id}`);
  };

  const percentual = (campo: keyof Percentuais) => (valor: number | null) =>
    mudar((a) => ({ ...a, percentuais: { ...a.percentuais, [campo]: valor ?? Number.NaN } }));
  // Campo novo e opcional: em branco é sem reserva.
  const reserva = (valor: number | null) =>
    mudar((a) => ({ ...a, versao: 2, percentuais: { ...a.percentuais, reservaPct: valor ?? 0 } }));

  return (
    <section id="sec-custos" className="bloco" tabIndex={-1} aria-labelledby="titulo-custos">
      <h2 id="titulo-custos">Custos</h2>

      <h3>Materiais</h3>
      {o.insumos.length === 0 ? <p>Os materiais aparecem quando você adiciona serviços.</p> : null}
      {o.insumos.map((insumo) => (
        <CartaoInsumo
          key={insumo.id}
          insumo={insumo}
          linha={r.materiais.find((m) => m.insumoId === insumo.id)}
          referencia={referenciaPorUnidade(o, insumo.id)}
          mudar={mudar}
        />
      ))}

      <h3>Mão de obra</h3>
      {o.equipe ? <CamposDaEquipe equipe={o.equipe} mudar={mudar} /> : null}
      {/* Com equipe a conta é por diária: o valor por hora não entra. */}
      {(o.equipe ? [] : o.funcoes).map((funcao) => (
        <fieldset key={funcao.id} className="cartao" id={`item-${funcao.id}`}>
          <legend>{funcao.nome}</legend>
          <CampoPreco
            rotulo="Valor por hora (R$)"
            preco={funcao.precoHora}
            aoMudar={(precoHora) =>
              mudar((a) => ({
                ...a,
                funcoes: a.funcoes.map((f) => (f.id === funcao.id ? { ...f, precoHora } : f)),
              }))
            }
          />
          {funcao.precoHora.origem?.tipo === 'digitado' ? (
            <p className="nota">O seu valor por hora já deve incluir encargos e equipamentos de proteção.</p>
          ) : null}
        </fieldset>
      ))}
      {r.maoDeObra.length === 0 ? <p>A mão de obra aparece quando você adiciona serviços.</p> : (
        <ul className="linhas">
          {r.maoDeObra.map((linha) => (
            <li key={linha.id}>
              <span>
                {linha.descricao}
                <span className="nota">
                  {numero(linha.quantidade)} {linha.unidade} ×{' '}
                  {linha.precoUnitario === null ? 'preço pendente' : dinheiro(linha.precoUnitario)}
                </span>
              </span>
              <strong>{linha.subtotal === null ? 'Pendente' : dinheiro(linha.subtotal)}</strong>
            </li>
          ))}
        </ul>
      )}

      <Deslocamento o={o} r={r} mudar={mudar} />

      <h3 id="titulo-extras" tabIndex={-1}>Extras</h3>
      {outrosExtras.map((x, i) => {
        const montagemId = x.catalogoId?.replace(/-aluguel$/, '-montagem');
        const ofereceMontagem =
          montagemId !== x.catalogoId &&
          EXTRAS_SUGERIDOS.some((e) => e.id === montagemId) &&
          !o.extras.some((outro) => outro.catalogoId === montagemId);
        return (
          <fieldset key={x.id} className="cartao" id={`item-${x.id}`}>
            <legend>Extra {i + 1}</legend>
            <CampoTexto rotulo="Descrição do extra" valor={x.descricao} aoMudar={(descricao) => extra(x.id, { descricao })} />
            <div className="grade-curta">
              <div id={`qtd-${x.id}`}>
                <CampoNumero
                  rotulo={x.unidade ? `Quantidade do extra (${x.unidade})` : 'Quantidade do extra'}
                  valor={x.quantidade}
                  zeroVazio
                  aoMudar={(v) => extra(x.id, { quantidade: v ?? 0 })}
                  descricao={EXPLICACOES[x.catalogoId ?? '']}
                />
              </div>
              <CampoPreco rotulo="Preço unitário do extra (R$)" preco={x.preco} aoMudar={(preco) => extra(x.id, { preco })} />
            </div>
            <div className="acoes">
              {ofereceMontagem && montagemId ? (
                <button type="button" onClick={() => incluirSugerido(montagemId)}>
                  Adicionar montagem e desmontagem
                </button>
              ) : null}
              <button
                type="button"
                className="discreto"
                onClick={() => {
                  mudar((a) => ({ ...a, extras: a.extras.filter((e) => e.id !== x.id) }));
                  anunciar(`Extra ${i + 1} removido.`);
                  focar('titulo-extras');
                }}
              >
                Remover extra {i + 1}
              </button>
            </div>
          </fieldset>
        );
      })}
      <div className="acoes">
        {BOTOES_DE_EXTRA.map((e) => (
          <button key={e.id} type="button" onClick={() => incluirSugerido(e.id)}>
            Adicionar {e.nome.charAt(0).toLowerCase() + e.nome.slice(1)}
          </button>
        ))}
        <button type="button" onClick={incluirOutro}>Adicionar outro extra</button>
      </div>

      <h3>Despesas, lucro e imposto</h3>
      <p className="aviso">
        Confira estes percentuais antes de enviar. Os de despesas e lucro vêm de referência de
        obra pública, e o imposto depende do seu regime (pergunte ao contador).
      </p>
      <div className="grade-curta">
        {(
          [
            ['despesas', 'Despesas (% sobre o custo)', 'despesasPct'],
            ['lucro', 'Lucro (% sobre o custo)', 'lucroPct'],
            ['imposto', 'Imposto (% sobre o preço)', 'impostoPct'],
          ] as const
        ).map(([nome, rotulo, campo]) => (
          <div key={campo} id={`item-percentual:${nome}`}>
            <CampoNumero rotulo={rotulo} valor={o.percentuais[campo]} aoMudar={percentual(campo)} />
          </div>
        ))}
        <div id="item-percentual:reserva">
          <CampoNumero
            rotulo="Reserva para imprevistos (%)"
            valor={o.percentuais.reservaPct ?? 0}
            zeroVazio
            aoMudar={reserva}
          />
        </div>
      </div>
    </section>
  );
}

function CamposDaEquipe({ equipe, mudar }: { equipe: Equipe; mudar: Mudar }) {
  const alterar = (f: (e: Equipe) => Equipe) =>
    mudar((o) => (o.equipe ? { ...o, equipe: f(o.equipe) } : o));
  const centavos = (reais: number | null) => (reais === null ? null : Math.round(reais * 100));
  const reais = (valor: number | null) => (valor === null ? null : valor / 100);

  return (
    <fieldset className="cartao" id="item-equipe" tabIndex={-1}>
      <legend>Equipe e diárias</legend>
      <div id="item-voce">
        <CampoNumero
          rotulo="Sua diária (R$)"
          valor={reais(equipe.voce)}
          casas={2}
          reais
          aoMudar={(v) => alterar((e) => ({ ...e, voce: centavos(v) }))}
        />
      </div>
      {equipe.outros.map((p) => (
        <div key={p.id} className="grade-curta" id={`item-${p.id}`}>
          <CampoNumero
            rotulo={`Quantidade de ${p.funcao === 'ajudante' ? 'ajudantes' : 'outros pintores'}`}
            valor={p.quantidade}
            casas={0}
            aoMudar={(v) =>
              alterar((e) => ({
                ...e,
                outros: e.outros.map((x) =>
                  x.id === p.id ? { ...x, quantidade: Math.round(v ?? 0) } : x,
                ),
              }))
            }
          />
          <CampoNumero
            rotulo={`Diária do ${p.funcao} (R$)`}
            valor={reais(p.diaria)}
            casas={2}
            reais
            aoMudar={(v) =>
              alterar((e) => ({
                ...e,
                outros: e.outros.map((x) => (x.id === p.id ? { ...x, diaria: centavos(v) } : x)),
              }))
            }
          />
        </div>
      ))}
      <CampoNumero
        rotulo="Dias de trabalho"
        valor={equipe.diasInformados}
        casas={1}
        aoMudar={(v) => alterar((e) => ({ ...e, diasInformados: v }))}
        descricao="Em branco, o app calcula pelo tamanho do serviço."
      />
    </fieldset>
  );
}

function CartaoInsumo({
  insumo,
  linha,
  referencia,
  mudar,
}: {
  insumo: Insumo;
  linha: LinhaMaterial | undefined;
  referencia: number | null; // centavos por L, kg ou unidade
  mudar: Mudar;
}) {
  const alterar = (f: (i: Insumo) => Insumo) =>
    mudar((o) => ({ ...o, insumos: o.insumos.map((i) => (i.id === insumo.id ? f(i) : i)) }));
  const fornecedor = insumo.fornecedor ?? 'profissional';
  const quemFornece = (valor: string) =>
    mudar((o) => ({
      ...o,
      versao: 2,
      insumos: o.insumos.map((i) =>
        i.id === insumo.id ? { ...i, fornecedor: valor as Fornecedor } : i,
      ),
    }));
  const recipiente = insumo.unidade === 'L' ? 'lata' : 'embalagem';
  const unidade = insumo.unidade === 'un' ? 'unidade' : insumo.unidade;

  // Só em unidades avulsas: mostra o total, sem "12 × 1 L".
  let compra = '';
  if (linha) {
    const avulso = linha.embalagens.every((e) => e.tamanho === 1);
    if (linha.embalagens.length === 0) {
      compra = `Precisa de ${numero(linha.consumo)} ${insumo.unidade}.`;
    } else if (avulso) {
      const total = linha.embalagens.reduce((soma, e) => soma + e.quantidade, 0);
      compra = `Precisa comprar: ${numero(total)} ${insumo.unidade}.`;
    } else {
      const latas = linha.embalagens.map((e) => `${e.quantidade} × ${numero(e.tamanho)} ${insumo.unidade}`);
      compra = `Precisa de ${numero(linha.consumo)} ${insumo.unidade}. Comprar: ${latas.join(' + ')}.`;
    }
  }

  return (
    <fieldset className="cartao" id={`item-${insumo.id}`} tabIndex={-1}>
      <legend>{insumo.nome}</legend>
      {linha ? (
        <p>
          {compra}{' '}
          <strong>
            {fornecedor === 'cliente'
              ? 'Fora do preço: o cliente compra.'
              : linha.subtotal === null
                ? 'Preço pendente'
                : dinheiro(linha.subtotal)}
          </strong>
          {linha.estimativa ? <span className="selo">Estimativa</span> : null}
          {linha.embalagens.some((e) => semFonte(e.origem)) ? (
            <span className="alerta">Usa preço da IA sem fonte verificada</span>
          ) : null}
        </p>
      ) : null}

      <CampoEscolha rotulo="Quem fornece" valor={fornecedor} aoMudar={quemFornece}>
        {Object.entries(NOME_FORNECEDOR).map(([valor, nome]) => (
          <option key={valor} value={valor}>{nome}</option>
        ))}
      </CampoEscolha>

      <NovaEmbalagem insumo={insumo} recipiente={recipiente} alterar={alterar} />

      {insumo.embalagens.map((embalagem) => {
        const porUnidade = embalagem.tamanho === 1;
        const nome = porUnidade
          ? `preço por ${unidade}`
          : `${recipiente} de ${numero(embalagem.tamanho)} ${insumo.unidade}`;
        return (
          <div key={embalagem.id} className="embalagem" id={`item-${embalagem.id}`}>
            <CampoPreco
              rotulo={porUnidade ? `Preço por ${unidade} (R$)` : `Preço da ${nome} (R$)`}
              preco={embalagem.preco}
              aoMudar={(preco: Preco) =>
                alterar((i) => ({
                  ...i,
                  embalagens: i.embalagens.map((e) => (e.id === embalagem.id ? { ...e, preco } : e)),
                }))
              }
            />
            {porUnidade && pareceLataNoCampoPorUnidade(embalagem.preco, referencia) ? (
              <p className="alerta" role="alert">
                Confira se este é o preço de 1 {unidade}, e não da {recipiente} inteira. O preço
                da {recipiente} vai em “Informar preço da {recipiente}”, acima.
              </p>
            ) : null}
            <button
              type="button"
              className="discreto"
              onClick={() => {
                alterar((i) => ({ ...i, embalagens: i.embalagens.filter((e) => e.id !== embalagem.id) }));
                anunciar(`Removido: ${nome} de ${insumo.nome}.`);
                focar(`item-${insumo.id}`);
              }}
            >
              Remover {nome}
            </button>
          </div>
        );
      })}

      <CampoNumero rotulo="Perda (%)" valor={insumo.perdaPct} aoMudar={(v) => alterar((i) => ({ ...i, perdaPct: v ?? Number.NaN }))} />
    </fieldset>
  );
}

/** Tamanho e preço juntos, sempre à vista. */
function NovaEmbalagem({
  insumo,
  recipiente,
  alterar,
}: {
  insumo: Insumo;
  recipiente: string;
  alterar: (f: (i: Insumo) => Insumo) => void;
}) {
  const [tamanho, setTamanho] = useState<number | null>(null);
  const [preco, setPreco] = useState<number | null>(null);
  const [loja, setLoja] = useState('');
  const [link, setLink] = useState('');
  const [aviso, avisar] = useAviso();

  const adicionar = (e: FormEvent) => {
    e.preventDefault();
    if (tamanho === null || tamanho <= 0 || preco === null) {
      avisar('Preencha o tamanho e o preço.');
      return;
    }
    const url = link.trim() ? linkSeguro(link) : null;
    if (link.trim() && !url) {
      avisar('O link precisa começar com http:// ou https://.');
      return;
    }
    const data = hojeIso();
    const origem = loja.trim()
      ? ({ tipo: 'loja', nome: loja.trim(), url, data } as const)
      : ({ tipo: 'digitado', data } as const);
    alterar((i) => definirEmbalagem(i, tamanho, { centavos: Math.round(preco * 100), origem }));
    setTamanho(null);
    setPreco(null);
    setLoja('');
    setLink('');
    avisar(`Preço da ${recipiente} de ${numero(tamanho)} ${insumo.unidade} incluído.`);
  };

  return (
    <form className="embalagem" onSubmit={adicionar} aria-label={`Nova ${recipiente} de ${insumo.nome}`}>
      {insumo.unidade === 'L' ? (
        <div className="atalhos" role="group" aria-label="Tamanhos comuns de lata">
          {TAMANHOS_DE_LATA_L.map((litros) => (
            <button key={litros} type="button" aria-pressed={tamanho === litros} onClick={() => setTamanho(litros)}>
              {numero(litros)} L
            </button>
          ))}
        </div>
      ) : null}
      <div className="grade-curta">
        <CampoNumero rotulo={`Tamanho da ${recipiente} (${insumo.unidade})`} valor={tamanho} vazioSeRecusado aoMudar={setTamanho} />
        <CampoNumero rotulo={`Preço da ${recipiente} (R$)`} valor={preco} casas={2} reais vazioSeRecusado aoMudar={setPreco} />
        <CampoTexto rotulo="Loja (opcional)" valor={loja} aoMudar={setLoja} />
        {loja.trim() ? (
          <CampoTexto rotulo="Link do preço (opcional)" valor={link} aoMudar={setLink} inputMode="url" />
        ) : null}
      </div>
      <button type="submit" className="principal">Informar preço da {recipiente}</button>
      <p role="status" className="nota">{aviso}</p>
    </form>
  );
}
