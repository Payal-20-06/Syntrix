import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildResearchReportHtml,
  buildResearchReportMarkdown,
} from './reportExport.ts';

const exportedAt = new Date('2026-12-01T10:00:00.000Z');
const messages = [
  { role: 'user', content: 'Compare evidence for retrieval methods.' },
  {
    role: 'assistant',
    content: 'Hybrid retrieval combines dense and sparse search [S1].',
    key_findings: ['Dense and sparse retrieval can be combined.'],
    sources: [
      {
        source_id: 'S1',
        title: 'Retrieval <Study>',
        url: 'https://example.com/paper?a=1&b=2',
        provider: 'web',
        snippet: 'Relevant excerpt.',
        authors: 'A. Researcher',
        year: 2026,
        doi: '10.1000/example',
      },
      {
        source_id: 'S2',
        title: 'Uploaded paper (Page 3)',
        url: 'pdf://uploaded.pdf#page=3',
        provider: 'pdf',
        pdf_page: 3,
      },
    ],
  },
];

test('Markdown report includes the conversation, findings, and source details', () => {
  const markdown = buildResearchReportMarkdown(
    'Retrieval report',
    messages,
    exportedAt,
  );

  assert.match(markdown, /# Retrieval report/);
  assert.match(markdown, /Compare evidence for retrieval methods\./);
  assert.match(markdown, /Hybrid retrieval combines dense and sparse search \[S1\]\./);
  assert.match(markdown, /Dense and sparse retrieval can be combined\./);
  assert.match(markdown, /https:\/\/example\.com\/paper\?a=1&b=2/);
  assert.match(markdown, /Uploaded PDF, page 3/);
});

test('printable report escapes HTML and does not link unsafe source URLs', () => {
  const html = buildResearchReportHtml(
    '<Research report>',
    [
      ...messages,
      {
        role: 'assistant',
        content: 'Unsafe source test.',
        sources: [{
          source_id: 'S3',
          title: 'Unsafe',
          url: 'javascript:alert(1)',
        }],
      },
    ],
    exportedAt,
  );

  assert.match(html, /&lt;Research report&gt;/);
  assert.match(html, /Retrieval &lt;Study&gt;/);
  assert.match(html, /href="https:\/\/example\.com\/paper\?a=1&amp;b=2"/);
  assert.doesNotMatch(html, /href="javascript:/i);
  assert.match(html, /Use your browser’s print dialog to choose “Save as PDF”/);
});
