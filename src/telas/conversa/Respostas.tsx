// Um componente por tipo de pergunta. O valor entregue a `aoResponder` segue o cabeçalho de
// src/guia/perguntas.ts.
import { useState } from 'react';
import { PECAS_PADRAO, PE_DIREITO_M, REFERENCIAS, vaosPadrao } from '../../guia/medidas';
import { PARTES, type Pergunta } from '../../guia/perguntas';
import type { Parte, Peca, RespostasGuia, Vaos } from '../../guia/tipos';
import type { PerfilProfissional, Regiao } from '../../tipos';
import { Localizar } from '../Localizar';
import { CampoEscolha, CampoNumero } from '../campos';
import { numero } from '../comum';
import { Contador, Escolhas, Formulario } from './Controles';

export interface PropsDaPergunta {
  p: Pergunta;
  g: RespostasGuia;
  regiao: Regiao | null;
  perfil: PerfilProfissional;
  respondida: boolean; // está sendo mudada: os campos começam com o que vale
  aoResponder: (valor: unknown) => void;
  aoPerfil: (perfil: PerfilProfissional) => void;
  aoRegiao: (regiao: Regiao) => void;
}

const emReais = (centavos: number | null): number | null =>
  centavos === null ? null : centavos / 100;
const emCentavos = (reais: number | null): number | null =>
  reais === null ? null : Math.round(reais * 100);
const positivo = (x: number | null): x is number => x !== null && x > 0;

/** O que está marcado hoje nas perguntas de escolha. */
function marcadasDe(p: Pergunta, g: RespostasGuia): string[] {
  const [nome] = p.id.split(':');
  const comodo = g.comodos.find((c) => c.id === p.alvo);
  const d =
    p.alvo === undefined
      ? g.paredes
      : (comodo?.diagnostico ?? g.externas.find((a) => a.id === p.alvo)?.diagnostico);
  const um = (valor: string | null | undefined): string[] => (valor ? [valor] : []);

  switch (nome) {
    case 'imovel':
      return um(g.imovel);
    case 'elementos':
      return g.elementos;
    case 'medir':
      return um(g.jeitoDeMedir);
    case 'azulejo':
      return comodo ? [String(comodo.azulejoAteM ?? 0)] : [];
    case 'estado':
      return d?.condicoes.map((c) => c.condicao) ?? [];
    case 'acabamento': {
      const marcados = [...(d?.brilho ? ['brilho'] : []), ...(d?.liso ? ['liso'] : [])];
      return marcados.length > 0 ? marcados : ['nenhum'];
    }
    case 'teto':
      return um(g.teto);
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
    case 'materiais':
      return um(g.materiais);
    case 'conserto-umidade':
      return [g.consertoAntes ? 'sim' : 'nao'];
    default:
      return [];
  }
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
      if (p.id === 'piso') return <Piso {...props} />;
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
  }
}

