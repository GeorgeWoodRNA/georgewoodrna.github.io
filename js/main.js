(function () {
  async function loadJson(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Unable to load ${url}`);
    return response.json();
  }

  function logoForItem(item) {
    const org = (item.org || '').toLowerCase();
    if (org.includes('diagnostics for the real world')) return 'images/logos/drw.webp';
    if (org.includes('cancer research uk') || org.includes('cruk')) return 'images/logos/crukci.webp';
    if (org.includes('university of cambridge')) return 'images/logos/camuni.webp';
    return null;
  }

  function createCareerItem(item) {
    const descMarkup = item.desc ? `<div class="career-desc">${item.desc}</div>` : '';
    const tagMarkup = item.tag ? `<span class="career-tag">${item.tag}</span>` : '';
    const logoSrc = item.logo || logoForItem(item);
    const logoMarkup = logoSrc ? `<img class="career-logo" src="${logoSrc}" alt="${item.org} logo" loading="lazy" decoding="async">` : '';
    return `
      <div class="career-item">
        <span class="career-dates">${item.dates}</span>
        <div class="career-entry">
          ${logoMarkup}
          <div>
            <div class="career-role">${item.role}</div>
            <div class="career-org">${item.org}</div>
            ${descMarkup}
            ${tagMarkup}
          </div>
        </div>
      </div>`;
  }

  function renderExperience(experience, education) {
    const expList = document.getElementById('experience-list');
    const eduList = document.getElementById('education-list');

    if (expList) {
      expList.innerHTML = (experience || []).map(createCareerItem).join('');
    }

    if (eduList) {
      eduList.innerHTML = (education || []).map(createCareerItem).join('');
    }
  }

  // What the work is, from "type" in papers.json: research | review | methods |
  // thesis (missing or unknown counts as research). Publication stage is
  // separate: "status" = published | in_press | accepted | under_review | preprint.
  const PUB_TYPES = ['research', 'review', 'methods', 'thesis'];
  function pubType(paper) {
    const type = (paper.type || '').toLowerCase();
    return PUB_TYPES.includes(type) ? type : 'research';
  }

  // Not yet peer reviewed: listed below the published work in the year sort.
  const isPreprint = (paper) => ['under_review', 'preprint'].includes(paper.status);

  // The one filter group a paper belongs to: preprints go only under "Preprints",
  // whatever their type; everything else under its type.
  const pubGroup = (paper) => (isPreprint(paper) ? 'preprint' : pubType(paper));

  // Year: preprints last, then newest first. Citations: most cited first, then newest.
  // Ties in either mode: first-author papers first.
  function comparePubs(mode, a, b) {
    if (mode === 'year' && a.pre !== b.pre) return a.pre ? 1 : -1;
    if (mode === 'citations' && b.cites !== a.cites) return b.cites - a.cites;
    if (b.year !== a.year) return b.year - a.year;
    return (b.first ? 1 : 0) - (a.first ? 1 : 0);
  }

  function initPubSort(list) {
    const group = document.createElement('div');
    group.className = 'pub-sort';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Sort publications');
    group.innerHTML = `<span class="pub-sort-label">Sort by</span>
      <button type="button" class="pub-chip" data-sort="year" aria-pressed="true">Year</button>
      <button type="button" class="pub-chip" data-sort="citations" aria-pressed="false">Citations</button>`;
    list.parentElement.querySelector('.pub-head').append(group);

    const read = (item) => ({ year: +item.dataset.year, cites: +item.dataset.cites, first: item.dataset.first === '1', pre: item.dataset.pre === '1' });
    group.addEventListener('click', (event) => {
      const button = event.target.closest('[data-sort]');
      if (!button || button.getAttribute('aria-pressed') === 'true') return;
      group.querySelectorAll('[data-sort]').forEach((option) => {
        option.setAttribute('aria-pressed', String(option === button));
      });
      const items = [...list.querySelectorAll('.pub-item')];
      items.sort((a, b) => comparePubs(button.dataset.sort, read(a), read(b)));
      list.append(...items);   // moves the existing nodes: badges and open abstracts are kept
      updatePubVisibility(list);   // the first few in the new order are the ones shown
    });
  }

  function renderPapers(papers, citationMap) {
    const getYearValue = (paper) => {
      if (typeof paper.year === 'number') return paper.year;
      if (typeof paper.year === 'string') {
        const match = paper.year.match(/(\d{4})/);
        // a year with no digits (e.g. "In press") is not out yet: newest of all
        return match ? Number(match[1]) : 9999;
      }
      return 0;
    };

    // rendered in year order; initPubSort reorders the items in place
    const citations = (paper) => (citationMap && paper.doi && citationMap[paper.doi]) || 0;
    const sorted = [...papers].sort((a, b) => comparePubs('year',
      { year: getYearValue(a), cites: citations(a), first: !!a.firstAuthor, pre: isPreprint(a) },
      { year: getYearValue(b), cites: citations(b), first: !!b.firstAuthor, pre: isPreprint(b) }));

    return sorted.map((paper, index) => {
      const doiUrl = paper.doi ? `https://doi.org/${paper.doi}` : null;
      const preprintUrl = paper.preprintDoi ? `https://doi.org/${paper.preprintDoi}` : null;
      const status = paper.status || 'published';
      const isUnderReview = status === 'under_review';
      const isInPress = status === 'in_press';
      const isAccepted = status === 'accepted';
      const isThesis = pubType(paper) === 'thesis';

      let metaHtml = '';
      if (paper.doi) {
        metaHtml += `<span class="pub-badge pub-badge-wide"><span class="__dimensions_badge_embed__" data-doi="${paper.doi}" data-hide-zero-citations="true" data-style="small_circle"></span></span>`;
      }
      if (isUnderReview && preprintUrl) {
        metaHtml += `<a href="${preprintUrl}" target="_blank" class="pub-cite-pre">Preprint</a>`;
      }

      let tags = '';
      if (paper.firstAuthor) tags += '<span class="pub-tag tag-first">First author</span>';
      // research articles are the default and stay unlabelled; theses get their own tag below
      const typeLabels = { review: 'Review', methods: 'Methods' };
      if (typeLabels[pubType(paper)]) tags += `<span class="pub-tag tag-type">${typeLabels[pubType(paper)]}</span>`;
      if (isUnderReview) {
        tags += '<span class="pub-tag tag-review">Under review</span>';
        if (preprintUrl) tags += `<a href="${preprintUrl}" target="_blank" class="pub-tag tag-preprint">Link to preprint</a>`;
      } else {
        if (isInPress) {
          tags += '<span class="pub-tag tag-in-press">In press</span>';
        }
        if (isAccepted) {
          tags += '<span class="pub-tag tag-accepted">Accepted</span>';
        }
        if (isThesis) {
          tags += '<span class="pub-tag tag-first">Thesis</span>';
        }
        if (preprintUrl && (status === 'published' || isAccepted || isInPress)) {
          tags += `<a href="${preprintUrl}" target="_blank" class="pub-tag tag-preprint">Associated preprint</a>`;
        }
      }

      // Mobile: compact "Citations | n" pill sits with the tags; CSS shows it or the round badge
      if (paper.doi) {
        tags += `<span class="pub-badge pub-badge-compact"><span class="__dimensions_badge_embed__" data-doi="${paper.doi}" data-hide-zero-citations="true" data-style="small_rectangle" data-legend="never"></span></span>`;
      }

      // last in the row, directly above the abstract it opens
      const abstractId = `abstract-${index}`;
      if (paper.abstract) {
        tags += `<button class="pub-tag tag-abstract" type="button" aria-expanded="false" aria-controls="${abstractId}">Abstract</button>`;
      }

      const titleHtml = doiUrl ? `<a href="${doiUrl}" target="_blank">${paper.title}</a>` : paper.title;
      const abstractMarkup = paper.abstract ? `<div class="pub-abstract" id="${abstractId}">${paper.abstract}</div>` : '';

      return `
        <div class="pub-item${paper.abstract ? ' has-abstract' : ''}" data-type="${pubGroup(paper)}" data-year="${getYearValue(paper)}" data-cites="${citations(paper)}" data-first="${paper.firstAuthor ? 1 : 0}" data-pre="${isPreprint(paper) ? 1 : 0}">
          <span class="pub-year">${paper.year}</span>
          <div class="pub-content">
            <div class="pub-title">${titleHtml}</div>
            <div class="pub-authors">${paper.authors}</div>
            ${!isUnderReview ? `<div class="pub-journal">${paper.journal}</div>` : ''}
            ${tags ? `<div class="pub-tags">${tags}</div>` : ''}
            ${abstractMarkup}
          </div>
          <div class="pub-meta">${metaHtml}</div>
        </div>`;
    }).join('');
  }

  function formatHighlightAuthors(authorsHtml) {
    if (!authorsHtml) return '';
    const authors = authorsHtml.split(/,\s*/).map((author) => author.trim()).filter(Boolean);
    if (authors.length <= 5) return authors.join(', ');

    const authorText = authorsHtml.replace(/<[^>]+>/g, '');
    const georgeStarred = /george\s+wood\*/i.test(authorText);
    if (georgeStarred) {
      const starredAuthors = authors.filter((author) => author.includes('*'));
      if (!starredAuthors.length) return authors.join(', ');
      const hasExtra = starredAuthors.length < authors.length;
      return `${starredAuthors.join(', ')}${hasExtra ? ', et al.' : ''}`;
    }

    const georgeIndex = authors.findIndex((author) => /george\s+wood/i.test(author.replace(/<[^>]+>/g, '')));
    const cutoff = georgeIndex >= 0 ? Math.min(georgeIndex + 1, 5) : 5;
    const truncated = authors.slice(0, cutoff).join(', ');
    return `${truncated}, et al.`;
  }

  function renderHighlightedWork(papers) {
    const row = document.querySelector('.highlighted-work-row');
    if (!row) return;

    const highlighted = (papers || []).filter((paper) => Array.isArray(paper.tags) && paper.tags.includes('highlighted'));
    const rowHtml = highlighted.map((paper, index) => {
      const titleHtml = paper.title;
      // the first three cards show on load (desktop hero); load the rest lazily
      const loading = index < 3 ? '' : ' loading="lazy"';
      const imageMarkup = paper.graphicalAbstract ? `<div class="highlight-card-image"><img src="${paper.graphicalAbstract}" alt="graphical abstract" decoding="async"${loading}></div>` : '';
      const summaryMarkup = paper.summary ? `<div class="highlight-card-summary">${paper.summary}</div>` : '';
      const authorsText = formatHighlightAuthors(paper.authors);
      const readUrl = paper.preprintDoi ? `https://doi.org/${paper.doi}` : paper.doi ? `https://doi.org/${paper.doi}` : null;
      const readLink = readUrl ? `<a class="highlight-card-link" href="${readUrl}" target="_blank">Read paper</a>` : '';

      return `
        <div class="highlight-card swiper-slide">
          ${imageMarkup}
          <div class="highlight-card-title">${titleHtml}</div>
          <div class="highlight-card-authors">${authorsText}<br><em>${paper.journal}</em>, ${paper.year}</div>
          ${summaryMarkup}
          ${readLink}
        </div>`;
    }).join('');

    row.innerHTML = rowHtml;
    const prevButton = document.querySelector('.highlight-slide-button-prev');
    const nextButton = document.querySelector('.highlight-slide-button-next');
    if (prevButton && nextButton) {
      const empty = highlighted.length === 0;
      prevButton.style.visibility = empty ? 'hidden' : 'visible';
      nextButton.style.visibility = empty ? 'hidden' : 'visible';
      prevButton.disabled = empty;
      nextButton.disabled = empty;
    }
  }

  async function init() {
    const list = document.getElementById('pub-list');

    try {
      const [workExperience, papers] = await Promise.all([
        loadJson('data/work-experience.json'),
        loadJson('data/papers.json')
      ]);

      renderExperience(workExperience.experience || [], workExperience.education || []);
      initCareerExpand();
      renderHighlightedWork(papers || []);
      initHighlightedCarousel();

      const citationMap = await loadCitations(papers || []);
      list.innerHTML = renderPapers(papers || [], citationMap);
      // content changed section heights: re-check which section is under the nav
      window.dispatchEvent(new Event('resize'));
      // show the "* Equal contribution" note only if a listed paper uses it
      const note = document.getElementById('pub-note');
      if (note) note.hidden = !(papers || []).some((paper) => (paper.authors || '').includes('*'));
      initPubSort(list);
      initPubFilter(list, papers || []);
      initPubMore(list);
      initPubAbstracts(list);
      loadDimensionsWhenNear(list);
    } catch (error) {
      console.error(error);
      if (list) {
        list.innerHTML = '<div class="pub-loading">Unable to load publications data.</div>';
      }
    }
  }

  // Citation counts from Dimensions (the same source as the badges), used to
  // order publications. Gives up after 2.5 s so the list never waits long;
  // papers without a count sort as 0.
  async function loadCitations(papers) {
    const map = {};
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    // theses aren't indexed by Dimensions (the lookup would 404)
    await Promise.all(papers.filter((paper) => paper.doi && pubType(paper) !== 'thesis').map((paper) =>
      fetch(`https://metrics-api.dimensions.ai/doi/${paper.doi}`, { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
          if (data && typeof data.times_cited === 'number') map[paper.doi] = data.times_cited;
        })
        .catch(() => {})
    ));
    clearTimeout(timer);
    return map;
  }

  // Phones (<=600px): career descriptions are hidden; tapping an entry shows
  // it, tapping again hides it. No visual indicator, but the entries are
  // keyboard/screen-reader operable (role=button + aria-expanded) on phones.
  function initCareerExpand() {
    const mq = window.matchMedia('(max-width: 600px)');
    const items = [...document.querySelectorAll('#career .career-item')].filter((item) => item.querySelector('.career-desc'));
    if (!items.length) return;

    const sync = () => {
      items.forEach((item) => {
        if (mq.matches) {
          item.setAttribute('role', 'button');
          item.setAttribute('tabindex', '0');
          item.setAttribute('aria-expanded', String(item.classList.contains('open')));
        } else {
          item.removeAttribute('role');
          item.removeAttribute('tabindex');
          item.removeAttribute('aria-expanded');
        }
      });
    };

    const toggle = (item) => {
      const desc = item.querySelector('.career-desc');
      item.style.setProperty('--desc-h', `${desc.scrollHeight}px`);
      const open = !item.classList.contains('open');
      item.classList.toggle('open', open);
      item.setAttribute('aria-expanded', String(open));
    };

    items.forEach((item) => {
      item.addEventListener('click', () => {
        if (mq.matches) toggle(item);
      });
      item.addEventListener('keydown', (event) => {
        if (!mq.matches || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        toggle(item);
      });
    });

    sync();
    mq.addEventListener('change', sync);
  }

  // Long lists: show the matching entries in blocks of PUB_BLOCK (in the current
  // sort order). Below them, side by side: "Show more" (the next block) and "Show
  // all N publications". Never hide fewer than PUB_MIN_HIDDEN: a short list (under
  // 20) is shown whole, and "Show more" only appears if it would leave at least
  // that many still hidden. How many are shown is kept across sorting and
  // filtering. The one place that decides which items are hidden, so sorting,
  // filtering and expanding all agree.
  const PUB_BLOCK = 15;
  const PUB_MIN_HIDDEN = 5;
  // what "Show all N …" counts: the filtered category, or everything
  const PUB_NOUNS = { all: 'publications', research: 'research articles', review: 'reviews', methods: 'methods papers', preprint: 'preprints' };

  function updatePubVisibility(list) {
    const filter = list.dataset.filter || 'all';
    const items = [...list.querySelectorAll('.pub-item')];
    const matching = items.filter((item) => filter === 'all' || item.dataset.type === filter);
    let shown = Number(list.dataset.shown) || PUB_BLOCK;
    if (matching.length - shown < PUB_MIN_HIDDEN) shown = matching.length;   // not worth hiding
    const remaining = matching.length - shown;
    items.forEach((item) => { item.hidden = true; });
    matching.forEach((item, index) => { item.hidden = index >= shown; });

    const more = list.parentElement.querySelector('.pub-more');
    if (more) {
      more.hidden = remaining <= 0;
      more.querySelector('[data-more="block"]').hidden = remaining - PUB_BLOCK < PUB_MIN_HIDDEN;
      more.querySelector('[data-more="all"]').textContent = `Show all ${matching.length} ${PUB_NOUNS[filter] || PUB_NOUNS.all}`;
    }
    // section height changed: re-check which section is under the nav
    window.dispatchEvent(new Event('resize'));
  }

  function initPubMore(list) {
    const more = document.createElement('div');
    more.className = 'pub-more';
    more.innerHTML = `<button type="button" class="pub-chip" data-more="block">Show more</button>
      <button type="button" class="pub-chip" data-more="all"></button>`;
    list.after(more);
    more.addEventListener('click', (event) => {
      const button = event.target.closest('[data-more]');
      if (!button) return;
      const wasHidden = [...list.querySelectorAll('.pub-item[hidden]')];
      list.dataset.shown = button.dataset.more === 'all'
        ? 'Infinity'
        : (Number(list.dataset.shown) || PUB_BLOCK) + PUB_BLOCK;
      updatePubVisibility(list);
      // keep keyboard focus in the list: move it to the first newly shown entry
      const firstShown = wasHidden.find((item) => !item.hidden);
      if (firstShown) {
        let target = firstShown.querySelector('a, button');
        if (!target) {   // no link or abstract button: focus the entry itself
          firstShown.tabIndex = -1;
          target = firstShown;
        }
        target.focus({ preventScroll: true });
      }
    });
    updatePubVisibility(list);
  }

  // Filter by group (research articles / reviews / methods / preprints): a funnel
  // icon at the end of the heading row that opens a small menu listing only the
  // groups present. Only shown once there is more than one group to choose
  // between; theses appear under "All" only.
  function initPubFilter(list, papers) {
    const types = new Set(papers.map(pubGroup).filter((type) => type !== 'thesis'));
    if (types.size < 2) return;

    const labels = { research: 'Research articles', review: 'Reviews', methods: 'Methods', preprint: 'Preprints' };
    const options = [['all', 'All'], ...Object.keys(labels).filter((type) => types.has(type)).map((type) => [type, labels[type]])];
    const wrap = document.createElement('div');
    wrap.className = 'pub-filter';
    wrap.innerHTML = `
      <button type="button" class="pub-filter-toggle" aria-label="Filter publications" aria-expanded="false" aria-controls="pub-filter-menu">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18l-7 8.5V19l-4 2v-7.5z"/></svg>
      </button>
      <div class="pub-filter-menu" id="pub-filter-menu" role="group" aria-label="Show" hidden>
        ${options.map(([value, label]) =>
          `<button type="button" data-filter="${value}" aria-pressed="${value === 'all'}">${label}</button>`
        ).join('')}
      </div>`;
    list.parentElement.querySelector('.pub-head').append(wrap);

    const toggle = wrap.querySelector('.pub-filter-toggle');
    const menu = wrap.querySelector('.pub-filter-menu');
    const setOpen = (open) => {
      menu.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
    };

    toggle.addEventListener('click', () => setOpen(menu.hidden));
    document.addEventListener('click', (event) => {
      if (!wrap.contains(event.target)) setOpen(false);
    });
    wrap.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !menu.hidden) {
        setOpen(false);
        toggle.focus();
      }
    });

    menu.addEventListener('click', (event) => {
      const button = event.target.closest('[data-filter]');
      if (!button) return;
      const filter = button.dataset.filter;
      menu.querySelectorAll('[data-filter]').forEach((option) => {
        option.setAttribute('aria-pressed', String(option === button));
      });
      toggle.classList.toggle('active', filter !== 'all');   // filled icon while filtered
      list.dataset.filter = filter;
      updatePubVisibility(list);
      setOpen(false);
      toggle.focus();
    });
  }


  // Abstracts preview on hover (desktop) and stay open once an item is
  // clicked or tapped; clicking again closes. The "Abstract" button is the
  // accessible control (aria-expanded; keyboard via Enter/Space). Each item's
  // --abs-h holds its abstract's full height so opening never cuts text off.
  function initPubAbstracts(list) {
    const items = [...list.querySelectorAll('.pub-item.has-abstract')];
    if (!items.length) return;

    let queued = false;
    const measure = () => {
      queued = false;
      items.forEach((item) => {
        const abstract = item.querySelector('.pub-abstract');
        item.style.setProperty('--abs-h', `${abstract.scrollHeight}px`);
      });
    };
    const queueMeasure = () => {
      if (!queued) {
        queued = true;
        requestAnimationFrame(measure);
      }
    };
    measure();
    window.addEventListener('resize', queueMeasure);
    if (document.fonts) document.fonts.ready.then(queueMeasure);

    list.addEventListener('click', (event) => {
      const item = event.target.closest('.pub-item.has-abstract');
      if (!item || event.target.closest('a, .pub-badge')) return;
      const viaButton = event.target.closest('.tag-abstract');
      if (!viaButton && String(window.getSelection())) return;   // selecting text, not toggling
      const open = !item.classList.contains('open');
      item.classList.toggle('open', open);
      item.querySelector('.tag-abstract').setAttribute('aria-expanded', String(open));
      // closing while the pointer is still over the item shouldn't fall back to the hover preview
      item.classList.toggle('dismissed', !open);
    });

    items.forEach((item) => {
      item.addEventListener('mouseleave', () => item.classList.remove('dismissed'));
    });
  }

  // Dimensions' badge.js (~0.5 MB) scans the page for badge placeholders once,
  // when it loads. Load it only after the publications are rendered, and only
  // as they approach the viewport, so the placeholders always exist by then.
  function loadDimensionsWhenNear(target) {
    let started = false;
    const load = () => {
      if (started) return;
      started = true;
      if (window.__dimensions_embed_installed__) {
        window.__dimensions_embed.addBadges();
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://badge.dimensions.ai/badge.js';
      script.async = true;
      document.head.appendChild(script);
    };

    if (!('IntersectionObserver' in window) || !target) {
      load();
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        load();
      }
    }, { rootMargin: '800px 0px' });
    observer.observe(target);
  }

  function initEmail() {
    const parts = ['gw360', '@', 'cam', '.', 'ac.uk'];
    const address = parts.join('');
    const contactEmail = document.getElementById('contact-email');
    if (contactEmail) contactEmail.href = 'mailto:' + address;
  }

  function initHighlightedCarousel() {
    if (typeof Swiper === 'undefined') return;

    const highlighted = document.querySelectorAll('.highlight-card');
    const prevButton = document.querySelector('.highlight-slide-button-prev');
    const nextButton = document.querySelector('.highlight-slide-button-next');
    const empty = highlighted.length === 0;

    if (prevButton && nextButton) {
      prevButton.style.visibility = empty ? 'hidden' : 'visible';
      nextButton.style.visibility = empty ? 'hidden' : 'visible';
      prevButton.disabled = empty;
      nextButton.disabled = empty;
    }

    // The row bleeds past the content column to the screen edge. Give Swiper
    // enough trailing space that its last stop puts a card flush with the
    // column's left edge, instead of pinning the last card to the screen edge.
    const alignEnd = (swiper) => {
      const sizes = swiper.slidesSizesGrid;
      const grid = swiper.slidesGrid;
      const n = sizes.length;
      if (!n) return;
      const bleed = -parseFloat(getComputedStyle(swiper.el).marginRight) || 0;
      const column = swiper.size - bleed;
      const end = grid[n - 1] + sizes[n - 1];
      let k = n - 1;
      while (k > 0 && end - grid[k - 1] <= column + 1) k--;
      const offset = Math.max(0, Math.round(grid[k] + swiper.size - end));
      if (offset !== swiper.params.slidesOffsetAfter) {
        swiper.params.slidesOffsetAfter = offset;
        swiper.update();
      }
    };

    new Swiper('.highlighted-work-frame', {
      loop: true,
      on: {
        init: (swiper) => { if (!swiper.params.loop) alignEnd(swiper); },
        resize: (swiper) => { if (!swiper.params.loop) alignEnd(swiper); },
      },
      slidesPerView: 'auto',
      spaceBetween: 20,
      mousewheel: {
        forceToAxis: true,
        sensitivity: 10,
        },
      grabCursor: true,
        navigation: {
          nextEl: '.swiper-button-next',
          prevEl: '.swiper-button-prev',
        },
      a11y: true,
      breakpoints: {
        0: {
          spaceBetween: 10,
        },
        768: {
          spaceBetween: 15
        },
        900: {
          spaceBetween: 20
        }
      }
    });
  }

  function setMenu(open, { restoreFocus = false } = {}) {
    const button = document.getElementById('hamburger');
    const menu = document.getElementById('mobile-menu');
    if (!button || !menu) return;
    button.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
    menu.classList.toggle('open', open);
    document.body.classList.toggle('menu-open', open);
    document.body.style.overflow = open ? 'hidden' : '';
    document.documentElement.style.overflow = open ? 'hidden' : '';
    if (open) {
      const first = menu.querySelector('a');
      if (first) first.focus({ preventScroll: true });
    } else if (restoreFocus) {
      button.focus({ preventScroll: true });
    }
  }

  function initHamburger() {
    const button = document.getElementById('hamburger');
    const menu = document.getElementById('mobile-menu');
    if (!button || !menu) return;

    button.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
    menu.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => setMenu(false)));
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu.classList.contains('open')) setMenu(false, { restoreFocus: true });
    });
  }

  // Colour the nav to match whichever section sits directly under its bottom
  // edge. Checked on scroll/resize (one rAF per frame) rather than with an
  // IntersectionObserver, whose batched entries could leave the wrong colour
  // when two sections met under the nav.
  function initNavColour() {
    const root = document.documentElement;
    const nav = document.querySelector('nav');
    const sections = [
      { element: document.querySelector('header'), dark: true },
      { element: document.querySelector('#career'), dark: false },
      { element: document.querySelector('#publications'), dark: false },
      { element: document.querySelector('#contact'), dark: false }
    ].filter((section) => section.element);
    if (!nav || !sections.length) return;

    let current = null;
    let queued = false;

    const update = () => {
      queued = false;
      const probe = nav.getBoundingClientRect().bottom;
      const hit = sections.find(({ element }) => {
        const rect = element.getBoundingClientRect();
        return rect.top <= probe && rect.bottom > probe;
      });
      const dark = hit ? hit.dark : true;
      if (dark === current) return;
      current = dark;
      nav.classList.toggle('past-hero', !dark);
      root.style.setProperty('--nav-fg', dark ? 'var(--mist)' : 'var(--forest)');
      root.style.setProperty('--nav-bg', dark ? 'var(--ink)' : 'var(--paper)');
    };

    const queue = () => {
      if (!queued) {
        queued = true;
        requestAnimationFrame(update);
      }
    };

    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    window.addEventListener('load', queue);
    update();
  }

  document.addEventListener('DOMContentLoaded', () => {
    init();
    initNavColour();
    initHamburger();
    initEmail();
  });

})();
