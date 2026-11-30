// Builds the whole page from content.md. See the comment at the top of that file
// for the format. Edit content.md to change the site; this file rarely needs to change.

import { renderMarkdown } from "./markdown.js";
import { esc, safeHref, slugify } from "./util.js";

document.documentElement.classList.add("js");

const bar = document.querySelector(".bar");
const navEl = document.querySelector("[data-nav]");
const mainEl = document.querySelector("[data-main]");
const footEl = document.querySelector("[data-foot]");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let siteName = document.title;

// --- reading content.md ------------------------------------------------------

const INFO_KEYS = ["nickname", "tagline", "email", "github", "linkedin", "resume"];
const BLOCK_START = /^\s*([-*+]\s|\d+[.)]\s|>|#|!\[|```|~~~)/;
const HAS_DATE = /\b(19|20)\d{2}\b|\bpresent\b/i;

export function parseContent(source) {
  const lines = String(source)
    .replace(/\r\n?/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n");
  const site = { name: "", info: {}, intro: [], sections: [] };
  const ids = new Set();
  let section = null;
  let entry = null;
  let note = null;
  let inCode = false;

  for (const line of lines) {
    const heading = inCode ? null : line.match(/^(#{1,4})\s+(.+?)\s*$/);
    if (/^\s*(```|~~~)/.test(line)) inCode = !inCode;

    if (heading) {
      const level = heading[1].length;
      const title = heading[2];
      if (level === 1 && !site.name && !section) {
        site.name = title;
        continue;
      }
      if (level === 2) {
        let id = slugify(title);
        for (let n = 2; ids.has(id); n++) id = `${slugify(title)}-${n}`;
        ids.add(id);
        section = { title, id, lines: [], entries: [] };
        site.sections.push(section);
        entry = note = null;
        continue;
      }
      if (level === 3 && section) {
        entry = { title, lines: [], notes: [] };
        section.entries.push(entry);
        note = null;
        continue;
      }
      if (level === 4 && entry) {
        note = { title, lines: [] };
        entry.notes.push(note);
        continue;
      }
    }

    if (!section) {
      const info = line.match(/^([a-z]+):\s*(.*)$/i);
      if (info && INFO_KEYS.includes(info[1].toLowerCase())) site.info[info[1].toLowerCase()] = info[2].trim();
      else site.intro.push(line);
      continue;
    }
    (note ?? entry ?? section).lines.push(line);
  }
  return site;
}

/** The short line right under a ### heading is its details line (dates, place, tools). */
function splitDetails(lines) {
  const i = lines.findIndex((l) => l.trim());
  if (i < 0) return { details: "", body: "" };
  const next = lines[i + 1];
  const isDetails = !BLOCK_START.test(lines[i]) && lines[i].trim().length <= 160 && (next === undefined || !next.trim() || BLOCK_START.test(next));
  return isDetails
    ? { details: lines[i].trim(), body: lines.slice(i + 1).join("\n") }
    : { details: "", body: lines.join("\n") };
}

/** "Purdue · West Lafayette · June 2025 – Present" -> date on the right, the rest as details. */
function splitDate(text) {
  const parts = text.split(/\s+[·|•]\s+/).map((p) => p.trim()).filter(Boolean);
  const at = parts.findIndex((p) => HAS_DATE.test(p));
  const date = at >= 0 ? parts.splice(at, 1)[0] : "";
  return { date, rest: parts };
}

const inline = (text) => renderMarkdown(text).replace(/^<p>([\s\S]*)<\/p>$/, "$1");
const prose = (text, cls = "prose") => (text.trim() ? `<div class="${cls}">${renderMarkdown(text)}</div>` : "");

// --- building the page -------------------------------------------------------

function hero(site) {
  const { nickname, tagline, email, github, linkedin, resume } = site.info;
  const link = (href, label, primary = false) => {
    const url = safeHref(href);
    if (!url) return "";
    const external = /^https?:/i.test(url) ? ' target="_blank" rel="noopener"' : "";
    return `<a class="btn${primary ? " primary" : ""}" href="${esc(url)}"${external}>${label}</a>`;
  };
  const links = [
    email ? link(`mailto:${email}`, "Email me", true) : "",
    github ? link(github, "GitHub ↗") : "",
    linkedin ? link(linkedin, "LinkedIn ↗") : "",
    resume ? link(resume, "Résumé ↗") : "",
  ].join("");
  const name = esc(site.name)
    .split(/\s+/)
    .map((word) => `<span>${word}</span>`)
    .join(" ");

  return `
    <header class="hero" id="top">
      ${nickname ? `<p class="kicker">hi, i go by <b>${esc(nickname)}</b></p>` : ""}
      <h1 class="name">${name}</h1>
      <div class="underline" aria-hidden="true"></div>
      ${tagline ? `<p class="lede">${inline(tagline)}</p>` : ""}
      ${prose(site.intro.join("\n"), "prose intro")}
      ${links ? `<div class="cta">${links}</div>` : ""}
    </header>`;
}

function itemHead(title, date) {
  return `
    <div class="item-head">
      <h3>${inline(title)}</h3>
      ${date ? `<span class="date">${esc(date)}</span>` : ""}
    </div>`;
}

function notes(list) {
  if (!list.length) return "";
  const items = list
    .map((n) => {
      const { date, rest } = splitDate(n.title);
      return `
        <article class="note">
          <div class="item-head">
            <h4>${inline(rest.join(" · ") || n.title)}</h4>
            ${date ? `<span class="date">${esc(date)}</span>` : ""}
          </div>
          ${prose(n.lines.join("\n"), "prose small")}
        </article>`;
    })
    .join("");
  return `<details class="notes"><summary>Notes <span>${list.length}</span></summary>${items}</details>`;
}

function timelineItem(entry) {
  const { details, body } = splitDetails(entry.lines);
  const { date, rest } = splitDate(details);
  return `
    <li class="item reveal">
      ${itemHead(entry.title, date)}
      ${rest.length ? `<p class="details">${rest.map(inline).join(" · ")}</p>` : ""}
      ${prose(body)}
      ${notes(entry.notes)}
    </li>`;
}

function projectCard(entry) {
  const { details, body } = splitDetails(entry.lines);
  const { date, rest } = splitDate(details);
  return `
    <article class="card reveal">
      ${itemHead(entry.title, date)}
      ${rest.length ? `<ul class="chips">${rest.map((r) => `<li>${inline(r)}</li>`).join("")}</ul>` : ""}
      ${prose(body)}
      ${notes(entry.notes)}
    </article>`;
}

// Blog posts, collected while the page is built so a post can open on its own (#post/<slug>).
const blog = { posts: [], sectionId: "" };

const plainText = (md) =>
  String(md)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_~`]/g, "")
    .trim();

function postItem(entry) {
  const { details, body } = splitDetails(entry.lines);
  // A title that is itself a link, "### [Title](https://...)", points to a post on another site.
  const external = entry.title.match(/^\[([^\]]+)\]\(\s*([^)\s]+)\s*\)$/);
  const title = external ? external[1] : entry.title;
  // Preview: the first paragraph of the post.
  const firstParagraph = [];
  for (const line of body.split("\n")) {
    if (!line.trim() || BLOCK_START.test(line)) {
      if (firstParagraph.length) break;
      continue;
    }
    firstParagraph.push(line.trim());
  }
  const summary = plainText(firstParagraph.join(" ")).replace(/\s+/g, " ").slice(0, 160);
  // "Jan 11, 2026 | A subtitle": the date goes on the left, the rest is the subtitle.
  const { date, rest } = splitDate(details);
  const subtitle = rest.join(" · ");

  let href;
  let attrs = "";
  if (external && safeHref(external[2])) {
    href = safeHref(external[2]);
    attrs = ' target="_blank" rel="noopener"';
  } else {
    let slug = slugify(plainText(title));
    for (let n = 2; blog.posts.some((p) => p.slug === slug); n++) slug = `${slugify(plainText(title))}-${n}`;
    blog.posts.push({ slug, title, date, subtitle, body });
    href = `#post/${slug}`;
  }

  return `
    <li class="reveal">
      <a class="post-link" href="${esc(href)}"${attrs}>
        <span class="date">${esc(date)}</span>
        <span class="post-text">
          <span class="post-title">${inline(title)}</span>
          ${
            subtitle
              ? `<span class="post-subtitle">${inline(subtitle)}</span>`
              : summary
                ? `<span class="post-summary">${esc(summary)}${summary.length >= 160 ? "…" : ""}</span>`
                : ""
          }
        </span>
        <span class="post-arrow" aria-hidden="true">${attrs ? "↗" : "→"}</span>
      </a>
    </li>`;
}

/** "- **Languages:** Python, C, C++" becomes a labelled row of chips. */
function skills(text) {
  const rows = [];
  const other = [];
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*[-*+]\s+\*\*(.+?)\*\*\s*:?\s*(.*)$/);
    if (m) {
      const items = m[2].split(",").map((s) => s.trim()).filter(Boolean);
      rows.push(`<div><dt>${esc(m[1].replace(/:$/, ""))}</dt><dd><ul class="chips">${items.map((i) => `<li>${inline(i)}</li>`).join("")}</ul></dd></div>`);
    } else {
      other.push(line);
    }
  }
  return `${prose(other.join("\n"))}${rows.length ? `<dl class="skills reveal">${rows.join("")}</dl>` : ""}`;
}

function sectionHtml(section) {
  const kind = /project/i.test(section.title)
    ? "projects"
    : /blog|writing|posts|journal|devlog/i.test(section.title)
      ? "blog"
      : /skill/i.test(section.title)
        ? "skills"
        : "timeline";
  const intro = section.lines.join("\n");
  const entries = section.entries;

  let body;
  if (kind === "skills") {
    body = skills(intro);
  } else if (kind === "projects") {
    body = prose(intro) + (entries.length ? `<div class="cards">${entries.map(projectCard).join("")}</div>` : "");
  } else if (kind === "blog") {
    blog.sectionId ||= section.id;
    body =
      prose(intro) +
      (entries.length
        ? `<ul class="post-list">${entries.map(postItem).join("")}</ul>`
        : intro.trim()
          ? ""
          : `<p class="empty reveal">Nothing here yet. First post coming soon.</p>`);
  } else {
    body = prose(intro) + (entries.length ? `<ol class="timeline">${entries.map(timelineItem).join("")}</ol>` : "");
  }

  return `
    <section class="section" id="${section.id}" aria-labelledby="${section.id}-title">
      <div class="section-head reveal">
        <p class="path">~/${esc(section.id)}</p>
        <h2 id="${section.id}-title">${inline(section.title)}</h2>
      </div>
      ${body}
    </section>`;
}

function render(site, modified) {
  siteName = site.name || document.title;
  document.title = siteName;
  mainEl.innerHTML = `
    <div data-home>${hero(site)}${site.sections.map(sectionHtml).join("")}</div>
    <article class="post-page" data-post hidden></article>`;
  navEl.innerHTML = site.sections.map((s) => `<a href="#${s.id}" data-section="${s.id}">${inline(s.title)}</a>`).join("");

  const updated = modified ? new Date(modified) : null;
  footEl.innerHTML = `
    <span>© ${new Date().getFullYear()} ${esc(site.name)}</span>
    ${updated && !Number.isNaN(updated.getTime()) ? `<span>updated ${esc(updated.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }))}</span>` : ""}`;
}

