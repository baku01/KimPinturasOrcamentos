import { REFERENCIA } from '../padroes';

export function CreditoMapa() {
  return (
    <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
      © colaboradores do OpenStreetMap
    </a>
  );
}

export function Privacidade() {
  return (
    <section className="privacidade">
      <h1 tabIndex={-1}>Privacidade e fontes</h1>
      <p>
        Seus dados ficam só neste aparelho. A localização, o CEP, a rua desse CEP e a cidade vão
        para os serviços de mapa e de CEP quando você busca. Com a IA, o que você escreve, a obra,
        a cidade, os itens e as lojas vão para o provedor escolhido. Para estimar o prazo, a cotação inclui áreas, demãos, jornada e tamanho da equipe.
      </p>
      <p>
        Preços de referência: {REFERENCIA.fonte}, {REFERENCIA.mes}. Mapas e lojas: <CreditoMapa />
      </p>
      <p>
        <a href="licencas-de-terceiros.txt" target="_blank" rel="noopener noreferrer">
          Licenças de terceiros
        </a>
      </p>
    </section>
  );
}
