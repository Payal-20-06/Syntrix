export type PaperTemplateId = "ieee" | "apa" | "mla" | "acm" | "springer";
export type CitationStyleId = "ieee" | "apa" | "mla" | "bibtex";

export interface PaperSectionItem {
  id: string;
  title: string;
  content: string;
  guidance?: string | null;
}

export interface PaperCitationItem {
  id: string;
  key: string;
  title: string;
  authors: string[];
  year?: number | null;
  venue?: string | null;
  doi?: string | null;
  url?: string | null;
  source?: string | null;
  abstract?: string | null;
}

export interface AcademicTemplateMeta {
  id: PaperTemplateId;
  name: string;
  subtitle: string;
  defaultCitationStyle: CitationStyleId;
  layoutNotes: string;
  sections: PaperSectionItem[];
}

export const ACADEMIC_TEMPLATES: Record<PaperTemplateId, AcademicTemplateMeta> = {
  ieee: {
    id: "ieee",
    name: "IEEE Conference / Transactions",
    subtitle: "Two-column technical format · Numbered [1] citations",
    defaultCitationStyle: "ieee",
    layoutNotes: "Two-column layout, Roman/numbered uppercase section headers, IEEEtran LaTeX class.",
    sections: [
      {
        id: "abstract",
        title: "Abstract",
        guidance: "150–250 words summarizing problem, method, quantitative results, and key contribution.",
        content: "",
      },
      {
        id: "introduction",
        title: "Introduction",
        guidance: "Establish context, research gap, problem statement, and numbered contributions.",
        content: "",
      },
      {
        id: "literature_review",
        title: "Literature Review",
        guidance: "Compare prior state-of-the-art methods and highlight open limitations.",
        content: "",
      },
      {
        id: "methodology",
        title: "Methodology",
        guidance: "Detail architecture, equations ($\\mathcal{L} = ...$), datasets, and evaluation metrics.",
        content: "",
      },
      {
        id: "results",
        title: "Results",
        guidance: "Present quantitative benchmarks, ablation tables, and visual comparisons.",
        content: "",
      },
      {
        id: "discussion",
        title: "Discussion",
        guidance: "Interpret findings, error analysis, limitations, and broader implications.",
        content: "",
      },
      {
        id: "conclusion",
        title: "Conclusion",
        guidance: "Synthesize main takeaways and concrete directions for future research.",
        content: "",
      },
    ],
  },
  apa: {
    id: "apa",
    name: "APA 7th Edition",
    subtitle: "Double-spaced manuscript · Author-Year citations",
    defaultCitationStyle: "apa",
    layoutNotes: "Single-column double-spaced layout, author-date citations (Smith, 2025), APA 7 style.",
    sections: [
      {
        id: "abstract",
        title: "Abstract",
        guidance: "Concise 150–250 word overview followed by 3–5 keywords.",
        content: "",
      },
      {
        id: "introduction",
        title: "Introduction",
        guidance: "Present background literature, theoretical framing, and research hypotheses.",
        content: "",
      },
      {
        id: "literature_review",
        title: "Literature Review",
        guidance: "Synthesize empirical evidence thematically using (Author, Year) citations.",
        content: "",
      },
      {
        id: "methodology",
        title: "Methodology",
        guidance: "Describe participants/data, instruments, procedures, and statistical design.",
        content: "",
      },
      {
        id: "results",
        title: "Results",
        guidance: "Report statistical outcomes, confidence intervals, and tables objectively.",
        content: "",
      },
      {
        id: "discussion",
        title: "Discussion",
        guidance: "Connect findings back to hypotheses, limitations, and practical impact.",
        content: "",
      },
      {
        id: "conclusion",
        title: "Conclusion",
        guidance: "Summarize core conclusions and future research avenues.",
        content: "",
      },
    ],
  },
  mla: {
    id: "mla",
    name: "MLA 9th Edition",
    subtitle: "Humanities & liberal arts · Author-Page citations",
    defaultCitationStyle: "mla",
    layoutNotes: "Clean single-column double-spaced prose with Works Cited section.",
    sections: [
      {
        id: "abstract",
        title: "Abstract",
        guidance: "Brief overview of your central thesis and interpretive scope.",
        content: "",
      },
      {
        id: "introduction",
        title: "Introduction",
        guidance: "Introduce the primary work/topic and articulate a clear thesis statement.",
        content: "",
      },
      {
        id: "literature_review",
        title: "Literature Review",
        guidance: "Engage with key critical perspectives and scholarly debates.",
        content: "",
      },
      {
        id: "methodology",
        title: "Methodology",
        guidance: "Outline your analytical framework, archival sources, or close-reading approach.",
        content: "",
      },
      {
        id: "results",
        title: "Results",
        guidance: "Present textual evidence, thematic findings, and comparative analyses.",
        content: "",
      },
      {
        id: "discussion",
        title: "Discussion",
        guidance: "Evaluate significance, counterarguments, and historical/cultural resonance.",
        content: "",
      },
      {
        id: "conclusion",
        title: "Conclusion",
        guidance: "Restate the thesis in light of the evidence and offer closing reflections.",
        content: "",
      },
    ],
  },
  acm: {
    id: "acm",
    name: "ACM SIGCONF",
    subtitle: "Computing & HCI proceedings · Two-column layout",
    defaultCitationStyle: "ieee",
    layoutNotes: "Two-column ACM SIGCONF style with numbered references and acmart LaTeX output.",
    sections: [
      {
        id: "abstract",
        title: "Abstract",
        guidance: "Summarize motivation, system design, evaluation findings, and takeaways.",
        content: "",
      },
      {
        id: "introduction",
        title: "Introduction",
        guidance: "Motivate the computing challenge and list concrete research contributions.",
        content: "",
      },
      {
        id: "literature_review",
        title: "Literature Review",
        guidance: "Survey related systems, algorithms, and empirical evaluations.",
        content: "",
      },
      {
        id: "methodology",
        title: "Methodology",
        guidance: "Specify system design, algorithms, complexity, and experimental protocol.",
        content: "",
      },
      {
        id: "results",
        title: "Results",
        guidance: "Present benchmarks, latency/accuracy tables, and user study outcomes.",
        content: "",
      },
      {
        id: "discussion",
        title: "Discussion",
        guidance: "Address threats to validity, trade-offs, and deployment considerations.",
        content: "",
      },
      {
        id: "conclusion",
        title: "Conclusion",
        guidance: "Wrap up findings and outline open directions.",
        content: "",
      },
    ],
  },
  springer: {
    id: "springer",
    name: "Springer LNCS",
    subtitle: "Lecture Notes in Computer Science · Clean single-column",
    defaultCitationStyle: "ieee",
    layoutNotes: "Single-column Springer LNCS typography with numbered sections and llncs LaTeX class.",
    sections: [
      {
        id: "abstract",
        title: "Abstract",
        guidance: "150–250 words plus 4–6 keywords summarizing scope and results.",
        content: "",
      },
      {
        id: "introduction",
        title: "Introduction",
        guidance: "Introduce problem domain, motivation, and paper organization.",
        content: "",
      },
      {
        id: "literature_review",
        title: "Literature Review",
        guidance: "Review foundational and recent works clearly linked to your approach.",
        content: "",
      },
      {
        id: "methodology",
        title: "Methodology",
        guidance: "Formalize notation, models, equations, and experimental setup.",
        content: "",
      },
      {
        id: "results",
        title: "Results",
        guidance: "Report empirical evaluations, comparisons, and statistical significance.",
        content: "",
      },
      {
        id: "discussion",
        title: "Discussion",
        guidance: "Analyze strengths, failure modes, and theoretical implications.",
        content: "",
      },
      {
        id: "conclusion",
        title: "Conclusion",
        guidance: "Conclude concisely and highlight future extensions.",
        content: "",
      },
    ],
  },
};

