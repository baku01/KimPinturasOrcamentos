// Configurações, "Quanto custa o seu dia": três perguntas à vista e o resto recolhido.
import { useState } from 'react';
import { diariaDoPerfil } from '../equipe';
import type { Centavos, PerfilProfissional } from '../tipos';
import { CampoNumero } from './campos';
import { dinheiro, numero } from './comum';
import { PERFIL_INICIAL } from './perfil';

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
    <section className="bloco" aria-labelledby="titulo-perfil">
      <h2 id="titulo-perfil">Quanto custa o seu dia</h2>
      <p className="nota">
        Vale para os próximos orçamentos. Fica só neste aparelho. A cópia de segurança leva os
        valores usados em cada orçamento salvo. Nada disso vai para a IA.
      </p>
      <div className="grade">
        <CampoNumero
          rotulo="Quanto quer ganhar por dia (R$)"
          valor={emReais(p.diaria)}
          casas={2}
          reais
          aoMudar={(v) => mudar({ diaria: emCentavos(v) })}
        />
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
          valor={p.alimentacaoDia / 100}
          casas={2}
          reais
          zeroVazio
          aoMudar={(v) => mudar({ alimentacaoDia: emCentavos(v) ?? 0 })}
        />
        <CampoNumero
          rotulo="Quantos ajudantes"
          valor={p.ajudantes}
          casas={0}
          zeroVazio
          aoMudar={(v) => mudar({ ajudantes: Math.min(10, Math.round(v ?? 0)) })}
        />
        {p.ajudantes > 0 ? (
          <CampoNumero
            rotulo="Diária de cada ajudante (R$)"
            valor={emReais(p.diariaAjudante)}
            casas={2}
            reais
            aoMudar={(v) => mudar({ diariaAjudante: emCentavos(v) })}
          />
        ) : null}
      </div>

      <details>
        <summary>Mais ajustes</summary>
        <div className="grade">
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
          <CampoComPadrao
            rotulo="Horas de trabalho por dia"
            valor={p.jornadaH}
            padrao={PERFIL_INICIAL.jornadaH}
            minimo={1}
            maximo={24}
            aoMudar={(jornadaH) => mudar({ jornadaH })}
          />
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
