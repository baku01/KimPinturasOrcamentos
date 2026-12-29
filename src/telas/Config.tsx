import { useEffect, useId, useLayoutEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  apagarChave,
  chaveLembrada,
  exportarDados,
  guardarChave,
  importarDados,
  lerChave,
  lerConfig,
  lerRascunho,
  obter,
  salvarConfig,
} from '../armazenamento';
import type { Config } from '../armazenamento';
import { MODELO } from '../ia';
import { baixarArquivo } from '../pdf';
import type { Prestador, Provedor } from '../tipos';
import { Localizar } from './Localizar';
import { PerfilDoDia } from './PerfilDoDia';
import { CampoEscolha, CampoNumero, CampoTexto } from './campos';
import {
  NOME_PROVEDOR,
  anunciar,
  focar,
  hojeIso,
  marcarPendenciaDeAtualizacao,
  mensagemDeErro,
  useAviso,
} from './comum';

const PROVEDORES: Provedor[] = ['anthropic', 'openai'];
const NOME_CHAVE: Record<Provedor, string> = {
  anthropic: 'Chave de API da Anthropic',
  openai: 'Chave de API da OpenAI',
};

type Veiculo = NonNullable<Config['veiculo']>;

const emCentavos = (reais: number | null) => (reais === null ? Number.NaN : Math.round(reais * 100));
const emReais = (centavos: number | undefined) =>
  centavos === undefined || Number.isNaN(centavos) ? null : centavos / 100;

export function trocarProvedor(config: Config, provedor: Provedor | null): Config {
  return config.provedor === provedor ? config : { ...config, provedor, avisoIaVisto: false };
}

