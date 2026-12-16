import { useState, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import hljs from 'highlight.js/lib/common'
import { IconCopy } from './Icons'

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false)
  let html: string
  try {
    html = lang && hljs.getLanguage(lang) ? hljs.highlight(code, { language: lang }).value : hljs.highlightAuto(code).value
  } catch {
    html = code.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] as string)
  }
  return (
    <div className="my-2 overflow-hidden rounded-lg border border-line bg-[var(--code-bg)]">
      <div className="flex items-center justify-between border-b border-line px-3 py-1 text-[12px] text-muted">
        <span>{lang || 'code'}</span>
        <button
          className="btn btn-ghost h-6 px-2 text-[12px]"
          onClick={() => {
            void navigator.clipboard.writeText(code)
            setCopied(true)
            setTimeout(() => setCopied(false), 1400)
          }}
        >
          <IconCopy width={13} height={13} /> {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="scroll selectable overflow-x-auto p-3">
        <code className="hljs" dangerouslySetInnerHTML={{ __html: html }} />
      </pre>
    </div>
  )
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className="md selectable">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre: ({ children }) => <>{children}</>,
          code: ({ className, children }) => {
            const m = /language-([\w+#-]+)/.exec(className || '')
            const code = String(children as ReactNode).replace(/\n$/, '')
            if (!m && !code.includes('\n')) return <code>{children}</code>
            const lang = (m?.[1] ?? '').toLowerCase().replace('c++', 'cpp').replace('c#', 'csharp')
            return <CodeBlock lang={lang} code={code} />
          },
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer" className="text-signal underline">
              {children}
            </a>
          )
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
}
