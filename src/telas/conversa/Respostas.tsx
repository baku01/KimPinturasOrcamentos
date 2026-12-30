import { diariasDoPerfil } from '../../ajudantes';
// Um componente por tipo de pergunta. O valor entregue a `aoResponder` segue o cabeçalho de
// src/guia/perguntas.ts.
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { corDoComodo } from '../../guia/diagnostico';
import { PECAS_PADRAO, PE_DIREITO_M, REFERENCIAS, vaosPadrao } from '../../guia/medidas';
import { PARTES, marcadasDoEstado, superficiesUmidas, type Pergunta } from '../../guia/perguntas';
import type { AreaExterna, Parte, Peca, RespostasGuia, Vaos } from '../../guia/tipos';
import type { PerfilProfissional, Regiao } from '../../tipos';
import { Localizar } from '../Localizar';
import { CampoEscolha, CampoNumero, CampoTexto } from '../campos';
import { numero } from '../comum';
import { Amostras, Contador, Escolhas, Formulario } from './Controles';
import { tintaDe } from './cores';
import { Desenho } from './Desenho';
import { MostraDaParte, MostraDeCor, MostraDeParede, MostraDeTamanho } from './Mostras';

export interface PropsDaPergunta {
  p: Pergunta;
  g: RespostasGuia;
  regiao: Regiao | null;
  perfil: PerfilProfissional;
  respondida: boolean; // está sendo mudada: os campos começam com o que vale
  aoResponder: (valor: unknown) => void;
  aoPerfil: (mudanca: Partial<PerfilProfissional>) => void;
  aoRegiao: (regiao: Regiao) => void;
}

const emReais = (centavos: number | null): number | null =>
  centavos === null ? null : centavos / 100;
const emCentavos = (reais: number | null): number | null =>
  reais === null ? null : Math.round(reais * 100);
const positivo = (x: number | null): x is number => x !== null && x > 0;

/** O diagnóstico do cômodo ou da área; sem alvo, o geral. */
const diagnosticoDe = (g: RespostasGuia, alvo: string | undefined) =>
  alvo === undefined
    ? g.paredes
    : (g.comodos.find((c) => c.id === alvo)?.diagnostico ??
      g.externas.find((a) => a.id === alvo)?.diagnostico);

/** O que está marcado hoje nas perguntas de escolha. */
function marcadasDe(p: Pergunta, g: RespostasGuia): string[] {
  const [nome] = p.id.split(':');
  const comodo = g.comodos.find((c) => c.id === p.alvo);
  const d = diagnosticoDe(g, p.alvo);
  const um = (valor: string | null | undefined): string[] => (valor ? [valor] : []);

  switch (nome) {
    case 'imovel':
      return um(g.imovel);
    case 'elementos':
      return g.elementos;
    case 'azulejo':
      return comodo ? [String(comodo.azulejoAteM ?? 0)] : [];
    case 'estado':
      return marcadasDoEstado(d);
    case 'teto':
      return um(p.alvo === undefined ? g.teto : comodo?.teto);
    case 'cor':
      return um(d?.cor);
    case 'diferente':
      return g.comodos.filter((c) => c.diagnostico).map((c) => c.id);
    case 'moveis':
      return um(g.moveis);
    case 'proteger':
      return g.protegerPiso === null ? [] : [g.protegerPiso ? 'sim' : 'nao'];
    case 'execucao':
      return um(g.execucao);
    case 'modalidade':
      return um(g.modalidade);
    case 'materiais':
      return um(g.materiais);
    case 'conserto-umidade':
      if (p.tipo === 'uma') return [g.consertoAntes ? 'sim' : 'nao'];
      return superficiesUmidas(g).filter((x) => x.vai).map((x) => x.chave);
    default:
      return [];
  }
}

/** Estado da parede e do teto e troca de cor se escolhem por amostra, e não por ícone. */
function mostraDe(p: Pergunta): ((valor: string) => ReactNode) | undefined {
  const [nome] = p.id.split(':');
  if (nome === 'estado' || nome === 'teto') return (valor) => <MostraDeParede valor={valor} />;
  if (nome === 'cor') return (valor) => <MostraDeCor valor={valor} />;
  return undefined;
}

