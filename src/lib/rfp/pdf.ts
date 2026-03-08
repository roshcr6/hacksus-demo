/* ═══════════════════════════════════════════════════════════ */
/*         RFP PDF Generation with Puppeteer                   */
/* ═══════════════════════════════════════════════════════════ */

import puppeteer from "puppeteer";
import { existsSync } from "fs";
import { RFP_SECTIONS, SECTION_LABELS, type SectionKey } from "./config";

/* ─── Auto-detect browser executable on Windows/Mac/Linux ─── */
function findBrowserExecutable(): string | undefined {
  const candidates = [
    // Chrome
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    process.env.LOCALAPPDATA
      ? `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`
      : "",
    // Edge (always on Windows 10/11)
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    // Linux
    "/usr/bin/google-chrome",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
    // macOS
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ].filter(Boolean);

  for (const p of candidates) {
    if (p && existsSync(p)) return p;
  }

  // Fall back to Puppeteer's bundled Chromium
  try {
    const bundled = puppeteer.executablePath();
    if (bundled && existsSync(bundled)) return bundled;
  } catch { /* no bundled browser */ }

  return undefined;
}

export type PdfTemplate = "software" | "manufacturing" | "consulting" | "government";

/* ─── Template color schemes ─── */
const TEMPLATE_COLORS: Record<PdfTemplate, { primary: string; secondary: string; headerBg: string; headerText: string }> = {
  software: { primary: "#2563eb", secondary: "#3b82f6", headerBg: "#1e40af", headerText: "#EFECE3fff" },
  manufacturing: { primary: "#d97706", secondary: "#f59e0b", headerBg: "#92400e", headerText: "#EFECE3fff" },
  consulting: { primary: "#0369a1", secondary: "#0284c7", headerBg: "#0c4a6e", headerText: "#EFECE3fff" },
  government: { primary: "#374151", secondary: "#4b5563", headerBg: "#111827", headerText: "#EFECE3fff" },
};

/* ─── Inline markdown → HTML ─── */
function inline(text: string): string {
  let s = text;
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\*(.+?)\*/g, "<em>$1</em>");
  s = s.replace(/`(.+?)`/g, "<code>$1</code>");
  return s;
}

/* ─── Parse markdown table rows ─── */
function parseTableLines(lines: string[]): string {
  if (lines.length < 2) return "";
  const parseRow = (row: string) =>
    row
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());

  const headers = parseRow(lines[0]);
  const hasSep = lines.length > 1 && /^[\s|:\-]+$/.test(lines[1]);
  const dataStart = hasSep ? 2 : 1;
  const rows = lines.slice(dataStart).filter((l) => l.includes("|")).map(parseRow);

  let html = '<table class="data-table"><thead><tr>';
  headers.forEach((h) => (html += `<th>${inline(h)}</th>`));
  html += "</tr></thead><tbody>";
  rows.forEach((row) => {
    html += "<tr>";
    row.forEach((cell) => (html += `<td>${inline(cell)}</td>`));
    html += "</tr>";
  });
  html += "</tbody></table>";
  return html;
}