function Varias({ p, g, respondida, aoResponder }: PropsDaPergunta) {
  const [marcadas, setMarcadas] = useState(() => (respondida ? marcadasDe(p, g) : []));
  const tocar = (valor: string) =>
    setMarcadas((atuais) => {
      if (atuais.includes(valor)) return atuais.filter((x) => x !== valor);
      // "Nenhum dos dois" não anda junto com os outros.
      return valor === 'nenhum' ? [valor] : [...atuais.filter((x) => x !== 'nenhum'), valor];
    });
  const naOrdem = p.opcoes.map((o) => o.valor).filter((v) => marcadas.includes(v));
  return (
    <Formulario
      pode={p.opcional || naOrdem.length > 0}
      rotulo={p.id === 'diferente' && naOrdem.length === 0 ? 'Todos iguais' : 'Continuar'}
      aoEnviar={() => aoResponder(naOrdem)}
    >
      <Escolhas opcoes={p.opcoes} marcadas={marcadas} aoTocar={tocar} />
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
  const [diaria, setDiaria] = useState(perfil.diariaAjudante);
  return (
    <Formulario
      pode
      rotulo={quantos === 0 ? 'Trabalho sozinho' : 'Continuar'}
      aoEnviar={() => aoPerfil({ ...perfil, ajudantes: quantos, diariaAjudante: diaria })}
    >
      <Contador rotulo="Ajudante" icone="pintor" valor={quantos} aoMudar={setQuantos} maximo={10} />
      {quantos > 0 ? (
        <CampoNumero
          rotulo="Diária de cada ajudante (R$)"
          valor={emReais(diaria)}
          casas={2}
          reais
          aoMudar={(v) => setDiaria(emCentavos(v))}
          descricao="Sem a diária, o preço fica parcial."
        />
      ) : null}
    </Formulario>
  );
}

function Diaria({ perfil, aoPerfil }: PropsDaPergunta) {
  const [diaria, setDiaria] = useState(perfil.diaria);
  return (
    <Formulario pode={positivo(diaria)} aoEnviar={() => aoPerfil({ ...perfil, diaria })}>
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
      aoEnviar={() => aoPerfil({ ...perfil, transporteDia: conducao, alimentacaoDia: comida })}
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

function TamanhoDoComodo(props: PropsDaPergunta) {
  if (props.g.jeitoDeMedir === 'olho') return <NoOlho {...props} />;
  if (props.g.jeitoDeMedir === 'direto') return <EmMetrosQuadrados {...props} />;
  return <Medidas {...props} />;
}

function Medidas({ p, g, aoResponder }: PropsDaPergunta) {
  const t = g.comodos.find((c) => c.id === p.alvo)?.tamanho;
  const atual = t?.modo === 'medidas' ? t : null;
  const [comprimentoM, setComprimento] = useState(atual?.comprimentoM ?? null);
  const [larguraM, setLargura] = useState(atual?.larguraM ?? null);
  const [alturaM, setAltura] = useState<number | null>(atual?.alturaM ?? PE_DIREITO_M);
  return (
    <Formulario
      pode={positivo(comprimentoM) && positivo(larguraM) && positivo(alturaM)}
      aoEnviar={() => aoResponder({ modo: 'medidas', comprimentoM, larguraM, alturaM })}
    >
      <div className="grade-curta">
        <CampoNumero rotulo="Comprimento (m)" valor={comprimentoM} casas={2} aoMudar={setComprimento} />
        <CampoNumero rotulo="Largura (m)" valor={larguraM} casas={2} aoMudar={setLargura} />
        <CampoNumero rotulo="Altura (m)" valor={alturaM} casas={2} aoMudar={setAltura} />
      </div>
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
  return (
    <Formulario
      pode={(paredes && positivo(paredesM2)) || (teto && positivo(tetoM2))}
      aoEnviar={() =>
        aoResponder({
          modo: 'direto',
          paredesM2: paredes ? paredesM2 : null,
          tetoM2: teto ? tetoM2 : null,
        })
      }
    >
      <div className="grade-curta">
        {paredes ? (
          <CampoNumero rotulo="Paredes (m²)" valor={paredesM2} casas={2} aoMudar={setParedes} />
        ) : null}
        {teto ? <CampoNumero rotulo="Teto (m²)" valor={tetoM2} casas={2} aoMudar={setTeto} /> : null}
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
  return (
    <>
      <Escolhas
        opcoes={opcoes}
        marcadas={atual ? [atual.referencia] : null}
        aoTocar={(valor) => aoResponder({ modo: 'olho', referencia: valor })}
      />
      {referencia ? (
        <Ajuste
          referencia={referencia.id}
          inicial={
            atual?.ajuste ?? {
              comprimentoM: referencia.comprimentoM,
              larguraM: referencia.larguraM,
              alturaM: PE_DIREITO_M,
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
  inicial: { comprimentoM: number; larguraM: number; alturaM: number };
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
          aoResponder({ modo: 'olho', referencia, ajuste: { comprimentoM, larguraM, alturaM } })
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
    const d =
      p.alvo === undefined
        ? g.paredes
        : (g.comodos.find((c) => c.id === p.alvo)?.diagnostico ??
          g.externas.find((a) => a.id === p.alvo)?.diagnostico);
    const atuais: Record<string, string> = {};
    if (respondida) for (const c of d?.condicoes ?? []) atuais[c.condicao] = String(c.parte);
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
                onClick={() => setEscolhidas((atual) => ({ ...atual, [o.valor]: parte.valor }))}
              >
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

function Piso({ g, aoResponder }: PropsDaPergunta) {
  const [area, setArea] = useState(g.pisoM2);
  return (
    <Formulario pode={positivo(area)} aoEnviar={() => aoResponder(area)}>
      <CampoNumero rotulo="Área do piso (m²)" valor={area} casas={2} aoMudar={setArea} />
    </Formulario>
  );
}

function Area({ p, g, aoResponder }: PropsDaPergunta) {
  const atual = g.externas.find((a) => a.id === p.alvo);
  const [larguraM, setLargura] = useState(atual?.larguraM ?? null);
  const [alturaM, setAltura] = useState(atual?.alturaM ?? null);
  const [areaM2, setArea] = useState(atual?.areaM2 ?? null);
  return (
    <Formulario
      pode={positivo(areaM2) || (areaM2 === null && positivo(larguraM) && positivo(alturaM))}
      aoEnviar={() => aoResponder({ larguraM, alturaM, areaM2 })}
    >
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
  return (
    <fieldset>
      <legend>{legenda}</legend>
      <div className="opcoes">
        {opcoes.map(([opcao, rotulo]) => (
          <label key={opcao}>
            <input type="radio" name={legenda} checked={valor === opcao} onChange={() => aoMudar(opcao)} />
            {rotulo}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Pecas({ p, g, aoResponder }: PropsDaPergunta) {
  const elemento = p.alvo as Peca['elemento'];
  const padrao = PECAS_PADRAO[elemento];
  const atual = g.pecas.find((x) => x.elemento === elemento);
  const [quantidade, setQuantidade] = useState(atual?.quantidade ?? 1);
  const [larguraM, setLargura] = useState<number | null>(atual?.larguraM ?? padrao.larguraM);
  const [alturaM, setAltura] = useState<number | null>(atual?.alturaM ?? padrao.alturaM);
  const [material, setMaterial] = useState<Peca['material']>(atual?.material ?? padrao.material);
  const [forma, setForma] = useState<Peca['forma']>(atual?.forma ?? padrao.forma);
  const [estado, setEstado] = useState<Peca['estado']>(atual?.estado ?? 'boa');
  const [acabamento, setAcabamento] = useState<Peca['acabamento']>(atual?.acabamento ?? 'esmalte');

  const estados: [Peca['estado'], string][] = [
    ['nova', 'Nova'],
    ['boa', 'Boa'],
    ['ruim', 'Ruim'],
    ...(material === 'ferro' ? [['ferrugem', 'Com ferrugem'] as [Peca['estado'], string]] : []),
  ];
  const mudarMaterial = (novo: Peca['material']) => {
    setMaterial(novo);
    // Ferrugem só existe em ferro.
    if (novo === 'madeira' && estado === 'ferrugem') setEstado('ruim');
  };

  return (
    <Formulario
      pode={quantidade > 0 && positivo(larguraM) && positivo(alturaM)}
      aoEnviar={() =>
        aoResponder({
          quantidade,
          larguraM,
          alturaM,
          material,
          forma,
          estado,
          acabamento: material === 'ferro' ? 'esmalte' : acabamento,
        })
      }
    >
      <Contador rotulo="Quantidade" valor={quantidade} aoMudar={setQuantidade} maximo={50} />
      <div className="grade-curta">
        <CampoNumero rotulo="Largura (m)" valor={larguraM} casas={2} aoMudar={setLargura} />
        <CampoNumero rotulo="Altura (m)" valor={alturaM} casas={2} aoMudar={setAltura} />
      </div>
      <Opcoes
        legenda="Material"
        opcoes={[
          ['madeira', 'Madeira'],
          ['ferro', 'Ferro'],
        ]}
        valor={material}
        aoMudar={mudarMaterial}
      />
      <CampoEscolha rotulo="Formato" valor={forma} aoMudar={(v) => setForma(v as Peca['forma'])}>
        {FORMAS[elemento].map(([valor, rotulo]) => (
          <option key={valor} value={valor}>
            {rotulo}
          </option>
        ))}
      </CampoEscolha>
      <Opcoes legenda="Como está" opcoes={estados} valor={estado} aoMudar={setEstado} />
      {material === 'madeira' ? (
        <Opcoes
          legenda="Acabamento"
          opcoes={[
            ['esmalte', 'Esmalte'],
            ['verniz', 'Verniz'],
          ]}
          valor={acabamento}
          aoMudar={setAcabamento}
        />
      ) : null}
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
