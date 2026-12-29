import { diariasDoPerfil } from '../ajudantes';
// Configurações, "Quanto custa o seu dia": três perguntas à vista e o resto recolhido.
import { useState } from 'react';
import { diariaDoPerfil } from '../equipe';
import type { Centavos, PerfilProfissional } from '../tipos';
import { CampoNumero } from './campos';
import { dinheiro, numero } from './comum';
import { faltasDoPerfil, PERFIL_INICIAL } from './perfil';

const emReais = (centavos: Centavos | null): number | null =>
  centavos === null ? null : centavos / 100;
const emCentavos = (reais: number | null): Centavos | null =>
  reais === null ? null : Math.round(reais * 100);

/** Em branco vale o padrão, sem reescrever o campo enquanto a pessoa digita. */
function CampoComPadrao({
  rotulo,
  valor,
  padrao,
  minimo = 0,
  maximo = Number.POSITIVE_INFINITY,
  aoMudar,
}: {
  rotulo: string;
  valor: number;
  padrao: number;
  minimo?: number;
  maximo?: number;
  aoMudar: (valor: number) => void;
}) {
  const [digitado, setDigitado] = useState<number | null>(valor);
  const fora = digitado !== null && (digitado < minimo || digitado > maximo);
  return (
    <div>
      <CampoNumero
        rotulo={rotulo}
        valor={digitado}
        casas={2}
        aoMudar={(v) => {
          setDigitado(v);
          if (v === null) aoMudar(padrao);
          else if (v >= minimo && v <= maximo) aoMudar(v);
        }}
        descricao={`Em branco vale ${numero(padrao)}.`}
      />
      {fora ? (
        <p className="alerta">
          Use um valor de {numero(minimo)} a {numero(maximo)}. O anterior continua valendo.
        </p>
      ) : null}
    </div>
  );
}

