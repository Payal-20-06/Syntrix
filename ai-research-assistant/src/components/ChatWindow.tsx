"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowUp,
  BookmarkCheck,
  BookmarkPlus,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Printer,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
} from "lucide-react";
import type { ResearchResponse } from "../api";

export interface ChatWindowMessage {
  role: "user" | "assistant";
  content: string;
  sources?: ResearchResponse["sources"];
  key_findings?: string[];
  isError?: boolean;
  isStreaming?: boolean;
}

interface ChatWindowProps {
  messages: ChatWindowMessage[];
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: (prompt?: string) => void;
  onCancelStream: () => void;
  loading: boolean;
  thoughts: string[];
  streamingSources: NonNullable<ResearchResponse["sources"]>;
  reasoningMode: "standard" | "deep_think";
  onToggleReasoningMode: () => void;
  uploadingFile: boolean;
  uploadError: string | null;
  onTriggerUpload: () => void;
  canExportReport: boolean;
  exportError: string | null;
  onExportMarkdown: () => void;
  onExportPdf: () => void;
  isAuthenticated: boolean;
  onSaveToMemory?: (msg: ChatWindowMessage) => Promise<void>;
}

function cleanSnippetPreview(text?: string): string {
  if (!text) return "";
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/[#*`_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Theme-aware Obsidian-Amber ChatWindow with ChatGPT/Gemini-style Markdown rendering
 * (headings, tables, lists, code blocks, clean collapsible citations) and Framer Motion transitions.
 */
export function ChatWindow({
  messages,
  query,
  onQueryChange,
  onSubmit,
  onCancelStream,
  loading,
  thoughts,
  streamingSources,
  reasoningMode,
  onToggleReasoningMode,
  uploadingFile,
  uploadError,
  onTriggerUpload,
  canExportReport,
  exportError,
  onExportMarkdown,
  onExportPdf,
  isAuthenticated,
  onSaveToMemory,
}: ChatWindowProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion() === true;
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [savingIndex, setSavingIndex] = useState<number | null>(null);
  const [savedIndices, setSavedIndices] = useState<Set<number>>(() => new Set());
  const [openSourcesIndices, setOpenSourcesIndices] = useState<Set<number>>(() => new Set());
  const [memoryNotice, setMemoryNotice] = useState<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "end",
    });
  }, [messages, thoughts, loading, reduceMotion]);

  const handleCopy = async (index: number, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIndex(index);
      window.setTimeout(() => setCopiedIndex((curr) => (curr === index ? null : curr)), 1800);
    } catch {
      /* ignore clipboard failure */
    }
  };

  const toggleSources = (index: number) => {
    setOpenSourcesIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  const handlePinMemory = async (index: number, msg: ChatWindowMessage) => {
    if (!onSaveToMemory || savingIndex === index) return;
    setSavingIndex(index);
    setMemoryNotice(null);
    try {
      await onSaveToMemory(msg);
      setSavedIndices((prev) => new Set(prev).add(index));
      setMemoryNotice("Saved synthesis to Pinecone semantic memory.");
      window.setTimeout(() => setMemoryNotice(null), 3200);
    } catch (err) {
      setMemoryNotice(
        err instanceof Error ? err.message : "Could not save to memory right now.",
      );
    } finally {
      setSavingIndex(null);
    }
  };

  return (
    <div className="w-full flex-1 min-h-0 flex flex-col">
      {/* Themed Chat Window Toolbar */}
      <motion.div
        className="chat-window-toolbar shrink-0"
        initial={reduceMotion ? false : { opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="bracket-tag">research thread</span>
          <span className="hidden sm:inline-flex items-center gap-1 text-[10.5px] font-mono text-[var(--accent-emerald)]">
            <ShieldCheck size={12} />
            NeMo Guarded
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onExportMarkdown}
            disabled={!canExportReport}
            aria-label="Download report as Markdown"
            title="Download report as Markdown"
            className="chat-window-toolbar__btn"
          >
            <Download size={13} />
            <span>Markdown</span>
          </button>
          <button
            type="button"
            onClick={onExportPdf}
            disabled={!canExportReport}
            aria-label="Print or save report as PDF"
            title="Print or save report as PDF"
            className="chat-window-toolbar__btn"
          >
            <Printer size={13} />
            <span>Save PDF</span>
          </button>
        </div>
      </motion.div>

      {exportError && (
        <p className="studio-inline-error mb-2 text-xs" role="alert">
          {exportError}
        </p>
      )}
      {memoryNotice && (
        <p className="text-[11px] font-mono text-[var(--brand-accent-ink)] mb-2 px-1" role="status">
          {memoryNotice}
        </p>
      )}

      {/* Animated Message Stream */}
      <div className="chat-window-stream">
        <AnimatePresence initial={false}>
          {messages.map((msg, index) => {
            const sourcesOpen = openSourcesIndices.has(index);
            return (
              <motion.div
                key={`${msg.role}-${index}`}
                initial={reduceMotion ? false : { opacity: 0, y: 12, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className={`studio-message flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                {msg.role === "user" ? (
                  <div className="studio-message__user px-4 py-3 text-xs md:text-sm">
                    {msg.content}
                  </div>
                ) : msg.isError ? (
                  <div className="studio-message__error max-w-[96%] w-full p-5 text-xs md:text-sm text-rose-300 shadow-lg">
                    <div className="flex items-center gap-2 mb-2 text-rose-400 font-medium text-xs">
                      <Bot size={15} />
                      <span>Request Blocked / Failed</span>
                    </div>
                    <p className="mb-3 leading-relaxed">{msg.content}</p>
                    <button
                      type="button"
                      onClick={() => onSubmit()}
                      disabled={loading || !query.trim()}
                      className="chat-window-toolbar__btn"
                    >
                      Retry
                    </button>
                  </div>
                ) : (
                  <div className="studio-message__assistant max-w-[96%] w-full p-5 text-xs md:text-sm">
                    <div className="studio-message__assistant-head">
                      <div className="studio-message__agent-badge">
                        <span className="w-6 h-6 rounded-full bg-[var(--brand-accent-soft)] border border-[var(--theme-border-strong)] inline-flex items-center justify-center">
                          <Bot size={13} />
                        </span>
                        <span>Syntrix</span>
                        {msg.isStreaming && (
                          <span className="text-[10px] font-mono text-[var(--text-subtle)]">
                            generating…
                          </span>
                        )}
                      </div>

                      {!msg.isStreaming && msg.content.trim() && (
                        <div className="flex items-center gap-1.5">
                          {isAuthenticated && onSaveToMemory && (
                            <button
                              type="button"
                              onClick={() => handlePinMemory(index, msg)}
                              disabled={savingIndex === index || savedIndices.has(index)}
                              className="chat-window-toolbar__btn"
                              title="Save answer to Pinecone memory"
                            >
                              {savingIndex === index ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : savedIndices.has(index) ? (
                                <BookmarkCheck size={12} />
                              ) : (
                                <BookmarkPlus size={12} />
                              )}
                              <span>{savedIndices.has(index) ? "Pinned" : "Pin"}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCopy(index, msg.content)}
                            className="chat-window-toolbar__btn"
                            title="Copy answer"
                          >
                            {copiedIndex === index ? <Check size={12} /> : <Copy size={12} />}
                            <span>{copiedIndex === index ? "Copied" : "Copy"}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* ChatGPT / Gemini-grade Markdown Response */}
                    <div className="studio-message__body studio-markdown">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          a: ({ href, children }) => (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[var(--brand-accent-ink)] underline underline-offset-2 hover:opacity-85"
                            >
                              {children}
                            </a>
                          ),
                          table: ({ children }) => (
                            <div className="studio-markdown__table-wrap">
                              <table>{children}</table>
                            </div>
                          ),
                        }}
                      >
                        {msg.content}
                      </ReactMarkdown>
                      {msg.isStreaming && <span className="studio-message__cursor" />}
                    </div>

                    {/* Clean Collapsible Sources Drawer (ChatGPT / Perplexity style) */}
                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-[var(--theme-border)]">
                        <button
                          type="button"
                          onClick={() => toggleSources(index)}
                          className="inline-flex items-center gap-2 text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--brand-accent-ink)] transition bg-transparent border-0 p-0"
                        >
                          <FileText size={13} className="text-[var(--brand-accent-ink)]" />
                          <span>
                            {msg.sources.length} {msg.sources.length === 1 ? "Source" : "Sources"}
                          </span>
                          {sourcesOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        </button>

                        {!sourcesOpen ? (
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {msg.sources.map((src, sIdx) => (
                              <button
                                key={sIdx}
                                type="button"
                                onClick={() => toggleSources(index)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--theme-border)] bg-[var(--surface-muted)] hover:border-[var(--theme-border-strong)] text-[11px] text-[var(--text-secondary)] max-w-[240px] transition"
                                title={src.title}
                              >
                                <span className="font-mono text-[10px] font-semibold text-[var(--brand-accent-ink)]">
                                  {src.source_id}
                                </span>
                                <span className="truncate">{src.title}</span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 mt-3">
                            {msg.sources.map((src, sIdx) => (
                              <div
                                key={sIdx}
                                id={`source-${src.source_id}`}
                                className="studio-source p-3 text-xs"
                              >
                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                  <div className="flex items-center gap-2">
                                    <span className="studio-source__badge">{src.source_id}</span>
                                    {src.provider && (
                                      <span className="text-[10px] font-mono text-[var(--text-subtle)] uppercase">
                                        {src.provider}
                                      </span>
                                    )}
                                  </div>
                                  {src.url && !src.url.startsWith("pdf://") && (
                                    <a
                                      href={src.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      aria-label={`Open ${src.title}`}
                                    >
                                      <ExternalLink
                                        size={12}
                                        className="text-[var(--text-subtle)] hover:text-[var(--brand-accent-ink)] transition"
                                      />
                                    </a>
                                  )}
                                </div>
                                <div className="text-[var(--text-primary)] font-medium truncate">
                                  {src.title}
                                </div>
                                {src.snippet && (
                                  <p className="text-[11px] text-[var(--text-secondary)] mt-1 line-clamp-2">
                                    {cleanSnippetPreview(src.snippet)}
                                  </p>
                                )}
                                {(src.authors || src.year || src.doi) && (
                                  <p className="text-[10px] font-mono text-[var(--text-subtle)] mt-1.5">
                                    {[src.authors, src.year, src.doi].filter(Boolean).join(" · ")}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>

        {loading && (
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="studio-progress text-xs mb-3"
          >
            <Loader2 size={14} className="animate-spin shrink-0" />
            <div>
              <span>{thoughts.at(-1) || "Thinking…"}</span>
              {streamingSources.length > 0 && (
                <span className="studio-progress__sources">
                  {streamingSources.length} source(s) reviewed
                </span>
              )}
            </div>
          </motion.div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Compact Follow-up Composer */}
      <div className="studio-composer studio-composer--compact w-full mt-3 p-3.5 text-left shrink-0">
        {uploadError && (
          <p className="studio-inline-error mb-2.5" role="alert">
            {uploadError}
          </p>
        )}
        <div className="flex items-center gap-3">
          <Sparkles size={15} className="text-[var(--brand-accent-ink)] shrink-0" />
          <input
            type="text"
            maxLength={2000}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onSubmit()}
            placeholder="Ask a follow-up question..."
            aria-label="Ask a follow-up question"
            className="studio-composer__input w-full bg-transparent outline-none font-normal"
          />
          {loading ? (
            <button
              type="button"
              onClick={onCancelStream}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs text-rose-200 font-medium transition shrink-0"
              aria-label="Stop research stream"
            >
              <Square size={11} />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSubmit()}
              disabled={!query.trim()}
              className="studio-submit studio-submit--icon flex items-center justify-center shrink-0"
              aria-label="Send research question"
            >
              <ArrowUp size={16} />
            </button>
          )}
        </div>

        <div className="studio-composer__compact-footer">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onTriggerUpload}
              disabled={uploadingFile}
              className="studio-composer__action flex items-center gap-2 px-3 py-1.5 text-xs disabled:opacity-50"
            >
              {uploadingFile ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
              <span>{uploadingFile ? "Uploading PDF…" : "Add a paper"}</span>
            </button>

            <button
              type="button"
              onClick={onToggleReasoningMode}
              className={`studio-composer__action flex items-center gap-2 px-3 py-1.5 text-xs ${
                reasoningMode === "deep_think" ? "is-selected" : ""
              }`}
            >
              <Sparkles size={13} />
              <span>{reasoningMode === "deep_think" ? "Deep Think" : "Standard"}</span>
            </button>
          </div>

          <span className="text-[10px] font-mono text-[var(--text-subtle)]">
            Enter to send · Multi-turn memory active
          </span>
        </div>
      </div>
    </div>
  );
}