/* ─── bodyToHtml: convert section markdown to HTML ─── */
function bodyToHtml(markdown: string): string {
  const lines = markdown.split("\n");
  let html = "";
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Headings
    if (line.startsWith("#### ")) {
      html += `<h5>${inline(line.slice(5))}</h5>\n`;
      i++;
    } else if (line.startsWith("### ")) {
      html += `<h4>${inline(line.slice(4))}</h4>\n`;
      i++;
    } else if (line.startsWith("## ")) {
      html += `<h3>${inline(line.slice(3))}</h3>\n`;
      i++;
    }
    // Table block
    else if (line.includes("|") && line.trim().startsWith("|")) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim().startsWith("|")) {
        tableLines.push(lines[i]);
        i++;
      }
      html += parseTableLines(tableLines);
    }
    // Blockquote
    else if (line.startsWith("> ")) {
      html += `<div class="info-box">${inline(line.slice(2))}</div>\n`;
      i++;
    }
    // Numbered list
    else if (/^\d+\.\s/.test(line)) {
      html += "<ol>\n";
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) {
        html += `<li>${inline(lines[i].replace(/^\d+\.\s/, ""))}</li>\n`;
        i++;
      }
      html += "</ol>\n";
    }
    // Bulleted list
    else if (/^[\-•*]\s/.test(line.trim())) {
      html += "<ul>\n";
      while (i < lines.length && /^[\-•*]\s/.test(lines[i].trim())) {
        html += `<li>${inline(lines[i].trim().replace(/^[\-•*]\s/, ""))}</li>\n`;
        i++;
      }
      html += "</ul>\n";
    }
    // Empty line
    else if (line.trim() === "") {
      i++;
    }
    // Paragraph: collect plain text lines (stop at special lines)
    else {
      const pLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() !== "" &&
        !lines[i].startsWith("#") &&
        !lines[i].startsWith("> ") &&
        !(lines[i].includes("|") && lines[i].trim().startsWith("|")) &&
        !/^\d+\.\s/.test(lines[i]) &&
        !/^[\-•*]\s/.test(lines[i].trim())
      ) {
        pLines.push(lines[i]);
        i++;
      }
      if (pLines.length > 0) {
        html += `<p>${inline(pLines.join(" "))}</p>\n`;
      }
    }
  }
  return html;
}

/* ─── Build full HTML document ─── */
function buildFullHtml(
  meta: { organization_name: string; project_title: string; category: string; date: string },
  sections: Record<string, string>,
  template: PdfTemplate,
): string {
  const colors = TEMPLATE_COLORS[template];

  // Font family per template
  const fontFamily =
    template === "consulting" || template === "government"
      ? "'Georgia', 'Times New Roman', serif"
      : "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif";

  const css = `
    @page { size: A4; margin: 0; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: ${fontFamily}; font-size: 11pt; line-height: 1.65; color: #1a1a1a; }

    .cover-page {
      height: 100vh; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center;
      background: linear-gradient(135deg, ${colors.primary}, ${colors.headerBg});
      color: white; page-break-after: always; padding: 60px;
    }
    .cover-page h1 { font-size: 32pt; font-weight: 700; margin-bottom: 12px; line-height: 1.2; }
    .cover-page .org-name { font-size: 16pt; opacity: 0.9; margin-bottom: 20px; }
    .cover-page .date { font-size: 13pt; opacity: 0.8; margin-bottom: 12px; }
    .cover-page .badge { padding: 6px 24px; border: 2px solid rgba(239,236,227,0.5); border-radius: 20px; font-size: 11pt; text-transform: uppercase; letter-spacing: 1px; }
    .cover-page .rfp-label { font-size: 14pt; margin-top: 40px; opacity: 0.7; text-transform: uppercase; letter-spacing: 3px; }

    .toc-page { page-break-after: always; padding: 60px 50px; }
    .toc-page h2 { font-size: 22pt; color: ${colors.primary}; border-bottom: 3px solid ${colors.primary}; padding-bottom: 8px; margin-bottom: 24px; }
    .toc-item { display: flex; align-items: baseline; padding: 5px 0; border-bottom: 1px dotted #ccc; font-size: 11pt; }
    .toc-num { font-weight: 700; color: ${colors.primary}; min-width: 28px; }
    .toc-label { flex: 1; }

    .section { page-break-before: always; padding: 60px 50px 60px 50px; }
    .section h2 { font-size: 18pt; color: ${colors.primary}; border-bottom: 2px solid ${colors.primary}; padding-bottom: 6px; margin-bottom: 16px; }
    h3 { font-size: 13pt; color: ${colors.headerBg}; margin: 16px 0 8px; }
    h4 { font-size: 11.5pt; color: ${colors.secondary}; margin: 12px 0 6px; }
    h5 { font-size: 11pt; color: ${colors.primary}; margin: 10px 0 4px; }
    p { margin: 8px 0; text-align: justify; }
    ul, ol { margin: 8px 0; padding-left: 24px; }
    li { margin: 3px 0; }
    strong { font-weight: 700; }
    em { font-style: italic; }
    code { background: #f3f4f6; padding: 1px 4px; border-radius: 3px; font-size: 10pt; }

    .data-table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 9.5pt; }
    .data-table th { background: ${colors.headerBg}; color: ${colors.headerText}; padding: 7px 10px; text-align: left; font-weight: 600; }
    .data-table td { padding: 5px 10px; border-bottom: 1px solid #e5e7eb; }
    .data-table tr:nth-child(even) { background: #f9fafb; }

    .info-box { background: #eff6ff; border-left: 4px solid ${colors.primary}; padding: 10px 14px; margin: 10px 0; border-radius: 0 4px 4px 0; font-style: italic; }

    .footer { position: fixed; bottom: 20px; left: 50px; right: 50px; text-align: center; font-size: 8pt; color: #999; }
  `;

  // Cover page
  const coverHtml = `
    <div class="cover-page">
      <div class="rfp-label">Request for Proposal</div>
      <h1>${escapeHtml(meta.project_title)}</h1>
      <div class="org-name">${escapeHtml(meta.organization_name)}</div>
      <div class="date">${escapeHtml(meta.date)}</div>
      <div class="badge">${escapeHtml(meta.category)}</div>
    </div>`;

  // Table of contents — only include sections that have content
  const populatedSections = RFP_SECTIONS.filter((key) => sections[key] && sections[key].trim().length > 0);

  const tocItems = populatedSections.map((key, idx) => {
    const label = SECTION_LABELS[key];
    return `<div class="toc-item"><span class="toc-num">${idx + 1}.</span><span class="toc-label">${escapeHtml(label)}</span></div>`;
  }).join("\n");

  const tocHtml = `
    <div class="toc-page">
      <h2>Table of Contents</h2>
      ${tocItems}
    </div>`;

  // Sections — only render sections that have content
  const sectionPages = populatedSections.map((key, idx) => {
    const label = SECTION_LABELS[key];
    const content = sections[key];
    return `
      <div class="section">
        <h2>${idx + 1}. ${escapeHtml(label)}</h2>
        ${bodyToHtml(content)}
      </div>`;
  }).join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(meta.project_title)} — Request for Proposal</title>
  <style>${css}</style>