export function Resposta(props: PropsDaPergunta) {
  const { p, g, respondida } = props;
  switch (p.tipo) {
    case 'uma':
      return (
        <Escolhas
          opcoes={p.opcoes}
          marcadas={respondida ? marcadasDe(p, g) : null}
          aoTocar={props.aoResponder}
          desenho={mostraDe(p)}
        />
      );
    case 'varias':
      return <Varias {...props} />;
    case 'contadores':
      return p.id === 'perfil-ajudante' ? <Ajudante {...props} /> : <Comodos {...props} />;
    case 'dinheiro':
      return p.id === 'perfil-diaria' ? <Diaria {...props} /> : <Gastos {...props} />;
    case 'tamanho':
      return <TamanhoDoComodo {...props} />;
    case 'vaos':
      return <PortasEJanelas {...props} />;
    case 'partes':
      return <Partes {...props} />;
    case 'horas':
      return <Horas {...props} />;
    case 'numero':
      if (p.id === 'andaime') return <Andaime {...props} />;
      if (p.id === 'piso' || p.id.startsWith('piso:')) return <Piso {...props} />;
      return (
        <Escolhas
          opcoes={p.opcoes}
          marcadas={respondida ? marcadasDe(p, g) : null}
          aoTocar={props.aoResponder}
        />
      );
    case 'area':
      return <Area {...props} />;
    case 'peca':
      return <Pecas {...props} />;
    case 'regiao':
      return <Cidade {...props} />;
    case 'cor':
      return <CorNova {...props} />;
  }
}

function Varias({ p, g, respondida, aoResponder }: PropsDaPergunta) {
  const [marcadas, setMarcadas] = useState(() => (respondida ? marcadasDe(p, g) : []));
  const tocar = (valor: string) =>
    setMarcadas((atuais) =>
      atuais.includes(valor) ? atuais.filter((x) => x !== valor) : [...atuais, valor],
    );
  const naOrdem = p.opcoes.map((o) => o.valor).filter((v) => marcadas.includes(v));
  // Nestas, não marcar nada também é uma resposta.
  const vazio = p.id === 'diferente' ? 'Todos iguais' : p.id === 'conserto-umidade' ? 'Nenhuma' : null;
  return (
    <Formulario
      pode={p.opcional || vazio !== null || naOrdem.length > 0}
      rotulo={vazio !== null && naOrdem.length === 0 ? vazio : 'Continuar'}
      aoEnviar={() => aoResponder(naOrdem)}
    >
      <Escolhas opcoes={p.opcoes} marcadas={marcadas} aoTocar={tocar} desenho={mostraDe(p)} />
    </Formulario>
  );
}

function Comodos({ p, g, aoResponder }: PropsDaPergunta) {
  const [quantos, setQuantos] = useState(() => {
    const contagem: Record<string, number> = {};
    for (const c of g.comodos) contagem[c.tipo] = (contagem[c.tipo] ?? 0) + 1;
    return contagem;
  });
  const total = Object.values(quantos).reduce((soma, n) => soma + n, 0);
  return (
    <Formulario pode={total > 0} aoEnviar={() => aoResponder(quantos)}>
      <div>
        {p.opcoes.map((o) => (
          <Contador
            key={o.valor}
            rotulo={o.rotulo}
            icone={o.icone}
            valor={quantos[o.valor] ?? 0}
            aoMudar={(n) => setQuantos((atual) => ({ ...atual, [o.valor]: n }))}
          />
        ))}
      </div>
    </Formulario>
  );
}

function Ajudante({ perfil, aoPerfil }: PropsDaPergunta) {
  const [quantos, setQuantos] = useState(perfil.ajudantes);
  const [valores, setValores] = useState(() => diariasDoPerfil(perfil, 10));
  return (
    <Formulario
      pode={valores.slice(0, quantos).every(positivo)}
      rotulo={quantos === 0 ? 'Trabalho sozinho' : 'Continuar'}
      aoEnviar={() => aoPerfil({ ajudantes: quantos, diariaAjudante: valores[0] ?? null, diariasAjudantes: valores.slice(0, quantos) })}
    >
      <Contador rotulo="Ajudante" icone="pintor" valor={quantos} aoMudar={setQuantos} maximo={10} />
      {valores.slice(0, quantos).map((valor, i) => (
        <CampoNumero
          key={i}
          rotulo={quantos === 1 ? 'Diária de cada ajudante (R$)' : `Diária do ajudante ${i + 1} (R$)`}
          valor={emReais(valor)}
          casas={2}
          reais
          aoMudar={(v) => setValores(antes => antes.map((x, j) => i === j ? emCentavos(v) : x))}
          descricao={i === 0 ? 'Informe a diária de cada ajudante.' : undefined}
        />
      ))}
    </Formulario>
  );
}

