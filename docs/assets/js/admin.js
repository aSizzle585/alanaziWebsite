// Admin page: write updates and edit projects, saved as commits through the GitHub API.
//
// Security model: this page holds no secrets. It only works with a GitHub token
// that has write access to the repo, which the owner pastes in. Visitors without
// one can load the page but every write is rejected by GitHub.

import { SITE } from "./config.js";
import { renderMarkdown } from "./markdown.js";
import {
  COLORS,
  STATUSES,
  esc,
  formatDate,
  parseRepo,
  relativeDate,
  safeHref,
  slugify,
  sortPosts,
  today,
  uniqueSlug,
} from "./util.js";

// Refuse to run inside a frame, so another site can't overlay this page and trick clicks.
if (window.top !== window.self) throw new Error("The admin page can't be embedded in another page.");
document.body.classList.add("ok");

const API = "https://api.github.com";
const TOKEN_KEY = "site-admin-token";
const REPO_NAME = `${SITE.owner}/${SITE.repo}`;
const REPO_PATH = `/repos/${REPO_NAME}`;
const FILES = { posts: "posts.json", projects: "projects.json" };
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
// No SVG: an SVG opened directly runs scripts on this origin.
const IMAGE_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" };

let token = "";
const state = { posts: [], projects: [], tab: "posts", selected: null, dirty: false, busy: false, user: "" };
// Freshly uploaded images aren't on GitHub Pages yet, so previews use the local file.
const localImages = new Map();

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const screens = { signin: $('[data-screen="signin"]'), app: $('[data-screen="app"]') };
const signinForm = $('[data-form="signin"]');
const signinError = $("[data-signin-error]");
const listEl = $("[data-list]");
const editorEl = $("[data-editor]");
const toastEl = $("[data-toast]");

$$("[data-repo-name]").forEach((el) => (el.textContent = REPO_NAME));
$$("[data-repo-short]").forEach((el) => (el.textContent = SITE.repo));

// --- GitHub API --------------------------------------------------------------

