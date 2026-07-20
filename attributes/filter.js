/**
 * Component / Filter / CMS filter + load more
 *
 * Rendert de server-items direct, haalt de overige gepagineerde items
 * parallel op, indexeert alles één keer, en filtert daarna volledig in
 * memory. Per render één DOM-write via een DocumentFragment.
 *
 * MARKUP
 *   [data-filter="wrapper"]        omvat formulier en lijst
 *   [data-filter="list"]           de collection list
 *     [data-filter-per-page="12"]  zichtbare items per batch (default 12)
 *   [data-filter="item"]           collection item
 *     data-<field>="..."           waarde per filterveld
 *   [data-filter-field="shift"]    filtergroep, bevat de inputs (radio's of een
 *                                  select). Zelfde veldnaam mag vaker voorkomen
 *                                  (bijv. desktop en mobiel apart); per veld
 *                                  wint de eerste niet-lege waarde.
 *     [data-filter-value="..."]    optioneel op een input; wint van value
 *                                  (bijv. leeg voor een "Alle"-optie)
 *   [data-filter="load-more"]      op de wrap om de hele knop (volgende batch)
 *   [data-filter="prev"]           optioneel, vorige batch (alleen bij paginate)
 *   [data-filter="clear"]          optioneel, knop die alle velden wist
 *   [data-filter="empty"]          optioneel, getoond bij nul matches
 *   [data-filter="count"]          optioneel, teller (mag vaker voorkomen)
 *   [data-filter="anchor"]         optioneel, scrolldoel na een filterwijziging
 *
 * PER-PAGE PER BREAKPOINT (op de lijst, cascadeert naar de dichtstbijzijnde
 * grotere breakpoint)
 *   data-filter-per-page             base / desktop, tevens fallback
 *   data-filter-per-page-tablet      <= 991px
 *   data-filter-per-page-landscape   <= 767px
 *   data-filter-per-page-mobile      <= 478px
 *
 *   Lookup bij page load: mobile -> landscape -> tablet -> base -> 12.
 *   Alleen data-filter-per-page gezet? Dan overal die waarde. De waarde wordt
 *   bij het laden bepaald en verandert niet bij resize.
 *
 * CONFIG (op de groep, of op de wrapper als default voor alle velden)
 *   data-filter-wildcard="general"  itemwaarden die elke filterwaarde matchen
 *   data-filter-split="&,/"         tekens waarop een itemwaarde in tokens valt
 *   data-filter-match="exact|some"  default: some
 *
 *   Een lege itemwaarde is altijd wildcard.
 *   Een lege filterwaarde betekent: dit veld filtert niet.
 *
 * CONFIG (op de wrapper)
 *   data-filter-scroll="if-above|always|never"   default: if-above
 *   data-filter-paging="load-more|paginate"      default: load-more
 *
 *   load-more: elke klik voegt een batch toe; de knop blijft op zijn
 *   schermpositie staan (scrollt nooit). paginate: elke klik vervangt de
 *   batch door de volgende/vorige en scrollt naar de anchor, volgens
 *   data-filter-scroll.
 *
 *   De scroll-offset regel je in CSS met scroll-margin-top op de anchor,
 *   niet met een attribuut.
 *
 * FORMAT TOKENS
 *   [data-filter-more-format]   {{remaining}} {{total}} {{shown}} {{page}} {{pages}}
 *   [data-filter-count-format]  {{shown}} {{total}} {{page}} {{pages}}
 *                               zonder format toont de teller {{total}}
 *
 * STATE
 *   [data-filter-ready]     op de wrapper, na de eerste render
 *   [data-filter-loading]   op de wrapper, zolang vervolgpagina's laden
 *   [data-filter-empty]     op de wrapper, bij nul matches (nooit tijdens laden)
 *   .is-list-starting       op items, één frame lang, voor enter-animatie
 *   .is-skeleton            op plaatshouder-items tijdens het bijladen
 *
 *   Tijdens het bijladen worden open plekken tot aan de batchgrootte gevuld
 *   met gekloonde items met .is-skeleton. Style ze met dezelfde regels als
 *   de pre-ready skeletons.
 *
 * @author Corné van den Bos | aardig
 * @version 7.9.0
 */