function Diaria({ perfil, aoPerfil }: PropsDaPergunta) {
  const [diaria, setDiaria] = useState(perfil.diaria);
  return (
    <Formulario pode={positivo(diaria)} aoEnviar={() => aoPerfil({ diaria })}>
      <CampoNumero
        rotulo="Por dia de trabalho (R$)"
        valor={emReais(diaria)}
        casas={2}
        reais
        aoMudar={(v) => setDiaria(emCentavos(v))}
      />
    </Formulario>
  );
}

function Gastos({ perfil, aoPerfil }: PropsDaPergunta) {
  const [conducao, setConducao] = useState(perfil.transporteDia);
  const [comida, setComida] = useState(perfil.alimentacaoDia);
  return (
    <Formulario
      pode
      aoEnviar={() => aoPerfil({ transporteDia: conducao, alimentacaoDia: comida })}
    >
      <div className="grade-curta">
        <CampoNumero
          rotulo="Condução por dia (R$)"
          valor={conducao / 100}
          casas={2}
          reais
          zeroVazio
          aoMudar={(v) => setConducao(emCentavos(v) ?? 0)}
        />
        <CampoNumero
          rotulo="Comida por dia (R$)"
          descricao="Opcional. Some apenas as refeições que você paga."
          valor={comida / 100}
          casas={2}
          reais
          zeroVazio
          aoMudar={(v) => setComida(emCentavos(v) ?? 0)}
        />
      </div>
    </Formulario>
  );
}

const JEITOS: [NonNullable<RespostasGuia['jeitoDeMedir']>, string][] = [
  ['olho', 'No olho'],
  ['medidas', 'Tenho as medidas'],
  ['direto', 'Sei os m²'],
];

function TamanhoDoComodo(props: PropsDaPergunta) {
  const { p, g } = props;
  const atual = g.comodos.find((c) => c.id === p.alvo)?.tamanho;
  // O do cômodo; sem ele, o último usado; sem nenhum, no olho.
  const [jeito, setJeito] = useState(atual?.modo ?? g.jeitoDeMedir ?? 'olho');
  return (
    <>
      <div className="segmentado" role="group" aria-label="Outro jeito de medir">
        {JEITOS.map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            aria-pressed={jeito === valor}
            onClick={() => setJeito(valor)}
          >
            {rotulo}
          </button>
        ))}
      </div>
      {jeito === 'olho' ? (
        <NoOlho {...props} />
      ) : jeito === 'direto' ? (
        <EmMetrosQuadrados {...props} />
      ) : (
        <Medidas {...props} />
      )}
    </>
  );
}

function Medidas({ p, g, aoResponder }: PropsDaPergunta) {
  const t = g.comodos.find((c) => c.id === p.alvo)?.tamanho;
  const atual = t?.modo === 'medidas' ? t : null;
  const [comprimentoM, setComprimento] = useState(atual?.comprimentoM ?? null);
  const [larguraM, setLargura] = useState(atual?.larguraM ?? null);
  const [alturaM, setAltura] = useState<number | null>(atual?.alturaM ?? PE_DIREITO_M);
  const [mediu, setMediu] = useState(atual !== null && !atual.alturaSuposta);
  return (
    <Formulario
      pode={positivo(comprimentoM) && positivo(larguraM) && positivo(alturaM)}
      aoEnviar={() => aoResponder({
        modo: 'medidas', comprimentoM, larguraM, alturaM, ...(mediu ? {} : { alturaSuposta: true }),
      })}
    >
      <div className="grade-curta">
        <CampoNumero rotulo="Comprimento (m)" valor={comprimentoM} casas={2} aoMudar={setComprimento} />
        <CampoNumero rotulo="Largura (m)" valor={larguraM} casas={2} aoMudar={setLargura} />
        <CampoNumero
          rotulo="Altura (m)"
          valor={alturaM}
          casas={2}
          aoMudar={(v) => {
            setAltura(v);
            if (v !== alturaM) setMediu(true);
          }}
        />
      </div>
      <label className="marcar">
        <input type="checkbox" checked={mediu} onChange={(e) => setMediu(e.target.checked)} />
        <span>Medi a altura</span>
      </label>
      {mediu ? null : (
        <p className="nota">Sem medir, o orçamento sai como preliminar.</p>
      )}
    </Formulario>
  );
}

