# CLAUDE.md

Guidance for Claude Code (and other agents) when working in this repo.

## What this repo is

Friendly Attributes is a collection of standalone, vanilla JS files under `attributes/`. Each file is one "attribute": a self-contained script that scans the page for its own `data-*` markers and wires up behavior. No shared runtime, no build step.

## Adding or changing an attribute file

Whenever an attribute file is added, renamed, or removed in `attributes/`, update the **Attributes** table in [README.md](README.md) to match:

- Added a file → add a row (attribute name, link to the file, one-line description).
- Renamed/removed a file → update or remove its row.

Keep the README entry to one line. Do not copy markup, config, or state docs into the README — that documentation belongs only in the file's own header comment block (see `attributes/filter.js` for the format: `MARKUP`, `CONFIG`, `STATE`, `@author`, `@version`).

New attribute files should follow that same header-comment structure so the docs stay consistent across the library.
