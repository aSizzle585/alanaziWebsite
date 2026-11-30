# alanaziWebsite

My personal website: **https://asizzle585.github.io/alanaziWebsite/**

It's a one-page portfolio with my experience, projects and a small blog. No frameworks or build step, just HTML, CSS and plain JavaScript hosted on GitHub Pages.

## How it works

All the content lives in one markdown file, [`docs/content.md`](docs/content.md). When the page loads, `site.js` fetches that file, turns every `##` heading into a section (plus a link in the nav bar), and builds the timeline, project cards and blog list from it. So to change anything on the site I only have to edit that one file.

```
docs/
├── index.html        pretty much an empty shell, site.js fills it in
├── content.md        all the text on the site
├── images/           pictures for blog posts
└── assets/
    ├── style.css     colors, fonts, layout
    ├── favicon.svg
    └── js/
        ├── site.js       reads content.md and builds the page
        ├── markdown.js   small markdown to html converter (escapes html so the content can't inject scripts)
        └── util.js       helpers
```

## Adding stuff

1. Edit `docs/content.md` (pencil icon on GitHub, or locally and push)
2. Commit, and GitHub Pages updates the site in about a minute

A new blog post looks like this:

```markdown
### Post title
Feb 3, 2026 | optional subtitle

The post itself. Normal markdown works: paragraphs, - bullets, **bold**, [links](https://...)
```

Every post shows up as a link in the Blog section and opens on its own page. Images go in `docs/images/` and get added with `![description](images/photo.png)`.

## Running it locally

The page fetches `content.md`, so opening `index.html` straight from the file system won't work (browsers block it). Run a local server instead:

```
cd docs
python -m http.server
```

Then open http://localhost:8000.

## History

This started as a page for a class with a "portfolio tree" idea and slowly turned into this. The older versions are still in the commit history.