</head>
<body>
  ${coverHtml}
  ${tocHtml}
  ${sectionPages}
</body>
</html>`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/* ─── Generate PDF via Puppeteer ─── */
export async function generateRfpPdf(
  metadata: { organization_name: string; project_title: string; category: string; date: string },
  sections: Record<string, string>,
  template: PdfTemplate,
): Promise<Uint8Array> {
  const html = buildFullHtml(metadata, sections, template);

  const executablePath = findBrowserExecutable();
  if (!executablePath) {
    throw new Error(
      "No browser found. Install Chrome, Edge, or run: npx puppeteer install",
    );
  }

  const browser = await puppeteer.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--disable-extensions",
    ],
    executablePath,
    protocolTimeout: 120_000,
  });

  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(120_000);
    page.setDefaultNavigationTimeout(120_000);

    await page.setContent(html, { waitUntil: "domcontentloaded", timeout: 60_000 });

    // Small delay to let CSS paint fully before PDF capture
    await new Promise((r) => setTimeout(r, 1000));

    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "0px", bottom: "0px", left: "0px", right: "0px" },
      displayHeaderFooter: true,
      timeout: 120_000,
      headerTemplate: "<span></span>",
      footerTemplate: `
        <div style="width:100%;text-align:center;font-size:8pt;color:#999;padding:0 50px;">
          <span>${escapeHtml(metadata.project_title)} — RFP</span>
          <span style="float:right;">Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
        </div>`,
    });

    return pdf;
  } finally {
    await browser.close();
  }
}