// --- scrolling: highlight the current section, fade things in ----------------

function trackScroll() {
  const links = [...navEl.querySelectorAll("a")];
  const sections = [...mainEl.querySelectorAll(".section")];
  let active = null;

  const update = () => {
    bar.classList.toggle("scrolled", scrollY > 8);
    let current = null;
    if (postOpen()) {
      current = blog.sectionId; // reading a post counts as being in the blog
    } else {
      const line = scrollY + innerHeight * 0.35;
      for (const s of sections) if (s.offsetTop <= line) current = s.id;
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) current = sections.at(-1)?.id ?? null;
    }
    if (current === active) return;
    active = current;
    for (const a of links) {
      if (a.dataset.section === current) {
        a.setAttribute("aria-current", "location");
        // On phones the menu scrolls sideways; keep the active link in view.
        navEl.scrollTo({ left: a.offsetLeft - navEl.clientWidth / 2 + a.offsetWidth / 2, behavior: "smooth" });
      } else {
        a.removeAttribute("aria-current");
      }
    }
  };

  let queued = false;
  addEventListener(
    "scroll",
    () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        update();
      });
    },
    { passive: true },
  );
  addEventListener("resize", update);
  update();
  return update;
}

function revealOnScroll() {
  const items = mainEl.querySelectorAll(".reveal");
  if (reducedMotion.matches || !("IntersectionObserver" in window)) {
    items.forEach((el) => el.classList.add("in"));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("in");
        io.unobserve(entry.target);
      }
    },
    { threshold: 0.08, rootMargin: "0px 0px -6% 0px" },
  );
  items.forEach((el) => io.observe(el));
}

