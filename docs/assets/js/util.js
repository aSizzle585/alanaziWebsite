const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Escape text for safe use inside HTML (content or quoted attributes). */
export const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);

export function slugify(text) {
  return (
    String(text ?? "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "section"
  );
}

/** Allow http(s) links, mailto: links and plain relative paths like "resume.pdf". */
export function safeHref(url) {
  const u = String(url ?? "").trim();
  if (/^(https?:\/\/|mailto:)[^\s"'<>]+$/i.test(u)) return u;
  if (/^[\w./-]+$/.test(u) && !u.includes("..")) return u;
  return null;
}
