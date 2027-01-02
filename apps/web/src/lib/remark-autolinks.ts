import { splitAutolinks } from '@devflow/shared';

export interface AutolinkContext {
  projectId: string;
  /** Lower-case logins of project members. Only these are highlighted. */
  members: ReadonlySet<string>;
}

interface Node {
  type: string;
  value?: string;
  url?: string;
  children?: Node[];
}

const text = (value: string): Node => ({ type: 'text', value });

/**
 * Works on the parsed Markdown tree, so code spans, code blocks and existing links are left
 * alone: they are not text nodes, or are skipped.
 */
export function remarkAutolinks({ projectId, members }: AutolinkContext) {
  const toNodes = (value: string): Node[] =>
    splitAutolinks(value).map((segment) => {
      if (segment.type === 'reference') {
        const url = `/app/projects/${projectId}/issues/${String(segment.number)}`;
        return { type: 'link', url, children: [text(segment.value)] };
      }
      if (segment.type === 'mention' && members.has(segment.login.toLowerCase())) {
        return { type: 'strong', children: [text(segment.value)] };
      }
      return text(segment.value);
    });

  const walk = (node: Node): void => {
    if (!node.children || node.type === 'link' || node.type === 'linkReference') return;
    node.children = node.children.flatMap((child) => {
      if (child.type === 'text') return toNodes(child.value ?? '');
      walk(child);
      return [child];
    });
  };

  return () => walk;
}
