# Candidate Activity Log — design versions

Six interactive design versions of the PowerMatch candidate **Activity** tab, exported from the design canvas as standalone web pages. They need no build tools, framework or server.

| Version | Page | Concept |
| --- | --- | --- |
| 1 | [`versions/v1.html`](versions/v1.html) | Internal profile, Activity tab (full profile with Profile/Tasks/Notes tabs) |
| 2 | [`versions/v2.html`](versions/v2.html) | Milestones + timeline |
| 3 | [`versions/v3.html`](versions/v3.html) | Grouped periods + detail cards |
| 4 | [`versions/v4.html`](versions/v4.html) | Type bar + date separator filter |
| 5 | [`versions/v5.html`](versions/v5.html) | Three-column profile |
| 6 | [`versions/v6.html`](versions/v6.html) | Schedule style with status badges |

`index.html` is a gallery that links to all six.

## View locally

Open `index.html` in a browser. It also works from a local server:

```bash
python3 -m http.server 8000
```

## Publish with GitHub Pages

Push the repository, then go to **Settings › Pages**, choose **Deploy from a branch**, and pick `main` / `/ (root)`. The gallery is then served at `https://<user>.github.io/<repo>/`.

## Project layout

```
index.html                 gallery of all versions (generated)
versions/v1.html … v6.html standalone pages (generated)
src/*.dc.html              original design-canvas sources (edit these)
src/canvas.json            canvas index: titles, order, page names
assets/dc-lite.js          tiny runtime that renders the pages (no dependencies)
assets/ds/powermatch/      PowerMatch design tokens, base styles and fonts (Inter, Poppins)
scripts/build.py           regenerates versions/ and index.html from src/
```

## Editing

Change a file in `src/`, then rebuild:

```bash
python3 scripts/build.py
```

Each source file holds the page markup (with `{{holes}}`, `<sc-if>` and `<sc-for>`) and a `Component` class whose `renderVals()` supplies the data and click handlers. `assets/dc-lite.js` renders that markup and re-renders on `setState`.

All names, companies and figures in the pages are sample data.
