// A small, safe Markdown renderer for posts and project write-ups.
// All text is HTML-escaped first, so content can never inject markup or scripts.
// Supports: headings, paragraphs (single newlines become line breaks), **bold**,
// *italic*, ~~strike~~, `code`, fenced code blocks, links, images, bare URLs,
// lists (nested), blockquotes and horizontal rules.

import { esc } from "./util.js";

const FENCE = /^\s*(```|~~~)\s*([\w+#.-]*)\s*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const QUOTE = /^\s{0,3}>\s?/;
const UL = /^(\s*)[-*+]\s+(.*)$/;
const OL = /^(\s*)(\d{1,9})[.)]\s+(.*)$/;

const isBlockStart = (line) =>
  FENCE.test(line) || HEADING.test(line) || HR.test(line) || QUOTE.test(line) || UL.test(line) || OL.test(line);

const indentOf = (line) => line.match(/^\s*/)[0].length;

export function renderMarkdown(source, opts = {}) {
  const lines = String(source ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/\t/g, "    ")
    .split("\n");
  return blocks(lines, opts);
}

function blocks(lines, opts) {
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    let m = line.match(FENCE);
    if (m) {
      const [, fence, lang] = m;
      const code = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence)) code.push(lines[i++]);
      i++; // closing fence
      const attr = lang ? ` data-lang="${esc(lang)}"` : "";
      out.push(`<pre${attr}><code>${esc(code.join("\n"))}</code></pre>`);
      continue;
    }

    m = line.match(HEADING);
    if (m) {
      // The page title is the h1, so "#" and "##" both become h2.
      const level = Math.min(4, Math.max(2, m[1].length));
      out.push(`<h${level}>${inline(m[2], opts)}</h${level}>`);
      i++;
      continue;
    }

    if (HR.test(line)) {
      out.push("<hr>");
      i++;
      continue;
    }

    if (QUOTE.test(line)) {
      const quoted = [];
      while (i < lines.length && QUOTE.test(lines[i])) quoted.push(lines[i++].replace(QUOTE, ""));
      out.push(`<blockquote>${blocks(quoted, opts)}</blockquote>`);
      continue;
    }

    if (UL.test(line) || OL.test(line)) {
      const result = list(lines, i, opts);
      out.push(result.html);
      i = result.next;
      continue;
    }

    const para = [];
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) para.push(lines[i++].trim());
    out.push(paragraph(para.join("\n"), opts));
  }

  return out.join("\n");
}

function paragraph(text, opts) {
  const lone = text.match(/^!\[([^\]]*)\]\(\s*([^)\s]+)\s*\)$/);
  if (lone) {
    const img = inline(text, opts);
    const caption = lone[1].trim() ? `<figcaption>${esc(lone[1])}</figcaption>` : "";
    return `<figure>${img}${caption}</figure>`;
  }
  return `<p>${inline(text, opts)}</p>`;
}

function list(lines, start, opts) {
  const first = lines[start];
  const ordered = !UL.test(first);
  const re = ordered ? OL : UL;
  const base = indentOf(first);
  const startNum = ordered ? parseInt(first.match(OL)[2], 10) : 1;
  const items = [];
  let i = start;

  while (i < lines.length) {
    const m = lines[i].match(re);
    if (!m || Math.abs(m[1].length - base) > 1) break;
    const body = [ordered ? m[3] : m[2]];
    let loose = false;
    i++;

    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim()) {
        const next = lines[i + 1];
        if (next !== undefined && next.trim() && indentOf(next) > base + 1) {
          body.push("");
          loose = true;
          i++;
          continue;
        }
        break;
      }
      if (indentOf(l) > base + 1) {
        body.push(l.replace(new RegExp(`^ {0,${base + 4}}`), ""));
        i++;
        continue;
      }
      if (isBlockStart(l)) break;
      body.push(l.trim()); // lazy continuation of the item's text
      i++;
    }

    let html = blocks(body, opts);
    if (!loose) html = html.replace(/^<p>([\s\S]*?)<\/p>/, "$1");
    items.push(`<li>${html}</li>`);

    // A single blank line between two items keeps the list going.
    const next = lines[i + 1];
    if (i < lines.length && !lines[i].trim() && next && re.test(next) && Math.abs(indentOf(next) - base) <= 1) i++;
  }

  const tag = ordered ? "ol" : "ul";
  const attr = ordered && startNum !== 1 ? ` start="${startNum}"` : "";
  return { html: `<${tag}${attr}>${items.join("")}</${tag}>`, next: i };
}

// --- inline ---------------------------------------------------------------

function safeUrl(raw, opts) {
  // Browsers ignore whitespace/control characters in URLs, so strip them before checking the scheme.
  const url = raw.replace(/[\u0000- \u007f]/g, "");
  const scheme = url.match(/^([a-z][a-z0-9+.-]*):/i);
  if (scheme && !/^(https?|mailto)$/i.test(scheme[1])) return null;
  return opts.resolveUrl ? opts.resolveUrl(url) : url;
}

function inline(text, opts) {
  const tokens = [];
  const keep = (html) => `\u0000${tokens.push(html) - 1}\u0000`;

  // 1. Code spans are taken out first so nothing inside them is formatted.
  let s = text.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (_, __, code) => keep(`<code>${esc(code.trim())}</code>`));

  // 2. Escape everything else.
  s = esc(s);

  // 3. Images, then links (so an image can sit inside a link).
  s = s.replace(/!\[([^\]]*)\]\(\s*([^)\s]+)\s*\)/g, (_, alt, src) => {
    const url = safeUrl(src, opts);
    return url ? keep(`<img src="${url}" alt="${alt}" loading="lazy">`) : alt;
  });
  s = s.replace(/\[([^\]]+)\]\(\s*([^)\s]+)\s*\)/g, (_, label, href) => {
    const url = safeUrl(href, opts);
    if (!url) return label;
    const external = /^(https?:)?\/\//i.test(url) ? ' target="_blank" rel="noopener noreferrer"' : "";
    return keep(`<a href="${url}"${external}>${emphasis(label)}</a>`);
  });

  // 4. Bare URLs.
  s = s.replace(/\bhttps?:\/\/[^\s<\u0000]+/gi, (match) => {
    let url = match;
    let tail = "";
    const trim = /(?:[.,:;!?)\]]|&quot;|&#39;|&gt;)$/;
    while (trim.test(url)) {
      const t = url.match(trim)[0];
      tail = t + tail;
      url = url.slice(0, -t.length);
    }
    return keep(`<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`) + tail;
  });

  // 5. Bold / italic / strike, then line breaks.
  s = emphasis(s).replace(/\n/g, "<br>");

  // 6. Put the protected pieces back (they can nest, so repeat).
  for (let n = 0; n < 5 && s.includes("\u0000"); n++) s = s.replace(/\u0000(\d+)\u0000/g, (_, k) => tokens[k]);
  return s;
}

function emphasis(s) {
  return s
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, "$1<strong>$2</strong>")
    .replace(/(^|[^\w*])\*(?=[^\s*])([\s\S]*?[^\s*])\*(?![\w*])/g, "$1<em>$2</em>")
    .replace(/(^|[^\w])_(?=\S)([\s\S]*?\S)_(?!\w)/g, "$1<em>$2</em>")
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<del>$1</del>");
}