export function createTemplateSections(template: PaperTemplateId): PaperSectionItem[] {
  return ACADEMIC_TEMPLATES[template].sections.map((s) => ({ ...s }));
}

function surnameOf(author: string): string {
  const parts = author.trim().split(/\s+/);
  return parts[parts.length - 1] || "Author";
}

function formatAuthorApa(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return name.trim();
  const last = parts[parts.length - 1];
  const initials = parts
    .slice(0, -1)
    .map((p) => `${p[0].toUpperCase()}.`)
    .join(" ");
  return `${last}, ${initials}`;
}

function formatAuthorIeee(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return name.trim();
  const last = parts[parts.length - 1];
  const initials = parts
    .slice(0, -1)
    .map((p) => `${p[0].toUpperCase()}.`)
    .join(" ");
  return `${initials} ${last}`;
}

export function formatInTextCitation(
  item: PaperCitationItem,
  indexOneBased: number,
  style: CitationStyleId,
): string {
  if (style === "ieee") return `[${indexOneBased}]`;
  if (style === "bibtex") return `\\cite{${item.key}}`;
  const lead = item.authors.length > 0 ? surnameOf(item.authors[0]) : "Author";
  const etAl = item.authors.length > 2 ? " et al." : item.authors.length === 2 ? ` & ${surnameOf(item.authors[1])}` : "";
  if (style === "mla") return `(${lead}${etAl})`;
  return `(${lead}${etAl}, ${item.year ?? "n.d."})`;
}