class GitHubError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function gh(path, { method = "GET", body, raw = false, auth = true } = {}) {
  const headers = { Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json" };
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let res;
  try {
    res = await fetch(API + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new GitHubError(0, "Network error. Are you online?");
  }
  if (!res.ok) {
    let message = res.statusText;
    try {
      message = (await res.json()).message || message;
    } catch {
      /* not JSON */
    }
    throw new GitHubError(res.status, message);
  }
  if (raw) return res.text();
  return res.status === 204 ? null : res.json();
}

function explain(err) {
  switch (err.status) {
    case 0:
      return err.message;
    case 401:
      return "GitHub says this token is invalid or expired.";
    case 403:
      return `GitHub refused (${err.message}). The token needs "Contents: Read and write" on ${REPO_NAME}.`;
    case 404:
      return `Not found. Make sure the token has access to ${REPO_NAME}.`;
    case 409:
      return "That file changed on GitHub while you were saving. Try again.";
    case 422:
      return `GitHub rejected the change: ${err.message}`;
    default:
      return err.message || "Something went wrong.";
  }
}

function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function fromBase64(b64) {
  const bin = atob(b64.replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

const contentPath = (file) => `${REPO_PATH}/contents/${SITE.contentDir}/${file}`;
const onBranch = `?ref=${encodeURIComponent(SITE.branch)}`;

async function readContent(kind) {
  const path = contentPath(FILES[kind]) + onBranch;
  try {
    const meta = await gh(path);
    // Files over 1 MB come back without inline content; fetch those raw.
    const text = meta.encoding === "base64" && meta.content ? fromBase64(meta.content) : await gh(path, { raw: true });
    const doc = JSON.parse(text);
    return { sha: meta.sha, items: Array.isArray(doc[kind]) ? doc[kind] : [] };
  } catch (err) {
    if (err.status === 404) return { sha: null, items: [] };
    throw err;
  }
}

// Reads the latest version of the file, applies `change` to it and commits the result.
// If something else committed in between, GitHub rejects the stale write and we retry.
async function commitContent(kind, change, message) {
  for (let attempt = 1; ; attempt++) {
    const { sha, items } = await readContent(kind);
    const next = change(structuredClone(items));
    const body = {
      message,
      content: toBase64(`${JSON.stringify({ [kind]: next }, null, 2)}\n`),
      branch: SITE.branch,
      ...(sha ? { sha } : {}),
    };
    try {
      const res = await gh(contentPath(FILES[kind]), { method: "PUT", body });
      state[kind] = next;
      return res.commit;
    } catch (err) {
      const stale = err.status === 409 || (err.status === 422 && /sha/i.test(err.message));
      if (!stale || attempt >= 3) throw err;
    }
  }
}

const commitLink = (c) => (c?.html_url ? { href: c.html_url, text: `commit ${c.sha.slice(0, 7)}` } : null);

// --- sign in / out -----------------------------------------------------------

async function signIn(candidate, remember) {
  token = candidate.trim();
  const repo = await gh(REPO_PATH); // 401 = bad token, 404 = no access to this repo
  if (repo.permissions && repo.permissions.push === false) {
    throw new GitHubError(403, "this token can read the repo but not write to it");
  }
  let login = "";
  try {
    login = (await gh("/user")).login ?? "";
  } catch {
    /* fine-grained tokens may not be allowed to read the profile */
  }
  const [posts, projects] = await Promise.all([readContent("posts"), readContent("projects")]);
  Object.assign(state, { posts: posts.items, projects: projects.items, user: login });

  (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  (remember ? sessionStorage : localStorage).removeItem(TOKEN_KEY);
}

function forgetToken() {
  token = "";
  sessionStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_KEY);
}

function showScreen(name) {
  screens.signin.hidden = name !== "signin";
  screens.app.hidden = name !== "app";
}

function showSignin(error = "") {
  showScreen("signin");
  signinError.textContent = error;
  signinError.hidden = !error;
  signinForm.elements.token.focus();
}

function enterApp() {
  $("[data-user]").textContent = state.user ? `@${state.user}` : "";
  showScreen("app");
  setTab(state.tab);
}

function signOut() {
  if (!confirmDiscard()) return;
  forgetToken();
  Object.assign(state, { posts: [], projects: [], selected: null, dirty: false, user: "" });
  listEl.innerHTML = "";
  editorEl.innerHTML = "";
  showSignin();
}

signinForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const button = $('button[type="submit"]', signinForm);
  button.disabled = true;
  button.textContent = "Checking…";
  signinError.hidden = true;
  try {
    await signIn(signinForm.elements.token.value, signinForm.elements.remember.checked);
    signinForm.reset();
    enterApp();
  } catch (err) {
    token = "";
    signinError.textContent = explain(err);
    signinError.hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = "Sign in";
  }
});

$('[data-action="signout"]').addEventListener("click", signOut);

// --- list --------------------------------------------------------------------

function confirmDiscard() {
  return !state.dirty || confirm("Discard your unsaved changes?");
}

function projectColor(slug) {
  const i = state.projects.findIndex((p) => p.slug === slug);
  if (i < 0) return "";
  const c = state.projects[i].color;
  return COLORS.includes(c) ? c : COLORS[i % COLORS.length];
}

function setTab(tab) {
  state.tab = tab;
  state.selected = null;
  state.dirty = false;
  $$("[data-tab]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tab === tab)));
  $('[data-action="new"]').textContent = tab === "posts" ? "+ New update" : "+ New project";
  renderList();
  renderEmpty();
}

function renderList() {
  const current = state.selected?.slug;

  if (state.tab === "posts") {
    const posts = sortPosts(state.posts);
    listEl.innerHTML = posts.length
      ? posts
          .map((p) => {
            const color = projectColor(p.project);
            return `
              <li>
                <button type="button" class="item ${color ? `c-${color}` : ""}" data-slug="${esc(p.slug)}" aria-current="${current === p.slug}">
                  <span class="t">${esc(p.title || "Untitled")}</span>
                  <span class="m"><span class="dot"></span>${esc(formatDate(p.date, "short"))}${p.draft ? '<span class="badge">draft</span>' : ""}</span>
                </button>
              </li>`;
          })
          .join("")
      : `<li class="list-empty">No updates yet. Write your first one.</li>`;
    return;
  }

  const projects = state.projects;
  listEl.innerHTML = projects.length
    ? projects
        .map(
          (p, i) => `
            <li>
              <button type="button" class="item c-${projectColor(p.slug)}" data-slug="${esc(p.slug)}" aria-current="${current === p.slug}">
                <span class="t">${esc(p.title || "Untitled")}</span>
                <span class="m"><span class="dot"></span>${esc(p.status || "active")}${p.period ? ` · ${esc(p.period)}` : ""}</span>
              </button>
              <div class="order">
                <button type="button" data-move="-1" data-slug="${esc(p.slug)}" aria-label="Move ${esc(p.title)} up" ${i === 0 ? "disabled" : ""}>▲</button>
                <button type="button" data-move="1" data-slug="${esc(p.slug)}" aria-label="Move ${esc(p.title)} down" ${i === projects.length - 1 ? "disabled" : ""}>▼</button>
              </div>
            </li>`,
        )
        .join("")
    : `<li class="list-empty">No projects yet.</li>`;
}

listEl.addEventListener("click", (e) => {
  const move = e.target.closest("[data-move]");
  if (move) {
    moveProject(move.dataset.slug, Number(move.dataset.move));
    return;
  }
  const item = e.target.closest(".item");
  if (!item || state.busy || state.selected?.slug === item.dataset.slug) return;
  if (confirmDiscard()) openEditor(state.tab, item.dataset.slug);
});

$('[data-action="new"]').addEventListener("click", () => {
  if (confirmDiscard()) openEditor(state.tab, null);
});

$$("[data-tab]").forEach((b) =>
  b.addEventListener("click", () => {
    if (b.dataset.tab !== state.tab && confirmDiscard()) setTab(b.dataset.tab);
  }),
);

function renderEmpty() {
  const posts = state.tab === "posts";
  editorEl.innerHTML = `
    <div class="editor-empty">
      <h2>${posts ? "Write an update" : "Projects"}</h2>
      <p>${
        posts
          ? "Pick an update to edit it, or start a new one. Each save is a commit to the repo, and the site picks it up about a minute later."
          : "Pick a project to edit it, or add a new one. The arrows change the order of the branches on the site."
      }</p>
    </div>`;
}

function openEditor(kind, slug) {
  state.selected = { kind, slug };
  state.dirty = false;
  renderList();
  if (kind === "posts") renderPostEditor(slug ? state.posts.find((p) => p.slug === slug) : null);
  else renderProjectEditor(slug ? state.projects.find((p) => p.slug === slug) : null);
  if (matchMedia("(max-width: 820px)").matches) editorEl.scrollIntoView({ behavior: "smooth", block: "start" });
}

// --- markdown body field (shared) --------------------------------------------

function bodyField(placeholder) {
  return `
    <div class="field">
      <div class="body-tools">
        <button type="button" class="mode" data-mode="write" aria-pressed="true">Write</button>
        <button type="button" class="mode" data-mode="preview" aria-pressed="false">Preview</button>
        <span class="spacer"></span>
        <label class="btn small upload">Add image<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple data-upload /></label>
      </div>
      <textarea name="body" placeholder="${esc(placeholder)}"></textarea>
      <div class="prose preview" data-preview hidden></div>
      <p class="tip">Images upload to the repo as soon as you add them. Single line breaks are kept as-is.</p>
    </div>`;
}

function previewUrl(url) {
  if (localImages.has(url)) return localImages.get(url);
  return /^(https?:|mailto:|#|\/)/i.test(url) ? url : `../${url}`;
}

function wireBody(form) {
  const textarea = form.elements.body;
  const preview = $("[data-preview]", form);
  const modes = $$("[data-mode]", form);

  const setMode = (mode) => {
    modes.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
    if (mode === "preview") preview.innerHTML = renderMarkdown(textarea.value, { resolveUrl: previewUrl });
    preview.hidden = mode !== "preview";
    textarea.hidden = mode === "preview";
  };
  modes.forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));

  const imagesIn = (list) => [...(list ?? [])].filter((f) => f.type.startsWith("image/"));
  const upload = $("[data-upload]", form);
  upload.addEventListener("change", () => {
    imagesIn(upload.files).forEach((file) => addImage(file, textarea));
    upload.value = "";
  });
  textarea.addEventListener("paste", (e) => {
    const files = imagesIn(e.clipboardData?.files);
    if (!files.length) return;
    e.preventDefault();
    files.forEach((file) => addImage(file, textarea));
  });
  textarea.addEventListener("dragover", (e) => {
    if (![...(e.dataTransfer?.items ?? [])].some((i) => i.kind === "file")) return;
    e.preventDefault();
    textarea.classList.add("dragging");
  });
  textarea.addEventListener("dragleave", () => textarea.classList.remove("dragging"));
  textarea.addEventListener("drop", (e) => {
    textarea.classList.remove("dragging");
    const files = imagesIn(e.dataTransfer?.files);
    if (!files.length) return;
    e.preventDefault();
    files.forEach((file) => addImage(file, textarea));
  });
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function insertAtCursor(textarea, text) {
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? start;
  const before = textarea.value.slice(0, start);
  const lead = !before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  textarea.setRangeText(`${lead}${text}\n\n`, start, end, "end");
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
}

async function addImage(file, textarea) {
  const ext = IMAGE_TYPES[file.type];
  if (!ext) return toast("Only PNG, JPEG, GIF and WebP images can be uploaded.", "error");
  if (file.size > MAX_IMAGE_BYTES) return toast("That image is over 8 MB. Try a smaller one.", "error");

  const base = slugify(file.name.replace(/\.[^.]*$/, "")).slice(0, 40) || "image";
  const name = `${today()}-${base}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
  const sitePath = `content/images/${name}`;
  toast(`Uploading ${file.name}…`);
  try {
    const content = await fileToBase64(file);
    await gh(`${REPO_PATH}/contents/${SITE.contentDir}/images/${name}`, {
      method: "PUT",
      body: { message: `Add image ${name}`, content, branch: SITE.branch },
    });
    localImages.set(sitePath, URL.createObjectURL(file));
    insertAtCursor(textarea, `![${base.replace(/-/g, " ")}](${sitePath})`);
    toast("Image uploaded. Its alt text doubles as the caption, so edit it to describe the image.", "ok");
  } catch (err) {
    toast(explain(err), "error");
  }
}

// --- saving (shared) ---------------------------------------------------------

async function runSave(form, task) {
  if (state.busy) return;
  state.busy = true;
  const buttons = $$("button", form);
  const submit = $('button[type="submit"]', form);
  const label = submit.textContent;
  buttons.forEach((b) => (b.disabled = true));
  submit.textContent = "Saving…";
  try {
    const { commit, kind, slug, verb } = await task();
    state.dirty = false;
    openEditor(kind, slug);
    toast(`${verb}. The live site updates in about a minute.`, "ok", commitLink(commit));
  } catch (err) {
    toast(explain(err), "error");
    buttons.forEach((b) => (b.disabled = false));
    submit.textContent = label;
  } finally {
    state.busy = false;
  }
}

async function runDelete(kind, slug, message) {
  if (state.busy) return;
  state.busy = true;
  try {
    const commit = await commitContent(kind, (items) => items.filter((x) => x.slug !== slug), message);
    state.dirty = false;
    state.selected = null;
    renderList();
    renderEmpty();
    toast("Deleted.", "ok", commitLink(commit));
  } catch (err) {
    toast(explain(err), "error");
  } finally {
    state.busy = false;
  }
}

function watchForm(form) {
  form.addEventListener("input", () => (state.dirty = true));
  form.addEventListener("change", () => (state.dirty = true));
}

// --- updates (posts) ---------------------------------------------------------

function normalizeCommit(value, projectSlug) {
  const v = value.trim();
  if (!v) return "";
  if (/^[0-9a-f]{7,40}$/i.test(v)) {
    const project = state.projects.find((p) => p.slug === projectSlug);
    const repo = parseRepo(project?.repo) ?? { owner: SITE.owner, repo: SITE.repo };
    return `https://github.com/${repo.owner}/${repo.repo}/commit/${v}`;
  }
  return safeHref(v); // null when it isn't an http(s) link
}

function renderPostEditor(post) {
  const isNew = !post;
  const p = post ?? { title: "", date: today(), project: "", summary: "", commit: "", draft: false, body: "" };

  editorEl.innerHTML = `
    <form class="edit" data-form="post" novalidate>
      <div class="edit-head">
        <p class="path">${isNew ? "~/updates/new" : `~/updates/${esc(p.slug)}`}</p>
        ${isNew ? "" : `<a class="mono" href="../#/updates/${encodeURIComponent(p.slug)}" target="_blank" rel="noopener">view on site ↗</a>`}
      </div>
      <label class="field"><span>Title</span><input class="title-input" name="title" maxlength="140" placeholder="What did you ship?" /></label>
      <div class="row">
        <label class="field"><span>Date</span><input type="date" name="date" /></label>
        <label class="field">
          <span>Project</span>
          <select name="project">
            <option value="">None</option>
            ${state.projects.map((x) => `<option value="${esc(x.slug)}">${esc(x.title)}</option>`).join("")}
          </select>
        </label>
        <label class="check"><input type="checkbox" name="draft" /><span>Draft <em class="faint">(hidden on the site)</em></span></label>
      </div>
      <label class="field"><span>Summary <em>optional, one line for the log</em></span><input name="summary" maxlength="240" /></label>
      <div class="field">
        <span>Commit <em>optional, links this update to a push</em></span>
        <div class="commit-row">
          <input name="commit" spellcheck="false" placeholder="https://github.com/…/commit/…  or just the SHA" />
          <button type="button" class="btn small" data-action="commits">Recent commits</button>
        </div>
        <div class="commit-list" data-commits hidden></div>
      </div>
      ${bodyField("What did you build, fix or learn? Markdown works: **bold**, `code`, - lists, ## headings, [links](https://…). Paste or drop images right in here.")}
      <div class="edit-actions">
        <button type="submit" class="btn primary">${isNew ? "Publish" : "Save changes"}</button>
        ${isNew ? "" : `<button type="button" class="btn danger" data-action="delete">Delete</button>`}
        <span class="hint mono">Ctrl + S saves</span>
      </div>
    </form>`;

  const form = $("form", editorEl);
  const f = form.elements;
  f.title.value = p.title ?? "";
  f.date.value = p.date || today();
  f.project.value = p.project ?? "";
  f.summary.value = p.summary ?? "";
  f.commit.value = p.commit ?? "";
  f.draft.checked = Boolean(p.draft);
  f.body.value = p.body ?? "";

  watchForm(form);
  wireBody(form);

  const submit = $('button[type="submit"]', form);
  f.draft.addEventListener("change", () => {
    if (isNew) submit.textContent = f.draft.checked ? "Save draft" : "Publish";
  });
  f.project.addEventListener("change", () => ($("[data-commits]", form).hidden = true));
  $('[data-action="commits"]', form).addEventListener("click", () => showCommits(form));
  $('[data-action="delete"]', form)?.addEventListener("click", () => {
    if (confirm(`Delete "${post.title}"? It disappears from the site (git history keeps a copy).`)) {
      runDelete("posts", post.slug, `Delete update: ${post.title}`);
    }
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    savePost(form, post);
  });
  if (isNew) f.title.focus();
}

async function showCommits(form) {
  const box = $("[data-commits]", form);
  if (!box.hidden) {
    box.hidden = true;
    return;
  }
  const project = state.projects.find((p) => p.slug === form.elements.project.value);
  const repo = parseRepo(project?.repo) ?? { owner: SITE.owner, repo: SITE.repo };
  const name = `${repo.owner}/${repo.repo}`;
  box.hidden = false;
  box.innerHTML = `<p class="note">Loading commits from ${esc(name)}…</p>`;

  const path = `/repos/${repo.owner}/${repo.repo}/commits?per_page=20`;
  let commits;
  try {
    commits = await gh(path);
  } catch (err) {
    try {
      commits = await gh(path, { auth: false }); // a public repo outside the token's scope
    } catch {
      box.innerHTML = `<p class="note">Couldn't load commits for ${esc(name)}. ${esc(explain(err))}</p>`;
      return;
    }
  }
  if (!commits.length) {
    box.innerHTML = `<p class="note">${esc(name)} has no commits yet.</p>`;
    return;
  }

  const hint = project ? `Recent commits in ${esc(name)}:` : `No project picked, so these are from ${esc(name)}:`;
  box.innerHTML =
    `<p class="note">${hint}</p>` +
    commits
      .map(
        (c, i) => `
          <button type="button" data-i="${i}">
            <span class="sha">${esc(c.sha.slice(0, 7))}</span>
            <span class="msg">${esc(c.commit.message.split("\n")[0])}</span>
            <span class="mono faint">${esc(relativeDate(c.commit.author?.date))}</span>
          </button>`,
      )
      .join("");

  box.onclick = (e) => {
    const button = e.target.closest("[data-i]");
    if (!button) return;
    const c = commits[Number(button.dataset.i)];
    const [subject, ...rest] = c.commit.message.split("\n");
    const f = form.elements;
    f.commit.value = c.html_url;
    if (!f.title.value.trim()) f.title.value = subject;
    if (!f.body.value.trim() && rest.join("\n").trim()) f.body.value = rest.join("\n").trim();
    box.hidden = true;
    state.dirty = true;
  };
}

function savePost(form, original) {
  const f = form.elements;
  const title = f.title.value.trim();
  if (!title) {
    f.title.focus();
    return toast("Give it a title first.", "error");
  }
  const commitUrl = normalizeCommit(f.commit.value, f.project.value);
  if (commitUrl === null) {
    f.commit.focus();
    return toast("The commit should be a GitHub commit link or a commit SHA.", "error");
  }

  const post = {
    slug: original?.slug ?? "",
    title,
    date: f.date.value || today(),
    project: f.project.value,
    summary: f.summary.value.trim(),
    commit: commitUrl,
    draft: f.draft.checked,
    body: f.body.value.replace(/\s+$/, ""),
  };

  return runSave(form, async () => {
    const commit = await commitContent(
      "posts",
      (posts) => {
        const i = original ? posts.findIndex((x) => x.slug === original.slug) : -1;
        if (i >= 0) {
          posts[i] = post;
        } else {
          if (!original) post.slug = uniqueSlug(slugify(title), posts.map((x) => x.slug));
          posts.unshift(post);
        }
        return posts;
      },
      `${original ? "Edit" : "Add"} update: ${title}`,
    );
    const verb = original ? "Saved" : post.draft ? "Draft saved" : "Published";
    return { commit, kind: "posts", slug: post.slug, verb };
  });
}

// --- projects ----------------------------------------------------------------

function renderProjectEditor(project) {
  const isNew = !project;
  const p = project ?? {
    title: "",
    summary: "",
    status: "active",
    period: "",
    color: COLORS[state.projects.length % COLORS.length],
    stack: [],
    repo: "",
    url: "",
    body: "",
  };
  const tagged = project ? state.posts.filter((x) => x.project === project.slug).length : 0;

  editorEl.innerHTML = `
    <form class="edit" data-form="project" novalidate>
      <div class="edit-head">
        <p class="path">${isNew ? "~/projects/new" : `~/projects/${esc(p.slug)}`}</p>
        ${isNew ? "" : `<a class="mono" href="../#/projects/${encodeURIComponent(p.slug)}" target="_blank" rel="noopener">view on site ↗</a>`}
      </div>
      <label class="field"><span>Name</span><input class="title-input" name="title" maxlength="80" placeholder="Project name" /></label>
      <label class="field"><span>Summary <em>one or two sentences for the card</em></span><input name="summary" maxlength="300" /></label>
      <div class="row">
        <label class="field">
          <span>Status</span>
          <select name="status">${STATUSES.map((s) => `<option value="${s}">${s}</option>`).join("")}</select>
        </label>
        <label class="field"><span>Period</span><input name="period" placeholder="2025 – now" /></label>
      </div>
      <div class="field">
        <span>Color</span>
        <div class="swatches">
          ${COLORS.map((c) => `<label class="c-${c}" title="${c}"><input type="radio" name="color" value="${c}" /><span></span></label>`).join("")}
        </div>
      </div>
      <label class="field"><span>Stack <em>comma separated</em></span><input name="stack" placeholder="Python, OpenCV, Unity" /></label>
      <div class="row">
        <label class="field"><span>Source code <em>GitHub link</em></span><input type="url" name="repo" spellcheck="false" placeholder="https://github.com/…" /></label>
        <label class="field"><span>Live link <em>optional</em></span><input type="url" name="url" spellcheck="false" placeholder="https://…" /></label>
      </div>
      ${bodyField("The longer story: what it is, why you built it, what's next. Markdown works.")}
      <div class="edit-actions">
        <button type="submit" class="btn primary">${isNew ? "Add project" : "Save changes"}</button>
        ${isNew ? "" : `<button type="button" class="btn danger" data-action="delete">Delete</button>`}
        <span class="hint mono">${isNew ? "Ctrl + S saves" : `${tagged} update${tagged === 1 ? "" : "s"} tagged`}</span>
      </div>
    </form>`;

  const form = $("form", editorEl);
  const f = form.elements;
  f.title.value = p.title ?? "";
  f.summary.value = p.summary ?? "";
  f.status.value = STATUSES.includes(p.status) ? p.status : "active";
  f.period.value = p.period ?? "";
  f.color.value = COLORS.includes(p.color) ? p.color : COLORS[0];
  f.stack.value = (p.stack ?? []).join(", ");
  f.repo.value = p.repo ?? "";
  f.url.value = p.url ?? "";
  f.body.value = p.body ?? "";

  watchForm(form);
  wireBody(form);

  $('[data-action="delete"]', form)?.addEventListener("click", () => {
    const note = tagged ? ` ${tagged} update${tagged === 1 ? " is" : "s are"} tagged with it; they'll stay, just without the tag.` : "";
    if (confirm(`Delete "${project.title}"?${note}`)) runDelete("projects", project.slug, `Delete project: ${project.title}`);
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    saveProject(form, project);
  });
  if (isNew) f.title.focus();
}

function saveProject(form, original) {
  const f = form.elements;
  const title = f.title.value.trim();
  if (!title) {
    f.title.focus();
    return toast("Give the project a name first.", "error");
  }
  const repo = f.repo.value.trim();
  const url = f.url.value.trim();
  for (const [value, input] of [
    [repo, f.repo],
    [url, f.url],
  ]) {
    if (value && !safeHref(value)) {
      input.focus();
      return toast("Links need to start with https://", "error");
    }
  }

  const project = {
    slug: original?.slug ?? "",
    title,
    summary: f.summary.value.trim(),
    status: f.status.value,
    period: f.period.value.trim(),
    color: f.color.value || COLORS[0],
    stack: f.stack.value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    repo,
    url,
    body: f.body.value.replace(/\s+$/, ""),
  };

  return runSave(form, async () => {
    const commit = await commitContent(
      "projects",
      (list) => {
        const i = original ? list.findIndex((x) => x.slug === original.slug) : -1;
        if (i >= 0) {
          list[i] = project;
        } else {
          if (!original) project.slug = uniqueSlug(slugify(title), list.map((x) => x.slug));
          list.unshift(project); // newest project goes to the top of the tree
        }
        return list;
      },
      `${original ? "Edit" : "Add"} project: ${title}`,
    );
    return { commit, kind: "projects", slug: project.slug, verb: original ? "Saved" : "Project added" };
  });
}

async function moveProject(slug, dir) {
  if (state.busy) return;
  state.busy = true;
  toast("Saving the new order…");
  try {
    const commit = await commitContent(
      "projects",
      (list) => {
        const i = list.findIndex((p) => p.slug === slug);
        const j = i + dir;
        if (i >= 0 && j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]];
        return list;
      },
      "Reorder projects",
    );
    renderList();
    toast("Order saved.", "ok", commitLink(commit));
  } catch (err) {
    toast(explain(err), "error");
  } finally {
    state.busy = false;
  }
}

// --- toast, shortcuts, boot --------------------------------------------------

let toastTimer;
function toast(text, kind = "", action = null) {
  toastEl.className = `toast ${kind}`;
  toastEl.textContent = text;
  if (action?.href) {
    const a = document.createElement("a");
    a.href = action.href;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = action.text;
    toastEl.append(a);
  }
  toastEl.hidden = false;
  toastEl.style.animation = "none";
  void toastEl.offsetWidth; // restart the entrance animation
  toastEl.style.animation = "";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastEl.hidden = true), kind === "error" ? 9000 : 5000);
}

addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
    const form = $("form.edit", editorEl);
    if (form) {
      e.preventDefault();
      form.requestSubmit();
    }
  }
});

addEventListener("beforeunload", (e) => {
  if (state.dirty) {
    e.preventDefault();
    e.returnValue = "";
  }
});

async function boot() {
  const remembered = localStorage.getItem(TOKEN_KEY);
  const saved = sessionStorage.getItem(TOKEN_KEY) || remembered;
  if (!saved) return showSignin();
  try {
    await signIn(saved, Boolean(remembered));
    enterApp();
  } catch (err) {
    if (err.status === 401) forgetToken();
    token = "";
    showSignin(explain(err));
  }
}

boot();
