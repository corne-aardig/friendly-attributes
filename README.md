# Friendly Attributes

**Vanilla JS attributes for real Webflow builders — not another paid app.**

Friendly Attributes is a small, open source collection of vanilla JavaScript scripts that add functionality to your site through plain HTML `data-*` attributes. No build step, no framework, no dependencies, no subscription. Drop a script tag in, add attributes to your markup, done — each one small enough to read in one sitting and change however you like.

## Install

```html
<script src="https://cdn.jsdelivr.net/gh/corne-aardig/friendly-attributes@main/attributes/<file>.js"></script>
```

Swap `<file>` for the attribute you need (see the table below). Pinning to `@main` always serves the latest version; once a release tag exists, pin to it (e.g. `@v7.4.0`) so updates never change behavior on a live site without you choosing it.

## Attributes

| Attribute | File | Description |
|---|---|---|
| Filter | [`attributes/filter.js`](attributes/filter.js) | CMS filter + load more |

Each file documents its own markup, config, and states in the comment block at the top — read the file for the full reference.

## Contributing

Issues and pull requests are welcome. Keep new attributes self-contained (one file, no shared runtime) and documented with the same header-comment style.

## License

MIT — see [LICENSE](LICENSE).