export function formatBibliographyEntry(
  item: PaperCitationItem,
  indexOneBased: number,
  style: CitationStyleId,
): string {
  const yearStr = item.year ? String(item.year) : "n.d.";
  const venueStr = item.venue || "Preprint";
  const doiUrl = item.doi ? `https://doi.org/${item.doi}` : item.url || "";

  if (style === "apa") {
    let auth = "Unknown Author";
    if (item.authors.length === 1) auth = formatAuthorApa(item.authors[0]);
    else if (item.authors.length > 1 && item.authors.length <= 5) {
      const f = item.authors.map(formatAuthorApa);
      auth = `${f.slice(0, -1).join(", ")}, & ${f[f.length - 1]}`;
    } else if (item.authors.length > 5) {
      auth = `${formatAuthorApa(item.authors[0])}, et al.`;
    }
    return `${auth} (${yearStr}). ${item.title}. ${venueStr}.${doiUrl ? ` ${doiUrl}` : ""}`;
  }

  if (style === "mla") {
    let auth = "Unknown Author";
    if (item.authors.length === 1) {
      const parts = item.authors[0].split(/\s+/);
      auth = parts.length > 1 ? `${parts[parts.length - 1]}, ${parts.slice(0, -1).join(" ")}` : item.authors[0];
    } else if (item.authors.length >= 2) {
      const parts = item.authors[0].split(/\s+/);
      const first = parts.length > 1 ? `${parts[parts.length - 1]}, ${parts.slice(0, -1).join(" ")}` : item.authors[0];
      auth = item.authors.length === 2 ? `${first}, and ${item.authors[1]}` : `${first}, et al.`;
    }
    return `${auth}. "${item.title}." ${venueStr}, ${yearStr}.${doiUrl ? ` ${doiUrl}.` : ""}`;
  }

  if (style === "bibtex") {
    const bibAuthors = item.authors.length ? item.authors.join(" and ") : "Unknown Author";
    const lines = [
      `@article{${item.key},`,
      `  title = {${item.title}},`,
      `  author = {${bibAuthors}},`,
      `  journal = {${venueStr}},`,
      `  year = {${yearStr}},`,
    ];
    if (item.doi) lines.push(`  doi = {${item.doi}},`);
    else if (item.url) lines.push(`  url = {${item.url}},`);
    lines.push("}");
    return lines.join("\n");
  }

  // IEEE
  let auth = "Unknown Author";
  if (item.authors.length === 1) auth = formatAuthorIeee(item.authors[0]);
  else if (item.authors.length > 1 && item.authors.length <= 3) {
    const f = item.authors.map(formatAuthorIeee);
    auth = `${f.slice(0, -1).join(", ")}, and ${f[f.length - 1]}`;
  } else if (item.authors.length > 3) {
    auth = `${formatAuthorIeee(item.authors[0])} et al.`;
  }
  const tail = item.doi ? `, doi: ${item.doi}` : item.url ? `. [Online]. Available: ${item.url}` : "";
  return `[${indexOneBased}] ${auth}, "${item.title}," ${venueStr}, ${yearStr}${tail}.`;
}

