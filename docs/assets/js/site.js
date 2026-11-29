import { SITE } from "./config.js";
import { renderMarkdown } from "./markdown.js";
import {
  COLORS,
  esc,
  excerpt,
  formatDate,
  monthLabel,
  readTime,
  relativeDate,
  safeHref,
  shortSha,
  sortPosts,
} from "./util.js";

document.documentElement.classList.add("js");

const stage = document.querySelector("[data-stage]");
const bar = document.querySelector(".bar");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const homeView = stage.querySelector('[data-view="home"]');
const homeTemplate = homeView.innerHTML;

const content = { posts: [], projects: [], error: null };

// --- content ---------------------------------------------------------------

async function loadContent() {
  const get = async (file) => {
    const res = await fetch(`content/${file}`, { cache: "no-cache" });
    if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
    return res.json();
  };
  try {
    const [posts, projects] = await Promise.all([get("posts.json"), get("projects.json")]);
    content.posts = sortPosts((posts.posts ?? []).filter((p) => !p.draft));
    content.projects = projects.projects ?? [];
  } catch (err) {
    content.error = err;
    console.error("Couldn't load content", err);
  }
}

const projectBySlug = (slug) => content.projects.find((p) => p.slug === slug);

function colorOf(project) {
  if (!project) return "blue";
  if (COLORS.includes(project.color)) return project.color;
  return COLORS[Math.max(0, content.projects.indexOf(project)) % COLORS.length];
}

// --- shared bits -------------------------------------------------------------

const link = (hash) => `#/${hash.split("/").map(encodeURIComponent).join("/")}`;

function statusPill(status) {
  const s = ["active", "done", "paused", "planned"].includes(status) ? status : "active";
  return `<span class="status ${s}">${s}</span>`;
}

