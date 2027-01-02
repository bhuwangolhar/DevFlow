import ReactMarkdown from 'react-markdown';
import { Link } from 'react-router';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';
import { remarkAutolinks, type AutolinkContext } from '@/lib/remark-autolinks';

/** User text: raw HTML is never rendered, and the output is sanitised. */
export function Markdown({
  children,
  autolinks,
}: {
  children: string;
  /** Turns #123 and @login into links and highlights inside a project. */
  autolinks?: AutolinkContext;
}) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, ...(autolinks ? [remarkAutolinks(autolinks)] : [])]}
        rehypePlugins={[rehypeSanitize]}
        components={{
          a: ({ node: _node, href, ...props }) =>
            // In-app links stay in this tab and keep the session in memory.
            href?.startsWith('/app/') ? (
              <Link to={href}>{props.children}</Link>
            ) : (
              <a {...props} href={href} target="_blank" rel="noopener noreferrer" />
            ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
