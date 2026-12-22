// Reads text out of a file in the browser. The file itself is never uploaded.

const MAX_BYTES = 30 * 1024 * 1024;
const MAX_PDF_PAGES = 40;

export interface FileText {
  text: string;
  note?: string;
}

/** Keeps list structure and links from converted Word HTML as Markdown-like lines. */
function htmlToLines(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("a[href^='http']").forEach((a) => { a.textContent = `[${a.textContent}](${a.getAttribute("href")})`; });
  const lines: string[] = [];
  doc.querySelectorAll("p, li, tr, h1, h2, h3, h4, h5, h6").forEach((el) => {
    if (el.tagName !== "LI" && el.parentElement?.closest("li, tr")) return; // part of its list item or row
    if (el.closest("tr") && el.tagName !== "TR") return;
    const copy = el.cloneNode(true) as HTMLElement;
    copy.querySelectorAll("ul, ol").forEach((n) => n.remove()); // nested items are visited on their own
    const text = el.tagName === "TR"
      ? [...copy.querySelectorAll("td, th")].map((c) => c.textContent?.trim()).filter(Boolean).join(" - ")
      : copy.textContent?.trim();
    if (text) lines.push(`${el.tagName === "LI" ? "- " : /^H\d$/.test(el.tagName) ? "# " : ""}${text}`);
  });
  return lines.join("\n");
}

export async function readFileText(file: File): Promise<FileText> {
  if (file.size > MAX_BYTES) throw new Error(`${file.name} is larger than 30 MB`);
  const ext = file.name.toLowerCase().split(".").pop() ?? "";

  if (["csv", "tsv", "txt", "md", "markdown"].includes(ext)) return { text: await file.text() };

  if (ext === "docx") {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
    return { text: htmlToLines(value) };
  }

  if (ext === "pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    const pages = Math.min(pdf.numPages, MAX_PDF_PAGES);
    const { text } = await extractText(pdf, { pages: Array.from({ length: pages }, (_, i) => i + 1) });
    const joined = (Array.isArray(text) ? text : [text]).join("\n");
    return {
      text: joined,
      note: !joined.trim() ? "This PDF has no readable text (it may be a scan)."
        : pdf.numPages > pages ? `Only the first ${pages} of ${pdf.numPages} pages were read.` : undefined,
    };
  }
  throw new Error(`${file.name}: use a CSV, PDF, Word (.docx), Markdown or text file`);
}
