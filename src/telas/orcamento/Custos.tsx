import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Extra, Insumo, LinhaMaterial, Orcamento, Percentuais, Resultado } from '../../tipos';
import { CampoNumero, CampoPreco, CampoTexto } from '../campos';
import { dinheiro, hojeIso, lerNumero, linkSeguro, numero, semFonte } from '../comum';

type Mudar = (f: (o: Orcamento) => Orcamento) => void;

export function Custos({ o, r, mudar }: { o: Orcamento; r: Resultado; mudar: Mudar }) {
  const extra = (id: string, parte: Partial<Extra>) =>
    mudar((a) => ({ ...a, extras: a.extras.map((x) => (x.id === id ? { ...x, ...parte } : x)) }));

  const novoExtra = (descricao: string) =>
    mudar((a) => ({
      ...a,
      extras: [
        ...a.extras,
        { id: crypto.randomUUID(), descricao, quantidade: 1, preco: { centavos: null, origem: null } },
      ],
    }));

  const percentual = (campo: keyof Percentuais) => (valor: number | null) =>
    mudar((a) => ({ ...a, percentuais: { ...a.percentuais, [campo]: valor ?? Number.NaN } }));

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
          mudar={mudar}
        />
      ))}

      <h3>Mão de obra</h3>
      {o.funcoes.map((funcao) => (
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

      <h3>Extras</h3>
      {o.extras.map((x, i) => (
        <fieldset key={x.id} className="cartao" id={`item-${x.id}`}>
          <legend>Extra {i + 1}</legend>
          <CampoTexto rotulo="Descrição do extra" valor={x.descricao} aoMudar={(descricao) => extra(x.id, { descricao })} />
          <div className="grade-curta">
            <CampoNumero rotulo="Quantidade do extra" valor={x.quantidade} zeroVazio aoMudar={(v) => extra(x.id, { quantidade: v ?? 0 })} />
            <CampoPreco rotulo="Preço unitário do extra (R$)" preco={x.preco} aoMudar={(preco) => extra(x.id, { preco })} />
          </div>
          <button type="button" className="discreto" onClick={() => mudar((a) => ({ ...a, extras: a.extras.filter((e) => e.id !== x.id) }))}>
            Remover extra {i + 1}
          </button>
        </fieldset>
      ))}
      <div className="acoes">
        <button type="button" onClick={() => novoExtra('Andaime')}>Adicionar andaime</button>
        <button type="button" onClick={() => novoExtra('Deslocamento')}>Adicionar deslocamento</button>
        <button type="button" onClick={() => novoExtra('')}>Adicionar outro extra</button>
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
      </div>
    </section>
  );
}

function CartaoInsumo({
  insumo,
  linha,
  mudar,
}: {
  insumo: Insumo;
  linha: LinhaMaterial | undefined;
  mudar: Mudar;
}) {
  const alterar = (f: (i: Insumo) => Insumo) =>
    mudar((o) => ({ ...o, insumos: o.insumos.map((i) => (i.id === insumo.id ? f(i) : i)) }));
  const recipiente = insumo.unidade === 'L' ? 'lata' : 'embalagem';

  return (
    <fieldset className="cartao" id={`item-${insumo.id}`}>
      <legend>{insumo.nome}</legend>
      {linha ? (
        <p>
          Precisa de {numero(linha.consumo)} {insumo.unidade}.{' '}
          {linha.embalagens.length > 0
            ? `Comprar: ${linha.embalagens
                .map((e) => `${e.quantidade} × ${numero(e.tamanho)} ${insumo.unidade}`)
                .join(' + ')}. `
            : ''}
          <strong>{linha.subtotal === null ? 'Preço pendente' : dinheiro(linha.subtotal)}</strong>
          {linha.estimativa ? <span className="selo">Estimativa</span> : null}
          {linha.embalagens.some((e) => semFonte(e.origem)) ? (
            <span className="alerta">Usa preço da IA sem fonte verificada</span>
          ) : null}
        </p>
      ) : null}

      {insumo.embalagens.map((embalagem) => {
        const tamanho = `${numero(embalagem.tamanho)} ${insumo.unidade}`;
        return (
          <div key={embalagem.id} className="embalagem" id={`item-${embalagem.id}`}>
            <CampoPreco
              rotulo={`Preço da ${recipiente} de ${tamanho} (R$)`}
              preco={embalagem.preco}
              aoMudar={(preco) =>
                alterar((i) => ({
                  ...i,
                  embalagens: i.embalagens.map((e) => (e.id === embalagem.id ? { ...e, preco } : e)),
                }))
              }
            />
            <button
              type="button"
              className="discreto"
              onClick={() =>
                alterar((i) => ({ ...i, embalagens: i.embalagens.filter((e) => e.id !== embalagem.id) }))
              }
            >
              Remover {recipiente} de {tamanho}
            </button>
          </div>
        );
      })}

      <NovaEmbalagem insumo={insumo} recipiente={recipiente} alterar={alterar} />

      <CampoNumero rotulo="Perda (%)" valor={insumo.perdaPct} aoMudar={(v) => alterar((i) => ({ ...i, perdaPct: v ?? Number.NaN }))} />
    </fieldset>
  );
}

function NovaEmbalagem({
  insumo,
  recipiente,
  alterar,
}: {
  insumo: Insumo;
  recipiente: string;
  alterar: (f: (i: Insumo) => Insumo) => void;
}) {
  const [tamanho, setTamanho] = useState('');
  const [preco, setPreco] = useState('');
  const [loja, setLoja] = useState('');
  const [link, setLink] = useState('');
  const [aviso, setAviso] = useState('');

  const adicionar = (e: FormEvent) => {
    e.preventDefault();
    const t = lerNumero(tamanho);
    const p = lerNumero(preco);
    if (t === null || t <= 0 || p === null) {
      setAviso('Preencha o tamanho e o preço.');
      return;
    }
    const url = link.trim() ? linkSeguro(link) : null;
    if (link.trim() && !url) {
      setAviso('O link precisa começar com http:// ou https://.');
      return;
    }
    const data = hojeIso();
    const origem = loja.trim()
      ? ({ tipo: 'loja', nome: loja.trim(), url, data } as const)
      : ({ tipo: 'digitado', data } as const);
    alterar((i) => ({
      ...i,
      embalagens: [
        ...i.embalagens,
        { id: crypto.randomUUID(), tamanho: t, preco: { centavos: Math.round(p * 100), origem } },
      ],
    }));
    setTamanho('');
    setPreco('');
    setLoja('');
    setLink('');
    setAviso('');
  };

  return (
    <details>
      <summary>Adicionar {recipiente} com preço real</summary>
      <form onSubmit={adicionar} aria-label={`Nova ${recipiente} de ${insumo.nome}`}>
        <div className="grade-curta">
          <CampoTexto rotulo={`Tamanho da ${recipiente} (${insumo.unidade})`} valor={tamanho} aoMudar={setTamanho} inputMode="decimal" autoComplete="off" />
          <CampoTexto rotulo={`Preço da ${recipiente} (R$)`} valor={preco} aoMudar={setPreco} inputMode="decimal" autoComplete="off" />
          <CampoTexto rotulo="Loja (opcional)" valor={loja} aoMudar={setLoja} />
          {loja.trim() ? (
            <CampoTexto rotulo="Link do preço (opcional)" valor={link} aoMudar={setLink} inputMode="url" />
          ) : null}
        </div>
        <button type="submit">Adicionar {recipiente}</button>
        <p role="status" className="nota">{aviso}</p>
      </form>
    </details>
  );
}