function escapeLatexText(text: string): string {
  // Preserve math blocks ($...$ and $$...$$) while escaping LaTeX specials in normal prose
  const parts = text.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+\$)/g);
  return parts
    .map((part) => {
      if (part.startsWith("$")) return part;
      return part
        .replace(/\\/g, "\\textbackslash{}")
        .replace(/([&%#_{}])/g, "\\$1")
        .replace(/\^/g, "\\^{}")
        .replace(/~/g, "\\~{}")
        .replace(/\*\*([^*]+)\*\*/g, "\\textbf{$1}")
        .replace(/\*([^*]+)\*/g, "\\textit{$1}");
    })
    .join("");
}

export function buildPaperMarkdown(paper: {
  title: string;
  authors: string;
  affiliation: string;
  template: PaperTemplateId;
  citation_style: CitationStyleId;
  sections: PaperSectionItem[];
  citations: PaperCitationItem[];
}): string {
  const lines: string[] = [
    `# ${paper.title || "Untitled Research Paper"}`,
    "",
  ];
  if (paper.authors.trim()) lines.push(`**Authors:** ${paper.authors.trim()}`);
  if (paper.affiliation.trim()) lines.push(`**Affiliation:** ${paper.affiliation.trim()}`);
  lines.push(`**Template:** ${paper.template.toUpperCase()} · **Citation Style:** ${paper.citation_style.toUpperCase()}`);
  lines.push("", "---", "");

  for (const sec of paper.sections) {
    lines.push(`## ${sec.title}`, "", sec.content.trim() || "_(Section draft pending)_", "");
  }

  if (paper.citations.length > 0) {
    const refHeading = paper.template === "mla" ? "Works Cited" : "References";
    lines.push(`## ${refHeading}`, "");
    paper.citations.forEach((cit, idx) => {
      lines.push(formatBibliographyEntry(cit, idx + 1, paper.citation_style), "");
    });
  }

  return lines.join("\n").trimEnd() + "\n";
}

export function buildPaperLatex(paper: {
  title: string;
  authors: string;
  affiliation: string;
  template: PaperTemplateId;
  citation_style: CitationStyleId;
  sections: PaperSectionItem[];
  citations: PaperCitationItem[];
}): string {
  const docClassMap: Record<PaperTemplateId, string> = {
    ieee: "\\documentclass[conference]{IEEEtran}",
    acm: "\\documentclass[sigconf]{acmart}",
    springer: "\\documentclass[runningheads]{llncs}",
    apa: "\\documentclass[12pt]{article}",
    mla: "\\documentclass[12pt]{article}",
  };

  const abstractSec = paper.sections.find((s) => s.title.toLowerCase() === "abstract");
  const bodySections = paper.sections.filter((s) => s.title.toLowerCase() !== "abstract");

  const lines: string[] = [
    docClassMap[paper.template],
    "\\usepackage[utf8]{inputenc}",
    "\\usepackage{amsmath,amssymb,amsfonts}",
    "\\usepackage{graphicx}",
    "\\usepackage{hyperref}",
    "\\usepackage{booktabs}",
    "",
    `\\title{${escapeLatexText(paper.title || "Untitled Research Paper")}}`,
    `\\author{${escapeLatexText(paper.authors || "Author Name")}${paper.affiliation ? ` \\\\ ${escapeLatexText(paper.affiliation)}` : ""}}`,
    "\\date{\\today}",
    "",
    "\\begin{document}",
    "\\maketitle",
    "",
  ];

  if (abstractSec && abstractSec.content.trim()) {
    lines.push("\\begin{abstract}");
    lines.push(escapeLatexText(abstractSec.content.trim()));
    lines.push("\\end{abstract}", "");
  }

  for (const sec of bodySections) {
    lines.push(`\\section{${escapeLatexText(sec.title)}}`);
    lines.push(escapeLatexText(sec.content.trim() || "% Write section content here"), "");
  }

  if (paper.citations.length > 0) {
    lines.push("\\begin{thebibliography}{99}");
    paper.citations.forEach((cit, idx) => {
      const entry = formatBibliographyEntry(cit, idx + 1, paper.citation_style === "bibtex" ? "ieee" : paper.citation_style);
      lines.push(`\\bibitem{${cit.key}} ${escapeLatexText(entry.replace(/^\[\d+\]\s*/, ""))}`);
    });
    lines.push("\\end{thebibliography}", "");

    lines.push("% --- BibTeX Reference Entries ---");
    paper.citations.forEach((cit, idx) => {
      const bib = formatBibliographyEntry(cit, idx + 1, "bibtex");
      bib.split("\n").forEach((bLine) => lines.push(`% ${bLine}`));
    });
  }

  lines.push("\\end{document}", "");
  return lines.join("\n");
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openAcademicPaperPdfPrint(paper: {
  title: string;
  authors: string;
  affiliation: string;
  template: PaperTemplateId;
  citation_style: CitationStyleId;
  sections: PaperSectionItem[];
  citations: PaperCitationItem[];
}): boolean {
  const win = window.open("", "_blank", "noopener,noreferrer");
  if (!win) return false;

  const isTwoCol = paper.template === "ieee" || paper.template === "acm";
  const isDoubleSpaced = paper.template === "apa" || paper.template === "mla";

  const sectionsHtml = paper.sections
    .map((sec, idx) => {
      const heading =
        paper.template === "ieee" && sec.title.toLowerCase() !== "abstract"
          ? `${idx}. ${sec.title.toUpperCase()}`
          : sec.title;
      const paragraphs = (sec.content || "")
        .split(/\n{2,}/)
        .filter((p) => p.trim())
        .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`)
        .join("");
      return `<section class="${sec.title.toLowerCase() === "abstract" ? "abstract" : ""}">
        <h2>${escapeHtml(heading)}</h2>
        ${paragraphs || "<p><em>(No content yet)</em></p>"}
      </section>`;
    })
    .join("");

  const refsHtml = paper.citations.length
    ? `<section class="references">
        <h2>${paper.template === "mla" ? "Works Cited" : "References"}</h2>
        ${paper.citations
          .map((c, idx) => `<p class="ref-item">${escapeHtml(formatBibliographyEntry(c, idx + 1, paper.citation_style))}</p>`)
          .join("")}
      </section>`
    : "";

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(paper.title || "Research Paper")}</title>
  <style>
    @page { size: letter; margin: 0.85in; }
    body {
      font-family: "Times New Roman", Georgia, serif;
      color: #111;
      font-size: ${isTwoCol ? "10pt" : "11.5pt"};
      line-height: ${isDoubleSpaced ? "2.0" : "1.45"};
      margin: 0;
    }
    header { text-align: center; margin-bottom: 22px; border-bottom: 1px solid #ddd; padding-bottom: 14px; }
    h1 { font-size: ${isTwoCol ? "18pt" : "16pt"}; margin: 0 0 8px; line-height: 1.25; }
    .authors { font-size: 11pt; margin: 0; }
    .affiliation { font-size: 10pt; font-style: italic; color: #444; margin: 4px 0 0; }
    .paper-body { ${isTwoCol ? "column-count: 2; column-gap: 24px;" : ""} }
    .abstract { ${isTwoCol ? "column-span: all; margin-bottom: 16px;" : ""} }
    h2 { font-size: 12pt; margin: 16px 0 6px; break-after: avoid; }
    p { margin: 0 0 10px; text-align: justify; }
    .ref-item { padding-left: 20px; text-indent: -20px; font-size: 9.5pt; line-height: 1.4; }
  </style>
</head>
<body>
  <header>
    <h1>${escapeHtml(paper.title || "Untitled Research Paper")}</h1>
    ${paper.authors ? `<p class="authors">${escapeHtml(paper.authors)}</p>` : ""}
    ${paper.affiliation ? `<p class="affiliation">${escapeHtml(paper.affiliation)}</p>` : ""}
  </header>
  <main class="paper-body">
    ${sectionsHtml}
    ${refsHtml}
  </main>
  <script>window.addEventListener("load", () => setTimeout(() => window.print(), 250));</script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}
