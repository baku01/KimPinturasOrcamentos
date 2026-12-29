import { useMemo } from 'react';
import Markdown, { type Components } from 'react-markdown';
import { linkSeguro } from './comum';

const SEM_FONTES: readonly string[] = [];
const PROIBIDOS = ['img'];

/** Sem HTML ou imagens externas. Só links presentes nas fontes da pesquisa podem abrir. */
export default function MarkdownResumo({ texto, fontes = SEM_FONTES }: {
  texto: string;
  fontes?: readonly string[];
}) {
  // Um componente novo a cada render recriaria os links, que perderiam o foco.
  const componentes = useMemo<Components>(() => {
    const permitidas = new Set(fontes.map(linkSeguro));
    return {
      a: ({ href, children }) => {
        const url = href ? linkSeguro(href) : null;
        return url && permitidas.has(url)
          ? <a href={url} target="_blank" rel="noopener noreferrer">{children}</a>
          : <span>{children}</span>;
      },
    };
  }, [fontes]);
  return (
    <Markdown skipHtml disallowedElements={PROIBIDOS} components={componentes}>
      {texto}
    </Markdown>
  );
}
