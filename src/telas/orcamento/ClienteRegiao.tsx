import { REFERENCIA, aplicarRegiao } from '../../padroes';
import type { Coordenadas, Orcamento, Regiao } from '../../tipos';
import { Localizar } from '../Localizar';
import type { OrigemDaPosicao } from '../Localizar';
import { CampoTexto } from '../campos';

export function ClienteRegiao({
  o,
  mudar,
  aoLocalizar,
}: {
  o: Orcamento;
  mudar: (f: (o: Orcamento) => Orcamento) => void;
  aoLocalizar: (coords: Coordenadas | null, origem: OrigemDaPosicao) => void;
}) {
  const usar = (regiao: Regiao, origem: OrigemDaPosicao) => {
    mudar((atual) => aplicarRegiao(atual, regiao));
    aoLocalizar(regiao.coords, origem);
  };

  const cliente = (campo: keyof Orcamento['cliente']) => (valor: string) =>
    mudar((atual) => ({ ...atual, cliente: { ...atual.cliente, [campo]: valor } }));

  return (
    <section id="sec-regiao" className="bloco" tabIndex={-1} aria-labelledby="titulo-regiao">
      <h2 id="titulo-regiao">Cliente e região</h2>

      <div className="grade">
        <CampoTexto rotulo="Nome do cliente" valor={o.cliente.nome} aoMudar={cliente('nome')} autoComplete="off" />
        <CampoTexto rotulo="Contato do cliente" valor={o.cliente.contato} aoMudar={cliente('contato')} autoComplete="off" />
        <CampoTexto rotulo="Endereço da obra" valor={o.cliente.enderecoObra} aoMudar={cliente('enderecoObra')} autoComplete="off" />
      </div>

      {o.regiao ? (
        <p className="destaque">
          Região: <strong>{o.regiao.cidade} - {o.regiao.uf}</strong>. Preços de referência:{' '}
          {REFERENCIA.fonte}, {REFERENCIA.mes}.
        </p>
      ) : (
        <p>Escolha a região para preencher os preços de referência.</p>
      )}

      <Localizar
        atual={o.regiao}
        semPosicao="Região definida. Não localizamos a cidade no mapa, então a busca de lojas fica indisponível."
        aoEscolher={usar}
      />
    </section>
  );
}
