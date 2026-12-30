# Badger

A browser-based editor for Nuvio and Fusion streaming badges. Start with a blank template, import JSON from a URL, file or pasted text, or browse the community gallery.

## Using the editor

- Select a template cover to preview its live badges. The arrow opens it directly. The link button copies the source URL.
- Use **Template editor** to reorder categories, copy a category between templates and change badges in bulk.
- Use **Badge editor** to create or duplicate badges, adjust colors and logos, and edit matching rules. Type a release title in the preview to test it.
- **Export JSON** checks the template and image links. Copy or download your work before closing the tab. Editing a community template never changes its source.

Templates and images are fetched from their hosts on demand. Some hosts use fallback CDNs or proxies. Edits stay in memory. A category you explicitly copy is also stored in this browser's local storage when available.

## Running locally

Serve the repository root over HTTP so the browser can load the JavaScript modules. For example, with Python 3 installed, run `python -m http.server 8000 --bind 127.0.0.1` and open [localhost:8000](http://localhost:8000/).

GitHub Pages can serve the repository directly. No build step or runtime dependencies are required.

## Development

Run `node --test` with Node 22.12 or newer for the import, matching, style and export tests.

- `index.html` contains the screens and dialogs. `css/` separates shared, gallery and editor styles.
- `js/app.js` coordinates navigation and the current editing session. `js/ui.js` holds shared controls.
- `js/catalog.js` lists community sources and pattern presets. `js/library.js` handles browsing and import.
- `js/categories.js` and `js/studio.js` implement category controls and the shared badge form.
- `js/model.js` handles template data. `js/io.js` parses input and resolves links. `js/renderer.js` handles previews and image processing. `js/export.js` handles validation and downloads.

Badge rendering and editing are adapted from [Voidxo's Nuvio Badge Studio](https://itsvoidog.github.io/nuvio-badge-studio/). Community templates are credited to their creators in the gallery.