function EmMetrosQuadrados({ p, g, aoResponder }: PropsDaPergunta) {
  const t = g.comodos.find((c) => c.id === p.alvo)?.tamanho;
  const atual = t?.modo === 'direto' ? t : null;
  const [paredesM2, setParedes] = useState(atual?.paredesM2 ?? null);
  const [tetoM2, setTeto] = useState(atual?.tetoM2 ?? null);
  const paredes = g.elementos.includes('paredes-internas');
  const teto = g.elementos.includes('tetos');
  const piso = g.elementos.includes('pisos');
  const rotulo = teto && piso ? 'Teto e piso (m²)' : piso ? 'Piso (m²)' : 'Teto (m²)';
  return (
    <Formulario
      pode={(!paredes || positivo(paredesM2)) && (!(teto || piso) || positivo(tetoM2))}
      aoEnviar={() =>
        aoResponder({
          modo: 'direto',
          paredesM2: paredes ? paredesM2 : null,
          tetoM2: teto || piso ? tetoM2 : null,
        })
      }
    >
      <div className="grade-curta">
        {paredes ? (
          <CampoNumero rotulo="Paredes (m²)" valor={paredesM2} casas={2} aoMudar={setParedes} />
        ) : null}
        {teto || piso ? (
          <CampoNumero rotulo={rotulo} valor={tetoM2} casas={2} aoMudar={setTeto} />
        ) : null}
      </div>
      <p className="nota">Informe a área que vai ser pintada, já sem portas e janelas.</p>
    </Formulario>
  );
}

function NoOlho({ p, g, aoResponder }: PropsDaPergunta) {
  const t = g.comodos.find((c) => c.id === p.alvo)?.tamanho;
  const atual = t?.modo === 'olho' ? t : null;
  const referencia = REFERENCIAS.find((x) => x.id === atual?.referencia);
  const opcoes = p.opcoes.map((o) => {
    const x = REFERENCIAS.find((ref) => ref.id === o.valor);
    return x ? { ...o, ajuda: `${numero(x.comprimentoM)} × ${numero(x.larguraM)} m` } : o;
  });
  const maiorM = Math.max(
    ...REFERENCIAS.filter((x) => p.opcoes.some((o) => o.valor === x.id)).flatMap((x) => [
      x.comprimentoM,
      x.larguraM,
    ]),
  );
  return (
    <>
      <Escolhas
        opcoes={opcoes}
        desenho={(valor) => {
          const x = REFERENCIAS.find((ref) => ref.id === valor);
          return x ? (
            <MostraDeTamanho comprimentoM={x.comprimentoM} larguraM={x.larguraM} maiorM={maiorM} />
          ) : null;
        }}
        marcadas={atual ? [atual.referencia] : null}
        aoTocar={(valor) =>
          aoResponder({
            modo: 'olho',
            referencia: valor,
            // Tocar de novo na mesma não desfaz o ajuste das medidas.
            ...(valor === atual?.referencia && atual.ajuste ? { ajuste: atual.ajuste } : {}),
          })
        }
      />
      {referencia ? (
        <Ajuste
          referencia={referencia.id}
          inicial={
            atual?.ajuste ?? {
              comprimentoM: referencia.comprimentoM,
              larguraM: referencia.larguraM,
              alturaM: PE_DIREITO_M,
              alturaSuposta: true,
            }
          }
          aoResponder={aoResponder}
        />
      ) : (
        <p className="nota">Depois de escolher, dá para ajustar as medidas em “Mudar”.</p>
      )}
    </>
  );
}

function Ajuste({
  referencia,
  inicial,
  aoResponder,
}: {
  referencia: string;
  inicial: { comprimentoM: number; larguraM: number; alturaM: number; alturaSuposta?: true };
  aoResponder: (valor: unknown) => void;
}) {
  const [comprimentoM, setComprimento] = useState<number | null>(inicial.comprimentoM);
  const [larguraM, setLargura] = useState<number | null>(inicial.larguraM);
  const [alturaM, setAltura] = useState<number | null>(inicial.alturaM);
  return (
    <details>
      <summary>Ajustar as medidas</summary>
      <Formulario
        pode={positivo(comprimentoM) && positivo(larguraM) && positivo(alturaM)}
        rotulo="Usar estas medidas"
        aoEnviar={() =>
          aoResponder({ modo: 'olho', referencia, ajuste: {
            comprimentoM, larguraM, alturaM,
            ...(inicial.alturaSuposta && alturaM === inicial.alturaM ? { alturaSuposta: true } : {}),
          } })
        }
      >
        <div className="grade-curta">
          <CampoNumero rotulo="Comprimento (m)" valor={comprimentoM} casas={2} aoMudar={setComprimento} />
          <CampoNumero rotulo="Largura (m)" valor={larguraM} casas={2} aoMudar={setLargura} />
          <CampoNumero rotulo="Altura (m)" valor={alturaM} casas={2} aoMudar={setAltura} />
        </div>
      </Formulario>
    </details>
  );
}

