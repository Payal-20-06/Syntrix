"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import {
  BookMarked,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileCode2,
  FilePlus2,
  FileText,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Bold,
  Link2,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sigma,
  Sparkles,
  Table2,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import {
  createResearchPaper,
  deleteResearchPaper,
  downloadPaperDocx,
  fetchResearchPaper,
  fetchSharedPaper,
  listResearchPapers,
  runPaperAiAssist,
  runPaperPlagiarismCheck,
  searchPaperCitations,
  updatePaperShareSettings,
  updateResearchPaper,
  updateSharedPaper,
  type CitationLookupItem,
  type PaperAssistAction,
  type PaperSummary,
  type PlagiarismReport,
  type UserProfile,
} from "../api";
import {
  ACADEMIC_TEMPLATES,
  buildPaperLatex,
  buildPaperMarkdown,
  createTemplateSections,
  downloadTextFile,
  formatBibliographyEntry,
  formatInTextCitation,
  openAcademicPaperPdfPrint,
  type CitationStyleId,
  type PaperCitationItem,
  type PaperSectionItem,
  type PaperTemplateId,
} from "../paperTemplates";

interface PaperStudioProps {
  user: UserProfile | null;
  sharedToken?: string | null;
  onExitShared?: () => void;
  onRequireAuth: (mode: "login" | "signup") => void;
}

const LOCAL_DRAFT_KEY = "syntrix-local-paper-draft-v1";

function wordCount(text: string): number {
  const matches = text.match(/\b\w+\b/g);
  return matches ? matches.length : 0;
}

