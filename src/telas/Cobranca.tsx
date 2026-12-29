import type { Orcamento, Resultado } from '../tipos';
import { dinheiro, numero } from './comum';

export function Cobranca({ o, r }: { o: Orcamento; r: Resultado }) {
  const modo = o.equipe?.modalidade;
  if (!modo || !r.prazo?.dias) return null;
  const dias = r.prazo.dias;
  const prazo = `${numero(dias)} ${dias === 1 ? 'dia' : 'dias'}`;
  return (
    <div className="nota cobranca">
      {modo === 'empreita' ? 'Empreita · preço pelo serviço completo' : 'Diária · total estimado'}
      {modo === 'diaria' && r.total !== null && (
        <dl className="valores-diaria">
          <div><dt>Equipe por dia</dt><dd>{dinheiro(Math.round(r.subtotalMaoDeObra / dias))}</dd></div>
          <div><dt>Trabalho · {prazo}</dt><dd>{dinheiro(r.subtotalMaoDeObra)}</dd></div>
          <div><dt>Materiais</dt><dd>{dinheiro(r.subtotalMateriais)}</dd></div>
          <div><dt>Custos e ajustes</dt><dd>{dinheiro(r.total - r.subtotalMateriais - r.subtotalMaoDeObra)}</dd></div>
        </dl>
      )}
    </div>
  );
}