// --- start ---------------------------------------------------------------------

async function start() {
  try {
    const res = await fetch("content.md", { cache: "no-cache" });
    if (!res.ok) throw new Error(`content.md: HTTP ${res.status}`);
    render(parseContent(await res.text()), res.headers.get("last-modified"));
  } catch (err) {
    console.error(err);
    const local = location.protocol === "file:";
    mainEl.innerHTML = `<p class="empty">${
      local
        ? "Browsers block reading content.md from a file:// page. Preview with a local server instead (e.g. VS Code's Live Server)."
        : "Couldn't load the page content. Try refreshing."
    }</p>`;
    return;
  }

  revealOnScroll();
  refreshMenu = trackScroll();
  route({ firstLoad: true });
  addEventListener("hashchange", () => route());
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && postOpen()) location.hash = blog.sectionId;
  });
}

// --- a single blog post (#post/<slug>) vs. the main page ------------------------

let refreshMenu = () => {};
const postOpen = () => mainEl.querySelector("[data-post]")?.hidden === false;

function hashTarget() {
  try {
    return decodeURIComponent(location.hash.slice(1));
  } catch {
    return "";
  }
}

function route({ firstLoad = false } = {}) {
  const home = mainEl.querySelector("[data-home]");
  const view = mainEl.querySelector("[data-post]");
  const wasPost = postOpen();
  const hash = hashTarget();

  if (hash.startsWith("post/")) {
    const post = blog.posts.find((p) => p.slug === hash.slice(5));
    if (post) {
      view.innerHTML = `
        <a class="back" href="#${esc(blog.sectionId)}">← Back</a>
        <p class="path">~/blog</p>
        <h1>${inline(post.title)}</h1>
        ${post.subtitle ? `<p class="subtitle">${inline(post.subtitle)}</p>` : ""}
        <p class="date">${esc(post.date)}</p>
        ${prose(post.body) || `<p class="empty">Full post coming soon.</p>`}`;
      home.hidden = true;
      view.hidden = false;
      document.title = `${plainText(post.title)} · ${siteName}`;
      scrollTo({ top: 0, behavior: "instant" });
      refreshMenu();
      return;
    }
  }

  // Back to the main page.
  home.hidden = false;
  view.hidden = true;
  document.title = siteName;
  refreshMenu();
  // The page is built (or re-shown) after the browser's own jump, so scroll to #section by hand.
  if (firstLoad || wasPost) {
    const target = hash && document.getElementById(hash);
    if (target) target.scrollIntoView({ behavior: "instant" });
    else if (wasPost) scrollTo({ top: 0, behavior: "instant" });
    refreshMenu();
  }
}

start();
