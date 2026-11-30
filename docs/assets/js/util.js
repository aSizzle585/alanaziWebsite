const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

// escape text before putting it in html
export const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);

export function slugify(text) {
  return (
    String(text ?? "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "section"
  );
}

// only allow http(s), mailto, or simple relative paths like resume.pdf
export function safeHref(url) {
  const u = String(url ?? "").trim();
  if (/^(https?:\/\/|mailto:)[^\s"'<>]+$/i.test(u)) return u;
  if (/^[\w./-]+$/.test(u) && !u.includes("..")) return u;
  return null;
}
