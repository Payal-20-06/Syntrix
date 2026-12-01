import type { ResearchResponse } from "./api";

export interface ResearchReportMessage {
  role: "user" | "assistant";
  content: string;
  sources?: ResearchResponse["sources"];
  key_findings?: string[];
}

function safeExternalUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function reportTitle(title: string): string {
  return title.trim() || "Research report";
}

export function buildResearchReportMarkdown(
  title: string,
  messages: ResearchReportMessage[],
  exportedAt = new Date(),
): string {
  const lines = [
    `# ${reportTitle(title)}`,
    "",
    `Exported: ${exportedAt.toISOString()}`,
    "",
    "---",
    "",
  ];
  let questionNumber = 0;
  let answerNumber = 0;

  for (const message of messages) {
    if (message.role === "user") {
      questionNumber += 1;
      lines.push(`## Research question ${questionNumber}`, "", message.content, "");
      continue;
    }

    answerNumber += 1;
    lines.push(`## Findings ${answerNumber}`, "", message.content, "");

    if (message.key_findings?.length) {
      lines.push("### Key findings", "");
      lines.push(...message.key_findings.map((finding) => `- ${finding}`), "");
    }

    if (message.sources?.length) {
      lines.push("### Sources", "");
      for (const source of message.sources) {
        lines.push(`- **[${source.source_id}] ${source.title}**`);
        if (source.provider) lines.push(`  - Provider: ${source.provider}`);
        const externalUrl = safeExternalUrl(source.url);
        if (externalUrl) {
          lines.push(`  - URL: ${externalUrl}`);
        } else if (source.provider === "pdf" || source.url?.startsWith("pdf://")) {
          lines.push(`  - Uploaded PDF${source.pdf_page ? `, page ${source.pdf_page}` : ""}`);
        }
        const citationDetails = [source.authors, source.year, source.doi].filter(Boolean);
        if (citationDetails.length) {
          lines.push(`  - Citation details: ${citationDetails.join("; ")}`);
        }
        if (source.snippet) lines.push(`  - Excerpt: ${source.snippet}`);
      }
      lines.push("");
    }
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

export function buildResearchReportHtml(
  title: string,
  messages: ResearchReportMessage[],
  exportedAt = new Date(),
): string {
  const content = messages.map((message) => {
    if (message.role === "user") {
      return `<section class="question"><h2>Research question</h2><p>${escapeHtml(message.content)}</p></section>`;
    }

    const findings = message.key_findings?.length
      ? `<h3>Key findings</h3><ul>${message.key_findings
          .map((finding) => `<li>${escapeHtml(finding)}</li>`)
          .join("")}</ul>`
      : "";
    const sources = message.sources?.length
      ? `<h3>Sources</h3><ol class="sources">${message.sources.map((source) => {
          const url = safeExternalUrl(source.url);
          const sourceTitle = escapeHtml(source.title);
          const titleContent = url
            ? `<a href="${escapeHtml(url)}">${sourceTitle}</a>`
            : sourceTitle;
          const details = [
            source.provider ? `Provider: ${source.provider}` : "",
            source.authors,
            source.year?.toString(),
            source.doi ? `DOI: ${source.doi}` : "",
            source.pdf_page ? `Page ${source.pdf_page}` : "",
          ].filter(Boolean);
          return `<li><strong>[${escapeHtml(source.source_id)}] ${titleContent}</strong>${
            details.length ? `<div class="source-details">${escapeHtml(details.join(" · "))}</div>` : ""
          }${
            source.snippet ? `<p class="snippet">${escapeHtml(source.snippet)}</p>` : ""
          }</li>`;
        }).join("")}</ol>`
      : "";

    return `<section class="answer"><h2>Research findings</h2><div class="answer-text">${escapeHtml(message.content)}</div>${findings}${sources}</section>`;
  }).join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(reportTitle(title))}</title>
  <style>
    @page { margin: 18mm; }
    * { box-sizing: border-box; }
    body { color: #172033; font: 14px/1.65 Arial, sans-serif; margin: 0 auto; max-width: 850px; padding: 32px; }
    h1 { font-size: 28px; line-height: 1.25; margin: 0 0 8px; }
    h2 { border-bottom: 1px solid #dce2ea; color: #176b87; font-size: 18px; margin: 28px 0 12px; padding-bottom: 6px; }
    h3 { font-size: 14px; margin: 20px 0 8px; }
    .meta { color: #647084; font-size: 12px; margin: 0 0 24px; }
    .answer-text, .question p { white-space: pre-wrap; overflow-wrap: anywhere; }
    .question, .answer { break-inside: avoid; }
    .sources { padding-left: 22px; }
    .sources li { margin: 0 0 14px; overflow-wrap: anywhere; }
    .source-details, .snippet { color: #5b6678; font-size: 12px; margin: 4px 0 0; }
    a { color: #176b87; overflow-wrap: anywhere; }
    .print-hint { color: #647084; font-size: 12px; margin-top: 30px; }
    @media print { body { max-width: none; padding: 0; } .print-hint { display: none; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(reportTitle(title))}</h1>
  <p class="meta">Syntrix research report · Exported ${escapeHtml(exportedAt.toLocaleString())}</p>
  ${content}
  <p class="print-hint">Use your browser’s print dialog to choose “Save as PDF”.</p>
</body>
</html>`;
}

function createFilename(title: string, extension: string): string {
  const slug = reportTitle(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  return `${slug || "research-report"}.${extension}`;
}

export function downloadResearchReportMarkdown(
  title: string,
  messages: ResearchReportMessage[],
): void {
  const blob = new Blob([buildResearchReportMarkdown(title, messages)], {
    type: "text/markdown;charset=utf-8",
  });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = createFilename(title, "md");
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export function openResearchReportPdf(
  title: string,
  messages: ResearchReportMessage[],
): boolean {
  const printWindow = window.open("", "_blank");
  if (!printWindow) return false;

  printWindow.opener = null;
  printWindow.document.open();
  printWindow.document.write(buildResearchReportHtml(title, messages));
  printWindow.document.close();
  printWindow.setTimeout(() => {
    if (!printWindow.closed) printWindow.print();
  }, 250);
  return true;
}