function PortasEJanelas({ p, g, aoResponder }: PropsDaPergunta) {
  const comodo = g.comodos.find((c) => c.id === p.alvo);
  const inicial = comodo ?? vaosPadrao('outro');
  const [portas, setPortas] = useState<Vaos>(inicial.portas);
  const [janelas, setJanelas] = useState<Vaos>(inicial.janelas);
  const grupos = [
    { nome: 'Portas', de: 'da porta', icone: 'porta', vao: portas, mudar: setPortas },
    { nome: 'Janelas', de: 'da janela', icone: 'janela', vao: janelas, mudar: setJanelas },
  ];
  const completos = grupos.every(
    ({ vao }) => vao.quantidade === 0 || (vao.larguraM > 0 && vao.alturaM > 0),
  );
  return (
    <Formulario pode={completos} aoEnviar={() => aoResponder({ portas, janelas })}>
      <div>
        {grupos.map(({ nome, icone, vao, mudar }) => (
          <Contador
            key={nome}
            rotulo={nome}
            icone={icone}
            valor={vao.quantidade}
            aoMudar={(quantidade) => mudar({ ...vao, quantidade })}
          />
        ))}
      </div>
      <details>
        <summary>Ajustar o tamanho delas</summary>
        {grupos.map(({ nome, de, vao, mudar }) => (
          <div key={nome} className="grade-curta">
            <CampoNumero
              rotulo={`Largura ${de} (m)`}
              valor={vao.larguraM}
              casas={2}
              zeroVazio
              aoMudar={(v) => mudar({ ...vao, larguraM: v ?? 0 })}
            />
            <CampoNumero
              rotulo={`Altura ${de} (m)`}
              valor={vao.alturaM}
              casas={2}
              zeroVazio
              aoMudar={(v) => mudar({ ...vao, alturaM: v ?? 0 })}
            />
          </div>
        ))}
      </details>
    </Formulario>
  );
}