function chips(items) {
  const list = (items ?? []).filter(Boolean);
  return list.length ? `<ul class="chips">${list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
}

function footer() {
  const last = content.posts[0];
  return `
    <footer class="site-foot mono">
      <span>© ${new Date().getFullYear()} ${esc(SITE.name)}</span>
      ${last ? `<span>last push ${esc(relativeDate(last.date))}</span>` : ""}
      <a href="${esc(SITE.github)}" target="_blank" rel="noopener">github ↗</a>
    </footer>`;
}

function loadProblem() {
  if (!content.error) return "";
  const local = location.protocol === "file:";
  return `<p class="empty">${
    local
      ? "Projects and updates load from content/, which browsers block on file:// pages. Preview with a local server instead (e.g. VS Code's Live Server)."
      : "Couldn't load projects and updates right now. Try refreshing."
  }</p>`;
}

function logItems(posts, { months = false } = {}) {
  let lastMonth = "";
  return posts
    .map((post) => {
      const project = projectBySlug(post.project);
      const color = colorOf(project);
      const month = String(post.date).slice(0, 7);
      const sha = shortSha(post.commit);
      let marker = "";
      if (months && month !== lastMonth) {
        lastMonth = month;
        marker = `<li class="month reveal" data-month="${esc(month)}">${esc(monthLabel(post.date))}</li>`;
      }
      return `${marker}
        <li class="commit c-${color} reveal" data-project="${esc(post.project ?? "")}" data-month="${esc(month)}">
          <span class="node" aria-hidden="true"></span>
          <a class="entry" href="${link(`updates/${post.slug}`)}">
            <div class="meta mono">
              <time datetime="${esc(post.date)}">${esc(formatDate(post.date, "short"))}</time>
              ${project ? `<span class="tag">${esc(project.title)}</span>` : ""}
              ${sha ? `<span class="sha">${esc(sha)}</span>` : ""}
            </div>
            <h2>${esc(post.title)}</h2>
            <p>${esc(post.summary || excerpt(post.body))}</p>
          </a>
        </li>`;
    })
    .join("");
}

// --- views -------------------------------------------------------------------

function viewHome() {
  return {
    title: SITE.name,
    html: homeTemplate,
    mount(el) {
      const latest = content.posts[0];
      const slot = el.querySelector("[data-latest]");
      if (latest && slot) {
        const project = projectBySlug(latest.project);
        const sha = shortSha(latest.commit);
        slot.href = link(`updates/${latest.slug}`);
        slot.classList.add(`c-${colorOf(project)}`);
        slot.innerHTML = `
          <span class="dot" aria-hidden="true"></span>
          <span class="faint label">latest push</span>
          ${sha ? `<span>${esc(sha)}</span>` : ""}
          <span class="t">${esc(latest.title)}</span>
          <span class="faint">${esc(relativeDate(latest.date))}</span>`;
        slot.hidden = false;
      }
      el.querySelector(".view-inner").insertAdjacentHTML("beforeend", footer());
    },
  };
}

function viewProjects() {
  const counts = {};
  for (const p of content.posts) counts[p.project] = (counts[p.project] ?? 0) + 1;
  const projects = content.projects;

  const branches = projects
    .map((p, i) => {
      const n = counts[p.slug] ?? 0;
      return `
        <li class="branch ${i % 2 ? "right" : "left"} c-${colorOf(p)} reveal">
          <span class="twig" aria-hidden="true"></span>
          <span class="node" aria-hidden="true"></span>
          <a class="project-card" href="${link(`projects/${p.slug}`)}">
            <div class="card-top">${statusPill(p.status)}<span class="mono faint">${esc(p.period)}</span></div>
            <h2>${esc(p.title)}</h2>
            <p>${esc(p.summary)}</p>
            ${chips(p.stack)}
            <div class="card-foot mono"><span>${n} update${n === 1 ? "" : "s"}</span><span class="arrow">→</span></div>
          </a>
        </li>`;
    })
    .join("");

  const body = projects.length
    ? `<div class="tree-wrap"><div class="tree-cap mono">master</div><ol class="tree">${branches}</ol></div>`
    : loadProblem() || `<p class="empty">No projects yet.</p>`;

  return {
    title: `Projects · ${SITE.name}`,
    html: `
      <div class="view-inner">
        <header class="page-head">
          <p class="path">~/projects</p>
          <h1 tabindex="-1">Projects</h1>
          <p class="sub">Things I've built, things I'm building, and things I can't stop thinking about.</p>
          <p class="count mono">${projects.length} branch${projects.length === 1 ? "" : "es"}</p>
        </header>
        ${body}
        ${footer()}
      </div>`,
  };
}

function viewUpdates() {
  const posts = content.posts;
  const used = content.projects.filter((p) => posts.some((post) => post.project === p.slug));
  const filters =
    used.length > 1
      ? `<div class="filters" role="group" aria-label="Filter by project">
          <button type="button" data-filter="" aria-pressed="true">all</button>
          ${used
            .map((p) => `<button type="button" class="c-${colorOf(p)}" data-filter="${esc(p.slug)}" aria-pressed="false">${esc(p.title)}</button>`)
            .join("")}
        </div>`
      : "";

  const body = posts.length
    ? `${filters}<ol class="log">${logItems(posts, { months: true })}</ol>`
    : loadProblem() || `<p class="empty">Nothing pushed yet.</p>`;

  return {
    title: `Updates · ${SITE.name}`,
    html: `
      <div class="view-inner narrow">
        <header class="page-head">
          <p class="path">~/updates</p>
          <h1 tabindex="-1">Updates</h1>
          <p class="sub">A running log of what I pushed, what broke, and what I learned along the way.</p>
          <p class="count mono">${posts.length} push${posts.length === 1 ? "" : "es"}</p>
        </header>
        ${body}
        ${footer()}
      </div>`,
    mount(el) {
      el.querySelectorAll("[data-filter]").forEach((btn) =>
        btn.addEventListener("click", () => {
          const slug = btn.dataset.filter;
          el.querySelectorAll("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
          const visibleMonths = new Set();
          el.querySelectorAll(".log .commit").forEach((li) => {
            const show = !slug || li.dataset.project === slug;
            li.classList.toggle("filtered-out", !show);
            if (show) visibleMonths.add(li.dataset.month);
          });
          el.querySelectorAll(".log .month").forEach((m) => m.classList.toggle("filtered-out", !visibleMonths.has(m.dataset.month)));
        }),
      );
    },
  };
}

function viewPost(slug, from) {
  const i = content.posts.findIndex((p) => p.slug === slug);
  if (i < 0) return viewLost("That update doesn't exist (anymore?).", "updates");

  const post = content.posts[i];
  const older = content.posts[i + 1];
  const newer = content.posts[i - 1];
  const project = projectBySlug(post.project);
  const commit = safeHref(post.commit);
  const sha = shortSha(post.commit);
  const fromProject = from?.name === "project" && from.slug === post.project;
  const back = fromProject ? { href: link(`projects/${post.project}`), label: project?.title ?? "project" } : { href: "#/updates", label: "updates" };

  return {
    title: `${post.title} · ${SITE.name}`,
    html: `
      <article class="view-inner narrow c-${colorOf(project)}">
        <a class="back" href="${back.href}">← ${esc(back.label)}</a>
        <header class="post-head">
          <div class="meta mono">
            <time datetime="${esc(post.date)}">${esc(formatDate(post.date))}</time>
            <span>${readTime(post.body)} min read</span>
            ${project ? `<a class="tag" href="${link(`projects/${project.slug}`)}">${esc(project.title)}</a>` : ""}
            ${commit ? `<a class="sha" href="${esc(commit)}" target="_blank" rel="noopener">${esc(sha || "commit")} ↗</a>` : ""}
          </div>
          <h1 tabindex="-1">${esc(post.title)}</h1>
          ${post.summary ? `<p class="lede">${esc(post.summary)}</p>` : ""}
          <span class="rule" aria-hidden="true"></span>
        </header>
        <div class="prose">${renderMarkdown(post.body)}</div>
        <nav class="pager" aria-label="More updates">
          ${older ? `<a class="older" href="${link(`updates/${older.slug}`)}"><span class="mono faint">← older</span><span>${esc(older.title)}</span></a>` : ""}
          ${newer ? `<a class="newer" href="${link(`updates/${newer.slug}`)}"><span class="mono faint">newer →</span><span>${esc(newer.title)}</span></a>` : ""}
        </nav>
        ${footer()}
      </article>`,
  };
}

function viewProject(slug) {
  const project = projectBySlug(slug);
  if (!project) return viewLost("No project by that name.", "projects");

  const posts = content.posts.filter((p) => p.project === slug);
  const repo = safeHref(project.repo);
  const live = safeHref(project.url);
  const links = [
    repo ? `<a href="${esc(repo)}" target="_blank" rel="noopener">source ↗</a>` : "",
    live ? `<a href="${esc(live)}" target="_blank" rel="noopener">live ↗</a>` : "",
  ].filter(Boolean);

  return {
    title: `${project.title} · ${SITE.name}`,
    html: `
      <article class="view-inner narrow c-${colorOf(project)}">
        <a class="back" href="#/projects">← projects</a>
        <header class="post-head project-head">
          <p class="path">~/projects/${esc(project.slug)}</p>
          <h1 tabindex="-1">${esc(project.title)}</h1>
          ${project.summary ? `<p class="lede">${esc(project.summary)}</p>` : ""}
          <dl class="facts">
            <div><dt>status</dt><dd>${statusPill(project.status)}</dd></div>
            ${project.period ? `<div><dt>period</dt><dd>${esc(project.period)}</dd></div>` : ""}
            ${project.stack?.length ? `<div><dt>stack</dt><dd>${chips(project.stack)}</dd></div>` : ""}
            ${links.length ? `<div><dt>links</dt><dd>${links.join(" &nbsp; ")}</dd></div>` : ""}
          </dl>
        </header>
        ${project.body ? `<div class="prose">${renderMarkdown(project.body)}</div>` : ""}
        <section class="devlog">
          <div class="section-head"><h2>~/devlog</h2><span class="mono faint">${posts.length} update${posts.length === 1 ? "" : "s"}</span></div>
          ${posts.length ? `<ol class="log">${logItems(posts)}</ol>` : `<p class="empty">No updates for this one yet.</p>`}
        </section>
        ${footer()}
      </article>`,
  };
}

function viewLost(message = "Nothing lives at this address.", backTo = "") {
  return {
    title: `Not found · ${SITE.name}`,
    html: `
      <div class="view-inner narrow">
        <div class="lost">
          <p class="path">~/404</p>
          <h1 class="grad-text" tabindex="-1">lost?</h1>
          <p class="muted">${esc(message)}</p>
          <a class="btn" href="#/${esc(backTo)}"><span class="arrow">←</span> ${backTo ? esc(backTo) : "home"}</a>
        </div>
        ${footer()}
      </div>`,
  };
}

// --- routing + slide transitions ---------------------------------------------

// Depth decides slide direction: going deeper slides left, going back slides right.
function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [section, slug] = raw.split("/").map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });
  if (!section) return { name: "home", depth: 0 };
  if (section === "projects") return slug ? { name: "project", slug, depth: 20 } : { name: "projects", depth: 10 };
  if (section === "updates") return slug ? { name: "post", slug, depth: 21 } : { name: "updates", depth: 11 };
  return { name: "lost", depth: 30 };
}

function build(route, from) {
  switch (route.name) {
    case "home":
      return viewHome();
    case "projects":
      return viewProjects();
    case "updates":
      return viewUpdates();
    case "project":
      return viewProject(route.slug);
    case "post":
      return viewPost(route.slug, from);
    default:
      return viewLost();
  }
}

let current = null; // { el, route, key }
let navId = 0;
let inFlight = [];
const scrollMemory = new Map();

function revealOnScroll(root) {
  const items = root.querySelectorAll(".reveal");
  if (reducedMotion.matches || !("IntersectionObserver" in window)) {
    items.forEach((el) => el.classList.add("in"));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      let n = 0;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        el.style.transitionDelay = `${Math.min(n++ * 80, 400)}ms`;
        el.classList.add("in");
        el.addEventListener("transitionend", () => (el.style.transitionDelay = ""), { once: true });
        io.unobserve(el);
      }
    },
    { root, threshold: 0.06, rootMargin: "0px 0px -6% 0px" },
  );
  items.forEach((el) => io.observe(el));
}

function trackScroll(el) {
  const update = () => bar.classList.toggle("scrolled", el.scrollTop > 8);
  el.addEventListener("scroll", update, { passive: true });
  update();
}

function markNav(route) {
  const section = { projects: "projects", project: "projects", updates: "updates", post: "updates" }[route.name];
  bar.querySelectorAll("[data-nav]").forEach((a) => {
    if (a.dataset.nav === section) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}

function show(view, route, el, { animate = true } = {}) {
  const id = ++navId;
  const prev = current;
  const key = location.hash || "#/";

  // Finish any slide that's still running before starting a new one.
  inFlight.forEach((a) => a.finish());
  inFlight = [];
  stage.querySelectorAll(".view.leaving").forEach((v) => v.remove());

  if (prev) scrollMemory.set(prev.key, prev.el.scrollTop);
  const dir = prev ? Math.sign(route.depth - prev.route.depth) || 1 : 0;

  if (!el) {
    el = document.createElement("section");
    el.className = "view";
    el.innerHTML = view.html;
    stage.append(el);
  }
  view.mount?.(el);
  document.title = view.title;
  if (dir < 0 && scrollMemory.has(key)) el.scrollTop = scrollMemory.get(key);
  revealOnScroll(el);
  trackScroll(el);
  markNav(route);
  current = { el, route, key };

  if (!prev) return;

  prev.el.classList.add("leaving");
  prev.el.inert = true;
  prev.el.setAttribute("aria-hidden", "true");

  const focusTarget = () => el.querySelector("h1[tabindex]")?.focus({ preventScroll: true });

  if (!animate) {
    prev.el.remove();
    focusTarget();
    return;
  }

  const timing = reducedMotion.matches
    ? { duration: 160, easing: "linear" }
    : { duration: 560, easing: "cubic-bezier(0.65, 0, 0.35, 1)" };
  const outFrames = reducedMotion.matches
    ? [{ opacity: 1 }, { opacity: 0 }]
    : [{ transform: "translateX(0)" }, { transform: `translateX(${-dir * 100}%)` }];
  const inFrames = reducedMotion.matches
    ? [{ opacity: 0 }, { opacity: 1 }]
    : [{ transform: `translateX(${dir * 100}%)` }, { transform: "translateX(0)" }];

  inFlight = [prev.el.animate(outFrames, { ...timing, fill: "forwards" }), el.animate(inFrames, timing)];

  // Clean up when the slide ends, or after a timeout in case the browser paused
  // animations (e.g. a background tab) so the old panel never lingers.
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    prev.el.remove();
    if (id === navId) {
      inFlight = [];
      focusTarget();
    }
  };
  Promise.all(inFlight.map((a) => a.finished.catch(() => {}))).then(cleanup);
  setTimeout(cleanup, timing.duration + 250);
}

function onRouteChange() {
  const route = parseRoute();
  show(build(route, current?.route), route);
}

async function start() {
  await loadContent();
  const route = parseRoute();
  if (route.name === "home") {
    show(viewHome(), route, homeView);
  } else {
    homeView.remove();
    show(build(route, null), route);
  }
  addEventListener("hashchange", onRouteChange);
  setTimeout(() => document.documentElement.classList.remove("intro"), 1600);
}

start();
