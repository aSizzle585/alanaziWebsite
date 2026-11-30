# alanaziWebsite

My personal site: https://asizzle585.github.io/alanaziWebsite/

## Updating it

Everything on the page comes from one file: [`docs/content.md`](docs/content.md).

1. Open `docs/content.md` on GitHub and click the pencil icon.
2. Edit the text. The comment at the top of the file explains the format.
3. Click **Commit changes**. The site updates about a minute later.

Images go in `docs/images/` and are added with `![description](images/file.png)`.

## Previewing locally

The page reads `content.md` with JavaScript, so it needs a local server rather than opening the file directly:

```
cd docs
python -m http.server
```

Then open http://localhost:8000.