(function () {
  'use strict';

  var SEL = {
    wrapper: '[data-filter="wrapper"]',
    list: '[data-filter="list"]',
    item: '[data-filter="item"]',
    empty: '[data-filter="empty"]',
    count: '[data-filter="count"]',
    more: '[data-filter="load-more"]',
    prev: '[data-filter="prev"]',
    clear: '[data-filter="clear"]',
    anchor: '[data-filter="anchor"]',
    group: '[data-filter-field]',
    next: '.w-pagination-next',
    pageCount: '.w-page-count'
  };

  var CLASS = {
    starting: 'is-list-starting',
    skeleton: 'is-skeleton',
    wfNext: 'w-pagination-next',
    wfChecked: 'w--redirected-checked'
  };

  var ATTR = {
    ready: 'data-filter-ready',
    loading: 'data-filter-loading',
    empty: 'data-filter-empty',
    perPage: 'data-filter-per-page',
    field: 'data-filter-field',
    value: 'data-filter-value',
    scroll: 'data-filter-scroll',
    paging: 'data-filter-paging',
    moreFormat: 'data-filter-more-format',
    countFormat: 'data-filter-count-format'
  };

  var CONFIG_KEYS = ['wildcard', 'split', 'match'];

  var DEFAULTS = {
    wildcard: [],
    split: [','],
    match: 'some'
  };

  var SCROLL_MODES = ['if-above', 'always', 'never'];
  var SCROLL_DEFAULT = 'if-above';

  var PAGING_MODES = ['load-more', 'paginate'];
  var PAGING_DEFAULT = 'load-more';

  var MAX_PAGES = 25;

  var DEFAULT_PER_PAGE = 12;

  // Per-page breakpoints, van klein naar groot. Elke stap heeft een eigen
  // attribuut-suffix en een max-breedte; boven de grootste breakpoint geldt
  // de base. De lookup loopt van klein naar groot en pakt de eerste die past.
  var PER_PAGE_BREAKPOINTS = [
    { suffix: '-mobile', maxWidth: 478 },
    { suffix: '-landscape', maxWidth: 767 },
    { suffix: '-tablet', maxWidth: 991 }
  ];

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  /**
   * @param {string} str
   * @returns {string}
   */
  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * Leest een komma-gescheiden attribuutwaarde uit naar lowercase tokens.
   *
   * @param {string|null} raw
   * @returns {string[]}
   */
  function list(raw) {
    if (!raw) return [];
    return raw.split(',')
      .map(function (part) { return part.trim().toLowerCase(); })
      .filter(Boolean);
  }

  /**
   * Regex die op elk splitteken breekt, inclusief omringende spaties.
   *
   * @param {string[]} chars
   * @returns {RegExp}
   */
  function buildSplitter(chars) {
    var escaped = chars.map(escapeRegex).join('|');
    return new RegExp('\\s*(?:' + escaped + ')\\s*');
  }

  /**
   * Vult {{tokens}} in een format-string.
   *
   * @param {string} template
   * @param {Object} values
   * @returns {string}
   */
  function format(template, values) {
    return template.replace(/\{\{(\w+)\}\}/g, function (match, key) {
      return Object.prototype.hasOwnProperty.call(values, key) ?
        String(values[key]) :
        match;
    });
  }

  /**
   * Verbergt of toont een element. Het hidden-attribuut alleen verliest van
   * elke class met een eigen display, daarom ook inline display. Bij tonen
   * ruimt de lege string die inline waarde weer op.
   *
   * @param {HTMLElement} el
   * @param {boolean} hidden
   */
  function setHidden(el, hidden) {
    el.hidden = hidden;
    el.style.display = hidden ? 'none' : '';
  }

  /**
   * @param {HTMLElement} el
   */
  function dispatchChange(el) {
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /**
   * @returns {boolean}
   */
  function prefersReducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /**
   * Leest de per-page batchgrootte van de lijst, met cascade over breakpoints.
   * De actieve breakpoint wint; ontbreekt die, dan valt het door naar de
   * dichtstbijzijnde grotere, en uiteindelijk naar de base data-filter-per-page.
   * Ontbreekt ook die, dan DEFAULT_PER_PAGE. Bepaald bij page load, niet bij
   * resize.
   *
   * @param {HTMLElement} listEl
   * @returns {number}
   */
  function readPerPage(listEl) {
    var width = window.innerWidth;

    // Kandidaten van klein naar groot: alleen de breakpoints waar de huidige
    // breedte binnen valt, gevolgd door de base als laatste redmiddel.
    for (var i = 0; i < PER_PAGE_BREAKPOINTS.length; i++) {
      var bp = PER_PAGE_BREAKPOINTS[i];
      if (width > bp.maxWidth) continue;

      var raw = listEl.getAttribute(ATTR.perPage + bp.suffix);
      var value = parseInt(raw, 10);
      if (value > 0) return value;
    }

    var base = parseInt(listEl.getAttribute(ATTR.perPage), 10);
    if (base > 0) return base;

    return DEFAULT_PER_PAGE;
  }

  // ---------------------------------------------------------------------------
  // Normalisatie
  // ---------------------------------------------------------------------------

  /**
   * Bouwt de config voor één veld: wrapper-defaults, overschreven door de groep.
   *
   * @param {HTMLElement} wrapper
   * @param {HTMLElement} group
   * @returns {Object}
   */
  function readConfig(wrapper, group) {
    var config = {};

    CONFIG_KEYS.forEach(function (key) {
      var attr = 'data-filter-' + key;
      var raw = group.getAttribute(attr) || wrapper.getAttribute(attr);

      if (key === 'match') {
        config[key] = (raw || DEFAULTS[key]).trim().toLowerCase();
        return;
      }

      config[key] = raw !== null ? list(raw) : DEFAULTS[key].slice();
    });

    config.splitter = buildSplitter(config.split);

    return config;
  }

  /**
   * Normaliseert de waarde van een filter-input naar één token.
   * Lege string betekent: dit veld filtert niet.
   *
   * @param {string} raw
   * @returns {string}
   */
  function normalizeFilter(raw) {
    return (raw || '').trim().toLowerCase();
  }

  /**
   * Waarde van een filter-input: een data-filter-value attribuut wint van
   * de gewone value (handig voor een "Alle"-optie met lege waarde).
   *
   * @param {HTMLElement} el
   * @returns {string}
   */
  function inputValue(el) {
    var raw = el.getAttribute(ATTR.value);
    return normalizeFilter(raw !== null ? raw : el.value);
  }

  /**
   * Normaliseert de waarde van een item naar een lijst tokens.
   * Lege lijst betekent: dit item matcht elke waarde van dit veld.
   *
   * @param {string} raw
   * @param {Object} config
   * @returns {string[]}
   */
  function normalizeItem(raw, config) {
    var value = (raw || '').trim().toLowerCase();

    if (!value || config.wildcard.indexOf(value) !== -1) return [];

    return value.split(config.splitter).filter(Boolean);
  }

  /**
   * Bepaalt of een item matcht met de actieve filters.
   *
   * @param {Object} entry    { el, values }
   * @param {Object} filters  { field: string }
   * @param {Object} configs  { field: Object }
   * @returns {boolean}
   */
  function matches(entry, filters, configs) {
    var fields = Object.keys(filters);

    for (var i = 0; i < fields.length; i++) {
      var field = fields[i];
      var wanted = filters[field];

      if (!wanted) continue;

      var tokens = entry.values[field];
      if (!tokens || !tokens.length) continue;

      var hit = configs[field].match === 'exact' ?
        tokens.length === 1 && tokens[0] === wanted :
        tokens.indexOf(wanted) !== -1;

      if (!hit) return false;
    }

    return true;
  }

  // ---------------------------------------------------------------------------
  // Paginering
  // ---------------------------------------------------------------------------

  /**
   * Bouwt de URL's voor pagina 2 t/m totalPages op basis van de next-URL.
   * Webflow's page-parameter eindigt op "_page". Lukt het parsen niet,
   * dan geeft dit null terug en valt het laden terug op sequentieel.
   *
   * @param {string} nextUrl
   * @param {number} totalPages
   * @returns {string[]|null}
   */
  function buildPageUrls(nextUrl, totalPages) {
    if (!totalPages || totalPages < 2) return null;

    try {
      var base = new URL(nextUrl, window.location.href);
      var pageParam = null;

      base.searchParams.forEach(function (value, key) {
        if (/_page$/.test(key)) pageParam = key;
      });

      if (!pageParam) return null;

      var urls = [];
      var last = Math.min(totalPages, MAX_PAGES);

      for (var page = 2; page <= last; page++) {
        var url = new URL(base.href);
        url.searchParams.set(pageParam, String(page));
        urls.push(url.href);
      }

      return urls;
    } catch (error) {
      return null;
    }
  }

  /**
   * Haalt één pagina op en levert de item-elementen.
   *
   * @param {string} url
   * @param {DOMParser} parser
   * @returns {Promise<HTMLElement[]>}
   */
  function fetchPage(url, parser) {
    return fetch(url, { credentials: 'same-origin' })
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.text();
      })
      .then(function (html) {
        var doc = parser.parseFromString(html, 'text/html');
        var remoteList = doc.querySelector(SEL.list);
        if (!remoteList) return [];

        var items = remoteList.querySelectorAll(SEL.item);
        return Array.prototype.map.call(items, function (item) {
          return document.importNode(item, true);
        });
      })
      .catch(function (error) {
        console.warn('[filter] pagina ophalen mislukt:', url, error);
        return [];
      });
  }

  // ---------------------------------------------------------------------------
  // Instance
  // ---------------------------------------------------------------------------

  /**
   * @param {HTMLElement} wrapper
   */
  function createInstance(wrapper) {
    var listEl = wrapper.querySelector(SEL.list);
    if (!listEl) return;

    var groups = Array.prototype.slice.call(wrapper.querySelectorAll(SEL.group));
    var countEls = Array.prototype.slice.call(wrapper.querySelectorAll(SEL.count));
    var moreBtn = wrapper.querySelector(SEL.more);
    var prevBtn = wrapper.querySelector(SEL.prev);
    var clearBtns = Array.prototype.slice.call(wrapper.querySelectorAll(SEL.clear));
    var anchorEl = wrapper.querySelector(SEL.anchor);

    var perPage = readPerPage(listEl);

    var scrollMode = (wrapper.getAttribute(ATTR.scroll) || SCROLL_DEFAULT)
      .trim()
      .toLowerCase();

    if (SCROLL_MODES.indexOf(scrollMode) === -1) scrollMode = SCROLL_DEFAULT;

    var pagingMode = (wrapper.getAttribute(ATTR.paging) || PAGING_DEFAULT)
      .trim()
      .toLowerCase();

    if (PAGING_MODES.indexOf(pagingMode) === -1) pagingMode = PAGING_DEFAULT;

    var paginate = pagingMode === 'paginate';

    var configs = {};
    var index = [];
    var filters = {};
    var shown = perPage;
    var offset = 0;
    var loading = false;
    var clearing = false;

    // Wrapper begint schoon: state-attributen zijn output, geen input.
    wrapper.removeAttribute(ATTR.ready);
    wrapper.removeAttribute(ATTR.empty);
    wrapper.removeAttribute(ATTR.loading);

    groups.forEach(function (group) {
      var field = group.getAttribute(ATTR.field);
      configs[field] = readConfig(wrapper, group);
      filters[field] = '';
    });

    var form = wrapper.querySelector('form');
    if (form) {
      form.addEventListener('submit', function (event) {
        event.preventDefault();
      });
    }

    /**
     * Leest de next-URL en het totaal aantal pagina's uit, ontmantelt daarna
     * de pager zodat er niet per ongeluk genavigeerd kan worden.
     *
     * @returns {{ nextUrl: string|null, totalPages: number }}
     */
    function capturePager() {
      var next = wrapper.querySelector(SEL.next);
      var nextUrl = next ? next.getAttribute('href') : null;

      var totalPages = 0;
      var pageCount = wrapper.querySelector(SEL.pageCount);

      if (pageCount) {
        var match = (pageCount.textContent || '').match(/(\d+)\s*$/);
        if (match) totalPages = parseInt(match[1], 10);
      }

      if (next) {
        next.removeAttribute('href');
        next.classList.remove(CLASS.wfNext);
      }

      var prerender = wrapper.querySelector('link[rel="prerender"]');
      if (prerender) prerender.remove();

      return { nextUrl: nextUrl, totalPages: totalPages };
    }

    /**
     * Haalt alle vervolgpagina's op. Parallel als het aantal pagina's bekend
     * is, anders sequentieel door de next-links te volgen.
     *
     * @param {{ nextUrl: string|null, totalPages: number }} pager
     * @returns {Promise<HTMLElement[]>}
     */
    function loadAll(pager) {
      if (!pager.nextUrl) return Promise.resolve([]);

      var parser = new DOMParser();
      var urls = buildPageUrls(pager.nextUrl, pager.totalPages);

      if (urls) {
        return Promise.all(urls.map(function (url) {
          return fetchPage(url, parser);
        })).then(function (pages) {
          return pages.reduce(function (all, items) {
            return all.concat(items);
          }, []);
        });
      }

      // Fallback: next-links volgen, pagina voor pagina.
      var collected = [];

      function step(url, depth) {
        if (!url || depth >= MAX_PAGES) return Promise.resolve(collected);

        return fetch(url, { credentials: 'same-origin' })
          .then(function (response) {
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return response.text();
          })
          .then(function (html) {
            var doc = parser.parseFromString(html, 'text/html');
            var remoteList = doc.querySelector(SEL.list);

            if (remoteList) {
              var items = remoteList.querySelectorAll(SEL.item);
              Array.prototype.forEach.call(items, function (item) {
                collected.push(document.importNode(item, true));
              });
            }

            var nextLink = doc.querySelector(SEL.next);
            var nextUrl = nextLink ? nextLink.getAttribute('href') : null;

            return step(nextUrl, depth + 1);
          })
          .catch(function (error) {
            console.warn('[filter] pagina ophalen mislukt:', url, error);
            return collected;
          });
      }

      return step(pager.nextUrl, 0);
    }

    /**
     * Bouwt de in-memory index. Raakt de DOM daarna niet meer aan om te lezen.
     *
     * @param {HTMLElement[]} elements
     */
    function buildIndex(elements) {
      index = elements.map(function (el) {
        var values = {};

        Object.keys(configs).forEach(function (field) {
          values[field] = normalizeItem(
            el.getAttribute('data-' + field),
            configs[field]
          );
        });

        return { el: el, values: values };
      });
    }

    /**
     * Leest de actieve filterwaarde van één groep: een select wint van
     * radio-inputs als een groep toch allebei zou bevatten.
     *
     * @param {HTMLElement} group
     * @returns {string}
     */
    function readGroupValue(group) {
      var select = group.querySelector('select');
      if (select) return normalizeFilter(select.value);

      var checked = group.querySelector('input:checked');
      return checked ? inputValue(checked) : '';
    }

    /**
     * Leest de actieve filterwaarden uit de groepen. Per veld wint de
     * eerste niet-lege waarde, zodat dubbele groepen met dezelfde veldnaam
     * (bijv. een aparte desktop- en mobiel-variant) elkaar niet overschrijven.
     */
    function readFilters() {
      Object.keys(filters).forEach(function (field) {
        filters[field] = '';
      });

      groups.forEach(function (group) {
        var field = group.getAttribute(ATTR.field);
        if (!filters[field]) filters[field] = readGroupValue(group);
      });
    }

    /**
     * @returns {Object[]}
     */
    function getMatches() {
      return index.filter(function (entry) {
        return matches(entry, filters, configs);
      });
    }

    /**
     * Scrollt naar de anchor. De offset komt uit CSS (scroll-margin-top).
     * In 'if-above' gebeurt er niets als de anchor al binnen beeld begint.
     */
    function scrollToAnchor() {
      if (!anchorEl || scrollMode === 'never') return;

      if (scrollMode === 'if-above' && anchorEl.getBoundingClientRect().top >= 0) {
        return;
      }

      anchorEl.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start'
      });
    }

    /**
     * Maakt skeleton-plaatshouders op basis van een gekloond item.
     * Alleen zinvol tijdens het bijladen; een volgende render ruimt ze
     * vanzelf op via replaceChildren.
     *
     * @param {number} count
     * @returns {HTMLElement[]}
     */
    function makeSkeletons(count) {
      if (!skeletonTemplate || count <= 0) return [];

      var items = [];

      for (var i = 0; i < count; i++) {
        var clone = skeletonTemplate.cloneNode(true);
        clone.classList.add(CLASS.skeleton);
        clone.setAttribute('aria-hidden', 'true');
        items.push(clone);
      }

      return items;
    }

    /**
     * Eén DOM-write. Alles wat gelezen moet worden is al gelezen.
     * Tijdens het bijladen worden de open plekken tot aan de batchgrootte
     * gevuld met skeletons, zodat een gefilterd tussenresultaat niet als
     * eindresultaat oogt.
     *
     * @param {Object[]} results
     */
    function render(results) {
      var visible = results.slice(offset, offset + shown);
      var fragment = document.createDocumentFragment();

      visible.forEach(function (entry) {
        entry.el.classList.add(CLASS.starting);
        fragment.appendChild(entry.el);
      });

      var skeletons = loading ?
        makeSkeletons(Math.min(perPage, shown) - visible.length) : [];

      skeletons.forEach(function (el) {
        fragment.appendChild(el);
      });

      listEl.replaceChildren(fragment);

      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          visible.forEach(function (entry) {
            entry.el.classList.remove(CLASS.starting);
          });
        });
      });

      // Tijdens het laden nooit empty: het resultaat is nog niet compleet.
      wrapper.toggleAttribute(ATTR.empty, results.length === 0 && !loading);
      updateMore(results.length, visible.length);
      updateCount(results.length, visible.length);
    }

    /**
     * @param {number} total
     * @param {number} visible
     */
    function updateMore(total, visible) {
      if (prevBtn) setHidden(prevBtn, !paginate || offset <= 0);

      if (!moreBtn) return;

      var remaining = total - offset - visible;

      // Tijdens het bijladen blijft de knop staan: er komt vrijwel zeker
      // meer aan. De remaining/total in het label kloppen dan nog niet,
      // dus het label wordt pas na de definitieve render gevuld.
      setHidden(moreBtn, remaining <= 0 && !loading);

      if (loading) return;

      var label = moreBtn.querySelector('[' + ATTR.moreFormat + ']');
      if (!label) return;

      label.textContent = format(label.getAttribute(ATTR.moreFormat), {
        remaining: remaining,
        total: total,
        shown: visible,
        page: Math.floor(offset / perPage) + 1,
        pages: Math.max(1, Math.ceil(total / perPage))
      });
    }

    /**
     * @param {number} total
     * @param {number} visible
     */
    function updateCount(total, visible) {
      countEls.forEach(function (el) {
        var template = el.getAttribute(ATTR.countFormat) || '{{total}}';
        el.textContent = format(template, {
          total: total,
          shown: visible,
          page: Math.floor(offset / perPage) + 1,
          pages: Math.max(1, Math.ceil(total / perPage))
        });
      });
    }

    /**
     * Filterwijziging: terug naar de eerste batch, en omhoog naar de anchor.
     */
    function onFilterChange() {
      readFilters();
      offset = 0;
      shown = perPage;
      render(getMatches());
      scrollToAnchor();
    }

    /**
     * Houdt Webflow's custom radio/checkbox-styling in sync met de echte
     * input: Webflow spiegelt checked via een class op het sibling-element.
     *
     * @param {HTMLInputElement} input
     */
    function syncWebflowInput(input) {
      var custom = input.parentElement ?
        input.parentElement.querySelector('.w-radio-input, .w-checkbox-input') :
        null;

      if (custom) custom.classList.toggle(CLASS.wfChecked, input.checked);
    }

    /**
     * Zet één groep terug naar de lege waarde: de optie/input met lege
     * waarde ("alles") als die bestaat, anders geen selectie. Dispatcht
     * change-events zodat eigen UI-scripts kunnen meeluisteren.
     *
     * @param {HTMLElement} group
     */
    function clearGroup(group) {
      var select = group.querySelector('select');

      if (select) {
        var index = 0;

        for (var i = 0; i < select.options.length; i++) {
          if (normalizeFilter(select.options[i].value) === '') {
            index = i;
            break;
          }
        }

        if (select.selectedIndex !== index) {
          select.selectedIndex = index;
          dispatchChange(select);
        }

        return;
      }

      var inputs = group.querySelectorAll('input');
      var emptyInput = null;

      Array.prototype.forEach.call(inputs, function (input) {
        if (!emptyInput && inputValue(input) === '') {
          emptyInput = input;
          return;
        }

        if (input.checked) {
          input.checked = false;
          syncWebflowInput(input);
          dispatchChange(input);
        }
      });

      if (emptyInput && !emptyInput.checked) {
        emptyInput.checked = true;
        syncWebflowInput(emptyInput);
        dispatchChange(emptyInput);
      }
    }

    /**
     * Alle velden wissen en opnieuw renderen. De clearing-vlag onderdrukt
     * de change/click-listeners tijdens het wissen; daarna volgt één render.
     *
     * @param {Event} event
     */
    function onClear(event) {
      event.preventDefault();
      clearing = true;
      groups.forEach(clearGroup);
      clearing = false;
      onFilterChange();
    }

    /**
     * Volgende batch tonen.
     *
     * load-more: batch toevoegen, nooit scrollen — en omdat de render de
     * hele lijst vervangt kan browser scroll anchoring springen, dus de
     * bovenkant van de lijst wordt actief op zijn schermpositie gehouden.
     * De bestaande items blijven zo staan en de nieuwe verschijnen eronder,
     * op de plek waar de knop stond.
     * paginate: batch vervangen en terug naar de anchor.
     *
     * @param {Event} event
     */
    function onLoadMore(event) {
      event.preventDefault();

      if (paginate) {
        var results = getMatches();
        if (offset + perPage >= results.length) return;

        offset += perPage;
        render(results);
        scrollToAnchor();
        return;
      }

      var before = listEl.getBoundingClientRect().top;

      shown += perPage;
      render(getMatches());

      var delta = listEl.getBoundingClientRect().top - before;
      if (delta) window.scrollBy(0, delta);
    }

    /**
     * Vorige batch tonen (alleen paginate).
     *
     * @param {Event} event
     */
    function onPrev(event) {
      event.preventDefault();
      if (!paginate || offset <= 0) return;

      offset = Math.max(0, offset - perPage);
      render(getMatches());
      scrollToAnchor();
    }

    // -------------------------------------------------------------------------
    // Init
    // -------------------------------------------------------------------------

    var serverItems = Array.prototype.slice.call(listEl.querySelectorAll(SEL.item));
    var pager = capturePager();

    // Template voor skeleton-plaatshouders: kloon van het eerste item,
    // vastgelegd vóór de eerste render.
    var skeletonTemplate = serverItems[0] ? serverItems[0].cloneNode(true) : null;
    if (skeletonTemplate) skeletonTemplate.removeAttribute('id');

    if (moreBtn) {
      setHidden(moreBtn, true);
      moreBtn.addEventListener('click', onLoadMore);
    }

    if (prevBtn) {
      setHidden(prevBtn, true);
      prevBtn.addEventListener('click', onPrev);
    }

    clearBtns.forEach(function (btn) {
      btn.addEventListener('click', onClear);
    });

    wrapper.addEventListener('change', function (event) {
      if (clearing) return;
      if (event.target.closest(SEL.group)) onFilterChange();
    });

    // Eerste render direct met wat de server al meegaf. Geen wachten.
    loading = Boolean(pager.nextUrl);

    buildIndex(serverItems);
    readFilters();
    render(getMatches());
    wrapper.setAttribute(ATTR.ready, '');

    // De rest parallel bijladen en de index in één keer verversen.
    if (loading) {
      wrapper.setAttribute(ATTR.loading, '');

      loadAll(pager).then(function (extra) {
        loading = false;

        if (extra.length) {
          buildIndex(serverItems.concat(extra));
          readFilters();
        }

        render(getMatches());
        wrapper.removeAttribute(ATTR.loading);
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Bootstrap
  // ---------------------------------------------------------------------------

  function init() {
    var wrappers = document.querySelectorAll(SEL.wrapper);
    Array.prototype.forEach.call(wrappers, createInstance);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
