import Markdown from 'react-markdown';
import { linkSeguro } from './comum';

/** Sem HTML ou imagens externas. Só links presentes nas fontes da pesquisa podem abrir. */
export default function MarkdownResumo({ texto, fontes = [] }: {
  texto: string;
  fontes?: readonly string[];
}) {
  const permitidas = new Set(fontes.map(linkSeguro));
  return (
    <Markdown
      skipHtml
      disallowedElements={['img']}
      components={{
        a: ({ href, children }) => {
          const url = href ? linkSeguro(href) : null;
          return url && permitidas.has(url)
            ? <a href={url} target="_blank" rel="noopener noreferrer">{children}</a>
            : <span>{children}</span>;
        },
      }}
    >
      {texto}
    </Markdown>
  );
}
