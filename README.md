# Friendly Attributes

**Vanilla JS attributes for real Webflow builders — not another paid app.**

Friendly Attributes is a small, open source collection of vanilla JavaScript scripts that add functionality to your site through plain HTML `data-*` attributes. No build step, no framework, no dependencies, no subscription. Drop a script tag in, add attributes to your markup, done. Each attribute replaces a specific piece of paid tooling (like Finsweet) with something small enough to read in one sitting and change however you like.

## Install

```html
<script src="https://cdn.jsdelivr.net/gh/corne-aardig/friendly-attributes@main/attributes/filter.js"></script>
```

Pinning to `@main` always serves the latest version. Once a release tag exists, pin to it (e.g. `@v7.4.0`) so updates never change behavior on a live site without you choosing it.

## Attributes

| Attribute | File | Description |
|---|---|---|
| Filter | [`attributes/filter.js`](attributes/filter.js) | CMS filter + load more — replacement for Finsweet CMS Filter |

Each file documents its own markup, config, and states in the comment block at the top — read the file for the full reference.

## Contributing

Issues and pull requests are welcome. Keep new attributes self-contained (one file, no shared runtime) and documented with the same header-comment style.

## License

TBD
