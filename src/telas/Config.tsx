import { useId, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  apagarChave,
  chaveLembrada,
  exportarDados,
  guardarChave,
  importarDados,
  lerChave,
  lerConfig,
  salvarConfig,
} from '../armazenamento';
import type { Config } from '../armazenamento';
import { MODELOS } from '../ia';
import { baixarArquivo } from '../pdf';
import type { Prestador, Provedor } from '../tipos';
import { CampoEscolha, CampoTexto } from './campos';
import { NOME_PROVEDOR, focar, hojeIso, mensagemDeErro } from './comum';

const PROVEDORES: Provedor[] = ['anthropic', 'openai'];
const NOME_CHAVE: Record<Provedor, string> = {
  anthropic: 'Chave de API da Anthropic',
  openai: 'Chave de API da OpenAI',
};

export function TelaConfig() {
  const [config, setConfig] = useState(lerConfig);
  const [chave, setChave] = useState('');
  const [lembrar, setLembrar] = useState(false);
  const [aviso, setAviso] = useState('');
  const idArquivo = useId();
  const provedor = config.provedor;

  const tentar = (acao: () => string) => {
    try {
      setAviso(acao());
    } catch (erro) {
      setAviso(mensagemDeErro(erro, 'Não foi possível concluir.'));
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

  const prestador = (campo: keyof Prestador) => (valor: string) =>
    mudar({ ...config, prestador: { ...config.prestador, [campo]: valor } });

  const guardar = (e: FormEvent) => {
    e.preventDefault();
    if (!provedor || !chave.trim()) {
      setAviso('Cole a chave antes de guardar.');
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
      setAviso(`Importados: ${importados}. Ignorados (repetidos ou inválidos): ${ignorados}.`);
    } catch (erro) {
      setAviso(mensagemDeErro(erro, 'Não foi possível importar.'));
    }
    campo.value = '';
  };

  return (
    <>
      <h1 tabIndex={-1}>Configurações</h1>
      <p role="status" className={aviso ? 'aviso fixo' : 'nota'}>{aviso}</p>

      <section className="bloco" aria-labelledby="titulo-prestador">
        <h2 id="titulo-prestador">Seus dados</h2>
        <p className="nota">Entram nos próximos orçamentos e no PDF.</p>
        <div className="grade">
          <CampoTexto rotulo="Seu nome ou empresa" valor={config.prestador.nome} aoMudar={prestador('nome')} />
          <CampoTexto rotulo="Seu CPF ou CNPJ" valor={config.prestador.documento} aoMudar={prestador('documento')} />
          <CampoTexto rotulo="Seu contato" valor={config.prestador.contato} aoMudar={prestador('contato')} />
        </div>
      </section>

      <section className="bloco" aria-labelledby="titulo-chave">
        <h2 id="titulo-chave" tabIndex={-1}>IA (opcional)</h2>
        <CampoEscolha
          rotulo="Provedor de IA"
          valor={provedor ?? ''}
          aoMudar={(v) => {
            setChave('');
            mudar({ ...config, provedor: v === '' ? null : (v as Provedor) });
          }}
        >
          <option value="">Não usar</option>
          {PROVEDORES.map((p) => (
            <option key={p} value={p}>{NOME_PROVEDOR[p]}</option>
          ))}
        </CampoEscolha>

        {provedor ? (
          <>
            <CampoEscolha
              rotulo="Modelo"
              valor={config.modelos[provedor]}
              aoMudar={(v) => mudar({ ...config, modelos: { ...config.modelos, [provedor]: v } })}
            >
              {MODELOS[provedor].map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </CampoEscolha>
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
