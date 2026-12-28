(function (global) {
    const DRAFT_KEY = 'badges_collection_draft_v1';
    const BASE_HASH_KEY = 'badges_collection_base_hash_v1';
    const DB_NAME = 'badges_uploaded_media_v1';
    const STORE_NAME = 'files';

    function openMediaDB() {
        return new Promise((resolve, reject) => {
            if (!('indexedDB' in global)) {
                resolve(null);
                return;
            }
            const req = indexedDB.open(DB_NAME, 1);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME);
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    async function saveMediaFile(path, fileOrBlob) {
        const db = await openMediaDB();
        if (!db) return;
        return new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).put(
                { blob: fileOrBlob, name: fileOrBlob.name || path.split('/').pop(), type: fileOrBlob.type || '' },
                path
            );
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }

    async function getAllMedia() {
        const db = await openMediaDB();
        if (!db) return new Map();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const keysReq = store.getAllKeys();
            const valsReq = store.getAll();
            tx.oncomplete = () => {
                const map = new Map();
                const keys = keysReq.result || [];
                const vals = valsReq.result || [];
                keys.forEach((key, i) => {
                    map.set(key, vals[i]);
                });
                resolve(map);
            };
            tx.onerror = () => reject(tx.error);
        });
    }

    async function deleteMediaFile(path) {
        const db = await openMediaDB();
        if (!db) return;
        return new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).delete(path);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }

    async function clearAllMedia() {
        const db = await openMediaDB();
        if (!db) return;
        return new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).clear();
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }

    function simpleHash(str) {
        let h = 2166136261;
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return (h >>> 0).toString(16);
    }

    function validateCollection(data) {
        if (!data || typeof data !== 'object' || !Array.isArray(data.categories)) {
            throw new Error('Invalid badges.json format: expected an object with a "categories" array.');
        }
        return {
            title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : "Tejas' Badges",
            categories: data.categories
                .filter((cat) => cat && typeof cat.name === 'string' && cat.name.trim())
                .map((cat) => ({
                    name: cat.name.trim(),
                    badges: Array.isArray(cat.badges)
                        ? cat.badges
                            .filter((b) => b && typeof b.src === 'string' && b.src.trim())
                            .map((b) => ({
                                src: b.src.trim(),
                                alt: typeof b.alt === 'string' && b.alt.trim() ? b.alt.trim() : prettifyBadgeName(b.src)
                            }))
                        : []
                }))
        };
    }

    async function fetchRemoteCollection(basePath) {
        const url = `${basePath}badges.json?t=${Date.now()}`;
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) {
            throw new Error(`Failed to load badges.json (${res.status})`);
        }
        const rawText = await res.text();
        const parsed = validateCollection(JSON.parse(rawText));
        return { data: parsed, hash: simpleHash(JSON.stringify(parsed)) };
    }

    function getDraft() {
        try {
            const raw = localStorage.getItem(DRAFT_KEY);
            if (!raw) return null;
            return validateCollection(JSON.parse(raw));
        } catch {
            return null;
        }
    }

    function saveDraft(data, baseHash) {
        const clean = validateCollection(data);
        localStorage.setItem(DRAFT_KEY, JSON.stringify(clean));
        if (baseHash) {
            localStorage.setItem(BASE_HASH_KEY, baseHash);
        }
        return clean;
    }

    async function clearDraft() {
        localStorage.removeItem(DRAFT_KEY);
        localStorage.removeItem(BASE_HASH_KEY);
        await clearAllMedia();
    }

    async function loadCollection(basePath = './') {
        const remote = await fetchRemoteCollection(basePath);
        const draft = getDraft();
        const savedBaseHash = localStorage.getItem(BASE_HASH_KEY);
        const mediaMap = await getAllMedia();

        // If draft matches the current remote JSON (or remote wasn't changed underneath), respect draft.
        const isDirty = Boolean(draft && JSON.stringify(draft) !== JSON.stringify(remote.data));
        const activeData = isDirty ? draft : remote.data;
        const staleRemote = Boolean(isDirty && savedBaseHash && savedBaseHash !== remote.hash);

        return {
            data: activeData,
            remoteData: remote.data,
            remoteHash: remote.hash,
            isDirty,
            staleRemote,
            mediaMap
        };
    }

    function isExternalUrl(src) {
        return /^(https?:|data:|blob:)/i.test(src);
    }

    function resolveBadgeSrc(src, basePath, mediaMap, objectUrlCache) {
        if (isExternalUrl(src)) return src;
        if (mediaMap && mediaMap.has(src)) {
            if (objectUrlCache && objectUrlCache.has(src)) {
                return objectUrlCache.get(src);
            }
            const entry = mediaMap.get(src);
            const url = URL.createObjectURL(entry.blob);
            if (objectUrlCache) {
                objectUrlCache.set(src, url);
            }
            return url;
        }
        return `${basePath}${src}`;
    }

    function findCategoryIndex(categories, categoryName) {
        const target = categoryName.trim().toLowerCase();
        return categories.findIndex((c) => c.name.trim().toLowerCase() === target);
    }

    function addBadgesToCollection(data, items) {
        const next = validateCollection(data);
        // Group incoming items by normalized category name while preserving batch order
        const existingGroups = new Map();
        const newCategories = [];
        const newCategoryMap = new Map();

        for (const item of items) {
            const catName = item.category.trim();
            if (!catName) continue;
            const badge = { src: item.src.trim(), alt: item.alt.trim() || prettifyBadgeName(item.src) };
            const existingIdx = findCategoryIndex(next.categories, catName);
            if (existingIdx !== -1) {
                if (!existingGroups.has(existingIdx)) {
                    existingGroups.set(existingIdx, []);
                }
                existingGroups.get(existingIdx).push(badge);
            } else {
                const key = catName.toLowerCase();
                if (!newCategoryMap.has(key)) {
                    const catObj = { name: catName, badges: [] };
                    newCategoryMap.set(key, catObj);
                    newCategories.push(catObj);
                }
                newCategoryMap.get(key).badges.push(badge);
            }
        }

        // Prepend new badges to the LEFT side of existing categories
        for (const [idx, badges] of existingGroups.entries()) {
            next.categories[idx].badges = [...badges, ...next.categories[idx].badges];
        }

        // Prepend new categories at the top so they appear immediately in the collection
        if (newCategories.length > 0) {
            next.categories = [...newCategories, ...next.categories];
        }

        return {
            data: next,
            updatedExistingCount: existingGroups.size,
            createdCategoriesCount: newCategories.length
        };
    }

    function sanitizeFilename(name) {
        const parts = name.split('.');
        const ext = parts.length > 1 ? '.' + parts.pop().toLowerCase().replace(/[^a-z0-9]/g, '') : '';
        const base = parts.join('.')
            .trim()
            .replace(/\s+/g, '-')
            .replace(/[^a-zA-Z0-9._-]/g, '')
            .replace(/-+/g, '-');
        return `${base || 'badge'}${ext}`;
    }

    function prettifyBadgeName(filename) {
        const clean = filename.split('/').pop().split('?')[0].replace(/\.[^.]+$/, '');
        return clean
            .replace(/[_-]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .replace(/\b\w/g, (ch) => ch.toUpperCase()) || 'Badge';
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getTotalBadges(data) {
        return (data.categories || []).reduce((sum, cat) => sum + (cat.badges ? cat.badges.length : 0), 0);
    }

    function formatCollectionJson(data) {
        return JSON.stringify(validateCollection(data), null, 2) + '\n';
    }

    function showToast(message, type = 'info') {
        let container = document.getElementById('toastContainer');
        if (!container) {
            container = document.createElement('div');
            container.id = 'toastContainer';
            container.className = 'toast-container';
            document.body.appendChild(container);
        }
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;
        container.appendChild(toast);
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transition = 'opacity 0.25s ease';
            setTimeout(() => toast.remove(), 260);
        }, 3200);
    }

    global.BadgeStore = {
        loadCollection,
        fetchRemoteCollection,
        validateCollection,
        getDraft,
        saveDraft,
        clearDraft,
        saveMediaFile,
        getAllMedia,
        deleteMediaFile,
        clearAllMedia,
        resolveBadgeSrc,
        isExternalUrl,
        findCategoryIndex,
        addBadgesToCollection,
        sanitizeFilename,
        prettifyBadgeName,
        escapeHtml,
        getTotalBadges,
        formatCollectionJson,
        showToast
    };
})(window);
