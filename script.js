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
    const searchBoxEl = document.getElementById('searchBox');
    const searchInputEl = document.getElementById('searchInput');
    const searchClearEl = document.getElementById('searchClear');
    const toggleAllBtn = document.getElementById('toggleAllBtn');
    const collectionHeaderEl = document.querySelector('.collection-header');
    const collectionListEl = document.getElementById('collectionList');

    // Modal elements
    const modalEl = document.getElementById('badgeModal');
    const modalStageEl = modalEl.querySelector('.modal-stage');
    const modalCloseBtn = document.getElementById('modalClose');
    const modalImageEl = document.getElementById('modalImage');
    const modalCategoryEl = document.getElementById('modalCategory');
    const modalCaptionEl = document.getElementById('modalCaption');
    const modalPrevBtn = document.getElementById('modalPrev');
    const modalNextBtn = document.getElementById('modalNext');
    const modalCounterEl = document.getElementById('modalCounter');

    const chevronSvg = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
            <path d="m6 9 6 6 6-6"></path>
        </svg>
    `;

    function clamp(v, min, max) {
        return v < min ? min : v > max ? max : v;
    }

    function updateHeaderStats(visibleBadgeCount) {
        const totalBadges = BadgeStore.getTotalBadges(state.data);

        document.title = state.data.title;
        siteTitleEl.textContent = state.data.title;
        brandMetaEl.textContent = state.query.trim()
            ? `// ${visibleBadgeCount} / ${totalBadges} badges`
            : `// ${totalBadges} badges`;

        draftBannerEl.classList.toggle('hidden', !state.isDirty);
    }

    function syncSearchUI() {
        const hasVal = searchInputEl.value.length > 0;
        searchClearEl.classList.toggle('visible', hasVal);
        if (searchBoxEl) {
            searchBoxEl.classList.toggle('has-value', hasVal);
        }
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

        if (collectionHeaderEl) {
            collectionHeaderEl.style.display = categories.length === 0 ? 'none' : '';
        }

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
                    syncSearchUI();
                    renderCollection();
                });
            }
            return;
        }

        const fragment = document.createDocumentFragment();
        const isSearching = state.query.trim().length > 0;

        categories.forEach((cat) => {
            const rowEl = document.createElement('article');
            rowEl.className = 'category-row';
            rowEl.dataset.category = cat.name;

            const isExpanded = isSearching || state.allExpanded || expandedCategories.has(cat.name);
            if (isExpanded) {
                rowEl.classList.add('expanded');
            }

            const infoEl = document.createElement('div');
            infoEl.className = 'category-info';
            infoEl.innerHTML = `
                <h2 class="category-name">${BadgeStore.escapeHtml(cat.name)}</h2>
                <span class="category-count">${String(cat.badges.length).padStart(2, '0')} ${cat.badges.length === 1 ? 'badge' : 'badges'}</span>
            `;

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
        const vpStyle = getComputedStyle(viewportEl);
        const padX = (parseFloat(vpStyle.paddingLeft) || 0) + (parseFloat(vpStyle.paddingRight) || 0);
        const viewportWidth = viewportEl.clientWidth - padX;
        if (viewportWidth <= 0) return { overflows: false, hiddenCount: 0 };

        const tiles = trackEl.children;
        if (tiles.length === 0) return { overflows: false, hiddenCount: 0 };

        const style = getComputedStyle(trackEl);
        const gap = parseFloat(style.gap || style.columnGap || '6') || 6;
        const tileWidth = tiles[0].getBoundingClientRect().width || 72;

        const totalRequired = tiles.length * tileWidth + Math.max(0, tiles.length - 1) * gap;
        if (totalRequired <= viewportWidth + 1) {
            return { overflows: false, hiddenCount: 0 };
        }

        const fitting = Math.max(1, Math.floor((viewportWidth + gap) / (tileWidth + gap)));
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

    // =========================================================================
    // Smooth 3D Tilt + Halo Engine (Pointer + Phone Gyroscope + Damped Reset)
    // =========================================================================
    const REST = { rx: 0, ry: 0, gx: 50, gy: 35 };

    const gyro = {
        active: false,
        listening: false,
        permissionAsked: false,
        baseBeta: null,
        baseGamma: null,
        targetRx: 0,
        targetRy: 0,
        targetGx: 50,
        targetGy: 35
    };

    // Modal preview spring state
    const stage = {
        hovering: false,
        rect: null,
        cur: { ...REST },
        tgt: { ...REST },
        raf: 0,
        lastTime: 0
    };

    function setModalBadgeMask(src) {
        if (!modalStageEl) return;
        if (!src) {
            modalStageEl.style.setProperty('--badge-mask', 'none');
            return;
        }
        const safeSrc = src.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]/g, '');
        modalStageEl.style.setProperty('--badge-mask', `url("${safeSrc}")`);
    }

    function applyStageVars(s) {
        if (!modalStageEl) return;
        modalStageEl.style.setProperty('--rx', `${s.rx.toFixed(2)}deg`);
        modalStageEl.style.setProperty('--ry', `${s.ry.toFixed(2)}deg`);
        modalStageEl.style.setProperty('--gx', `${s.gx.toFixed(2)}%`);
        modalStageEl.style.setProperty('--gy', `${s.gy.toFixed(2)}%`);
        modalStageEl.style.setProperty('--sh-x', `${(-s.ry * 0.9).toFixed(2)}px`);
        const shineX = -20 + s.ry * 5.2 - s.rx * 4.4;
        modalStageEl.style.setProperty('--shine-x', `${shineX.toFixed(2)}%`);
    }

    function setStageTarget(rx, ry, gx, gy) {
        stage.tgt.rx = rx;
        stage.tgt.ry = ry;
        stage.tgt.gx = gx;
        stage.tgt.gy = gy;
        startStageLoop();
    }

    function getStageIdleTarget() {
        if (gyro.active) {
            return {
                rx: gyro.targetRx * 1.45,
                ry: gyro.targetRy * 1.45,
                gx: clamp(50 + gyro.targetRy * 2.6, 8, 92),
                gy: clamp(35 - gyro.targetRx * 2.6, 8, 92)
            };
        }
        return REST;
    }

    function stepStage(now) {
        stage.raf = 0;
        const dt = stage.lastTime ? Math.min(0.05, (now - stage.lastTime) / 1000) : 0.016;
        stage.lastTime = now;

        // Crisp tracking while hovering/dragging, silky gentle glide when leaving hover
        const speed = stage.hovering ? 18 : gyro.active ? 9 : 6.2;
        const k = 1 - Math.exp(-dt * speed);

        const c = stage.cur;
        const t = stage.tgt;
        c.rx += (t.rx - c.rx) * k;
        c.ry += (t.ry - c.ry) * k;
        c.gx += (t.gx - c.gx) * k;
        c.gy += (t.gy - c.gy) * k;

        const settled =
            Math.abs(t.rx - c.rx) < 0.03 &&
            Math.abs(t.ry - c.ry) < 0.03 &&
            Math.abs(t.gx - c.gx) < 0.08 &&
            Math.abs(t.gy - c.gy) < 0.08;

        if (settled) {
            c.rx = t.rx;
            c.ry = t.ry;
            c.gx = t.gx;
            c.gy = t.gy;
            applyStageVars(c);
            stage.lastTime = 0;
            return;
        }

        applyStageVars(c);
        stage.raf = requestAnimationFrame(stepStage);
    }

    function startStageLoop() {
        if (!stage.raf && modalStageEl) {
            stage.lastTime = 0;
            stage.raf = requestAnimationFrame(stepStage);
        }
    }

    // Gyroscope / DeviceOrientation handler for phone tilt & motion (preview modal)
    function handleDeviceOrientation(e) {
        if (e.beta === null || e.gamma === null) return;

        // First reading sets neutral baseline to user's comfortable holding angle
        if (gyro.baseBeta === null || gyro.baseGamma === null) {
            gyro.baseBeta = e.beta;
            gyro.baseGamma = e.gamma;
        }

        const rawDx = e.gamma - gyro.baseGamma;
        const rawDy = e.beta - gyro.baseBeta;

        // Gently adapt baseline over time so switching posture feels natural
        gyro.baseGamma += rawDx * 0.008;
        gyro.baseBeta += rawDy * 0.008;

        // Map phone tilt to subtle 3D badge tilt (clamped for comfort)
        const ry = clamp(rawDx * 0.55, -14, 14);
        const rx = clamp(-rawDy * 0.55, -14, 14);
        const gx = clamp(50 + ry * 2.5, 10, 90);
        const gy = clamp(35 - rx * 2.5, 10, 90);

        if (!gyro.active && (Math.abs(rx) > 0.25 || Math.abs(ry) > 0.25)) {
            gyro.active = true;
        }

        if (!gyro.active) return;

        gyro.targetRx = rx;
        gyro.targetRy = ry;
        gyro.targetGx = gx;
        gyro.targetGy = gy;

        if (modalEl.classList.contains('open') && !stage.hovering) {
            const idle = getStageIdleTarget();
            setStageTarget(idle.rx, idle.ry, idle.gx, idle.gy);
        }
    }

    function attachGyroListener() {
        if (gyro.listening) return;
        gyro.listening = true;
        window.addEventListener('deviceorientation', handleDeviceOrientation, { passive: true });
        window.addEventListener('orientationchange', () => {
            gyro.baseBeta = null;
            gyro.baseGamma = null;
        }, { passive: true });
    }

    function initDeviceTilt() {
        if (typeof window.DeviceOrientationEvent === 'undefined') return;
        if (typeof DeviceOrientationEvent.requestPermission === 'function') {
            // iOS 13+: request gyroscope permission cleanly on first user gesture
            const requestOnce = () => {
                if (gyro.permissionAsked) return;
                gyro.permissionAsked = true;
                DeviceOrientationEvent.requestPermission()
                    .then((res) => {
                        if (res === 'granted') attachGyroListener();
                    })
                    .catch(() => {
                        // Permission declined or unavailable
                    });
            };
            document.addEventListener('touchend', requestOnce, { once: true, passive: true });
            document.addEventListener('click', requestOnce, { once: true });
        } else {
            attachGyroListener();
        }
    }

    initDeviceTilt();

    // Modal handlers
    function openModal(index) {
        if (index < 0 || index >= state.flatBadges.length) return;
        state.activeModalIndex = index;
        const badge = state.flatBadges[index];

        modalImageEl.src = badge.src;
        modalImageEl.alt = badge.alt;
        setModalBadgeMask(badge.src);
        modalCategoryEl.textContent = badge.category;
        modalCaptionEl.textContent = badge.alt;
        modalCounterEl.textContent = `${String(index + 1).padStart(2, '0')} / ${String(state.flatBadges.length).padStart(2, '0')}`;

        // Recalibrate phone tilt neutrally when opening the preview modal
        if (gyro.active) {
            gyro.baseBeta = null;
            gyro.baseGamma = null;
            gyro.targetRx = 0;
            gyro.targetRy = 0;
            gyro.targetGx = REST.gx;
            gyro.targetGy = REST.gy;
        }
        stage.hovering = false;
        stage.rect = null;
        if (stage.raf) {
            cancelAnimationFrame(stage.raf);
            stage.raf = 0;
        }
        stage.cur = { ...REST };
        stage.tgt = { ...REST };
        applyStageVars(stage.cur);

        modalEl.classList.add('open');
        document.body.style.overflow = 'hidden';
        modalCloseBtn.focus();
    }

    function closeModal() {
        modalEl.classList.remove('open');
        document.body.style.overflow = '';
        state.activeModalIndex = -1;
        stage.hovering = false;
        stage.rect = null;
        if (stage.raf) {
            cancelAnimationFrame(stage.raf);
            stage.raf = 0;
        }
    }

    function stepModal(delta) {
        if (state.flatBadges.length === 0) return;
        const next = (state.activeModalIndex + delta + state.flatBadges.length) % state.flatBadges.length;
        openModal(next);
    }

    // Modal stage pointer & touch drag handlers (smooth settle on leave!)
    if (modalStageEl) {
        const updateStageFromPoint = (clientX, clientY) => {
            if (!stage.rect) stage.rect = modalStageEl.getBoundingClientRect();
            const px = clamp((clientX - stage.rect.left) / stage.rect.width, 0, 1);
            const py = clamp((clientY - stage.rect.top) / stage.rect.height, 0, 1);
            const rx = (0.5 - py) * 26;
            const ry = (px - 0.5) * 26;
            setStageTarget(rx, ry, px * 100, py * 100);
        };

        const releaseStage = () => {
            stage.hovering = false;
            stage.rect = null;
            const idle = getStageIdleTarget();
            setStageTarget(idle.rx, idle.ry, idle.gx, idle.gy);
        };

        modalStageEl.addEventListener('pointerenter', (e) => {
            if (e.pointerType !== 'mouse') return;
            stage.hovering = true;
            stage.rect = modalStageEl.getBoundingClientRect();
        }, { passive: true });

        modalStageEl.addEventListener('pointerdown', (e) => {
            stage.hovering = true;
            stage.rect = modalStageEl.getBoundingClientRect();
            updateStageFromPoint(e.clientX, e.clientY);
        }, { passive: true });

        modalStageEl.addEventListener('pointermove', (e) => {
            if (e.pointerType === 'mouse' || stage.hovering) {
                stage.hovering = true;
                updateStageFromPoint(e.clientX, e.clientY);
            }
        }, { passive: true });

        modalStageEl.addEventListener('pointerleave', releaseStage, { passive: true });
        modalStageEl.addEventListener('pointerup', (e) => {
            if (e.pointerType !== 'mouse') releaseStage();
        }, { passive: true });
        modalStageEl.addEventListener('pointercancel', releaseStage, { passive: true });
    }

    // Events
    modalCloseBtn.addEventListener('click', closeModal);
    modalPrevBtn.addEventListener('click', () => stepModal(-1));
    modalNextBtn.addEventListener('click', () => stepModal(1));
    modalEl.addEventListener('click', (e) => {
        if (e.target === modalEl) closeModal();
    });

    document.addEventListener('keydown', (e) => {
        if (modalEl.classList.contains('open')) {
            if (e.key === 'Escape') closeModal();
            if (e.key === 'ArrowLeft') stepModal(-1);
            if (e.key === 'ArrowRight') stepModal(1);
            return;
        }

        const tag = document.activeElement ? document.activeElement.tagName : '';
        if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && !e.ctrlKey && !e.metaKey && !e.altKey) {
            e.preventDefault();
            searchInputEl.focus();
            searchInputEl.select();
        } else if (e.key === 'Escape' && document.activeElement === searchInputEl) {
            if (searchInputEl.value) {
                searchInputEl.value = '';
                state.query = '';
                syncSearchUI();
                renderCollection();
            } else {
                searchInputEl.blur();
            }
        }
    });

    searchInputEl.addEventListener('input', () => {
        state.query = searchInputEl.value;
        syncSearchUI();
        renderCollection();
    });

    searchClearEl.addEventListener('click', () => {
        searchInputEl.value = '';
        state.query = '';
        syncSearchUI();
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
            brandMetaEl.textContent = '// error loading badges.json';
            collectionListEl.innerHTML = `
                <div class="empty-state">
                    <h2>Could not load badges.json</h2>
                    <p>If you opened <code>index.html</code> directly as a file, run it with a local server so the browser can read <code>badges.json</code>.</p>
                </div>
            `;
        }
    }

    init();
})();
