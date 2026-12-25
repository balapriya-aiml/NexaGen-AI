import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { isSafeHttpUrl } from "../utils/api";

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

export function MarkdownRenderer({ content, className = "" }: MarkdownRendererProps) {
  return (
    <div className={`prose-nexagen break-words ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            const safeHref = href && isSafeHttpUrl(href) ? href : undefined;
            if (!safeHref) {
              return <span className="text-slate-700 underline">{children}</span>;
            }
            return (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 hover:text-blue-800 underline underline-offset-2"
              >
                {children}
              </a>
            );
          },
          pre: ({ children }) => (
            <pre className="bg-slate-900 text-slate-100 rounded-lg p-3.5 overflow-x-auto text-xs font-mono leading-relaxed my-3">
              {children}
            </pre>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