export function PerfilDoDia({
  perfil,
  aoMudar,
}: {
  perfil: PerfilProfissional | null;
  aoMudar: (perfil: PerfilProfissional) => void;
}) {
  const p = perfil ?? PERFIL_INICIAL;
  const mudar = (parte: Partial<PerfilProfissional>) => aoMudar({ ...p, ...parte });
  const despesa = (campo: keyof PerfilProfissional['despesasMes']) => (v: number | null) =>
    mudar({ despesasMes: { ...p.despesasMes, [campo]: emCentavos(v) ?? 0 } });
  const diaria = diariaDoPerfil(p);

  return (
    <section className="cartao bloco-cartao" aria-labelledby="titulo-perfil">
      <h2 id="titulo-perfil">Quanto custa o seu dia</h2>
      <p className="nota">
        Vale para os próximos orçamentos. Fica só neste aparelho. A cópia de segurança leva os
        valores usados em cada orçamento salvo. Na cotação, a IA recebe jornada e tamanho da equipe, sem os valores das diárias.
      </p>
      <div className="campo">
        <label htmlFor="modalidade">Como você cobra?</label>
        <select id="modalidade" value={p.modalidade ?? ''}
          onChange={e => mudar({ modalidade: e.target.value === 'diaria' ? 'diaria' : 'empreita' })}>
          <option value="" disabled>Escolha a modalidade</option>
          <option value="empreita">Empreita · preço pelo serviço</option>
          <option value="diaria">Diária · preço por dia de trabalho</option>
        </select>
      </div>
      <div className="grade">
        <CampoNumero
          rotulo="Quanto quer ganhar por dia (R$)"
          valor={emReais(p.diaria)}
          casas={2}
          reais
          aoMudar={(v) => mudar({ diaria: emCentavos(v) })}
        />
          <CampoNumero
            rotulo="Ou quanto quer ganhar por mês (R$)"
            valor={emReais(p.rendaMensal)}
            casas={2}
            reais
            aoMudar={(v) => mudar({ rendaMensal: emCentavos(v) })}
            descricao={
              p.diaria === null && diaria !== null
                ? `Dá ${dinheiro(diaria)} por dia.`
                : 'Só vale se o valor por dia estiver em branco.'
            }
          />
          <CampoComPadrao
            rotulo="Dias trabalhados no mês"
            valor={p.diasMes}
            padrao={PERFIL_INICIAL.diasMes}
            minimo={1}
            maximo={31}
            aoMudar={(diasMes) => mudar({ diasMes })}
          />
        <CampoNumero
          rotulo="Horas de trabalho por dia"
          valor={p.jornadaH || null}
          casas={2}
          descricao="Informe a jornada de trabalho, até 24 horas."
          aoMudar={(v) => mudar({ jornadaH: v ?? 0 })}
        />
        <div className="campo">
          <label htmlFor="equipe-perfil">Equipe</label>
          <select id="equipe-perfil" value={p.equipeConfirmada ? String(p.ajudantes) : ''}
            onChange={e => {
              const n = Number(e.target.value);
              const valores = diariasDoPerfil(p).slice(0, n);
              while (valores.length < n) valores.push(null);
              mudar({ equipeConfirmada: true, ajudantes: n, diariasAjudantes: valores });
            }}>
            <option value="" disabled>Escolha sua equipe</option>
            <option value="0">Trabalho sozinho</option>
            {Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>{i + 1} {i ? 'ajudantes' : 'ajudante'}</option>)}
          </select>
        </div>
        {diariasDoPerfil(p).map((valor, i, valores) => (
          <CampoNumero
            key={i}
            rotulo={p.ajudantes === 1 ? 'Diária de cada ajudante (R$)' : `Diária do ajudante ${i + 1} (R$)`}
            valor={emReais(valor)}
            casas={2}
            reais
            aoMudar={(v) => {
              const diariasAjudantes = valores.map((x, j) => i === j ? emCentavos(v) : x);
              mudar({ diariaAjudante: diariasAjudantes[0] ?? null, diariasAjudantes });
            }}
          />
        ))}
      </div>

      {faltasDoPerfil(p).length ? (
        <p className="aviso" role="status">Para liberar a conversa, informe {faltasDoPerfil(p).join(', ')}.</p>
      ) : (
        <a className="botao principal largo" href="#/">Ir para a conversa</a>
      )}
      <h3>Gastos opcionais da equipe</h3>
      <div className="grade">
        <CampoNumero
          rotulo="Condução por dia (R$)"
          valor={p.transporteDia / 100}
          casas={2}
          reais
          zeroVazio
          aoMudar={(v) => mudar({ transporteDia: emCentavos(v) ?? 0 })}
        />
        <CampoNumero
          rotulo="Comida por dia (R$)"
          descricao="Opcional. Some só as refeições que você paga. Se cada um leva a sua, deixe em branco."
          valor={p.alimentacaoDia / 100}
          casas={2}
          reais
          zeroVazio
          aoMudar={(v) => mudar({ alimentacaoDia: emCentavos(v) ?? 0 })}
        />
      </div>
      <details>
        <summary>Mais ajustes</summary>
        <div className="grade">
          <CampoNumero
            rotulo="Ferramentas por mês (R$)"
            valor={p.despesasMes.ferramentas / 100}
            casas={2}
            reais
            zeroVazio
            aoMudar={despesa('ferramentas')}
          />
          <CampoNumero
            rotulo="Equipamentos por mês (R$)"
            valor={p.despesasMes.equipamentos / 100}
            casas={2}
            reais
            zeroVazio
            aoMudar={despesa('equipamentos')}
          />
          <CampoNumero
            rotulo="Outras despesas do mês (R$)"
            valor={p.despesasMes.outras / 100}
            casas={2}
            reais
            zeroVazio
            aoMudar={despesa('outras')}
          />
          <CampoComPadrao
            rotulo="Reserva para imprevistos no dia a dia (%)"
            valor={p.reservaPct}
            padrao={PERFIL_INICIAL.reservaPct}
            maximo={100}
            aoMudar={(reservaPct) => mudar({ reservaPct })}
          />
          <CampoComPadrao
            rotulo="Lucro (%)"
            valor={p.lucroPct}
            padrao={PERFIL_INICIAL.lucroPct}
            maximo={100}
            aoMudar={(lucroPct) => mudar({ lucroPct })}
          />
          <CampoComPadrao
            rotulo="Imposto (%)"
            valor={p.impostoPct}
            padrao={PERFIL_INICIAL.impostoPct}
            maximo={50}
            aoMudar={(impostoPct) => mudar({ impostoPct })}
          />
          <CampoComPadrao
            rotulo="Quanto cada pessoa a mais rende (%)"
            valor={p.rendimentoExtraPct}
            padrao={PERFIL_INICIAL.rendimentoExtraPct}
            minimo={1}
            maximo={100}
            aoMudar={(rendimentoExtraPct) => mudar({ rendimentoExtraPct })}
          />
        </div>
      </details>
    </section>
  );
}