function Partes({ p, g, respondida, aoResponder }: PropsDaPergunta) {
  const [escolhidas, setEscolhidas] = useState(() => {
    const atuais: Record<string, string> = {};
    if (!respondida) return atuais;
    if (p.id.startsWith('parte-teto')) {
      const comodo = g.comodos.find((c) => c.id === p.alvo);
      const parte = p.alvo === undefined ? g.tetoParte : comodo?.tetoParte;
      if (parte !== undefined) for (const o of p.opcoes) atuais[o.valor] = String(parte);
    } else {
      for (const c of diagnosticoDe(g, p.alvo)?.condicoes ?? []) {
        atuais[c.condicao] = String(c.parte);
      }
    }
    return atuais;
  });
  const enviar = () => {
    const partes: Record<string, Parte> = {};
    for (const o of p.opcoes) {
      const valor = escolhidas[o.valor];
      if (valor) partes[o.valor] = valor === 'pontos' ? 'pontos' : (Number(valor) as Parte);
    }
    aoResponder(partes);
  };
  return (
    <Formulario pode={p.opcoes.every((o) => escolhidas[o.valor])} aoEnviar={enviar}>
      {p.opcoes.map((o) => (
        <fieldset key={o.valor}>
          <legend>{o.rotulo}</legend>
          <div className="atalhos">
            {PARTES.map((parte) => (
              <button
                key={parte.valor}
                type="button"
                aria-pressed={escolhidas[o.valor] === parte.valor}
                className="com-icone"
                onClick={() => setEscolhidas((atual) => ({ ...atual, [o.valor]: parte.valor }))}
              >
                <MostraDaParte valor={parte.valor} />
                {parte.rotulo}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
    </Formulario>
  );
}

function Horas({ p, g, aoResponder }: PropsDaPergunta) {
  const [horas, setHoras] = useState(p.id === 'horas-moveis' ? g.horasMoveis : g.horasBuracos);
  return (
    <>
      <Formulario pode={positivo(horas)} aoEnviar={() => aoResponder(horas)}>
        <CampoNumero rotulo="Horas" valor={horas} casas={1} aoMudar={setHoras} />
      </Formulario>
      <button type="button" className="discreto" onClick={() => aoResponder(null)}>
        Não sei agora
      </button>
    </>
  );
}

function Andaime({ p, g, respondida, aoResponder }: PropsDaPergunta) {
  const atual = g.andaime !== null && g.andaime !== 'nao' ? g.andaime : null;
  const [sim, setSim] = useState(atual !== null);
  const [alturaM, setAltura] = useState(atual?.alturaM ?? null);
  const [meses, setMeses] = useState<number | null>(atual?.meses ?? 1);
  // Na fachada o andaime é cobrado pela área; no resto, pela altura.
  const fachada = g.externas.some((a) => a.elemento === 'fachada');
  const marcada = respondida || sim ? [sim ? 'sim' : 'nao'] : null;
  return (
    <>
      <Escolhas
        opcoes={p.opcoes}
        marcadas={marcada}
        aoTocar={(valor) => (valor === 'sim' ? setSim(true) : aoResponder('nao'))}
      />
      {sim ? (
        <Formulario
          pode={positivo(meses) && (fachada || positivo(alturaM))}
          aoEnviar={() => aoResponder({ alturaM: fachada ? null : alturaM, meses })}
        >
          <div className="grade-curta">
            {fachada ? null : (
              <CampoNumero rotulo="Altura do andaime (m)" valor={alturaM} casas={2} aoMudar={setAltura} />
            )}
            <CampoNumero rotulo="Meses de aluguel" valor={meses} casas={1} aoMudar={setMeses} />
          </div>
        </Formulario>
      ) : null}
    </>
  );
}

function Piso({ p, g, aoResponder }: PropsDaPergunta) {
  const comodo = g.comodos.find((c) => c.id === p.alvo);
  const [area, setArea] = useState(comodo ? (comodo.pisoM2 ?? null) : g.pisoM2);
  return (
    <Formulario pode={positivo(area)} aoEnviar={() => aoResponder(area)}>
      <CampoNumero rotulo={comodo ? 'Área do chão (m²)' : 'Área do piso (m²)'} valor={area} casas={2} aoMudar={setArea} />
    </Formulario>
  );
}

function Area({ p, g, aoResponder }: PropsDaPergunta) {
  const atual = g.externas.find((a) => a.id === p.alvo);
  const outra = atual?.elemento === 'outros';
  const [nome, setNome] = useState(atual?.nome ?? '');
  const [material, setMaterial] = useState(atual?.material === undefined ? 'alvenaria' : atual.material);
  const [estadoPeca, setEstadoPeca] = useState<Peca['estado']>(atual?.estadoPeca ?? 'boa');
  const [acabamento, setAcabamento] = useState<Peca['acabamento']>(atual?.acabamento ?? 'esmalte');
  const [larguraM, setLargura] = useState(atual?.larguraM ?? null);
  const [alturaM, setAltura] = useState(atual?.alturaM ?? null);
  const [areaM2, setArea] = useState(atual?.areaM2 ?? null);
  const medidasValidas = positivo(areaM2) || (areaM2 === null && positivo(larguraM) && positivo(alturaM));
  return (
    <Formulario
      pode={medidasValidas && (!outra || (!!nome.trim() && material !== null))}
      aoEnviar={() => aoResponder({
        larguraM, alturaM, areaM2,
        ...(outra ? { nome: nome.trim(), material, estadoPeca, acabamento } : {}),
      })}
    >
      {outra ? (
        <>
          <CampoTexto rotulo="O que é?" valor={nome} maxLength={100} aoMudar={setNome} />
          <CampoEscolha rotulo="Material" valor={material ?? ''} aoMudar={(v) => {
            const novo = v as NonNullable<AreaExterna['material']> | '';
            setMaterial(novo || null);
            if (novo !== 'ferro' && estadoPeca === 'ferrugem') setEstadoPeca('ruim');
            if (novo === 'ferro') setAcabamento('esmalte');
          }}>
            <option value="">Escolha</option>
            <option value="alvenaria">Alvenaria</option>
            <option value="ferro">Ferro</option>
            <option value="madeira">Madeira</option>
          </CampoEscolha>
          {material === 'ferro' || material === 'madeira' ? (
            <EstadoEAcabamento
              material={material} estado={estadoPeca} acabamento={acabamento}
              aoEstado={setEstadoPeca} aoAcabamento={setAcabamento}
            />
          ) : null}
        </>
      ) : null}
      <div className="grade-curta">
        <CampoNumero rotulo="Largura (m)" valor={larguraM} casas={2} aoMudar={setLargura} />
        <CampoNumero rotulo="Altura (m)" valor={alturaM} casas={2} aoMudar={setAltura} />
        <CampoNumero rotulo="Ou a área (m²)" valor={areaM2} casas={2} aoMudar={setArea} />
      </div>
    </Formulario>
  );
}

const FORMAS: Record<Peca['elemento'], [Peca['forma'], string][]> = {
  portas: [
    ['com-batente', 'Com batente'],
    ['sem-batente', 'Só a folha, sem batente'],
    ['veneziana', 'Veneziana'],
  ],
  janelas: [
    ['veneziana', 'Veneziana'],
    ['com-batente', 'Lisa, com batente'],
    ['sem-batente', 'Lisa, sem batente'],
  ],
  grades: [
    ['vazada', 'Vazada'],
    ['chapa', 'Chapa fechada'],
  ],
  portoes: [
    ['chapa', 'Chapa fechada'],
    ['vazada', 'Vazado (grade)'],
  ],
};

function Opcoes<T extends string>({
  legenda,
  opcoes,
  valor,
  aoMudar,
}: {
  legenda: string;
  opcoes: readonly (readonly [T, string])[];
  valor: T;
  aoMudar: (valor: T) => void;
}) {
  const nome = useId();
  return (
    <fieldset className="cartao-grupo">
      <legend>{legenda}</legend>
      <div className="segmentado">
        {opcoes.map(([opcao, rotulo]) => (
          <label key={opcao}>
            <input type="radio" name={nome} checked={valor === opcao} onChange={() => aoMudar(opcao)} />
            <span>{rotulo}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Pecas({ p, g, aoResponder }: PropsDaPergunta) {
  const elemento = p.alvo as Peca['elemento'];
  const [lotes, setLotes] = useState<Peca[]>(() => {
    const atuais = g.pecas.filter((x) => x.elemento === elemento);
    if (atuais.length) return atuais;
    return [{
      ...PECAS_PADRAO[elemento],
      id: `${elemento}-1`,
      elemento,
      quantidade: 1,
      estado: 'boa',
      acabamento: 'esmalte',
    }];
  });
  const pode = lotes.every((x) => x.quantidade > 0 && positivo(x.larguraM) && positivo(x.alturaM));

  return (
    <Formulario pode={pode} aoEnviar={() => aoResponder(lotes)}>
      {lotes.map((lote, i) => {
        const campos = (
          <CamposDoLote
            key={lote.id}
            lote={lote}
            mudar={(dados) => setLotes((atuais) => editarLote(atuais, lote.id, dados))}
          />
        );
        return lotes.length === 1 ? campos : (
          <fieldset key={lote.id} className="campos">
            <legend>Lote {i + 1}</legend>
            {campos}
          </fieldset>
        );
      })}
    </Formulario>
  );
}

export function editarLote(lotes: Peca[], id: string, dados: Partial<Peca>): Peca[] {
  return lotes.map((lote) => {
    if (lote.id !== id) return lote;
    const novo = { ...lote, ...dados };
    if (novo.material === 'ferro') novo.acabamento = 'esmalte';
    else if (novo.estado === 'ferrugem') novo.estado = 'ruim';
    return novo;
  });
}

function EstadoEAcabamento({
  material, estado, acabamento, aoEstado, aoAcabamento,
}: Pick<Peca, 'material' | 'estado' | 'acabamento'> & {
  aoEstado: (estado: Peca['estado']) => void;
  aoAcabamento: (acabamento: Peca['acabamento']) => void;
}) {
  const estados: [Peca['estado'], string][] = [
    ['nova', 'Nova'],
    ['boa', 'Boa'],
    ['ruim', 'Ruim'],
    ...(material === 'ferro' ? [['ferrugem', 'Com ferrugem'] as [Peca['estado'], string]] : []),
  ];

  return (
    <>
      <Opcoes legenda="Como está" opcoes={estados} valor={estado} aoMudar={aoEstado} />
      {material === 'madeira' ? (
        <Opcoes
          legenda="Acabamento"
          opcoes={[
            ['esmalte', 'Esmalte'],
            ['verniz', 'Verniz'],
          ]}
          valor={acabamento}
          aoMudar={aoAcabamento}
        />
      ) : null}
    </>
  );
}

function CamposDoLote({ lote, mudar }: { lote: Peca; mudar: (dados: Partial<Peca>) => void }) {
  const { elemento, quantidade, larguraM, alturaM, material, forma, estado, acabamento } = lote;
  return (
    <>
      <Contador
        rotulo="Quantidade"
        valor={quantidade}
        aoMudar={(quantidade) => mudar({ quantidade })}
        maximo={50}
      />
      <div className="grade-curta">
        <CampoNumero
          rotulo="Largura (m)"
          valor={larguraM}
          casas={2}
          zeroVazio
          aoMudar={(v) => mudar({ larguraM: v ?? 0 })}
        />
        <CampoNumero
          rotulo="Altura (m)"
          valor={alturaM}
          casas={2}
          zeroVazio
          aoMudar={(v) => mudar({ alturaM: v ?? 0 })}
        />
      </div>
      <Opcoes
        legenda="Material"
        opcoes={[
          ['madeira', 'Madeira'],
          ['ferro', 'Ferro'],
        ]}
        valor={material}
        aoMudar={(material) => mudar({ material })}
      />
      <CampoEscolha rotulo="Formato" valor={forma} aoMudar={(v) => mudar({ forma: v as Peca['forma'] })}>
        {FORMAS[elemento].map(([valor, rotulo]) => (
          <option key={valor} value={valor}>
            {rotulo}
          </option>
        ))}
      </CampoEscolha>
      <EstadoEAcabamento
        material={material} estado={estado} acabamento={acabamento}
        aoEstado={(estado) => mudar({ estado })}
        aoAcabamento={(acabamento) => mudar({ acabamento })}
      />
    </>
  );
}

function CorNova({ p, g, aoResponder }: PropsDaPergunta) {
  const area = g.externas.find((a) => a.id === p.alvo);
  // As paredes em geral aparecem no desenho do primeiro cômodo.
  const comodo = p.alvo === undefined ? g.comodos[0] : g.comodos.find((c) => c.id === p.alvo);
  const paredes = area !== undefined || g.elementos.includes('paredes-internas');
  // `livre`: o nome foi escrito à mão, e fica no campo mesmo que seja o de uma amostra.
  const [{ nome, livre }, setCor] = useState(() => {
    // Do cômodo do alvo (ou do único que há) vale a cor que ele mostra hoje.
    const dele = p.alvo !== undefined || g.comodos.length === 1;
    const atual = (dele && comodo ? corDoComodo(g, comodo) : diagnosticoDe(g, p.alvo)?.corNova) ?? '';
    return { nome: atual, livre: atual !== '' && tintaDe(atual) === undefined };
  });
  return (
    <Formulario pode aoEnviar={() => aoResponder(nome)}>
      <Desenho
        fachada={area !== undefined}
        parede={paredes ? 2 : 0}
        teto={paredes ? 0 : 2}
        portas={comodo?.portas.quantidade ?? 0}
        janelas={comodo?.janelas.quantidade ?? 0}
        cor={tintaDe(nome)}
      />
      <Amostras
        nomes={p.opcoes.map((o) => o.valor)}
        marcada={nome || 'Definir depois'}
        aoTocar={(escolhida) => setCor({ nome: escolhida, livre: false })}
      />
      <CampoTexto
        rotulo="Ou escreva o nome da cor"
        valor={livre ? nome : ''}
        aoMudar={(escrito) => setCor({ nome: escrito, livre: true })}
      />
    </Formulario>
  );
}

function Cidade({ regiao, aoRegiao }: PropsDaPergunta) {
  return (
    <div>
      {regiao ? (
        <button type="button" className="principal largo" onClick={() => aoRegiao(regiao)}>
          Continuar com {regiao.cidade} - {regiao.uf}
        </button>
      ) : null}
      <Localizar
        atual={regiao}
        semPosicao="Cidade guardada, sem posição no mapa."
        aoEscolher={(nova) => aoRegiao(nova)}
      />
    </div>
  );
}