/** `voltar` é o id do orçamento de onde a pessoa veio configurar o deslocamento. */
export function TelaConfig({ voltar }: { voltar: string | null }) {
  const [config, setConfig] = useState(lerConfig);
  const [temVolta] = useState(() => voltar !== null && (lerRascunho(voltar) ?? obter(voltar)) !== null);
  const [chave, atualizarChave] = useState('');
  const [lembrar, setLembrar] = useState(false);
  const [aviso, avisar] = useAviso();
  const idArquivo = useId();
  const idModelo = useId();
  const provedor = config.provedor;

  const setChave = (valor: string) => {
    marcarPendenciaDeAtualizacao('chave', valor !== '');
    atualizarChave(valor);
  };

  useLayoutEffect(() => () => marcarPendenciaDeAtualizacao('chave', false), []);

  const tentar = (acao: () => string) => {
    try {
      avisar(acao());
    } catch (erro) {
      avisar(mensagemDeErro(erro, 'Não foi possível concluir.'));
    }
  };

  const mudar = (novo: Config) => {
    setConfig(novo);
    tentar(() => {
      // Salva a cada mudança; só avisa se falhar.
      salvarConfig(novo);
      return '';
    });
  };

  useEffect(() => {
    if (voltar) focar('titulo-saida');
  }, [voltar]);

  // Em branco fica sem valor: nada é presumido sobre o veículo.
  const veiculo = (parte: Partial<Veiculo>) =>
    mudar({
      ...config,
      veiculo: {
        consumoKmPorL: Number.NaN,
        precoLitro: Number.NaN,
        outrosPorDia: Number.NaN,
        ...config.veiculo,
        ...parte,
      },
    });

  const prestador = (campo: keyof Prestador) => (valor: string) =>
    mudar({ ...config, prestador: { ...config.prestador, [campo]: valor } });

  const guardar = (e: FormEvent) => {
    e.preventDefault();
    if (!provedor || !chave.trim()) {
      avisar('Cole a chave antes de guardar.');
      return;
    }
    tentar(() => {
      guardarChave(provedor, chave, lembrar);
      setChave('');
      return lembrar ? 'Chave guardada neste aparelho.' : 'Chave guardada até fechar esta aba.';
    });
  };

  const exportar = () =>
    tentar(() => {
      const nome = `orcamentos-${hojeIso()}.json`;
      baixarArquivo(new File([exportarDados()], nome, { type: 'application/json' }));
      return 'Cópia exportada. Ela não contém chaves.';
    });

  const importar = async (e: ChangeEvent<HTMLInputElement>) => {
    const campo = e.target;
    const arquivo = campo.files?.[0];
    if (!arquivo) return;
    try {
      const { importados, ignorados } = importarDados(await arquivo.text());
      avisar(`Importados: ${importados}. Ignorados (repetidos ou inválidos): ${ignorados}.`);
    } catch (erro) {
      avisar(mensagemDeErro(erro, 'Não foi possível importar.'));
    }
    campo.value = '';
  };

  return (
    <>
      <h1 tabIndex={-1}>Configurações</h1>
      {/* Sobreposto: o que chega depois do toque não pode mudar o lugar de nada. */}
      <p role="status" className={aviso ? 'aviso flutua' : 'flutua'}>{aviso}</p>

      <section className="bloco" aria-labelledby="titulo-prestador">
        <h2 id="titulo-prestador">Seus dados</h2>
        <p className="nota">Entram nos próximos orçamentos e no PDF.</p>
        <div className="grade">
          <CampoTexto rotulo="Seu nome ou empresa" valor={config.prestador.nome} aoMudar={prestador('nome')} />
          <CampoTexto rotulo="Seu CPF ou CNPJ" valor={config.prestador.documento} aoMudar={prestador('documento')} />
          <CampoTexto rotulo="Seu contato" valor={config.prestador.contato} aoMudar={prestador('contato')} />
        </div>
      </section>

      <PerfilDoDia perfil={config.perfil} aoMudar={(perfil) => mudar({ ...config, perfil })} />

      <section className="bloco" aria-labelledby="titulo-saida">
        <h2 id="titulo-saida" tabIndex={-1}>De onde você sai</h2>
        <p className="nota">
          Serve para estimar os km até a obra. Isso fica só no aparelho: não vai no PDF, na
          exportação nem para a IA. Para localizar, o GPS, o CEP, a rua desse CEP ou a cidade são
          consultados nos serviços de mapa e de CEP.
        </p>
        {config.base ? (
          <p className="destaque">
            Você sai de: <strong>{config.base.cidade} - {config.base.uf}</strong>
            {config.base.coords ? '.' : ' (sem posição no mapa).'}
          </p>
        ) : (
          <p>Nenhum local de saída informado.</p>
        )}
        {config.base?.coords && config.base.centroDaCidade ? (
          <p className="nota">Posição aproximada, pelo centro da cidade.</p>
        ) : null}
        <Localizar
          atual={config.base}
          semPosicao="Local guardado, mas sem posição no mapa: os km terão de ser digitados no orçamento."
          aoEscolher={(base) => {
            // A busca demora: parte do que está guardado agora, não do início dela.
            mudar({ ...lerConfig(), base });
            anunciar(`Local de saída guardado: ${base.cidade} - ${base.uf}.`);
          }}
        />
        {config.base ? (
          <button
            type="button"
            className="discreto"
            onClick={() => {
              mudar({ ...config, base: null });
              anunciar('Local de saída apagado.');
              focar('titulo-saida');
            }}
          >
            Apagar local de saída
          </button>
        ) : null}
      </section>

      <section className="bloco" aria-labelledby="titulo-veiculo">
        <h2 id="titulo-veiculo">Veículo</h2>
        <p className="nota">
          Isso fica só no aparelho. No PDF e na exportação vai apenas a linha do deslocamento, com
          os dias e o custo por dia.
        </p>
        <div className="grade">
          <CampoNumero
            rotulo="Consumo (km por litro)"
            valor={config.veiculo?.consumoKmPorL ?? null}
            aoMudar={(v) => veiculo({ consumoKmPorL: v ?? Number.NaN })}
          />
          <CampoNumero
            rotulo="Preço do combustível por litro (R$)"
            valor={emReais(config.veiculo?.precoLitro)}
            casas={2}
            reais
            aoMudar={(v) => veiculo({ precoLitro: emCentavos(v) })}
          />
          <CampoNumero
            rotulo="Outros gastos por dia (R$)"
            valor={emReais(config.veiculo?.outrosPorDia)}
            casas={2}
            reais
            aoMudar={(v) => veiculo({ outrosPorDia: emCentavos(v) })}
            descricao="Só pedágio e estacionamento. Em branco conta como zero."
          />
        </div>
        {temVolta ? (
          <a className="botao" href={`#/orcamento/${voltar ?? ''}`}>Voltar ao orçamento</a>
        ) : null}
      </section>

      <section className="bloco" aria-labelledby="titulo-chave">
        <h2 id="titulo-chave" tabIndex={-1}>IA (opcional)</h2>
        <p>
          A IA monta o orçamento conversando com você e cota materiais em lojas da região.
          Cada mensagem e cada cotação são cobradas na sua conta no provedor.
        </p>
        <CampoEscolha
          rotulo="Provedor de IA"
          valor={provedor ?? ''}
          aoMudar={(v) => {
            setChave('');
            mudar(trocarProvedor(config, v === '' ? null : (v as Provedor)));
          }}
        >
          <option value="">Não usar</option>
          {PROVEDORES.map((p) => (
            <option key={p} value={p}>{NOME_PROVEDOR[p]}</option>
          ))}
        </CampoEscolha>

        {provedor ? (
          <>
            <div className="campo">
              <label htmlFor={idModelo}>Modelo</label>
              <select id={idModelo} className="travado" disabled aria-describedby={`${idModelo}-nota`}>
                <option>{MODELO[provedor].nome}, esforço alto</option>
              </select>
              <p className="nota" id={`${idModelo}-nota`}>
                O aplicativo usa sempre este modelo.
              </p>
            </div>
            <p className="aviso">
              A Anthropic e a OpenAI desaconselham usar chave no navegador. Crie uma chave só para
              este aplicativo, com limite de gasto e validade, e apague-a se suspeitar de
              vazamento.
            </p>
            <form onSubmit={guardar} aria-label="Chave de API">
              <CampoTexto rotulo={NOME_CHAVE[provedor]} valor={chave} aoMudar={setChave} type="password" autoComplete="off" spellCheck={false} />
              {provedor === 'anthropic' ? (
                <p className="nota">
                  Crie a chave ligada a um único workspace: chave da organização inteira não
                  funciona neste aplicativo.
                </p>
              ) : null}
              <label className="marcar">
                <input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} aria-describedby="nota-lembrar" />
                Lembrar neste aparelho
              </label>
              <p className="nota" id="nota-lembrar">
                Outros sites publicados no mesmo endereço github.io conseguem ler a chave e os
                orçamentos guardados neste aparelho.
              </p>
              <button type="submit" className="principal">Guardar chave</button>
            </form>
          </>
        ) : null}

        {PROVEDORES.filter((p) => lerChave(p) !== null).map((p) => (
          <div key={p} className="guardada">
            <p>
              {NOME_CHAVE[p]}: guardada {chaveLembrada(p) ? 'neste aparelho' : 'até fechar esta aba'}.
            </p>
            <button
              type="button"
              className="perigo"
              onClick={() =>
                tentar(() => {
                  apagarChave(p);
                  focar('titulo-chave');
                  return `${NOME_CHAVE[p]} apagada.`;
                })
              }
            >
              Apagar chave {p === 'anthropic' ? 'da Anthropic' : 'da OpenAI'}
            </button>
          </div>
        ))}
      </section>

      <section className="bloco" aria-labelledby="titulo-copia">
        <h2 id="titulo-copia">Cópia de segurança</h2>
        <p>Os orçamentos ficam só neste aparelho. Exporte de vez em quando para não perdê-los.</p>
        <button type="button" onClick={exportar}>Exportar orçamentos</button>
        <div className="campo">
          <label htmlFor={idArquivo}>Importar orçamentos (arquivo .json)</label>
          <input id={idArquivo} type="file" accept=".json,application/json" onChange={(e) => void importar(e)} />
        </div>
      </section>
    </>
  );
}
