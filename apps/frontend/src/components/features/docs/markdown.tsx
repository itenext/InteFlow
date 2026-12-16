'use client';

import { useMemo } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { UserRef } from '@inteflow/shared';
import { useAuth } from '@/contexts/auth-context';
import { cn } from '@/lib/cn';

interface HastNode {
  type: string;
  value?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

/** Wraps confirmed "@Full Name" mentions in <span data-mention="id">. */
function rehypeMentions(mentions: Pick<UserRef, 'id' | 'name'>[]) {
  const names = [...mentions].sort((a, b) => b.name.length - a.name.length);
  const pattern = names.length
    ? new RegExp(
        `(${names.map((m) => `@${m.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).join('|')})`,
        'g',
      )
    : null;
  const walk = (node: HastNode) => {
    if (!node.children || !pattern) return;
    // Never inside code or links.
    if (
      node.tagName === 'code' ||
      node.tagName === 'pre' ||
      node.tagName === 'a'
    ) {
      return;
    }
    const next: HastNode[] = [];
    for (const child of node.children) {
      if (child.type !== 'text' || !child.value) {
        walk(child);
        next.push(child);
        continue;
      }
      child.value.split(pattern).forEach((part, i) => {
        if (!part) return;
        const person =
          i % 2 === 1 ? names.find((m) => `@${m.name}` === part) : undefined;
        next.push(
          person
            ? {
                type: 'element',
                tagName: 'span',
                properties: { dataMention: person.id },
                children: [{ type: 'text', value: part }],
              }
            : { type: 'text', value: part },
        );
      });
    }
    node.children = next;
  };
  return () => (tree: HastNode) => walk(tree);
}

/**
 * Renders a page's Markdown (with tables, task lists, strikethrough).
 * Raw HTML is not rendered and unsafe link targets are dropped, so a page
 * can never run code. Images show as links (nothing loads from elsewhere).
 */
export function Markdown({
  body,
  mentions,
  className,
}: {
  body: string;
  mentions: Pick<UserRef, 'id' | 'name'>[];
  className?: string;
}) {
  const { user } = useAuth();
  const rehypePlugins = useMemo(() => [rehypeMentions(mentions)], [mentions]);
  const components = useMemo<Components>(
    () => ({
      h1: (p) => (
        <h2
          className="mb-3 mt-6 text-xl font-semibold text-fg first:mt-0"
          {...p}
        />
      ),
      h2: (p) => (
        <h3
          className="mb-2 mt-5 text-lg font-semibold text-fg first:mt-0"
          {...p}
        />
      ),
      h3: (p) => (
        <h4
          className="mb-2 mt-4 text-base font-semibold text-fg first:mt-0"
          {...p}
        />
      ),
      h4: (p) => (
        <h5
          className="mb-1 mt-3 text-sm font-semibold text-fg first:mt-0"
          {...p}
        />
      ),
      p: (p) => <p className="my-2.5 leading-relaxed" {...p} />,
      ul: ({ className: c, ...p }) => (
        <ul
          className={cn(
            'my-2.5 space-y-1 pl-5',
            c?.includes('contains-task-list') ? 'list-none pl-1' : 'list-disc',
          )}
          {...p}
        />
      ),
      ol: (p) => <ol className="my-2.5 list-decimal space-y-1 pl-5" {...p} />,
      li: ({ className: c, ...p }) => (
        <li
          className={cn(
            c?.includes('task-list-item') && 'flex items-start gap-2',
          )}
          {...p}
        />
      ),
      input: (p) =>
        p.type === 'checkbox' ? (
          <input
            type="checkbox"
            checked={Boolean(p.checked)}
            disabled
            readOnly
            className="mt-1 size-3.5 accent-[var(--color-primary)]"
          />
        ) : null,
      a: ({ href, children }) => (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-royal-700 underline decoration-royal-700/30 underline-offset-2 hover:decoration-royal-700"
        >
          {children}
        </a>
      ),
      img: ({ src, alt }) =>
        typeof src === 'string' && src ? (
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            className="text-royal-700 underline"
          >
            {alt || 'Image'}
          </a>
        ) : null,
      blockquote: (p) => (
        <blockquote
          className="my-3 border-l-2 border-border-strong pl-3 text-fg-muted"
          {...p}
        />
      ),
      code: ({ className: c, children, ...p }) =>
        c?.startsWith('language-') ? (
          <code className={c} {...p}>
            {children}
          </code>
        ) : (
          <code
            className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em] text-fg"
            {...p}
          >
            {children}
          </code>
        ),
      pre: (p) => (
        <pre
          className="my-3 overflow-x-auto rounded-md border border-border bg-surface p-3 font-mono text-xs leading-relaxed text-fg"
          {...p}
        />
      ),
      hr: () => <hr className="my-5 border-border" />,
      table: (p) => (
        <div className="my-3 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm" {...p} />
        </div>
      ),
      th: (p) => (
        <th
          className="border-b border-border-strong px-2 py-1.5 text-xs font-medium text-fg-subtle"
          {...p}
        />
      ),
      td: (p) => <td className="border-b border-border px-2 py-1.5" {...p} />,
      span: ({ node, children, ...p }) => {
        const id = node?.properties?.dataMention;
        if (typeof id !== 'string') return <span {...p}>{children}</span>;
        return (
          <span
            className={cn(
              'rounded px-0.5 font-medium',
              id === user?.id
                ? 'bg-amber-100 text-amber-900'
                : 'bg-royal-50 text-royal-700',
            )}
          >
            {children}
          </span>
        );
      },
    }),
    [user?.id],
  );
  return (
    <div className={cn('text-sm text-fg-muted', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={rehypePlugins}
        components={components}
      >
        {body}
      </ReactMarkdown>
    </div>
  );
}