export function PaperStudio({
  user,
  sharedToken = null,
  onExitShared,
  onRequireAuth,
}: PaperStudioProps) {
  // Paper library & active document state
  const [papers, setPapers] = useState<PaperSummary[]>([]);
  const [activePaperId, setActivePaperId] = useState<string | null>(null);
  const [title, setTitle] = useState("Autonomous Research Agents with Verified Citations");
  const [authors, setAuthors] = useState("");
  const [affiliation, setAffiliation] = useState("");
  const [template, setTemplate] = useState<PaperTemplateId>("ieee");
  const [citationStyle, setCitationStyle] = useState<CitationStyleId>("ieee");
  const [sections, setSections] = useState<PaperSectionItem[]>(() => createTemplateSections("ieee"));
  const [citations, setCitations] = useState<PaperCitationItem[]>([]);
  const [activeSectionId, setActiveSectionId] = useState<string>("abstract");

  // Sharing state (separate View-Only & Editable tokens)
  const [viewToken, setViewToken] = useState<string>("");
  const [editToken, setEditToken] = useState<string>("");
  const [shareViewEnabled, setShareViewEnabled] = useState<boolean>(false);
  const [shareEditEnabled, setShareEditEnabled] = useState<boolean>(false);
  const [sharedAccessMode, setSharedAccessMode] = useState<"owner" | "view" | "edit">("owner");
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [copiedLinkType, setCopiedLinkType] = useState<"view" | "edit" | "bib" | null>(null);

  // Editor & UI panels
  const [editorMode, setEditorMode] = useState<"split" | "write" | "preview">("split");
  const [rightTab, setRightTab] = useState<"ai" | "citations" | "plagiarism">("ai");
  const [newPaperModalOpen, setNewPaperModalOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingPaper, setLoadingPaper] = useState(false);

  // AI Writing Assistant state
  const [aiInstructions, setAiInstructions] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiPreview, setAiPreview] = useState<string>("");
  const [aiSuggestedSections, setAiSuggestedSections] = useState<PaperSectionItem[] | null>(null);

  // Citation Lookup state
  const [citationQuery, setCitationQuery] = useState("");
  const [citationResults, setCitationResults] = useState<CitationLookupItem[]>([]);
  const [citationLoading, setCitationLoading] = useState(false);

  // Plagiarism Checker state
  const [plagiarismLoading, setPlagiarismLoading] = useState(false);
  const [plagiarismReport, setPlagiarismReport] = useState<PlagiarismReport | null>(null);
  const [paraphrasingSentence, setParaphrasingSentence] = useState<string | null>(null);

  const editorRef = useRef<HTMLTextAreaElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const isReadOnly = sharedAccessMode === "view";

  const activeSection = useMemo(
    () => sections.find((s) => s.id === activeSectionId) || sections[0],
    [sections, activeSectionId],
  );

  const totalWords = useMemo(
    () => sections.reduce((sum, s) => sum + wordCount(s.content), 0),
    [sections],
  );

  const flashStatus = (msg: string) => {
    setStatusNotice(msg);
    setErrorNotice(null);
    window.setTimeout(() => {
      setStatusNotice((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  // Close export dropdown on outside click
  useEffect(() => {
    if (!exportMenuOpen) return;
    const onPointer = (e: PointerEvent) => {
      if (!exportMenuRef.current?.contains(e.target as Node)) setExportMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [exportMenuOpen]);

  // Load Shared Paper if ?paper=<token> is active
  useEffect(() => {
    if (!sharedToken) {
      setSharedAccessMode("owner");
      return;
    }
    let active = true;
    setLoadingPaper(true);
    setErrorNotice(null);
    fetchSharedPaper(sharedToken)
      .then((doc) => {
        if (!active) return;
        setActivePaperId(doc.id);
        setTitle(doc.title);
        setAuthors(doc.authors);
        setAffiliation(doc.affiliation);
        setTemplate(doc.template);
        setCitationStyle(doc.citation_style);
        const secs = doc.sections.length ? doc.sections : createTemplateSections(doc.template);
        setSections(secs);
        setActiveSectionId(secs[0]?.id || "abstract");
        setCitations(doc.citations || []);
        setSharedAccessMode(doc.can_edit ? "edit" : "view");
        if (!doc.can_edit) {
          setEditorMode("preview");
        }
      })
      .catch((err) => {
        if (active) {
          setErrorNotice(err instanceof Error ? err.message : "Could not open shared paper.");
        }
      })
      .finally(() => {
        if (active) setLoadingPaper(false);
      });
    return () => {
      active = false;
    };
  }, [sharedToken]);

  // Load user's saved papers (or local draft for guests) when not viewing a shared link
  useEffect(() => {
    if (sharedToken) return;
    if (!user) {
      try {
        const raw = localStorage.getItem(LOCAL_DRAFT_KEY);
        if (raw) {
          const draft = JSON.parse(raw);
          if (draft.title) setTitle(draft.title);
          if (typeof draft.authors === "string") setAuthors(draft.authors);
          if (typeof draft.affiliation === "string") setAffiliation(draft.affiliation);
          if (draft.template && ACADEMIC_TEMPLATES[draft.template as PaperTemplateId]) {
            setTemplate(draft.template);
          }
          if (draft.citationStyle) setCitationStyle(draft.citationStyle);
          if (Array.isArray(draft.sections) && draft.sections.length) {
            setSections(draft.sections);
            setActiveSectionId(draft.sections[0].id);
          }
          if (Array.isArray(draft.citations)) setCitations(draft.citations);
        }
      } catch {
        /* ignore malformed local draft */
      }
      return;
    }

    let active = true;
    setAuthors((prev) => prev || user.name || user.email.split("@")[0]);
    setAffiliation((prev) => prev || user.workspace_name || "");

    listResearchPapers()
      .then(async (list) => {
        if (!active) return;
        setPapers(list);
        if (list.length > 0 && !activePaperId) {
          const detail = await fetchResearchPaper(list[0].id);
          if (!active) return;
          setActivePaperId(detail.id);
          setTitle(detail.title);
          setAuthors(detail.authors);
          setAffiliation(detail.affiliation);
          setTemplate(detail.template);
          setCitationStyle(detail.citation_style);
          const secs = detail.sections.length ? detail.sections : createTemplateSections(detail.template);
          setSections(secs);
          setActiveSectionId(secs[0]?.id || "abstract");
          setCitations(detail.citations || []);
          setViewToken(detail.view_token);
          setEditToken(detail.edit_token);
          setShareViewEnabled(detail.share_view_enabled);
          setShareEditEnabled(detail.share_edit_enabled);
        }
      })
      .catch((err) => {
        if (active) console.warn("Could not list papers:", err);
      });

    return () => {
      active = false;
    };
  }, [user, sharedToken]);

  // Persist guest draft in localStorage
  useEffect(() => {
    if (sharedToken || user) return;
    try {
      localStorage.setItem(
        LOCAL_DRAFT_KEY,
        JSON.stringify({ title, authors, affiliation, template, citationStyle, sections, citations }),
      );
    } catch {
      /* ignore storage quota */
    }
  }, [title, authors, affiliation, template, citationStyle, sections, citations, user, sharedToken]);

  const handleSelectPaper = async (paperId: string) => {
    setLoadingPaper(true);
    setErrorNotice(null);
    setPlagiarismReport(null);
    try {
      const detail = await fetchResearchPaper(paperId);
      setActivePaperId(detail.id);
      setTitle(detail.title);
      setAuthors(detail.authors);
      setAffiliation(detail.affiliation);
      setTemplate(detail.template);
      setCitationStyle(detail.citation_style);
      const secs = detail.sections.length ? detail.sections : createTemplateSections(detail.template);
      setSections(secs);
      setActiveSectionId(secs[0]?.id || "abstract");
      setCitations(detail.citations || []);
      setViewToken(detail.view_token);
      setEditToken(detail.edit_token);
      setShareViewEnabled(detail.share_view_enabled);
      setShareEditEnabled(detail.share_edit_enabled);
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : "Could not load paper.");
    } finally {
      setLoadingPaper(false);
    }
  };

  const handleCreateFromTemplate = async (tpl: PaperTemplateId) => {
    const meta = ACADEMIC_TEMPLATES[tpl];
    const newSecs = createTemplateSections(tpl);
    setNewPaperModalOpen(false);
    setPlagiarismReport(null);
    setAiPreview("");
    setAiSuggestedSections(null);

    if (user && !sharedToken) {
      setSaving(true);
      try {
        const created = await createResearchPaper({
          title: `Untitled ${meta.id.toUpperCase()} Paper`,
          authors: user.name || user.email.split("@")[0],
          affiliation: user.workspace_name || "",
          template: tpl,
          citation_style: meta.defaultCitationStyle,
          sections: newSecs,
          citations: [],
        });
        setActivePaperId(created.id);
        setTitle(created.title);
        setAuthors(created.authors);
        setAffiliation(created.affiliation);
        setTemplate(created.template);
        setCitationStyle(created.citation_style);
        setSections(created.sections);
        setActiveSectionId(created.sections[0]?.id || "abstract");
        setCitations([]);
        setViewToken(created.view_token);
        setEditToken(created.edit_token);
        setShareViewEnabled(false);
        setShareEditEnabled(false);
        setPapers(await listResearchPapers());
        flashStatus(`Created new ${meta.name} manuscript.`);
      } catch (err) {
        setErrorNotice(err instanceof Error ? err.message : "Could not create paper.");
      } finally {
        setSaving(false);
      }
      return;
    }

    setActivePaperId(null);
    setTitle(`Untitled ${meta.id.toUpperCase()} Paper`);
    setTemplate(tpl);
    setCitationStyle(meta.defaultCitationStyle);
    setSections(newSecs);
    setActiveSectionId(newSecs[0]?.id || "abstract");
    setCitations([]);
    flashStatus(`Loaded ${meta.name} template.`);
  };

  const handleSavePaper = async (): Promise<string | null> => {
    if (isReadOnly) return null;
    setSaving(true);
    setErrorNotice(null);
    try {
      if (sharedToken && sharedAccessMode === "edit") {
        await updateSharedPaper(sharedToken, {
          title,
          authors,
          affiliation,
          template,
          citation_style: citationStyle,
          sections,
          citations,
        });
        flashStatus("Saved collaborative edits.");
        return activePaperId;
      }

      if (!user) {
        flashStatus("Saved locally in browser. Sign in to sync & share.");
        return null;
      }

      if (activePaperId) {
        const updated = await updateResearchPaper(activePaperId, {
          title,
          authors,
          affiliation,
          template,
          citation_style: citationStyle,
          sections,
          citations,
        });
        setViewToken(updated.view_token);
        setEditToken(updated.edit_token);
        setPapers(await listResearchPapers());
        flashStatus("Manuscript saved.");
        return updated.id;
      }

      const created = await createResearchPaper({
        title,
        authors,
        affiliation,
        template,
        citation_style: citationStyle,
        sections,
        citations,
      });
      setActivePaperId(created.id);
      setViewToken(created.view_token);
      setEditToken(created.edit_token);
      setShareViewEnabled(created.share_view_enabled);
      setShareEditEnabled(created.share_edit_enabled);
      setPapers(await listResearchPapers());
      flashStatus("Manuscript saved to cloud.");
      return created.id;
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : "Failed to save paper.");
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePaper = async (paperId: string) => {
    try {
      await deleteResearchPaper(paperId);
      const next = papers.filter((p) => p.id !== paperId);
      setPapers(next);
      if (activePaperId === paperId) {
        if (next.length > 0) {
          await handleSelectPaper(next[0].id);
        } else {
          setActivePaperId(null);
          setSections(createTemplateSections("ieee"));
          setCitations([]);
        }
      }
      flashStatus("Paper deleted.");
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : "Could not delete paper.");
    }
  };

  const updateActiveSectionContent = (value: string) => {
    if (isReadOnly || !activeSection) return;
    setSections((prev) =>
      prev.map((s) => (s.id === activeSection.id ? { ...s, content: value } : s)),
    );
  };

  const insertSnippetAtCursor = (snippet: string) => {
    if (isReadOnly || !activeSection) return;
    const el = editorRef.current;
    if (!el) {
      updateActiveSectionContent(`${activeSection.content}${activeSection.content ? "\n" : ""}${snippet}`);
      return;
    }
    const start = el.selectionStart ?? activeSection.content.length;
    const end = el.selectionEnd ?? start;
    const next =
      activeSection.content.slice(0, start) + snippet + activeSection.content.slice(end);
    updateActiveSectionContent(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleAddCustomSection = () => {
    if (isReadOnly) return;
    const id = `sec_${Date.now().toString(36)}`;
    const newSec: PaperSectionItem = {
      id,
      title: "Appendix / Supplementary",
      content: "",
      guidance: "Add supplementary derivations, algorithms, or extended results.",
    };
    setSections((prev) => [...prev, newSec]);
    setActiveSectionId(id);
  };

  const handleDeleteSection = (id: string) => {
    if (isReadOnly || sections.length <= 1) return;
    const filtered = sections.filter((s) => s.id !== id);
    setSections(filtered);
    if (activeSectionId === id) setActiveSectionId(filtered[0].id);
  };

  // ----------------- AI WRITING ASSISTANT -----------------
  const handleRunAi = async (action: PaperAssistAction) => {
    if (isReadOnly) return;
    setAiBusy(true);
    setErrorNotice(null);
    setAiSuggestedSections(null);
    try {
      const res = await runPaperAiAssist({
        action,
        template,
        citation_style: citationStyle,
        title,
        topic: title,
        section_title: activeSection?.title || "Section",
        current_text: activeSection?.content || "",
        instructions: aiInstructions,
        all_sections: sections,
        citations,
      });
      setAiPreview(res.result);
      if (res.suggested_sections && res.suggested_sections.length > 0) {
        setAiSuggestedSections(res.suggested_sections);
      }
      if (action === "abstract") {
        const abs = sections.find((s) => s.title.toLowerCase() === "abstract");
        if (abs) setActiveSectionId(abs.id);
      }
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : "AI assistant request failed.");
    } finally {
      setAiBusy(false);
    }
  };

  // ----------------- CITATIONS LOOKUP -----------------
  const handleCitationSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!citationQuery.trim()) return;
    setCitationLoading(true);
    setErrorNotice(null);
    try {
      const res = await searchPaperCitations(citationQuery.trim(), 10);
      setCitationResults(res.results);
      if (res.results.length === 0) {
        flashStatus("No matching papers found. Try a broader title or DOI.");
      }
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : "Citation search failed.");
    } finally {
      setCitationLoading(false);
    }
  };

  const handleCiteAndAdd = (item: CitationLookupItem) => {
    if (isReadOnly) return;
    const existingIdx = citations.findIndex(
      (c) => (item.doi && c.doi === item.doi) || c.title.toLowerCase() === item.title.toLowerCase(),
    );
    let idxOneBased: number;
    if (existingIdx >= 0) {
      idxOneBased = existingIdx + 1;
    } else {
      const nextCit: PaperCitationItem = {
        id: item.id,
        key: item.key,
        title: item.title,
        authors: item.authors,
        year: item.year,
        venue: item.venue,
        doi: item.doi,
        url: item.url,
        source: item.source,
        abstract: item.abstract,
      };
      setCitations((prev) => [...prev, nextCit]);
      idxOneBased = citations.length + 1;
    }
    const marker = formatInTextCitation(item, idxOneBased, citationStyle);
    insertSnippetAtCursor(` ${marker}`);
    flashStatus(`Inserted citation ${marker}.`);
  };

  // ----------------- PLAGIARISM CHECKER -----------------
  const handleRunPlagiarismCheck = async () => {
    setPlagiarismLoading(true);
    setErrorNotice(null);
    try {
      const report = await runPaperPlagiarismCheck({ title, sections, citations });
      setPlagiarismReport(report);
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : "Plagiarism check failed.");
    } finally {
      setPlagiarismLoading(false);
    }
  };

  const handleParaphraseFlagged = async (sectionId: string, sentence: string) => {
    if (isReadOnly) return;
    setParaphrasingSentence(sentence);
    setErrorNotice(null);
    try {
      const sec = sections.find((s) => s.id === sectionId);
      const res = await runPaperAiAssist({
        action: "paraphrase",
        template,
        citation_style: citationStyle,
        title,
        section_title: sec?.title || "Section",
        current_text: sentence,
        instructions: "Rewrite into completely original scholarly wording while keeping exact technical meaning.",
      });
      if (res.result.trim()) {
        setSections((prev) =>
          prev.map((s) =>
            s.id === sectionId
              ? { ...s, content: s.content.replace(sentence, res.result.trim()) }
              : s,
          ),
        );
        setActiveSectionId(sectionId);
        flashStatus("Replaced flagged passage with original paraphrase.");
      }
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : "Could not paraphrase passage.");
    } finally {
      setParaphrasingSentence(null);
    }
  };

  // ----------------- DUAL-MODE SHARE (VIEW-ONLY & EDITABLE) -----------------
  const handleOpenShareModal = async () => {
    if (!user) {
      onRequireAuth("login");
      return;
    }
    let id = activePaperId;
    if (!id) {
      id = await handleSavePaper();
    }
    if (id) {
      setShareModalOpen(true);
    }
  };

  const handleUpdateShare = async (patch: {
    share_view_enabled?: boolean;
    share_edit_enabled?: boolean;
    rotate_view_token?: boolean;
    rotate_edit_token?: boolean;
  }) => {
    if (!activePaperId) return;
    setShareBusy(true);
    setErrorNotice(null);
    try {
      const res = await updatePaperShareSettings(activePaperId, patch);
      setViewToken(res.view_token);
      setEditToken(res.edit_token);
      setShareViewEnabled(res.share_view_enabled);
      setShareEditEnabled(res.share_edit_enabled);
      setPapers((prev) =>
        prev.map((p) =>
          p.id === activePaperId
            ? {
                ...p,
                share_view_enabled: res.share_view_enabled,
                share_edit_enabled: res.share_edit_enabled,
              }
            : p,
        ),
      );
      flashStatus("Share permissions updated.");
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : "Could not update share link.");
    } finally {
      setShareBusy(false);
    }
  };

  const shareOrigin = typeof window !== "undefined" ? window.location.origin : "";
  const viewShareUrl = viewToken ? `${shareOrigin}/?paper=${encodeURIComponent(viewToken)}` : "";
  const editShareUrl = editToken ? `${shareOrigin}/?paper=${encodeURIComponent(editToken)}` : "";

  const copyToClipboard = async (text: string, type: "view" | "edit" | "bib") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLinkType(type);
      window.setTimeout(() => setCopiedLinkType(null), 1800);
    } catch {
      /* ignore */
    }
  };

  // ----------------- EXPORTS (PDF, DOCX, LaTeX, Markdown) -----------------
  const paperPayload = {
    title,
    authors,
    affiliation,
    template,
    citation_style: citationStyle,
    sections,
    citations,
  };

  const slugName =
    (title || "research_paper")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 50) || "research_paper";

  const handleExportMarkdown = () => {
    setExportMenuOpen(false);
    downloadTextFile(`${slugName}.md`, buildPaperMarkdown(paperPayload), "text/markdown;charset=utf-8");
    flashStatus("Downloaded Markdown (.md).");
  };

  const handleExportLatex = () => {
    setExportMenuOpen(false);
    downloadTextFile(`${slugName}.tex`, buildPaperLatex(paperPayload), "application/x-tex;charset=utf-8");
    flashStatus("Downloaded Overleaf-ready LaTeX (.tex).");
  };

  const handleExportPdf = () => {
    setExportMenuOpen(false);
    if (!openAcademicPaperPdfPrint(paperPayload)) {
      setErrorNotice("Allow pop-ups to print or save the formatted PDF.");
    }
  };

  const handleExportDocx = async () => {
    setExportMenuOpen(false);
    try {
      await downloadPaperDocx(paperPayload);
      flashStatus("Downloaded Word document (.docx).");
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : "DOCX export failed.");
    }
  };

  const fullPreviewMarkdown = useMemo(() => {
    const parts: string[] = [];
    sections.forEach((sec, idx) => {
      const heading =
        template === "ieee" && sec.title.toLowerCase() !== "abstract"
          ? `${idx}. ${sec.title.toUpperCase()}`
          : sec.title;
      parts.push(`## ${heading}\n\n${sec.content.trim() || "*Start writing this section...*"}`);
    });
    if (citations.length > 0) {
      const refTitle = template === "mla" ? "Works Cited" : "References";
      const refLines = citations.map((c, i) => formatBibliographyEntry(c, i + 1, citationStyle));
      parts.push(`## ${refTitle}\n\n${refLines.join("\n\n")}`);
    }
    return parts.join("\n\n---\n\n");
  }, [sections, citations, template, citationStyle]);

  return (
    <div className="paper-studio">
      {/* ==================== TOP MANUSCRIPT BAR ==================== */}
      <div className="paper-topbar">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          {sharedAccessMode !== "owner" && (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium ${
                sharedAccessMode === "edit"
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
              }`}
            >
              {sharedAccessMode === "edit" ? <Pencil size={11} /> : <Lock size={11} />}
              <span>{sharedAccessMode === "edit" ? "Shared · Can Edit" : "Shared · View Only"}</span>
            </span>
          )}

          <select
            value={template}
            disabled={isReadOnly}
            onChange={(e) => {
              const nextTpl = e.target.value as PaperTemplateId;
              setTemplate(nextTpl);
              setCitationStyle(ACADEMIC_TEMPLATES[nextTpl].defaultCitationStyle);
            }}
            aria-label="Academic template"
            className="paper-select"
          >
            {Object.values(ACADEMIC_TEMPLATES).map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.id.toUpperCase()} Format
              </option>
            ))}
          </select>

          <select
            value={citationStyle}
            disabled={isReadOnly}
            onChange={(e) => setCitationStyle(e.target.value as CitationStyleId)}
            aria-label="Citation style"
            className="paper-select"
          >
            <option value="ieee">IEEE [1]</option>
            <option value="apa">APA (Author, Year)</option>
            <option value="mla">MLA</option>
            <option value="bibtex">BibTeX</option>
          </select>

          <span className="text-[11px] text-[var(--cgpt-text-muted)] hidden md:inline">
            {totalWords} words · {citations.length} refs
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="paper-seg">
            <button
              type="button"
              onClick={() => setEditorMode("write")}
              disabled={isReadOnly}
              className={editorMode === "write" ? "is-active" : ""}
            >
              Write
            </button>
            <button
              type="button"
              onClick={() => setEditorMode("split")}
              disabled={isReadOnly}
              className={editorMode === "split" ? "is-active" : ""}
            >
              Split
            </button>
            <button
              type="button"
              onClick={() => setEditorMode("preview")}
              className={editorMode === "preview" ? "is-active" : ""}
            >
              Preview
            </button>
          </div>

          {!isReadOnly && (
            <button
              type="button"
              onClick={() => void handleSavePaper()}
              disabled={saving}
              className="paper-btn"
              title="Save manuscript"
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
              <span>{saving ? "Saving…" : "Save"}</span>
            </button>
          )}

          {sharedAccessMode === "owner" && (
            <button
              type="button"
              onClick={() => void handleOpenShareModal()}
              className="paper-btn paper-btn--accent"
              title="Share view-only or editable link"
            >
              <Share2 size={13} />
              <span>Share</span>
            </button>
          )}

          {sharedAccessMode !== "owner" && onExitShared && (
            <button type="button" onClick={onExitShared} className="paper-btn">
              <span>My Workspace</span>
            </button>
          )}

          {/* Export Dropdown */}
          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              className="paper-btn"
            >
              <Download size={13} />
              <span>Export</span>
            </button>
            {exportMenuOpen && (
              <div className="paper-dropdown">
                <button type="button" onClick={handleExportPdf}>
                  <FileText size={14} />
                  <span>PDF ({template.toUpperCase()} Print Layout)</span>
                </button>
                <button type="button" onClick={() => void handleExportDocx()}>
                  <FileText size={14} />
                  <span>Word Document (.docx)</span>
                </button>
                <button type="button" onClick={handleExportLatex}>
                  <FileCode2 size={14} />
                  <span>LaTeX Source (.tex)</span>
                </button>
                <button type="button" onClick={handleExportMarkdown}>
                  <Code2 size={14} />
                  <span>Markdown (.md)</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Notices */}
      {statusNotice && (
        <div className="px-4 py-1.5 text-xs bg-emerald-500/10 border-b border-emerald-500/20 text-emerald-300 flex items-center justify-between">
          <span>{statusNotice}</span>
          <button type="button" onClick={() => setStatusNotice(null)} aria-label="Dismiss">
            <X size={12} />
          </button>
        </div>
      )}
      {errorNotice && (
        <div className="px-4 py-1.5 text-xs bg-rose-500/10 border-b border-rose-500/20 text-rose-300 flex items-center justify-between" role="alert">
          <span>{errorNotice}</span>
          <button type="button" onClick={() => setErrorNotice(null)} aria-label="Dismiss">
            <X size={12} />
          </button>
        </div>
      )}

      {/* ==================== 3-PANE WORKSPACE ==================== */}
      {loadingPaper ? (
        <div className="flex-1 flex items-center justify-center gap-2 text-sm text-[var(--cgpt-text-muted)]">
          <Loader2 size={16} className="animate-spin" />
          <span>Loading research manuscript…</span>
        </div>
      ) : (
        <div className="paper-body-grid">
          {/* LEFT RAIL: Papers & Guided Sections */}
          <aside className="paper-outline-rail">
            {sharedAccessMode === "owner" && (
              <div className="pb-3 mb-3 border-b border-[var(--cgpt-border)]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--cgpt-text-muted)]">
                    Manuscripts
                  </span>
                  <button
                    type="button"
                    onClick={() => setNewPaperModalOpen(true)}
                    className="paper-mini-btn"
                    title="New paper from academic template"
                  >
                    <FilePlus2 size={12} />
                    <span>New</span>
                  </button>
                </div>

                {papers.length > 0 ? (
                  <div className="space-y-1 max-h-36 overflow-y-auto">
                    {papers.map((p) => (
                      <div
                        key={p.id}
                        onClick={() => void handleSelectPaper(p.id)}
                        className={`paper-outline-item group ${activePaperId === p.id ? "is-active" : ""}`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs">{p.title}</div>
                          <div className="text-[10px] text-[var(--cgpt-text-muted)] flex items-center gap-1.5">
                            <span>{p.template.toUpperCase()}</span>
                            <span>·</span>
                            <span>{p.word_count}w</span>
                            {(p.share_view_enabled || p.share_edit_enabled) && (
                              <Link2 size={10} className="text-emerald-400" />
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeletePaper(p.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 text-[var(--cgpt-text-muted)] hover:text-rose-400 p-1"
                          aria-label={`Delete ${p.title}`}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--cgpt-text-muted)]">
                    {user ? "Save or click New to pick a template." : "Drafting locally. Sign in to save & share."}
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--cgpt-text-muted)]">
                Sections
              </span>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={handleAddCustomSection}
                  className="paper-mini-btn"
                  title="Add custom section"
                >
                  <Plus size={12} />
                  <span>Add</span>
                </button>
              )}
            </div>

            <div className="space-y-1 flex-1 overflow-y-auto">
              {sections.map((sec, idx) => (
                <div
                  key={sec.id}
                  onClick={() => setActiveSectionId(sec.id)}
                  className={`paper-outline-item group ${activeSection?.id === sec.id ? "is-active" : ""}`}
                >
                  <span className="text-[10px] font-mono text-[var(--cgpt-text-muted)] w-4 shrink-0">
                    {idx + 1}.
                  </span>
                  <span className="truncate flex-1 text-xs">{sec.title}</span>
                  <span className="text-[10px] text-[var(--cgpt-text-muted)]">
                    {wordCount(sec.content)}w
                  </span>
                  {!isReadOnly && sections.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteSection(sec.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 text-[var(--cgpt-text-muted)] hover:text-rose-400 p-0.5"
                      aria-label={`Remove ${sec.title}`}
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </aside>

          {/* CENTER: METADATA + RICH / LATEX EDITOR + LIVE PREVIEW */}
          <section className="paper-editor-pane">
            {/* Title, Authors & Affiliation */}
            <div className="paper-meta-header">
              <input
                type="text"
                value={title}
                disabled={isReadOnly}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Research Paper Title"
                className="paper-title-input"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                <input
                  type="text"
                  value={authors}
                  disabled={isReadOnly}
                  onChange={(e) => setAuthors(e.target.value)}
                  placeholder="Author(s) — e.g. Payal Maina, Alex Chen"
                  className="paper-meta-input"
                />
                <input
                  type="text"
                  value={affiliation}
                  disabled={isReadOnly}
                  onChange={(e) => setAffiliation(e.target.value)}
                  placeholder="Institution / Lab Affiliation"
                  className="paper-meta-input"
                />
              </div>
            </div>

            {/* Rich & LaTeX Formatting Toolbar */}
            {!isReadOnly && editorMode !== "preview" && (
              <div className="paper-toolbar">
                <button type="button" onClick={() => insertSnippetAtCursor("\n## Subheading\n")} title="Heading 2">
                  <Heading2 size={14} />
                </button>
                <button type="button" onClick={() => insertSnippetAtCursor("\n### Sub-section\n")} title="Heading 3">
                  <Heading3 size={14} />
                </button>
                <button type="button" onClick={() => insertSnippetAtCursor("**bold text**")} title="Bold">
                  <Bold size={14} />
                </button>
                <button type="button" onClick={() => insertSnippetAtCursor("*italic text*")} title="Italic">
                  <Italic size={14} />
                </button>
                <span className="paper-toolbar__sep" />
                <button
                  type="button"
                  onClick={() => insertSnippetAtCursor("$E = mc^2$")}
                  title="Inline LaTeX Math"
                >
                  <Sigma size={14} />
                  <span>Inline Math</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertSnippetAtCursor("\n$$\n\\mathcal{L}(\\theta) = -\\sum_{i=1}^{N} y_i \\log \\hat{y}_i\n$$\n")
                  }
                  title="Display LaTeX Equation"
                >
                  <Sigma size={14} />
                  <span>Equation</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertSnippetAtCursor(
                      "\n| Method | Accuracy (%) | Latency (ms) |\n| --- | --- | --- |\n| Baseline | 84.2 | 120 |\n| Proposed | **93.6** | **64** |\n",
                    )
                  }
                  title="Insert Table"
                >
                  <Table2 size={14} />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertSnippetAtCursor("\n![Figure 1: System Architecture](https://placehold.co/720x320)\n*Figure 1: Caption describing the experimental workflow.*\n")
                  }
                  title="Insert Figure"
                >
                  <ImageIcon size={14} />
                  <span>Figure</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertSnippetAtCursor("\n```python\ndef evaluate_citations(claims, sources):\n    return sum(1 for c in claims if c in sources) / max(1, len(claims))\n```\n")
                  }
                  title="Insert Code Block"
                >
                  <Code2 size={14} />
                  <span>Code</span>
                </button>
              </div>
            )}

            {/* Split / Write / Preview Area */}
            <div className={`paper-canvas ${editorMode === "split" ? "is-split" : ""}`}>
              {!isReadOnly && editorMode !== "preview" && activeSection && (
                <div className="paper-write-col">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <input
                      type="text"
                      value={activeSection.title}
                      onChange={(e) =>
                        setSections((prev) =>
                          prev.map((s) =>
                            s.id === activeSection.id ? { ...s, title: e.target.value } : s,
                          ),
                        )
                      }
                      className="bg-transparent border-0 text-sm font-semibold text-[var(--cgpt-text)] outline-none flex-1"
                    />
                    <span className="text-[11px] font-mono text-[var(--cgpt-text-muted)]">
                      {wordCount(activeSection.content)} words
                    </span>
                  </div>

                  {activeSection.guidance && (
                    <p className="text-[11.5px] text-[var(--cgpt-text-muted)] mb-2.5 leading-relaxed">
                      Tip: {activeSection.guidance}
                    </p>
                  )}

                  <textarea
                    ref={editorRef}
                    value={activeSection.content}
                    onChange={(e) => updateActiveSectionContent(e.target.value)}
                    placeholder={`Draft ${activeSection.title} here… Supports Markdown, tables, code blocks, and LaTeX math ($x^2$ or $$\\sum_{i=1}^n x_i$$).`}
                    className="paper-textarea"
                  />
                </div>
              )}

              {(editorMode === "preview" || editorMode === "split" || isReadOnly) && (
                <div className="paper-preview-col">
                  <div className="paper-preview-sheet">
                    <div className="text-center pb-4 mb-5 border-b border-[var(--cgpt-border)]">
                      <div className="text-[10px] font-mono uppercase tracking-widest text-[var(--cgpt-text-muted)] mb-2">
                        {ACADEMIC_TEMPLATES[template].name}
                      </div>
                      <h1 className="text-xl font-semibold text-[var(--cgpt-text)] m-0 leading-snug">
                        {title || "Untitled Research Paper"}
                      </h1>
                      {authors && (
                        <p className="text-xs text-[var(--cgpt-text-secondary)] mt-2 mb-0">{authors}</p>
                      )}
                      {affiliation && (
                        <p className="text-[11px] italic text-[var(--cgpt-text-muted)] mt-0.5 mb-0">
                          {affiliation}
                        </p>
                      )}
                    </div>

                    <div className="cgpt-markdown">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm, remarkMath]}
                        rehypePlugins={[rehypeKatex]}
                        components={{
                          table: ({ children }) => (
                            <div className="cgpt-table-wrap">
                              <table>{children}</table>
                            </div>
                          ),
                        }}
                      >
                        {editorMode === "split" && !isReadOnly && activeSection
                          ? `## ${activeSection.title}\n\n${activeSection.content || "*Live preview updates as you write…*"}`
                          : fullPreviewMarkdown}
                      </ReactMarkdown>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* RIGHT UTILITY DRAWER: AI ASSISTANT / CITATIONS / PLAGIARISM CHECKER */}
          <aside className="paper-tools-rail">
            <div className="paper-tabs">
              <button
                type="button"
                onClick={() => setRightTab("ai")}
                className={rightTab === "ai" ? "is-active" : ""}
              >
                <Sparkles size={13} />
                <span>AI Assist</span>
              </button>
              <button
                type="button"
                onClick={() => setRightTab("citations")}
                className={rightTab === "citations" ? "is-active" : ""}
              >
                <BookMarked size={13} />
                <span>Cite ({citations.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setRightTab("plagiarism")}
                className={rightTab === "plagiarism" ? "is-active" : ""}
              >
                <ShieldCheck size={13} />
                <span>Plagiarism</span>
              </button>
            </div>

            {/* TAB 1: AI WRITING ASSISTANT */}
            {rightTab === "ai" && (
              <div className="paper-tab-body">
                <p className="text-[11.5px] text-[var(--cgpt-text-muted)] mb-3">
                  Active section: <strong className="text-[var(--cgpt-text)]">{activeSection?.title}</strong>
                </p>

                <textarea
                  rows={2}
                  disabled={isReadOnly}
                  value={aiInstructions}
                  onChange={(e) => setAiInstructions(e.target.value)}
                  placeholder="Optional guidance (e.g. 'Focus on latency benchmarks', 'Keep under 200 words')…"
                  className="paper-small-input mb-3"
                />

                <div className="grid grid-cols-2 gap-1.5 mb-3">
                  <button
                    type="button"
                    disabled={aiBusy || isReadOnly}
                    onClick={() => void handleRunAi("outline")}
                    className="paper-tool-btn"
                  >
                    <Wand2 size={12} />
                    <span>Full Outline</span>
                  </button>
                  <button
                    type="button"
                    disabled={aiBusy || isReadOnly}
                    onClick={() => void handleRunAi("draft")}
                    className="paper-tool-btn"
                  >
                    <Sparkles size={12} />
                    <span>Draft Section</span>
                  </button>
                  <button
                    type="button"
                    disabled={aiBusy || isReadOnly}
                    onClick={() => void handleRunAi("expand")}
                    className="paper-tool-btn"
                  >
                    <Plus size={12} />
                    <span>Expand Text</span>
                  </button>
                  <button
                    type="button"
                    disabled={aiBusy || isReadOnly}
                    onClick={() => void handleRunAi("refine")}
                    className="paper-tool-btn"
                  >
                    <Pencil size={12} />
                    <span>Academic Tone</span>
                  </button>
                  <button
                    type="button"
                    disabled={aiBusy || isReadOnly}
                    onClick={() => void handleRunAi("summarize")}
                    className="paper-tool-btn"
                  >
                    <FileText size={12} />
                    <span>Summarize</span>
                  </button>
                  <button
                    type="button"
                    disabled={aiBusy || isReadOnly}
                    onClick={() => void handleRunAi("abstract")}
                    className="paper-tool-btn"
                  >
                    <BookMarked size={12} />
                    <span>Auto Abstract</span>
                  </button>
                </div>

                {aiBusy && (
                  <div className="flex items-center gap-2 text-xs text-[var(--cgpt-text-secondary)] py-4 justify-center">
                    <Loader2 size={14} className="animate-spin" />
                    <span>Drafting scholarly prose…</span>
                  </div>
                )}

                {!aiBusy && aiSuggestedSections && (
                  <div className="paper-card space-y-2">
                    <div className="text-xs font-medium text-[var(--cgpt-text)]">
                      Generated {aiSuggestedSections.length}-section outline
                    </div>
                    <ul className="text-[11px] text-[var(--cgpt-text-secondary)] space-y-1 pl-4 m-0">
                      {aiSuggestedSections.map((s) => (
                        <li key={s.id}>{s.title}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => {
                        setSections(aiSuggestedSections);
                        setActiveSectionId(aiSuggestedSections[0].id);
                        setAiSuggestedSections(null);
                        setAiPreview("");
                        flashStatus("Applied full AI outline to manuscript.");
                      }}
                      className="paper-btn paper-btn--accent w-full justify-center"
                    >
                      Apply Outline to Paper
                    </button>
                  </div>
                )}

                {!aiBusy && aiPreview && !aiSuggestedSections && (
                  <div className="paper-card space-y-2.5">
                    <div className="text-[11px] font-medium text-[var(--cgpt-text-muted)]">
                      AI Suggestion
                    </div>
                    <div className="text-xs text-[var(--cgpt-text)] whitespace-pre-wrap max-h-60 overflow-y-auto leading-relaxed">
                      {aiPreview}
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          updateActiveSectionContent(aiPreview);
                          setAiPreview("");
                          flashStatus(`Replaced ${activeSection?.title}.`);
                        }}
                        className="paper-btn paper-btn--accent flex-1 justify-center"
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          updateActiveSectionContent(
                            `${activeSection?.content ? `${activeSection.content}\n\n` : ""}${aiPreview}`,
                          );
                          setAiPreview("");
                          flashStatus(`Appended to ${activeSection?.title}.`);
                        }}
                        className="paper-btn flex-1 justify-center"
                      >
                        Append
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: CITATIONS & REFERENCES */}
            {rightTab === "citations" && (
              <div className="paper-tab-body">
                <form onSubmit={handleCitationSearch} className="flex gap-1.5 mb-3">
                  <input
                    type="text"
                    value={citationQuery}
                    onChange={(e) => setCitationQuery(e.target.value)}
                    placeholder="Search title or DOI (CrossRef, arXiv, S2)…"
                    className="paper-small-input flex-1"
                  />
                  <button
                    type="submit"
                    disabled={citationLoading}
                    className="paper-btn paper-btn--accent"
                    aria-label="Search citations"
                  >
                    {citationLoading ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
                  </button>
                </form>

                {citationResults.length > 0 && (
                  <div className="space-y-2 mb-4">
                    <div className="text-[10.5px] uppercase tracking-wider text-[var(--cgpt-text-muted)]">
                      Lookup Results
                    </div>
                    {citationResults.map((item) => (
                      <div key={item.id} className="paper-card space-y-1.5">
                        <div className="text-xs font-medium text-[var(--cgpt-text)] leading-snug">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-[var(--cgpt-text-muted)]">
                          {item.authors.slice(0, 3).join(", ")}
                          {item.year ? ` · ${item.year}` : ""} · {item.source}
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1">
                          {item.url ? (
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] underline text-[var(--cgpt-text-secondary)]"
                            >
                              View source
                            </a>
                          ) : (
                            <span />
                          )}
                          {!isReadOnly && (
                            <button
                              type="button"
                              onClick={() => handleCiteAndAdd(item)}
                              className="paper-mini-btn"
                            >
                              <Plus size={11} />
                              <span>Cite &amp; Add</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10.5px] uppercase tracking-wider text-[var(--cgpt-text-muted)]">
                    Paper Bibliography ({citationStyle.toUpperCase()})
                  </span>
                  {citations.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        void copyToClipboard(
                          citations
                            .map((c, idx) => formatBibliographyEntry(c, idx + 1, citationStyle))
                            .join("\n\n"),
                          "bib",
                        )
                      }
                      className="paper-mini-btn"
                    >
                      {copiedLinkType === "bib" ? <Check size={11} /> : <Copy size={11} />}
                      <span>{copiedLinkType === "bib" ? "Copied" : "Copy All"}</span>
                    </button>
                  )}
                </div>

                {citations.length === 0 ? (
                  <p className="text-xs text-[var(--cgpt-text-muted)]">
                    Search above to insert in-text citations and auto-build your bibliography.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {citations.map((cit, idx) => (
                      <div key={cit.id} className="paper-card space-y-1.5">
                        <pre className="text-[11px] text-[var(--cgpt-text-secondary)] whitespace-pre-wrap font-sans m-0 leading-relaxed">
                          {formatBibliographyEntry(cit, idx + 1, citationStyle)}
                        </pre>
                        {!isReadOnly && (
                          <div className="flex items-center justify-between pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                insertSnippetAtCursor(` ${formatInTextCitation(cit, idx + 1, citationStyle)}`)
                              }
                              className="text-[11px] text-[var(--cgpt-text)] underline"
                            >
                              Insert {formatInTextCitation(cit, idx + 1, citationStyle)}
                            </button>
                            <button
                              type="button"
                              onClick={() => setCitations((prev) => prev.filter((c) => c.id !== cit.id))}
                              className="text-[var(--cgpt-text-muted)] hover:text-rose-400"
                              aria-label="Remove citation"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: PLAGIARISM & ORIGINALITY CHECKER */}
            {rightTab === "plagiarism" && (
              <div className="paper-tab-body">
                <p className="text-[11.5px] text-[var(--cgpt-text-muted)] mb-3 leading-relaxed">
                  Scans your manuscript against CrossRef, arXiv, web sources, saved references, and
                  internal duplicates to calculate originality.
                </p>

                <button
                  type="button"
                  disabled={plagiarismLoading}
                  onClick={() => void handleRunPlagiarismCheck()}
                  className="paper-btn paper-btn--accent w-full justify-center mb-3"
                >
                  {plagiarismLoading ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <ShieldCheck size={14} />
                  )}
                  <span>{plagiarismLoading ? "Scanning Literature…" : "Run Plagiarism Check"}</span>
                </button>

                {plagiarismReport && (
                  <div className="space-y-3">
                    <div className="paper-card">
                      <div className="flex items-center justify-between mb-2">
                        <div>
                          <div className="text-[10.5px] uppercase tracking-wider text-[var(--cgpt-text-muted)]">
                            Originality Score
                          </div>
                          <div
                            className={`text-2xl font-semibold ${
                              plagiarismReport.originality_score >= 85
                                ? "text-emerald-400"
                                : plagiarismReport.originality_score >= 65
                                  ? "text-amber-400"
                                  : "text-rose-400"
                            }`}
                          >
                            {plagiarismReport.originality_score}%
                          </div>
                        </div>
                        <div className="text-right text-[11px] text-[var(--cgpt-text-muted)]">
                          <div>Similarity: {plagiarismReport.similarity_score}%</div>
                          <div>Checked: {plagiarismReport.total_sentences_checked} passages</div>
                          <div>Flagged: {plagiarismReport.flagged_count}</div>
                        </div>
                      </div>
                      <p className="text-[11.5px] text-[var(--cgpt-text-secondary)] m-0 leading-relaxed">
                        {plagiarismReport.summary}
                      </p>
                    </div>

                    {plagiarismReport.matches.map((match, idx) => (
                      <div key={idx} className="paper-card space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded ${
                              match.risk_level === "high"
                                ? "bg-rose-500/20 text-rose-300"
                                : match.risk_level === "medium"
                                  ? "bg-amber-500/20 text-amber-300"
                                  : "bg-zinc-500/20 text-zinc-300"
                            }`}
                          >
                            {match.similarity_percent}% match · {match.risk_level}
                          </span>
                          <span className="text-[10px] text-[var(--cgpt-text-muted)]">
                            {match.already_cited ? "Cited" : "Uncited"}
                          </span>
                        </div>

                        <div className="text-[11px] font-medium text-[var(--cgpt-text-muted)]">
                          Section: {match.section_title}
                        </div>
                        <p className="text-xs text-[var(--cgpt-text)] m-0 leading-relaxed">
                          “{match.sentence}”
                        </p>
                        <div className="text-[11px] text-[var(--cgpt-text-secondary)]">
                          <ShieldAlert size={11} className="inline mr-1" />
                          {match.source_url ? (
                            <a
                              href={match.source_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline"
                            >
                              {match.source_title}
                            </a>
                          ) : (
                            match.source_title
                          )}{" "}
                          ({match.source_provider})
                        </div>

                        {!isReadOnly && (
                          <button
                            type="button"
                            disabled={paraphrasingSentence === match.sentence}
                            onClick={() => void handleParaphraseFlagged(match.section_id, match.sentence)}
                            className="paper-mini-btn w-full justify-center mt-1"
                          >
                            {paraphrasingSentence === match.sentence ? (
                              <Loader2 size={11} className="animate-spin" />
                            ) : (
                              <Wand2 size={11} />
                            )}
                            <span>Paraphrase &amp; Improve Originality</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* ==================== NEW PAPER TEMPLATE MODAL ==================== */}
      {newPaperModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-[var(--cgpt-composer-border)] bg-[var(--cgpt-surface)] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-[var(--cgpt-text)] m-0">
                Choose Academic Template
              </h3>
              <button
                type="button"
                onClick={() => setNewPaperModalOpen(false)}
                className="cgpt-icon-btn"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-2">
              {Object.values(ACADEMIC_TEMPLATES).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => void handleCreateFromTemplate(tpl.id)}
                  className="w-full text-left p-3.5 rounded-xl border border-[var(--cgpt-border)] hover:border-[var(--cgpt-text-secondary)] hover:bg-[var(--cgpt-hover)] transition"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-[var(--cgpt-text)]">{tpl.name}</span>
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[var(--cgpt-code-bg)] text-[var(--cgpt-text-secondary)]">
                      {tpl.id}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--cgpt-text-secondary)] mt-1 mb-0">{tpl.subtitle}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== DUAL-MODE SHARE MODAL (VIEW-ONLY & EDITABLE) ==================== */}
      {shareModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--cgpt-composer-border)] bg-[var(--cgpt-surface)] p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[var(--cgpt-text)] m-0">
                  Share Research Paper
                </h3>
                <p className="text-xs text-[var(--cgpt-text-muted)] mt-1 mb-0">
                  Share read-only (non-editable) and collaborative editable links independently.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="cgpt-icon-btn"
                aria-label="Close share dialog"
              >
                <X size={16} />
              </button>
            </div>

            {/* 1. VIEW-ONLY (NON-EDITABLE) LINK */}
            <div className="paper-card space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Eye size={15} className="text-amber-400" />
                  <div>
                    <div className="text-xs font-semibold text-[var(--cgpt-text)]">
                      View-Only Link (Non-Editable)
                    </div>
                    <div className="text-[11px] text-[var(--cgpt-text-muted)]">
                      Reviewers &amp; readers can view and export, but cannot edit.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={shareBusy}
                  onClick={() => void handleUpdateShare({ share_view_enabled: !shareViewEnabled })}
                  className={`paper-toggle ${shareViewEnabled ? "is-on" : ""}`}
                >
                  {shareViewEnabled ? "Enabled" : "Off"}
                </button>
              </div>

              {shareViewEnabled && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={viewShareUrl}
                    className="paper-small-input flex-1 font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => void copyToClipboard(viewShareUrl, "view")}
                    className="paper-btn paper-btn--accent"
                  >
                    {copiedLinkType === "view" ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedLinkType === "view" ? "Copied" : "Copy"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={shareBusy}
                    onClick={() => void handleUpdateShare({ rotate_view_token: true })}
                    className="paper-btn"
                    title="Reset & revoke previous view link"
                  >
                    <RefreshCw size={13} />
                  </button>
                </div>
              )}
            </div>

            {/* 2. EDITABLE COLLABORATION LINK */}
            <div className="paper-card space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Pencil size={15} className="text-emerald-400" />
                  <div>
                    <div className="text-xs font-semibold text-[var(--cgpt-text)]">
                      Editable Link (Co-Authors)
                    </div>
                    <div className="text-[11px] text-[var(--cgpt-text-muted)]">
                      Collaborators with this link can edit sections, cite, and save.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={shareBusy}
                  onClick={() => void handleUpdateShare({ share_edit_enabled: !shareEditEnabled })}
                  className={`paper-toggle ${shareEditEnabled ? "is-on" : ""}`}
                >
                  {shareEditEnabled ? "Enabled" : "Off"}
                </button>
              </div>

              {shareEditEnabled && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={editShareUrl}
                    className="paper-small-input flex-1 font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => void copyToClipboard(editShareUrl, "edit")}
                    className="paper-btn paper-btn--accent"
                  >
                    {copiedLinkType === "edit" ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedLinkType === "edit" ? "Copied" : "Copy"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={shareBusy}
                    onClick={() => void handleUpdateShare({ rotate_edit_token: true })}
                    className="paper-btn"
                    title="Reset & revoke previous edit link"
                  >
                    <RefreshCw size={13} />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
