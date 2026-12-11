import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import "highlight.js/styles/github-dark.css";

export function Markdown({ content }: { content: string }) {
  return (
    <div className="markdown-body">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer noopener" className="text-blue-600 dark:text-blue-400 underline">
              {children}
            </a>
          ),
          code: ({ className, children, ...props }) => {
            const text = String(children ?? "").replace(/\n$/, "");
            const isBlock = Boolean(className) || text.includes("\n");
            if (!isBlock) {
              return <code className="rounded bg-black/10 dark:bg-white/10 px-1 py-0.5 text-[0.85em]" {...props}>{children}</code>;
            }
            return (
              <span className="relative block">
                <code className={className} {...props}>{children}</code>
              </span>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
