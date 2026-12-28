/* Debugger release checker 1.0.1 | 2026-12-27 | ShavedW00kie | BSD-3-Clause
 * Embed separately in the strict host. Call once per host to get check().
 * Pin both values as build constants. No arguments means no I/O.
 * Show result.message via textContent in settings. Never use it as code.
 */
function createDebuggerCheck(trustedOrigin, manifestURL) {
    "use strict";
    const local = Object.freeze({"moduleId": "userscript-debugger-module", "schema": 1, "version": "1.0.6", "sha256": "ef8d719f6ebcfbd84122010a3e4f97ac51c0eb4b40c33835ce8b553a875fe32c"});
    const key = "tw:debug:release:1:" + manifestURL;
    let pending, memory, retryAt = 0;
    const version = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
    function valid(m) {
        return m && typeof m === "object" && Object.keys(m).sort().join() === "moduleId,schema,sha256,version" &&
            m.schema === 1 && m.moduleId === local.moduleId &&
            typeof m.version === "string" && version.test(m.version) &&
            typeof m.sha256 === "string" && /^[a-f0-9]{64}$/.test(m.sha256);
    }
    function describe(m, storage) {
        const a = m.version.split(".").map(Number), b = local.version.split(".").map(Number);
        const order = a[0]-b[0] || a[1]-b[1] || a[2]-b[2];
        const status = a[0] !== b[0] ? "incompatible" : order > 0 ? "newer" :
            order < 0 ? "older" : m.sha256 === local.sha256 ? "equal" : "conflict";
        return {status, version:m.version, storage, message:
            (status === "newer" ? "Debugger " + m.version + " is available. Check for a tested host update." :
             status === "conflict" ? "Debugger digest mismatch. Review the release." : "") +
            (storage === "memory" ? " Release cache is temporary." : "")};
    }
    function stores() {
        const list = [];
        try {
            if (typeof PDA_storage !== "undefined" && PDA_storage.getMany && PDA_storage.setMany)
                list.push(["PDA", async () => (await PDA_storage.getMany([key]))[key], v => PDA_storage.setMany({[key]:v})]);
        } catch (_) {}
        try {
            if (typeof GM !== "undefined" && GM.getValue && GM.setValue)
                list.push(["GM", () => GM.getValue(key), v => GM.setValue(key,v)]);
            if (typeof GM_getValue === "function" && typeof GM_setValue === "function")
                list.push(["GM", () => GM_getValue(key), v => GM_setValue(key,v)]);
        } catch (_) {}
        list.push(["browser", () => localStorage.getItem(key), v => localStorage.setItem(key,v)]);
        return list;
    }
    function fresh(c) {
        return c && Number.isSafeInteger(c.at) && c.at <= Date.now() &&
            Date.now()-c.at < 86400000 && valid(c.meta);
    }
    // Limit decoded transfers even when the server omits Content-Length.
    async function smallJSON(response) {
        if (!response.body?.getReader || typeof TextDecoder !== "function") return null;
        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8", {fatal:true});
        let bytes = 0, raw = "", done = false;
        try {
            for (;;) {
                const part = await reader.read();
                if (part.done) { done = true; return raw + decoder.decode(); }
                bytes += part.value.byteLength;
                if (bytes > 2048) return null;
                raw += decoder.decode(part.value, {stream:true});
            }
        } finally {
            if (!done) try { await reader.cancel(); } catch (_) {}
            reader.releaseLock();
        }
    }
    async function run() {
        if (!trustedOrigin || !manifestURL) return {status:"disabled"};
        let url;
        try { url = new URL(manifestURL); } catch (_) { return {status:"invalid"}; }
        if (url.protocol !== "https:" || url.origin !== trustedOrigin || url.username || url.password ||
            url.href !== manifestURL || /[?#]/.test(manifestURL)) return {status:"invalid"};
        if (fresh(memory)) return describe(memory.meta,memory.store);
        if (Date.now() < retryAt) return {status:"unavailable"};
        const adapters = stores();
        for (const [store,read] of adapters) {
            try {
                const raw = await read();
                if (typeof raw !== "string" || raw.length > 2048) continue;
                const c = JSON.parse(raw);
                if (fresh(c)) {
                    memory = {...c,store};
                    return describe(c.meta,store);
                }
            } catch (_) { /* next store */ }
        }
        retryAt = Date.now()+300000;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(),8000);
        try {
            const r = await fetch(url.href, {credentials:"omit", redirect:"error", referrerPolicy:"no-referrer",
                cache:"no-store", signal:controller.signal, headers:{Accept:"application/json"}});
            if (!r.ok || r.redirected || r.url !== url.href ||
                !/^application\/json(?:;|$)/i.test(r.headers.get("content-type") || "") ||
                Number(r.headers.get("content-length")) > 2048) return {status:"invalid"};
            const raw = await smallJSON(r);
            if (raw === null || raw.length > 2048) return {status:"invalid"};
            let meta;
            try { meta = JSON.parse(raw); } catch (_) { return {status:"invalid"}; }
            if (!valid(meta)) return {status:"invalid"};
            const c = {at:Date.now(),meta};
            memory = {...c,store:"memory"};
            for (const [store,,write] of adapters) {
                try {
                    if (await write(JSON.stringify(c)) === false) continue;
                    memory.store = store;
                    break;
                } catch (_) { /* next store */ }
            }
            return describe(meta,memory.store);
        } finally { clearTimeout(timer); }
    }
    return function check(statusNode = null) {
        if (!pending) pending = run().catch(() => ({status:"unavailable"})).finally(() => { pending = null; });
        if (!statusNode) return pending;
        return pending.then(result => {
            if (statusNode.isConnected) statusNode.textContent = result.message || "";
            return result;
        });
    };
}
