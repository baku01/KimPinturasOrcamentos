import { dominio, linkSeguro } from './comum';

export interface Contato {
  telefone?: string | null;
  site?: string | null;
  whatsapp?: string | null;
  fonteContato?: string | null;
}

export function telefonesDaLoja(texto?: string | null) {
  const numeros = new Map<string, string>();
  for (const parte of texto?.split(/[;,/\n]/) ?? []) {
    const numero = parte.replace(/\D/g, '');
    if (numero.length >= 8 && numero.length <= 15) numeros.set(numero, parte.trim());
  }
  return [...numeros].map(([digitos, nome]) => ({
    nome, href: 'tel:' + (nome.startsWith('+') ? '+' : '') + digitos,
  }));
}

export function linkWhatsAppLoja(valor?: string | null) {
  if (!valor) return null;
  const numero = valor.trim().replace(/^https?:\/\/wa\.me\//i, '').split('?')[0] ?? '';
  if (!/^[+()\d .-]+$/.test(numero)) return null;
  const digitos = numero.replace(/\D/g, '');
  const completo = /^\d{10,11}$/.test(digitos) ? '55' + digitos : digitos;
  return /^55[1-9]\d{9,10}$/.test(completo) ? 'https://wa.me/' + completo : null;
}

export function ContatoLoja({ telefone, site, whatsapp, fonteContato }: Contato) {
  const telefones = telefonesDaLoja(telefone);
  const zap = linkWhatsAppLoja(whatsapp);
  const url = site && linkSeguro(site);
  const fonte = fonteContato && linkSeguro(fonteContato);
  return (
    <div className="contato-loja">
      {telefones.length ? (
        <div className="telefones-loja">
          {telefones.map(t => <a key={t.href} href={t.href} aria-label={`Ligar para ${t.nome}`}>{t.nome}</a>)}
        </div>
      ) : null}
      <div className="acoes-loja">
        {zap ? <a className="zap-loja" href={zap} target="_blank" rel="noopener noreferrer">WhatsApp</a> : null}
        {url ? <a href={url} title={dominio(url)} target="_blank" rel="noopener noreferrer">Site</a> : null}
        {fonte && fonte !== url ? <a href={fonte} target="_blank" rel="noopener noreferrer">Fonte</a> : null}
      </div>
      {!telefones.length && !url && !zap ? <span className="nota">Contato não encontrado</span> : null}
    </div>
  );
}
