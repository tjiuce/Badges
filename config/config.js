(() => {
    const BASE_PATH = '../';
    // SHA-256 hex digest of your configure password.
    // Replace this value with your own SHA-256 hash before deploying.
    const CONFIG_PASSWORD_HASH = '65e1ad15e2bc0f705a737bf1f7da44d922bcdc1c5322485f311cddea4ca1740d';
    const AUTH_SESSION_KEY = 'badges_config_unlocked_v1';
    const objectUrlCache = new Map();

    // Auth DOM refs
    const authGateEl = document.getElementById('authGate');
    const authProtectedEl = document.getElementById('authProtected');
    const authFormEl = document.getElementById('authForm');
    const authPasswordInput = document.getElementById('authPasswordInput');
    const authErrorEl = document.getElementById('authError');
    const lockBtn = document.getElementById('lockBtn');

    let initialized = false;

    let state = {
        data: { title: "Tejas' Badges", categories: [] },
        remoteData: null,
        remoteHash: '',
        mediaMap: new Map(),
        isDirty: false,
        queue: [], // [{ id, file, previewUrl, alt, filename, category }]
        editTarget: null, // { catIdx, badgeIdx }
        dragPayload: null // { catIdx, badgeIdx }
    };

    // DOM refs
    const siteTitleEl = document.getElementById('siteTitle');
    const brandMetaEl = document.getElementById('brandMeta');
    const navDraftDotEl = document.getElementById('navDraftDot');
    const categoriesDatalist = document.getElementById('existingCategoriesList');

    const syncDotEl = document.getElementById('syncDot');
    const syncStatusTitleEl = document.getElementById('syncStatusTitle');
    const syncStatusDescEl = document.getElementById('syncStatusDesc');
    const saveFolderBtn = document.getElementById('saveFolderBtn');
    const downloadJsonBtn = document.getElementById('downloadJsonBtn');
    const downloadImagesBtn = document.getElementById('downloadImagesBtn');
    const pendingImgCountEl = document.getElementById('pendingImgCount');
    const copyJsonBtn = document.getElementById('copyJsonBtn');
    const resetDraftBtn = document.getElementById('resetDraftBtn');

    const dropzoneEl = document.getElementById('dropzone');
    const fileInputEl = document.getElementById('fileInput');
    const urlAddForm = document.getElementById('urlAddForm');
    const urlSrcInput = document.getElementById('urlSrcInput');
    const urlAltInput = document.getElementById('urlAltInput');
    const urlCatInput = document.getElementById('urlCatInput');

    const queueSectionEl = document.getElementById('queueSection');
    const queueCountEl = document.getElementById('queueCount');
    const queueListEl = document.getElementById('queueList');
    const queueSummaryHintEl = document.getElementById('queueSummaryHint');
    const bulkCategoryInput = document.getElementById('bulkCategoryInput');
    const applyBulkCategoryBtn = document.getElementById('applyBulkCategoryBtn');
    const clearQueueBtn = document.getElementById('clearQueueBtn');
    const commitQueueBtn = document.getElementById('commitQueueBtn');

    const managerListEl = document.getElementById('managerList');
    const newCategoryInput = document.getElementById('newCategoryInput');
    const addEmptyCategoryBtn = document.getElementById('addEmptyCategoryBtn');
    const rawJsonTextarea = document.getElementById('rawJsonTextarea');
    const applyRawJsonBtn = document.getElementById('applyRawJsonBtn');

    // Edit badge modal
    const editBadgeModal = document.getElementById('editBadgeModal');
    const editModalClose = document.getElementById('editModalClose');
    const editModalCancel = document.getElementById('editModalCancel');
    const editBadgeForm = document.getElementById('editBadgeForm');
    const editBadgeAlt = document.getElementById('editBadgeAlt');
    const editBadgeSrc = document.getElementById('editBadgeSrc');
    const editBadgeCategory = document.getElementById('editBadgeCategory');

    function recomputeDirty() {
        if (!state.remoteData) {
            state.isDirty = false;
            return;
        }
        state.isDirty = JSON.stringify(state.data) !== JSON.stringify(state.remoteData);
    }

    function persistDraft() {
        recomputeDirty();
        if (state.isDirty) {
            BadgeStore.saveDraft(state.data, state.remoteHash);
        } else {
            localStorage.removeItem('badges_collection_draft_v1');
            localStorage.removeItem('badges_collection_base_hash_v1');
        }
        renderSyncState();
        renderRawJson();
    }

    function renderDatalist() {
        categoriesDatalist.innerHTML = state.data.categories
            .map((cat) => `<option value="${BadgeStore.escapeHtml(cat.name)}"></option>`)
            .join('');
    }

    function renderSyncState() {
        const totalBadges = BadgeStore.getTotalBadges(state.data);
        const totalCats = state.data.categories.length;
        siteTitleEl.textContent = state.data.title;
        brandMetaEl.textContent = `${totalBadges} badges · ${totalCats} categories`;

        navDraftDotEl.classList.toggle('visible', state.isDirty);
        syncDotEl.classList.toggle('dirty', state.isDirty);
        resetDraftBtn.style.display = state.isDirty ? 'inline-flex' : 'none';

        const pendingImages = state.mediaMap.size;
        pendingImgCountEl.textContent = pendingImages;
        downloadImagesBtn.style.display = pendingImages > 0 ? 'inline-flex' : 'none';

        if (state.isDirty) {
            syncStatusTitleEl.textContent = 'Unsaved local changes';
            syncStatusDescEl.innerHTML = pendingImages > 0
                ? `${pendingImages} new image(s) queued for <code>Badges/</code>. Click <strong>Save to Repo Folder</strong> or download files to commit.`
                : 'Previewing live in Collection. Save to repo folder or download <code>badges.json</code> to commit.';
        } else {
            syncStatusTitleEl.textContent = 'Synced with badges.json';
            syncStatusDescEl.innerHTML = 'Drag and drop badges below to update your collection and <code>badges.json</code>.';
        }

        if (!('showDirectoryPicker' in window)) {
            saveFolderBtn.style.display = 'none';
        }
    }

    function renderRawJson() {
        rawJsonTextarea.value = BadgeStore.formatCollectionJson(state.data);
    }

    function getCategoryHint(catName) {
        const trimmed = catName.trim();
        if (!trimmed) return { text: 'Enter an existing or new category', cls: '' };
        const idx = BadgeStore.findCategoryIndex(state.data.categories, trimmed);
        if (idx !== -1) {
            return {
                text: `Adds to left side of "${state.data.categories[idx].name}"`,
                cls: 'existing'
            };
        }
        return {
            text: `Creates new category "${trimmed}"`,
            cls: 'new'
        };
    }

    function updateQueueSummary() {
        const valid = state.queue.filter((q) => q.category.trim().length > 0);
        const existingSet = new Set();
        const newSet = new Set();
        valid.forEach((q) => {
            const idx = BadgeStore.findCategoryIndex(state.data.categories, q.category);
            if (idx !== -1) {
                existingSet.add(state.data.categories[idx].name);
            } else {
                newSet.add(q.category.trim());
            }
        });

        const parts = [];
        if (existingSet.size > 0) parts.push(`${existingSet.size} existing`);
        if (newSet.size > 0) parts.push(`${newSet.size} new`);

        if (valid.length === 0) {
            queueSummaryHintEl.textContent = 'Assign a category to each badge to continue.';
        } else {
            queueSummaryHintEl.textContent = `${valid.length} of ${state.queue.length} ready (${parts.join(', ')})`;
        }

        commitQueueBtn.disabled = valid.length === 0;
        commitQueueBtn.textContent = valid.length > 0
            ? `Add ${valid.length} ${valid.length === 1 ? 'Badge' : 'Badges'} to Collection`
            : 'Add to Collection';
    }

    function renderQueue() {
        if (state.queue.length === 0) {
            queueSectionEl.classList.add('hidden');
            queueListEl.innerHTML = '';
            return;
        }

        queueSectionEl.classList.remove('hidden');
        queueCountEl.textContent = state.queue.length;
        queueListEl.innerHTML = '';

        state.queue.forEach((item) => {
            const row = document.createElement('div');
            row.className = 'queue-item';
            const hint = getCategoryHint(item.category);

            row.innerHTML = `
                <div class="queue-thumb">
                    <img src="${item.previewUrl}" alt="${BadgeStore.escapeHtml(item.alt)}">
                </div>
                <div>
                    <label class="field-label">Badge name</label>
                    <input type="text" class="field-input q-alt" value="${BadgeStore.escapeHtml(item.alt)}" placeholder="Badge name">
                </div>
                <div class="queue-file-field">
                    <label class="field-label">Filename in Badges/</label>
                    <input type="text" class="field-input q-file" value="${BadgeStore.escapeHtml(item.filename)}" placeholder="badge.png">
                </div>
                <div class="queue-cat-field">
                    <label class="field-label">Category (existing or new)</label>
                    <input type="text" class="field-input q-cat" list="existingCategoriesList" value="${BadgeStore.escapeHtml(item.category)}" placeholder="e.g. GitHub or New Category">
                    <div class="cat-hint ${hint.cls}">${BadgeStore.escapeHtml(hint.text)}</div>
                </div>
                <div class="queue-remove-cell">
                    <button type="button" class="btn btn-danger btn-icon q-remove" title="Remove from queue" aria-label="Remove from queue">&times;</button>
                </div>
            `;

            const altInput = row.querySelector('.q-alt');
            const fileInput = row.querySelector('.q-file');
            const catInput = row.querySelector('.q-cat');
            const hintEl = row.querySelector('.cat-hint');
            const removeBtn = row.querySelector('.q-remove');

            altInput.addEventListener('input', () => {
                item.alt = altInput.value;
            });

            fileInput.addEventListener('change', () => {
                item.filename = BadgeStore.sanitizeFilename(fileInput.value || item.file.name);
                fileInput.value = item.filename;
            });

            catInput.addEventListener('input', () => {
                item.category = catInput.value;
                const nextHint = getCategoryHint(item.category);
                hintEl.textContent = nextHint.text;
                hintEl.className = `cat-hint ${nextHint.cls}`;
                updateQueueSummary();
            });

            removeBtn.addEventListener('click', () => {
                URL.revokeObjectURL(item.previewUrl);
                state.queue = state.queue.filter((q) => q.id !== item.id);
                renderQueue();
            });

            queueListEl.appendChild(row);
        });

        updateQueueSummary();
    }

    function enqueueFiles(fileList) {
        const files = Array.from(fileList).filter((f) => {
            if (f.type && f.type.startsWith('image/')) return true;
            return /\.(png|jpe?g|svg|webp|gif|avif)$/i.test(f.name);
        });

        if (files.length === 0) {
            BadgeStore.showToast('Please drop valid image files (PNG, SVG, WebP, JPG, GIF).', 'error');
            return;
        }

        const defaultCat = bulkCategoryInput.value.trim();

        files.forEach((file) => {
            const filename = BadgeStore.sanitizeFilename(file.name);
            state.queue.push({
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                file,
                previewUrl: URL.createObjectURL(file),
                alt: BadgeStore.prettifyBadgeName(file.name),
                filename,
                category: defaultCat
            });
        });

        renderQueue();
        BadgeStore.showToast(`Queued ${files.length} ${files.length === 1 ? 'badge' : 'badges'}.`, 'success');
    }

    async function cleanupUnusedMedia() {
        const referenced = new Set();
        state.data.categories.forEach((c) => {
            c.badges.forEach((b) => referenced.add(b.src));
        });
        for (const src of Array.from(state.mediaMap.keys())) {
            if (!referenced.has(src)) {
                await BadgeStore.deleteMediaFile(src);
                state.mediaMap.delete(src);
                if (objectUrlCache.has(src)) {
                    URL.revokeObjectURL(objectUrlCache.get(src));
                    objectUrlCache.delete(src);
                }
            }
        }
    }

    function renderManager() {
        renderDatalist();
        managerListEl.innerHTML = '';

        if (state.data.categories.length === 0) {
            managerListEl.innerHTML = `
                <div class="empty-state" style="padding:36px 20px;">
                    <h2>No categories yet</h2>
                    <p>Drop badges above or add a category to get started.</p>
                </div>
            `;
            return;
        }

        state.data.categories.forEach((cat, catIdx) => {
            const card = document.createElement('div');
            card.className = 'manager-category';

            const header = document.createElement('div');
            header.className = 'manager-cat-header';
            header.innerHTML = `
                <div class="manager-cat-left">
                    <span class="manager-cat-name">${BadgeStore.escapeHtml(cat.name)}</span>
                    <span class="manager-cat-badge-count">${cat.badges.length} ${cat.badges.length === 1 ? 'badge' : 'badges'}</span>
                </div>
                <div class="manager-cat-actions">
                    <button type="button" class="btn btn-sm btn-icon cat-up" title="Move category up" ${catIdx === 0 ? 'disabled' : ''}>&#8593;</button>
                    <button type="button" class="btn btn-sm btn-icon cat-down" title="Move category down" ${catIdx === state.data.categories.length - 1 ? 'disabled' : ''}>&#8595;</button>
                    <button type="button" class="btn btn-sm cat-rename">Rename</button>
                    <button type="button" class="btn btn-danger btn-sm cat-delete">Delete</button>
                </div>
            `;

            header.querySelector('.cat-up').addEventListener('click', () => {
                if (catIdx === 0) return;
                const [moved] = state.data.categories.splice(catIdx, 1);
                state.data.categories.splice(catIdx - 1, 0, moved);
                persistDraft();
                renderManager();
            });

            header.querySelector('.cat-down').addEventListener('click', () => {
                if (catIdx >= state.data.categories.length - 1) return;
                const [moved] = state.data.categories.splice(catIdx, 1);
                state.data.categories.splice(catIdx + 1, 0, moved);
                persistDraft();
                renderManager();
            });

            header.querySelector('.cat-rename').addEventListener('click', () => {
                const nextName = prompt('Rename category:', cat.name);
                if (!nextName || !nextName.trim() || nextName.trim() === cat.name) return;
                cat.name = nextName.trim();
                persistDraft();
                renderManager();
                renderQueue();
            });

            header.querySelector('.cat-delete').addEventListener('click', async () => {
                if (!confirm(`Delete category "${cat.name}" and its ${cat.badges.length} badge(s)?`)) return;
                state.data.categories.splice(catIdx, 1);
                await cleanupUnusedMedia();
                persistDraft();
                renderManager();
                renderQueue();
            });

            const grid = document.createElement('div');
            grid.className = 'manager-badges-grid';

            if (cat.badges.length === 0) {
                grid.innerHTML = `<span class="panel-subtitle">No badges in this category yet.</span>`;
            }

            cat.badges.forEach((badge, badgeIdx) => {
                const tile = document.createElement('div');
                tile.className = 'manager-badge-card';
                tile.draggable = true;
                tile.title = `${badge.alt} — drag to reorder`;

                const src = BadgeStore.resolveBadgeSrc(badge.src, BASE_PATH, state.mediaMap, objectUrlCache);
                tile.innerHTML = `
                    <div class="manager-badge-actions">
                        <button type="button" class="mini-btn b-edit" title="Edit badge" aria-label="Edit badge">&#9998;</button>
                        <button type="button" class="mini-btn danger b-del" title="Remove badge" aria-label="Remove badge">&times;</button>
                    </div>
                    <img src="${src}" alt="${BadgeStore.escapeHtml(badge.alt)}" loading="lazy">
                    <span class="manager-badge-label">${BadgeStore.escapeHtml(badge.alt)}</span>
                `;

                tile.querySelector('.b-edit').addEventListener('click', (e) => {
                    e.stopPropagation();
                    openEditModal(catIdx, badgeIdx);
                });

                tile.querySelector('.b-del').addEventListener('click', async (e) => {
                    e.stopPropagation();
                    cat.badges.splice(badgeIdx, 1);
                    await cleanupUnusedMedia();
                    persistDraft();
                    renderManager();
                });

                // Drag & drop reorder within the same category
                tile.addEventListener('dragstart', () => {
                    state.dragPayload = { catIdx, badgeIdx };
                    tile.classList.add('dragging');
                });
                tile.addEventListener('dragend', () => {
                    tile.classList.remove('dragging');
                    state.dragPayload = null;
                    document.querySelectorAll('.drag-target').forEach((el) => el.classList.remove('drag-target'));
                });
                tile.addEventListener('dragover', (e) => {
                    if (!state.dragPayload || state.dragPayload.catIdx !== catIdx) return;
                    e.preventDefault();
                    tile.classList.add('drag-target');
                });
                tile.addEventListener('dragleave', () => {
                    tile.classList.remove('drag-target');
                });
                tile.addEventListener('drop', (e) => {
                    e.preventDefault();
                    tile.classList.remove('drag-target');
                    if (!state.dragPayload || state.dragPayload.catIdx !== catIdx) return;
                    const fromIdx = state.dragPayload.badgeIdx;
                    if (fromIdx === badgeIdx) return;
                    const [moved] = cat.badges.splice(fromIdx, 1);
                    cat.badges.splice(badgeIdx, 0, moved);
                    persistDraft();
                    renderManager();
                });

                grid.appendChild(tile);
            });

            card.appendChild(header);
            card.appendChild(grid);
            managerListEl.appendChild(card);
        });
    }

    // Edit badge modal
    function openEditModal(catIdx, badgeIdx) {
        const cat = state.data.categories[catIdx];
        const badge = cat.badges[badgeIdx];
        state.editTarget = { catIdx, badgeIdx };
        editBadgeAlt.value = badge.alt;
        editBadgeSrc.value = badge.src;
        editBadgeCategory.value = cat.name;
        editBadgeModal.classList.add('open');
        editBadgeAlt.focus();
    }

    function closeEditModal() {
        editBadgeModal.classList.remove('open');
        state.editTarget = null;
    }

    editModalClose.addEventListener('click', closeEditModal);
    editModalCancel.addEventListener('click', closeEditModal);
    editBadgeModal.addEventListener('click', (e) => {
        if (e.target === editBadgeModal) closeEditModal();
    });

    editBadgeForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!state.editTarget) return;
        const { catIdx, badgeIdx } = state.editTarget;
        const oldCat = state.data.categories[catIdx];
        const nextAlt = editBadgeAlt.value.trim();
        const nextSrc = editBadgeSrc.value.trim();
        const nextCatName = editBadgeCategory.value.trim();

        if (!nextAlt || !nextSrc || !nextCatName) return;

        if (nextCatName.toLowerCase() === oldCat.name.toLowerCase()) {
            oldCat.badges[badgeIdx] = { src: nextSrc, alt: nextAlt };
        } else {
            oldCat.badges.splice(badgeIdx, 1);
            const result = BadgeStore.addBadgesToCollection(state.data, [
                { src: nextSrc, alt: nextAlt, category: nextCatName }
            ]);
            state.data = result.data;
        }

        await cleanupUnusedMedia();
        persistDraft();
        renderManager();
        closeEditModal();
        BadgeStore.showToast('Badge updated.', 'success');
    });

    // Dropzone events
    dropzoneEl.addEventListener('click', () => fileInputEl.click());
    dropzoneEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputEl.click();
        }
    });

    fileInputEl.addEventListener('change', () => {
        if (fileInputEl.files.length > 0) {
            enqueueFiles(fileInputEl.files);
            fileInputEl.value = '';
        }
    });

    ['dragenter', 'dragover'].forEach((evt) => {
        dropzoneEl.addEventListener(evt, (e) => {
            e.preventDefault();
            dropzoneEl.classList.add('drag-over');
        });
    });

    ['dragleave', 'drop'].forEach((evt) => {
        dropzoneEl.addEventListener(evt, (e) => {
            e.preventDefault();
            dropzoneEl.classList.remove('drag-over');
        });
    });

    dropzoneEl.addEventListener('drop', (e) => {
        if (e.dataTransfer && e.dataTransfer.files.length > 0) {
            enqueueFiles(e.dataTransfer.files);
        }
    });

    // Bulk assign category
    applyBulkCategoryBtn.addEventListener('click', () => {
        const cat = bulkCategoryInput.value.trim();
        if (!cat) {
            BadgeStore.showToast('Enter a category name first.', 'error');
            return;
        }
        state.queue.forEach((item) => {
            item.category = cat;
        });
        renderQueue();
        BadgeStore.showToast(`Assigned "${cat}" to all queued badges.`, 'success');
    });

    clearQueueBtn.addEventListener('click', () => {
        state.queue.forEach((item) => URL.revokeObjectURL(item.previewUrl));
        state.queue = [];
        renderQueue();
    });

    // Commit queue to collection
    commitQueueBtn.addEventListener('click', async () => {
        const ready = state.queue.filter((item) => item.category.trim().length > 0);
        if (ready.length === 0) return;

        const incoming = [];
        for (const item of ready) {
            const safeName = BadgeStore.sanitizeFilename(item.filename || item.file.name);
            const targetSrc = `Badges/${safeName}`;
            await BadgeStore.saveMediaFile(targetSrc, item.file);
            state.mediaMap.set(targetSrc, { blob: item.file, name: safeName, type: item.file.type || '' });
            incoming.push({
                src: targetSrc,
                alt: item.alt.trim() || BadgeStore.prettifyBadgeName(safeName),
                category: item.category.trim()
            });
            URL.revokeObjectURL(item.previewUrl);
        }

        const result = BadgeStore.addBadgesToCollection(state.data, incoming);
        state.data = result.data;
        state.queue = state.queue.filter((item) => item.category.trim().length === 0);

        persistDraft();
        renderQueue();
        renderManager();

        const summaryParts = [];
        if (result.updatedExistingCount > 0) {
            summaryParts.push(`prepended to ${result.updatedExistingCount} existing ${result.updatedExistingCount === 1 ? 'category' : 'categories'}`);
        }
        if (result.createdCategoriesCount > 0) {
            summaryParts.push(`created ${result.createdCategoriesCount} new ${result.createdCategoriesCount === 1 ? 'category' : 'categories'}`);
        }
        BadgeStore.showToast(`Added ${incoming.length} badge(s) — ${summaryParts.join(', ')}.`, 'success');
    });

    // Quick add by URL
    urlAddForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const src = urlSrcInput.value.trim();
        const alt = urlAltInput.value.trim();
        const category = urlCatInput.value.trim();
        if (!src || !alt || !category) return;

        const result = BadgeStore.addBadgesToCollection(state.data, [{ src, alt, category }]);
        state.data = result.data;
        urlSrcInput.value = '';
        urlAltInput.value = '';

        persistDraft();
        renderManager();
        BadgeStore.showToast(
            result.createdCategoriesCount > 0
                ? `Created "${category}" and added "${alt}".`
                : `Added "${alt}" to left side of "${category}".`,
            'success'
        );
    });

    // Add empty category
    addEmptyCategoryBtn.addEventListener('click', () => {
        const name = newCategoryInput.value.trim();
        if (!name) return;
        const existingIdx = BadgeStore.findCategoryIndex(state.data.categories, name);
        if (existingIdx !== -1) {
            BadgeStore.showToast(`Category "${state.data.categories[existingIdx].name}" already exists.`, 'error');
            return;
        }
        state.data.categories.unshift({ name, badges: [] });
        newCategoryInput.value = '';
        persistDraft();
        renderManager();
        BadgeStore.showToast(`Created category "${name}".`, 'success');
    });

    // Raw JSON apply
    applyRawJsonBtn.addEventListener('click', () => {
        try {
            const parsed = BadgeStore.validateCollection(JSON.parse(rawJsonTextarea.value));
            state.data = parsed;
            persistDraft();
            renderManager();
            BadgeStore.showToast('Applied raw JSON changes.', 'success');
        } catch (err) {
            BadgeStore.showToast(`Invalid JSON: ${err.message}`, 'error');
        }
    });

    // Export / Download helpers
    function triggerDownload(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    downloadJsonBtn.addEventListener('click', () => {
        const json = BadgeStore.formatCollectionJson(state.data);
        triggerDownload(new Blob([json], { type: 'application/json' }), 'badges.json');
        BadgeStore.showToast('Downloaded badges.json', 'success');
    });

    downloadImagesBtn.addEventListener('click', () => {
        if (state.mediaMap.size === 0) return;
        let idx = 0;
        for (const [path, entry] of state.mediaMap.entries()) {
            const filename = path.split('/').pop();
            setTimeout(() => triggerDownload(entry.blob, filename), idx * 180);
            idx++;
        }
        BadgeStore.showToast(`Downloading ${state.mediaMap.size} image(s) for Badges/ folder.`, 'success');
    });

    copyJsonBtn.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(BadgeStore.formatCollectionJson(state.data));
            BadgeStore.showToast('Copied badges.json to clipboard.', 'success');
        } catch {
            rawJsonTextarea.select();
            BadgeStore.showToast('Clipboard blocked — copy from the Raw JSON panel below.', 'error');
        }
    });

    // Direct save to repo folder via File System Access API
    saveFolderBtn.addEventListener('click', async () => {
        if (!('showDirectoryPicker' in window)) {
            BadgeStore.showToast('Your browser does not support direct folder saving. Use Download instead.', 'error');
            return;
        }
        try {
            const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });

            // Write new image files into Badges/ subfolder
            if (state.mediaMap.size > 0) {
                const badgesDir = await dirHandle.getDirectoryHandle('Badges', { create: true });
                for (const [path, entry] of state.mediaMap.entries()) {
                    const filename = path.split('/').pop();
                    const fileHandle = await badgesDir.getFileHandle(filename, { create: true });
                    const writable = await fileHandle.createWritable();
                    await writable.write(entry.blob);
                    await writable.close();
                }
            }

            // Write badges.json at repo root
            const jsonHandle = await dirHandle.getFileHandle('badges.json', { create: true });
            const jsonWritable = await jsonHandle.createWritable();
            await jsonWritable.write(BadgeStore.formatCollectionJson(state.data));
            await jsonWritable.close();

            // Clear draft and refresh remote snapshot
            await BadgeStore.clearDraft();
            state.mediaMap.clear();
            state.remoteData = BadgeStore.validateCollection(state.data);
            state.isDirty = false;
            renderSyncState();
            renderManager();
            renderRawJson();
            BadgeStore.showToast('Saved badges.json and new images directly to repo folder!', 'success');
        } catch (err) {
            if (err && err.name === 'AbortError') return;
            console.error(err);
            BadgeStore.showToast(`Could not save to folder: ${err.message}`, 'error');
        }
    });

    resetDraftBtn.addEventListener('click', async () => {
        if (!confirm('Discard all local changes and reload from badges.json?')) return;
        await BadgeStore.clearDraft();
        BadgeStore.showToast('Reset to badges.json.', 'success');
        await init();
    });

    async function init() {
        try {
            const loaded = await BadgeStore.loadCollection(BASE_PATH);
            state.data = loaded.data;
            state.remoteData = loaded.remoteData;
            state.remoteHash = loaded.remoteHash;
            state.mediaMap = loaded.mediaMap;
            state.isDirty = loaded.isDirty;

            renderSyncState();
            renderManager();
            renderRawJson();
        } catch (err) {
            console.error(err);
            managerListEl.innerHTML = `
                <div class="empty-state">
                    <h2>Could not load badges.json</h2>
                    <p>Please open this page through a local server (such as VS Code Live Server on port 5501) so the browser can read <code>badges.json</code>.</p>
                </div>
            `;
        }
    }

    async function sha256Hex(text) {
        if (!window.crypto || !window.crypto.subtle) {
            throw new Error('Secure Web Crypto API requires HTTPS or localhost.');
        }
        const bytes = new TextEncoder().encode(text);
        const digest = await window.crypto.subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(digest))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
    }

    async function unlockConfig() {
        authGateEl.classList.add('hidden');
        authProtectedEl.classList.remove('hidden');
        if (!initialized) {
            initialized = true;
            await init();
        }
    }

    function lockConfig() {
        sessionStorage.removeItem(AUTH_SESSION_KEY);
        authPasswordInput.value = '';
        authErrorEl.textContent = '';
        authProtectedEl.classList.add('hidden');
        authGateEl.classList.remove('hidden');
        authPasswordInput.focus();
    }

    if (lockBtn) {
        lockBtn.addEventListener('click', lockConfig);
    }

    authFormEl.addEventListener('submit', async (e) => {
        e.preventDefault();
        const entered = authPasswordInput.value;
        authErrorEl.textContent = '';
        try {
            const hash = await sha256Hex(entered);
            if (hash === CONFIG_PASSWORD_HASH) {
                sessionStorage.setItem(AUTH_SESSION_KEY, CONFIG_PASSWORD_HASH);
                await unlockConfig();
            } else {
                authErrorEl.textContent = 'Incorrect password.';
                authPasswordInput.select();
            }
        } catch (err) {
            authErrorEl.textContent = err.message;
        }
    });

    if (sessionStorage.getItem(AUTH_SESSION_KEY) === CONFIG_PASSWORD_HASH) {
        unlockConfig();
    } else {
        authPasswordInput.focus();
    }
})();
