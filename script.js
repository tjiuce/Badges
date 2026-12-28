(() => {
    const BASE_PATH = './';
    const expandedCategories = new Set();
    const objectUrlCache = new Map();

    let state = {
        data: { title: "Tejas' Badges", categories: [] },
        mediaMap: new Map(),
        isDirty: false,
        flatBadges: [],
        activeModalIndex: -1,
        query: '',
        allExpanded: false
    };

    const siteTitleEl = document.getElementById('siteTitle');
    const brandMetaEl = document.getElementById('brandMeta');
    const draftBannerEl = document.getElementById('draftBanner');
    const discardDraftBtn = document.getElementById('discardDraftBtn');
    const searchInputEl = document.getElementById('searchInput');
    const searchClearEl = document.getElementById('searchClear');
    const toggleAllBtn = document.getElementById('toggleAllBtn');
    const collectionListEl = document.getElementById('collectionList');

    // Modal elements
    const modalEl = document.getElementById('badgeModal');
    const modalCloseBtn = document.getElementById('modalClose');
    const modalImageEl = document.getElementById('modalImage');
    const modalCategoryEl = document.getElementById('modalCategory');
    const modalCaptionEl = document.getElementById('modalCaption');
    const modalPrevBtn = document.getElementById('modalPrev');
    const modalNextBtn = document.getElementById('modalNext');
    const modalCounterEl = document.getElementById('modalCounter');

    const chevronSvg = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6"></path>
        </svg>
    `;

    function updateHeaderStats(visibleBadgeCount) {
        const totalBadges = BadgeStore.getTotalBadges(state.data);

        document.title = state.data.title;
        siteTitleEl.textContent = state.data.title;
        brandMetaEl.textContent = state.query.trim()
            ? `${visibleBadgeCount} / ${totalBadges} badges`
            : `${totalBadges} badges`;

        draftBannerEl.classList.toggle('hidden', !state.isDirty);
    }

    function getFilteredCategories() {
        const q = state.query.trim().toLowerCase();
        if (!q) return state.data.categories;

        return state.data.categories
            .map((cat) => {
                const catMatches = cat.name.toLowerCase().includes(q);
                if (catMatches) return cat;
                const matchingBadges = cat.badges.filter((b) =>
                    b.alt.toLowerCase().includes(q)
                );
                if (matchingBadges.length === 0) return null;
                return { name: cat.name, badges: matchingBadges };
            })
            .filter(Boolean);
    }

    function renderCollection() {
        const categories = getFilteredCategories();
        state.flatBadges = [];

        const visibleBadgeCount = categories.reduce((s, c) => s + c.badges.length, 0);
        updateHeaderStats(visibleBadgeCount);

        if (categories.length === 0) {
            collectionListEl.innerHTML = `
                <div class="empty-state">
                    <h2>${state.query ? 'No matching badges' : 'No badges yet'}</h2>
                    <p>${state.query
                        ? `No categories or badges matched "${BadgeStore.escapeHtml(state.query)}".`
                        : 'No badges available right now.'}</p>
                    ${state.query
                        ? '<button type="button" class="btn btn-sm" id="resetSearchInline">Clear search</button>'
                        : ''}
                </div>
            `;
            const inlineClear = document.getElementById('resetSearchInline');
            if (inlineClear) {
                inlineClear.addEventListener('click', () => {
                    searchInputEl.value = '';
                    state.query = '';
                    searchClearEl.classList.remove('visible');
                    renderCollection();
                });
            }
            return;
        }

        const fragment = document.createDocumentFragment();
        const isSearching = state.query.trim().length > 0;

        categories.forEach((cat, rowIdx) => {
            const rowEl = document.createElement('article');
            rowEl.className = 'category-row';
            rowEl.dataset.category = cat.name;
            rowEl.style.setProperty('--row-i', String(Math.min(rowIdx, 18)));

            const isExpanded = isSearching || state.allExpanded || expandedCategories.has(cat.name);
            if (isExpanded) {
                rowEl.classList.add('expanded');
            }

            // Left column: category name & badge count
            const infoEl = document.createElement('div');
            infoEl.className = 'category-info';
            infoEl.innerHTML = `
                <h2 class="category-name">${BadgeStore.escapeHtml(cat.name)}</h2>
                <span class="category-count">${cat.badges.length} ${cat.badges.length === 1 ? 'badge' : 'badges'}</span>
            `;

            // Middle column: badge tiles viewport
            const viewportEl = document.createElement('div');
            viewportEl.className = 'badges-viewport';

            const trackEl = document.createElement('div');
            trackEl.className = 'badges-track';

            cat.badges.forEach((badge) => {
                const flatIndex = state.flatBadges.length;
                const resolvedSrc = BadgeStore.resolveBadgeSrc(
                    badge.src,
                    BASE_PATH,
                    state.mediaMap,
                    objectUrlCache
                );
                const isNewLocal = state.mediaMap.has(badge.src);

                state.flatBadges.push({
                    src: resolvedSrc,
                    alt: badge.alt,
                    category: cat.name
                });

                const tileBtn = document.createElement('button');
                tileBtn.type = 'button';
                tileBtn.className = isNewLocal ? 'badge-tile is-new' : 'badge-tile';
                tileBtn.title = badge.alt;
                tileBtn.setAttribute('aria-label', `${badge.alt} (${cat.name})`);
                tileBtn.dataset.index = String(flatIndex);

                const img = document.createElement('img');
                img.src = resolvedSrc;
                img.alt = badge.alt;
                img.loading = 'lazy';
                img.decoding = 'async';

                tileBtn.appendChild(img);
                tileBtn.addEventListener('click', () => openModal(flatIndex));
                trackEl.appendChild(tileBtn);
            });

            viewportEl.appendChild(trackEl);

            // Rightmost column: expand/collapse button slot
            const expandSlotEl = document.createElement('div');
            expandSlotEl.className = 'row-expand-slot';

            const expandBtn = document.createElement('button');
            expandBtn.type = 'button';
            expandBtn.className = 'expand-btn is-hidden';
            expandBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
            expandBtn.setAttribute('aria-label', `Expand ${cat.name} badges`);
            expandBtn.innerHTML = `<span class="expand-label">More</span>${chevronSvg}`;

            expandBtn.addEventListener('click', () => {
                const currentlyExpanded = rowEl.classList.contains('expanded');
                if (currentlyExpanded) {
                    expandedCategories.delete(cat.name);
                    if (state.allExpanded) {
                        state.allExpanded = false;
                        // Keep other rows expanded so only the clicked row collapses
                        categories.forEach((c) => {
                            if (c.name !== cat.name) expandedCategories.add(c.name);
                        });
                        updateToggleAllButton();
                    }
                    rowEl.classList.remove('expanded');
                    expandBtn.setAttribute('aria-expanded', 'false');
                } else {
                    expandedCategories.add(cat.name);
                    rowEl.classList.add('expanded');
                    expandBtn.setAttribute('aria-expanded', 'true');
                }
                updateRowOverflows();
            });

            expandSlotEl.appendChild(expandBtn);

            rowEl.appendChild(infoEl);
            rowEl.appendChild(viewportEl);
            rowEl.appendChild(expandSlotEl);
            fragment.appendChild(rowEl);
        });

        collectionListEl.innerHTML = '';
        collectionListEl.appendChild(fragment);

        requestAnimationFrame(updateRowOverflows);
    }

    function measureSingleRowCapacity(viewportEl, trackEl) {
        const viewportWidth = viewportEl.clientWidth;
        if (viewportWidth <= 0) return { overflows: false, hiddenCount: 0 };

        const tiles = Array.from(trackEl.children);
        if (tiles.length === 0) return { overflows: false, hiddenCount: 0 };

        const style = getComputedStyle(trackEl);
        const gap = parseFloat(style.gap || style.columnGap || '4') || 4;
        const padLeft = parseFloat(style.paddingLeft || '0') || 0;
        const padRight = parseFloat(style.paddingRight || '0') || 0;
        const tileWidth = tiles[0].getBoundingClientRect().width || 68;

        const totalRequired = padLeft + padRight + tiles.length * tileWidth + Math.max(0, tiles.length - 1) * gap;
        if (totalRequired <= viewportWidth + 1) {
            return { overflows: false, hiddenCount: 0 };
        }

        const usable = Math.max(0, viewportWidth - padLeft - padRight);
        const fitting = Math.max(1, Math.floor((usable + gap) / (tileWidth + gap)));
        return { overflows: true, hiddenCount: Math.max(1, tiles.length - fitting) };
    }

    function updateRowOverflows() {
        const rows = collectionListEl.querySelectorAll('.category-row');
        rows.forEach((rowEl) => {
            const viewportEl = rowEl.querySelector('.badges-viewport');
            const trackEl = rowEl.querySelector('.badges-track');
            const expandBtn = rowEl.querySelector('.expand-btn');
            const labelEl = expandBtn.querySelector('.expand-label');
            const isExpanded = rowEl.classList.contains('expanded');

            const { overflows, hiddenCount } = measureSingleRowCapacity(viewportEl, trackEl);

            if (!overflows) {
                viewportEl.classList.remove('has-overflow');
                expandBtn.classList.add('is-hidden');
                return;
            }

            expandBtn.classList.remove('is-hidden');
            if (isExpanded) {
                viewportEl.classList.remove('has-overflow');
                expandBtn.setAttribute('aria-expanded', 'true');
                labelEl.textContent = 'Less';
                expandBtn.setAttribute('aria-label', `Collapse ${rowEl.dataset.category} badges`);
            } else {
                viewportEl.classList.add('has-overflow');
                expandBtn.setAttribute('aria-expanded', 'false');
                labelEl.textContent = `+${hiddenCount}`;
                expandBtn.setAttribute('aria-label', `Show ${hiddenCount} more ${rowEl.dataset.category} badges`);
            }
        });
    }

    function updateToggleAllButton() {
        const span = toggleAllBtn.querySelector('span');
        span.textContent = state.allExpanded ? 'Collapse all' : 'Expand all';
    }

    // Modal handlers
    function openModal(index) {
        if (index < 0 || index >= state.flatBadges.length) return;
        state.activeModalIndex = index;
        const badge = state.flatBadges[index];

        modalImageEl.src = badge.src;
        modalImageEl.alt = badge.alt;
        modalCategoryEl.textContent = badge.category;
        modalCaptionEl.textContent = badge.alt;
        modalCounterEl.textContent = `${index + 1} / ${state.flatBadges.length}`;

        modalEl.classList.add('open');
        document.body.style.overflow = 'hidden';
        modalCloseBtn.focus();
    }

    function closeModal() {
        modalEl.classList.remove('open');
        document.body.style.overflow = '';
        state.activeModalIndex = -1;
    }

    function stepModal(delta) {
        if (state.flatBadges.length === 0) return;
        const next = (state.activeModalIndex + delta + state.flatBadges.length) % state.flatBadges.length;
        openModal(next);
    }

    // Events
    modalCloseBtn.addEventListener('click', closeModal);
    modalPrevBtn.addEventListener('click', () => stepModal(-1));
    modalNextBtn.addEventListener('click', () => stepModal(1));
    modalEl.addEventListener('click', (e) => {
        if (e.target === modalEl) closeModal();
    });

    document.addEventListener('keydown', (e) => {
        if (!modalEl.classList.contains('open')) return;
        if (e.key === 'Escape') closeModal();
        if (e.key === 'ArrowLeft') stepModal(-1);
        if (e.key === 'ArrowRight') stepModal(1);
    });

    searchInputEl.addEventListener('input', () => {
        state.query = searchInputEl.value;
        searchClearEl.classList.toggle('visible', state.query.length > 0);
        renderCollection();
    });

    searchClearEl.addEventListener('click', () => {
        searchInputEl.value = '';
        state.query = '';
        searchClearEl.classList.remove('visible');
        searchInputEl.focus();
        renderCollection();
    });

    toggleAllBtn.addEventListener('click', () => {
        state.allExpanded = !state.allExpanded;
        if (!state.allExpanded) {
            expandedCategories.clear();
        }
        updateToggleAllButton();
        renderCollection();
    });

    discardDraftBtn.addEventListener('click', async () => {
        if (!confirm('Discard local preview changes and reload from badges.json?')) return;
        await BadgeStore.clearDraft();
        BadgeStore.showToast('Reset to badges.json', 'success');
        await init();
    });

    // Lightweight GPU-only 3D tilt for badge tiles and modal stage
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (finePointer && !reduceMotion) {
        let activeTile = null;

        collectionListEl.addEventListener('pointermove', (e) => {
            const tile = e.target.closest('.badge-tile');
            if (!tile) {
                if (activeTile) {
                    activeTile.style.setProperty('--rx', '0deg');
                    activeTile.style.setProperty('--ry', '0deg');
                    activeTile = null;
                }
                return;
            }
            if (activeTile && activeTile !== tile) {
                activeTile.style.setProperty('--rx', '0deg');
                activeTile.style.setProperty('--ry', '0deg');
            }
            activeTile = tile;
            const rect = tile.getBoundingClientRect();
            const px = (e.clientX - rect.left) / rect.width;
            const py = (e.clientY - rect.top) / rect.height;
            tile.style.setProperty('--rx', `${((0.5 - py) * 10).toFixed(2)}deg`);
            tile.style.setProperty('--ry', `${((px - 0.5) * 10).toFixed(2)}deg`);
            tile.style.setProperty('--gx', `${(px * 100).toFixed(1)}%`);
            tile.style.setProperty('--gy', `${(py * 100).toFixed(1)}%`);
        }, { passive: true });

        collectionListEl.addEventListener('pointerleave', () => {
            if (activeTile) {
                activeTile.style.setProperty('--rx', '0deg');
                activeTile.style.setProperty('--ry', '0deg');
                activeTile = null;
            }
        });

        const modalStageEl = modalEl.querySelector('.modal-stage');
        if (modalStageEl) {
            modalStageEl.addEventListener('pointermove', (e) => {
                const rect = modalStageEl.getBoundingClientRect();
                const px = (e.clientX - rect.left) / rect.width;
                const py = (e.clientY - rect.top) / rect.height;
                modalStageEl.style.setProperty('--rx', `${((0.5 - py) * 18).toFixed(2)}deg`);
                modalStageEl.style.setProperty('--ry', `${((px - 0.5) * 18).toFixed(2)}deg`);
            }, { passive: true });

            modalStageEl.addEventListener('pointerleave', () => {
                modalStageEl.style.setProperty('--rx', '0deg');
                modalStageEl.style.setProperty('--ry', '0deg');
            });
        }
    }

    let resizeRaf = null;
    window.addEventListener('resize', () => {
        if (resizeRaf) cancelAnimationFrame(resizeRaf);
        resizeRaf = requestAnimationFrame(updateRowOverflows);
    });

    async function init() {
        try {
            const loaded = await BadgeStore.loadCollection(BASE_PATH);
            state.data = loaded.data;
            state.mediaMap = loaded.mediaMap;
            state.isDirty = loaded.isDirty;
            renderCollection();
        } catch (err) {
            console.error(err);
            brandMetaEl.textContent = 'Unable to load badges.json';
            collectionListEl.innerHTML = `
                <div class="empty-state">
                    <h2>Could not load badges.json</h2>
                    <p>If you opened <code>index.html</code> directly as a file, please run it with a local server (such as VS Code Live Server on port 5501) so the browser can read <code>badges.json</code>.</p>
                </div>
            `;
        }
    }

    init();
})();
