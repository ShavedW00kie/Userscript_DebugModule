/**
 * File: userscript-debugger-module.js
 * Version: 1.0.6
 * 2026-12-27: explicit local recorder for active Torn pages only. API Master
 * Codex 1.0.1 and Usage Guide 1.0.1 reviewed, OpenAPI 6.29.2. No endpoints.
 * Host reference: Donation UI 1.4, in-game support in host settings only.
 * showRecorder() opens controls and returns success. Start is a trusted click.
 * Copy JSON/CSV after Stop. Rows are observations. Only human-confirmed
 * entries appear in Rounds CSV. No assumption about undocumented schemas.
 * 500 recent observations + 500 confirmed rounds per instance. Clear records
 * separately from Clear logs. Blur/navigation/hide stops active collection.
 * Fetch clone cap 64 KiB, text XHR/WS cap 65,536 code units, object traversal
 * budgets below. Only allowlisted numbers, flags and categories are retained.
 * Inspecting a running page may miss earlier/cached calls and isolated worlds.
 * Use only on your focused Torn page. No secrets, private pages or form data.
 * Host may grant unsafeWindow to reach page APIs. No runtime remote code.
 * Module ID: userscript-debugger-module
 * 2026-12-12: preserve named counters, filter private fields before clipping,
 * stop on focus loss or detach, batch watch paints and isolate debugger UI.
 * In memory only. No independent page matches, storage or outbound requests.
 * Send reviewed event names, numeric counts/statuses and route templates only.
 * Never supply page text, raw responses, secrets, proxies or personal data.
 * Filters cannot identify arbitrary prose or private application identifiers.
 * Structural selectors are best effort. Review reports before sharing.
 * Limits below count UTF-16 units. Copy includes all retained entries.
 * Sample up to 8 changes per delivery, retain 40. Re-pick after replacement.
 * Host owns settings, donations and teardown. If GM_info.script.name is
 * unavailable use the literal host name. Bind once per mounted settings row.
 * Keep the toggle and Copy Logs to Clipboard beside the support controls.
 * Frozen API, original calls unchanged. log(message, level="INFO"), info/warn/error(message), clear(),
 * stopInspection() and destroy() return undefined. toggleView() returns
 * visibility. inspect(), inspectElement(node) and watchElement(node=selection)
 * return success booleans. getInspectionReport() returns plain text.
 * copy(button=null) and copyInspection(button=null) resolve to booleans.
 * Only use inspection on the page the user opened and is actively viewing.
 * Blur ends selection. Stop watch retains only selection lifecycle tracking.
 * Clipboard fallback briefly creates a read-only textarea in the page.
 * Reserved count labels are literal only as keys. Other ambiguous credential-
 * shaped names get distinct masked labels. No raw headers or stack traces.
 * Advanced Modular Userscript Debugger with DOM inspector and activity recorder
 * Author: ShavedW00kie (Torn: ThaWookie [2954173] )
 * Namespace: https://github.com/ShavedW00kie/
 * Target: Embedded inside a Torn.com userscript IIFE (desktop and TornPDA).
 * License: BSD-3-Clause
 *
 * Copyright (c) 2026 ShavedW00kie
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 * 1. Redistributions of source code must retain the above copyright notice,
 *    this list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the documentation
 *    and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software
 *    without specific prior written permission.
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
 * AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
 * IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
 * ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE
 * LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
 * CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
 * SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
 * INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
 * CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
 * ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
 * POSSIBILITY OF SUCH DAMAGE.
 *
 * Integration inside the host userscript's IIFE, AFTER this function definition:
 *   const MyDebug = initializeModularDebugger(GM_info.script.name);
 *   MyDebug.log("Ready");
 *   bugButton.addEventListener("click", () => MyDebug.toggleView());
 *   copyButton.addEventListener("click", function () { void MyDebug.copy(this); });
 *   // Optional: MyDebug.showRecorder() opens a separate view.
 *   // MyDebug.inspect(), MyDebug.inspectElement(element),
 *   // MyDebug.watchElement(element), MyDebug.stopInspection(), MyDebug.destroy().
 *
 * This file is a source module, not an independently installable userscript.
 * The host userscript supplies its own ==UserScript== metadata and IIFE.
 */
function initializeModularDebugger(scriptNamespace) {
    "use strict";
    if (scriptNamespace === undefined) scriptNamespace = "App";


    const randomId = (() => {
        try {
            if (typeof crypto !== "undefined" && crypto.randomUUID) {
                return crypto.randomUUID().replace(/-/g, "");
            }
        } catch (_) { /* WebView fallback. */ }
        return Math.random().toString(36).slice(2) + Date.now().toString(36);
    })();
    const id = `tw-debug-${randomId}`;
    const LIMITS = Object.freeze({
        buffer: (10 * 1024 * 1024) - (900 * 1024),
        entry: 64 * 1024,
        renderEntries: 180,
        renderChars: 128 * 1024,
        report: 15000,
        html: 6000,
        parents: 6,
        children: 12,
        nodes: 65,
        mutations: 40
    });
    const state = {
        logs: [], head: 0, length: 0, destroyed: false, 
        controls: new Map(), frames: new Set(), statuses: new Map(), resizeObserver: null,
        root: null, logArea: null, inspector: null, inspectorText: null,
        style: null, statusBar: null, highlight: null,
        panelMode: "logs", selected: null, picking: false,
        watching: false, changeLog: [],
        observer: null, parentObserver: null, uiObserver: null,
        observedBody: null, renderPending: false,
        pendingMutations: 0, mutationLogPending: false,
        viewportListeners: false, highlightPending: false
    };
    const SENSITIVE = /(?:key$|headers?|^email$|^chat$|^passphrase$|^fullName$|^phone$|^address$|payload|postdata|requestbody|response(?!Status|Time|Code|Count)|body$|private|^form|formData|value$|^text$|pageText|innerText|textContent|html|stack|url|href|query|^data$|api[_-]?key|apikey|token|auth|authorization|cookie|secret|passwd|password|csrf|session|bearer|credential|client[_-]?secret|refresh[_-]?token|access[_-]?token)/i;
    const SAFE_ATTRIBUTES = new Set([
        "id", "class", "role", "type", "aria-expanded",
        "aria-hidden", "data-testid", "data-test", "data-role", "data-state"
    ]);

    /* ---------- Redacted, bounded logging ---------- */
    const counters = new Set(["outsideContainer", "comparisonErrors"]);
    const namespace = typeof scriptNamespace === "string" ? redact(scriptNamespace) : "App";
    function redact(value) {
        const text = String(value);
        // Drop whole credential-bearing lines, including multi-cookie tails.
        // Match each assignment name once even on long repeated input.
        const clean = /[:=]|\b(?:bearer|basic|apikey)\s/i.test(text) ?
            text.split(/\r?\n/).map(line => {
                if (/\b(?:bearer|basic|apikey)\s|\b(?:api\s+key|access\s+token|client\s+secret)\s*[:=]/i.test(line)) return "[REDACTED]";
                const assignment = /(?:^|[^\w-])([\w-]+)["']?\s*[:=]/g;
                let match;
                while ((match = assignment.exec(line))) {
                    if (SENSITIVE.test(match[1])) return "[REDACTED]";
                    assignment.lastIndex--; // Reuse the delimiter for chained assignments.
                }
                return line;
            }).join("\n") : text;
        return clean
            .replace(/(?:[a-z][\w+.-]{0,20}:\/\/|\/\/|(?:^|\s)\/[^\s?]*[?#]|\?\w+=|\b(?:data|javascript|mailto):)[^\s]*/gi, "[URL OMITTED]")
            .replace(/(^|[^A-Za-z0-9])[A-Za-z0-9]{16}(?![A-Za-z0-9])/g, "$1[POSSIBLE KEY REDACTED]");
    }
    function fieldName(result, key) {
        const base = counters.has(key) ? key : trim(redact(key), 160);
        let name = base;
        for (let i = 2; Object.prototype.hasOwnProperty.call(result, name); i++) name = base + "#" + i;
        return name;
    }

    // Does not call getters or toJSON. Proxies can still execute traps; never
    // deliberately pass hostile proxies to an in-process diagnostic function.
    function safeSerialize(value) {
        let remaining = 240;
        const path = new WeakSet();
        function visit(item, depth) {
            if (--remaining < 0) return "[Traversal limit]";
            if (typeof item === "string") return trim(redact(item), 8192);
            if (typeof item === "number" && /^\d{16}$/.test(String(item))) return "[POSSIBLE KEY REDACTED]";
            if (item === null || typeof item === "boolean" || typeof item === "number") return item;
            if (typeof item === "undefined") return "[undefined]";
            if (typeof item === "bigint" || typeof item === "symbol") return redact(item);
            if (typeof item === "function") return "[Function]";
            if (path.has(item)) return "[Circular]";
            if (depth >= 5) return "[Depth limit]";
            path.add(item);
            try {
                const result = Object.create(null);
                let count = 0;
                // Lazy stack formatting can invoke custom message/name getters.
                if (item instanceof Error) {
                    for (const key of ["name", "message"]) {
                        const d = Object.getOwnPropertyDescriptor(item, key);
                        result[key] = d && "value" in d ? visit(d.value, depth + 1) : "[Unavailable/accessor]";
                    }
                    result.stack = "[REDACTED]";
                }
                if (typeof Node === "function" && item instanceof Node) return "[DOM omitted]";
                // for-in permits early exit without allocating Object.keys for
                // every property. Reflection itself is not a hard time limit.
                for (const key in item) {
                    if (!Object.prototype.hasOwnProperty.call(item, key)) continue;
                    if (++count > 40 || remaining <= 0) { result["[Truncated]"] = true; break; }
                    const descriptor = Object.getOwnPropertyDescriptor(item, key);
                    if (item instanceof Error && ["name", "message", "stack"].includes(key)) continue;
                    result[fieldName(result, key)] = SENSITIVE.test(key) ? "[REDACTED]"
                        : descriptor && "value" in descriptor ? visit(descriptor.value, depth + 1) : "[Accessor omitted]";
                }
                return result;
            } catch (_) { return "[Unserializable]"; }
            finally { path.delete(item); }
        }
        try {
            if (typeof value === "string") return trim(redact(value), LIMITS.entry);
            return JSON.stringify(visit(value, 0));
        } catch (_) { return "[Unserializable]"; }
    }
    function scheduleFrame(callback) {
        if (state.destroyed) return;
        if (typeof requestAnimationFrame !== "function") { callback(); return; }
        const handle = requestAnimationFrame(() => {
            state.frames.delete(handle);
            if (!state.destroyed) callback();
        });
        state.frames.add(handle);
    }
    function trim(text, max) {
        text = String(text);
        return text.length > max ? `${text.slice(0, Math.max(0, max - 17))}[TRUNCATED]` : text;
    }
    function log(message, level = "INFO") {
        if (state.destroyed) return;
        const label = typeof level === "string" && /^(INFO|WARN|ERROR|DEBUG)$/i.test(level) ? level.toUpperCase() : "INFO";
        const timestamp = new Date().toISOString();
        const entry = trim(`[${timestamp}] [${label}] ${safeSerialize(message)}`, LIMITS.entry);
        const size = entry.length + 1;
        while (state.head < state.logs.length && state.length + size > LIMITS.buffer) {
            state.length -= state.logs[state.head].length + 1;
            state.logs[state.head++] = null; // Release pruned strings immediately.
        }
        if (state.head > 2048) { state.logs = state.logs.slice(state.head); state.head = 0; }
        state.logs.push(entry);
        state.length += size;
        queueRender();
    }
    const info = message => log(message, "INFO");
    const warn = message => log(message, "WARN");
    const error = message => log(message, "ERROR");
    function clear() {
        state.logs.length = 0;
        state.head = 0;
        state.length = 0;
        renderLogs();
    }
    function queueRender() {
        if (!state.logArea || !state.root || state.root.hidden || state.panelMode !== "logs") return;
        if (state.renderPending) return;
        state.renderPending = true;
        scheduleFrame(() => { state.renderPending = false; renderLogs(); });
    }
    function renderLogs() {
        if (state.destroyed || !state.root || state.root.hidden || !state.logArea || !state.logArea.isConnected || state.panelMode !== "logs") return;
        const subset = [];
        let chars = 0;
        for (let i = state.logs.length - 1; i >= state.head && subset.length < LIMITS.renderEntries; i--) {
            if (chars + state.logs[i].length + 1 > LIMITS.renderChars) break;
            subset.unshift(state.logs[i]); chars += state.logs[i].length + 1;
        }
        const skipped = state.logs.length - state.head - subset.length;
        state.logArea.textContent = (skipped ? `[${skipped} earlier entries retained for copying]\n` : "") + subset.join("\n");
        state.logArea.scrollTop = state.logArea.scrollHeight;
    }

    /* ---------- Clipboard (Tampermonkey, TornPDA, browser) ---------- */
    function copyFallback(text) {
        if (!document.body) return false;
        const input = document.createElement("textarea");
        const previousFocus = document.activeElement;
        const selection = typeof window.getSelection === "function" ? window.getSelection() : null;
        const ranges = [];
        if (selection) for (let i = 0; i < selection.rangeCount; i++) ranges.push(selection.getRangeAt(i).cloneRange());
        let caret = null;
        try { if (previousFocus && typeof previousFocus.selectionStart === "number") caret = [previousFocus.selectionStart, previousFocus.selectionEnd, previousFocus.selectionDirection]; } catch (_) {}
        markUI(input);
        input.value = text;
        input.readOnly = true;
        input.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;z-index:-1";
        try {
            document.body.appendChild(input);
            input.focus();
            input.select();
            input.setSelectionRange(0, text.length);
            return Boolean(document.execCommand("copy"));
        } catch (_) { return false; }
        finally {
            input.remove();
            try { if (previousFocus && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
                if (caret) previousFocus.setSelectionRange(...caret);
                else if (selection) { selection.removeAllRanges(); ranges.forEach(range => selection.addRange(range)); } } catch (_) { /* Non-focusable element. */ }
        }
    }
    async function writeClipboard(text) {
        try {
            if (typeof GM_setClipboard === "function") {
                if (await Promise.resolve(GM_setClipboard(text, "text")) !== false) return true;
            }
        } catch (_) { /* Try modern manager. */ }
        try {
            if (typeof GM !== "undefined" && typeof GM.setClipboard === "function") {
                if (await GM.setClipboard(text, "text") !== false) return true;
            }
        } catch (_) { /* Try browser APIs. */ }
        try {
            if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
                return true;
            }
        } catch (_) { /* Restricted WebView. */ }
        return active() && copyFallback(text);
    }
    function showCopyResult(button, result) {
        if (state.destroyed || !button || !button.isConnected) return;
        let saved = state.statuses.get(button);
        if (saved) clearTimeout(saved.timer);
        else saved = { nodes: Array.from(button.childNodes), timer: null };
        button.textContent = result;
        // This timer is only UI feedback, never element discovery or polling.
        saved.timer = setTimeout(() => {
            button.replaceChildren(...saved.nodes);
            state.statuses.delete(button);
        }, 1300);
        state.statuses.set(button, saved);
    }
    async function copy(button = null) {
        if (!active()) return false;
        const text = state.logs.slice(state.head).join("\n");
        if (!text) { showCopyResult(button, "Empty"); return false; }
        const success = await writeClipboard(text);
        showCopyResult(button, success ? "Copied!" : "Failed");
        if (!success) warn("Clipboard unavailable. Open debugger to select and copy manually.");
        return success;
    }

    /* ---------- Safe DOM descriptions ---------- */
    function isElement(node) { return Boolean(node && node.nodeType === 1 && node.tagName); }
    function tag(node) { return isElement(node) ? redact(node.tagName.toLowerCase()) : "(none)"; }
    function safeToken(name) {
        return /^[\w-]+$/.test(name) && !SENSITIVE.test(name) && redact(name) === name;
    }
    function firstChildren(element) {
        const list = [];
        for (let child = element.firstElementChild; child && list.length < LIMITS.children; child = child.nextElementSibling) {
            if (!isOurUI(child)) list.push(child);
        }
        return list;
    }
    function describe(node) {
        if (!isElement(node) || isOurUI(node)) return "(none)";
        let text = tag(node);
        const nodeId = node.getAttribute("id");
        if (nodeId && safeToken(nodeId)) text += `#${trim(redact(nodeId), 50)}`;
        const classes = [];
        for (const name of node.classList || []) {
            if (safeToken(name)) classes.push(name);
            if (classes.length === 3) break;
        }
        if (classes.length) text += "." + classes.map(name => trim(redact(name), 48)).join(".");
        return trim(text, 180);
    }
    function selectorSegment(node) {
        if (!isElement(node)) return "";
        const nodeId = node.getAttribute("id");
        if (nodeId && /^[A-Za-z_][\w-]{0,60}$/.test(nodeId) && safeToken(nodeId)) {
            return `#${nodeId}`;
        }
        let part = tag(node);
        const classNames = Array.from(node.classList || [])
            .filter(name => /^[A-Za-z_][\w-]{0,45}$/.test(name) && safeToken(name))
            .slice(0, 2);
        part += classNames.map(name => `.${name}`).join("");
        if (node.parentElement) {
            // Count previous siblings without copying or scanning the entire collection.
            let index = 1, repeated = false;
            for (let s = node.previousElementSibling; s; s = s.previousElementSibling)
                if (s.tagName === node.tagName) index++;
            if (index === 1) for (let s = node.nextElementSibling; s; s = s.nextElementSibling) {
                if (s.tagName === node.tagName) { repeated = true; break; }
            }
            if (index > 1 || repeated) part += ":nth-of-type(" + index + ")";
        }
        return part;
    }
    function makeSelector(element) {
        const segments = [];
        let current = element;
        for (let step = 0; step < LIMITS.parents && isElement(current); step++) {
            const segment = selectorSegment(current);
            segments.unshift(segment);
            if (segment.startsWith("#")) break;
            current = current.parentElement;
        }
        const selector = segments.join(" > ");
        if (selector.length > 500) return "(selector exceeds safe length)";
        if (redact(selector) !== selector) return "(selector omitted: possible credential)";
        return selector;
    }
    function safeAttributeText(element) {
        const result = [];
        if (!isElement(element)) return "";
        for (const attr of Array.from(element.attributes || [])) {
            if (!SAFE_ATTRIBUTES.has(attr.name) || SENSITIVE.test(attr.name)) continue;
            if (!attr.value.split(/\s+/).every(safeToken)) continue;
            if (attr.name !== "class" && /\s/.test(attr.value)) continue;
            result.push(`${attr.name}="${escapeHTML(trim(redact(attr.value), 90))}"`);
            if (result.length >= 8) break;
        }
        return result.length ? ` ${result.join(" ")}` : "";
    }
    function escapeHTML(value) {
        return String(value).replace(/[&<>"']/g, character => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
        })[character]);
    }
    function structuralHTML(element) {
        let budget = LIMITS.nodes;
        const skip = /^(script|style|noscript|template|iframe|object|embed)$/i;
        function recurse(node, depth) {
            if (!isElement(node) || budget-- <= 0) return "";
            const name = tag(node);
            const open = `<${name}${safeAttributeText(node)}>`;
            if (skip.test(name)) return `${open}[contents omitted]</${name}>`;
            if (depth >= 2) return `${open}[descendants omitted]</${name}>`;
            const kids = firstChildren(node);
            const nested = kids.map(child => recurse(child, depth + 1)).join("\n");
            const note = node.children.length > LIMITS.children ? "\n[additional children omitted]" : "";
            return `${open}${nested ? `\n${nested}${note}\n` : "[text omitted]"}</${name}>`;
        }
        return trim(recurse(element, 0), LIMITS.html);
    }
    function reactRootHint(element) {
        let node = element;
        for (let i = 0; i < LIMITS.parents && isElement(node); i++, node = node.parentElement) {
            const candidateId = node.getAttribute("id") || "";
            if (/^(?:react-root|root|__next)$/i.test(candidateId) || node.hasAttribute("data-reactroot")) {
                return `${describe(node)} (heuristic only)`;
            }
        }
        return "Not detected (does not rule out React)";
    }
    function getInspectionReport() {
        const element = state.selected;
        if (!active() || !isElement(element) || !element.isConnected) return "No element selected.";
        const ancestors = [];
        let ancestor = element.parentElement;
        for (let i = 0; i < LIMITS.parents && isElement(ancestor); i++, ancestor = ancestor.parentElement) {
            ancestors.push(`  ${i + 1}. ${describe(ancestor)}`);
        }
        const children = firstChildren(element)
            .map((child, index) => `  ${index + 1}. ${describe(child)}`);
        const page = typeof location !== "undefined" && /^(www\.)?torn\.com$/.test(location.hostname)
            ? location.hostname : "(origin omitted)";
        return trim([
            `DOM INSPECTION | ${redact(namespace)}`,
            `Time: ${new Date().toISOString()}`,
            `Page (path and query omitted): ${redact(page)}`,
            `Selected: ${describe(element)}`,
            `Connected: ${element.isConnected}`,
            `Selector (best effort): ${makeSelector(element)}`,
            `React container hint: ${reactRootHint(element)}`,
            `Parent chain:\n${ancestors.join("\n") || "  (none)"}`,
            `Immediate children (${element.children.length}):\n${children.join("\n") || "  (none)"}`,
            `Sibling context: previous=${describe(element.previousElementSibling)}, next=${describe(element.nextElementSibling)}`,
            `Structural preview (text nodes, form values, URLs and scripts omitted; review attributes before sharing):\n${structuralHTML(element)}`,
            `Recent observed mutations (${state.changeLog.length}):\n${state.changeLog.join("\n") || "  (none)"}`
        ].join("\n\n"), LIMITS.report);
    }

    /* ---------- On-demand DOM selection and mutation watch ---------- */
    function active() {
        return !state.destroyed && typeof document !== "undefined" && !document.hidden &&
            (typeof document.hasFocus !== "function" || document.hasFocus());
    }
    function markUI(node) { node.setAttribute("data-tw-debug-ui", ""); }
    function isOurUI(node) {
        if (node && node.nodeType === 3) node = node.parentElement;
        return Boolean(isElement(node) && ((node.closest && node.closest("[data-tw-debug-ui]")) ||
            (state.root && state.root.contains(node)) || node === state.highlight));
    }
    function leavePage() {
        if (state.selected || state.picking || state.panelMode === "inspect") stopInspection();
    }
    function onVisibility() { if (!active()) leavePage(); }
    function ensureHighlight() {
        if (state.destroyed || !state.selected || !state.root || state.root.hidden || state.panelMode !== "inspect") return null;
        if (state.highlight && state.highlight.isConnected) return state.highlight;
        if (!document.body) return null;
        const node = document.createElement("div");
        markUI(node);
        node.setAttribute("aria-hidden", "true");
        node.style.cssText = "position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #00dbff;box-shadow:0 0 0 1px #001e28;box-sizing:border-box;display:none";
        document.body.appendChild(node);
        state.highlight = node;
        return node;
    }
    function updateHighlight() {
        if (!active()) return;
        const marker = ensureHighlight();
        if (!marker) return;
        const node = state.selected;
        if (!isElement(node) || !node.isConnected || !state.root || state.root.hidden || state.panelMode !== "inspect") {
            marker.style.display = "none";
            return;
        }
        const rect = node.getBoundingClientRect();
        marker.style.display = "block";
        marker.style.top = `${rect.top}px`;
        marker.style.left = `${rect.left}px`;
        marker.style.width = `${rect.width}px`;
        marker.style.height = `${rect.height}px`;
    }
    function onViewportChanged() {
        if (state.destroyed || !state.selected || state.highlightPending || state.panelMode !== "inspect") return;
        state.highlightPending = true;
        scheduleFrame(() => {
            state.highlightPending = false;
            updateHighlight();
        });
    }
    function setViewportListeners(enable) {
        if (typeof window === "undefined" || enable === state.viewportListeners) return;
        state.viewportListeners = enable;
        const method = enable ? "addEventListener" : "removeEventListener";
        window[method]("blur", leavePage);
        window[method]("pagehide", leavePage);
        document[method]("visibilitychange", onVisibility);
        window[method]("scroll", onViewportChanged, true);
        window[method]("resize", onViewportChanged);
    }
    function removeHighlight() {
        if (state.highlight) { state.highlight.remove(); state.highlight = null; }
    }
    function updateInspector() {
        if (!state.inspectorText || !active() || state.panelMode !== "inspect") return;
        state.inspectorText.textContent = state.selected ? trim([
            `Selected: ${describe(state.selected)}`,
            `Parent: ${describe(state.selected.parentElement)}`,
            `Children: ${state.selected.children.length}`,
            `Selector: ${makeSelector(state.selected)}`,
            `Connected: ${state.selected.isConnected}`,
            `Watch: ${state.watching ? "ON" : "OFF"} | Changes: ${state.changeLog.length}`
        ].join("\n"), 1100) : "Tap Pick, then tap a Torn page element.\nNo page data is collected until inspection is used.";
        if (state.statusBar) state.statusBar.textContent = state.picking ? "PICK MODE: tap a page element or press Esc" : "Inspector idle";
        updateHighlight();
    }
    function suppressPickAction(event) {
        if (isOurUI(event.target)) return;
        event.stopImmediatePropagation();
        // Preserve the browser synthetic click needed for tap selection.
    }
    function onPickClick(event) {
        if (isOurUI(event.target)) return;
        // Capture before Torn/React click handlers so selecting a link does not navigate.
        event.preventDefault();
        event.stopImmediatePropagation();
        if (isElement(event.target)) inspectElement(event.target);
        stopPicker();
    }
    function onPickKey(event) {
        if (event.key === "Escape") {
            event.stopImmediatePropagation();
            event.preventDefault();
            stopPicker();
            updateInspector();
        }
    }
    function startPicker() {
        if (!active() || !state.root || !state.root.isConnected || state.root.hidden || state.picking) return;
        state.picking = true;
        document.addEventListener("click", onPickClick, true);
        ["pointerdown", "pointerup", "touchstart", "touchend", "mousedown", "mouseup"].forEach(type => document.addEventListener(type, suppressPickAction, { capture: true, passive: false }));
        document.addEventListener("keydown", onPickKey, true);
        updateInspector();
    }
    function stopPicker() {
        if (!state.picking) return;
        state.picking = false;
        document.removeEventListener("click", onPickClick, true);
        ["pointerdown", "pointerup", "touchstart", "touchend", "mousedown", "mouseup"].forEach(type => document.removeEventListener(type, suppressPickAction, true));
        document.removeEventListener("keydown", onPickKey, true);
        updateInspector();
    }
    function stopWatch() {
        if (state.observer) state.observer.disconnect();
        state.observer = null;
        state.watching = false;
        state.pendingMutations = 0;
        updateInspector();
    }
    function handleMutations(mutations) {
        if (!active()) { leavePage(); return; }
        if (!state.watching || !state.selected) return;
        const stamp = new Date().toISOString();
        let changed = 0;
        for (const mutation of mutations) {
            if (changed >= 8) break;
            if (isOurUI(mutation.target)) continue;
            if (mutation.type === "childList" &&
                Array.prototype.every.call(mutation.addedNodes, isOurUI) &&
                Array.prototype.every.call(mutation.removedNodes, isOurUI)) continue;
            const detail = mutation.type === "characterData" ? "text node changed (content omitted)" : mutation.type === "attributes"
                ? `attribute ${mutation.attributeName} on ${describe(mutation.target)}`
                : `childList (+${mutation.addedNodes.length}/-${mutation.removedNodes.length}) on ${describe(mutation.target)}`;
            state.changeLog.push(`[${stamp}] ${detail}`);
            changed++;
        }
        while (state.changeLog.length > LIMITS.mutations) state.changeLog.shift();
        if (changed) {
            state.pendingMutations += changed;
            if (!state.mutationLogPending) {
                state.mutationLogPending = true;
                scheduleFrame(() => {
                    state.mutationLogPending = false;
                    const count = state.pendingMutations;
                    state.pendingMutations = 0;
                    if (!active()) { leavePage(); return; }
                    if (count && state.watching) updateInspector();
                    if (count && state.watching) log(`DOM watch: ${count} sampled change(s) near ${describe(state.selected)}`, "DEBUG");
                });
            }
        }
        checkSelection();
    }
    function parentOf(node) {
        return node.parentNode || (node.nodeType === 11 ? node.host : null);
    }
    function checkSelection() {
        if (!state.selected) return;
        if (!active()) { leavePage(); return; }
        if (!state.selected.isConnected || isOurUI(state.selected)) {
            warn("DOM selection detached or replaced. Pick again.");
            stopInspection();
        } else if (state.ancestors.some((node, i) => node !==
            parentOf(i ? state.ancestors[i - 1] : state.selected))) {
            observeParents();
        }
    }
    function observeParents() {
        if (state.parentObserver) state.parentObserver.disconnect();
        state.ancestors = [];
        if (!state.selected || typeof MutationObserver === "undefined") return;
        state.parentObserver = new MutationObserver(records => {
            if (state.watching) handleMutations(records);
            else checkSelection();
        });
        for (let node = state.selected.parentNode; node; node = parentOf(node)) {
            state.ancestors.push(node);
            state.parentObserver.observe(node, { childList: true });
        }
    }
    function watchElement(element = state.selected) {
        if (!active() || !isElement(element) || isOurUI(element) || !element.isConnected || element === document.documentElement || element === document.body) {
            warn("DOM watch requires a specific element, not the document root/body.");
            return false;
        }
        if (typeof MutationObserver === "undefined") {
            warn("MutationObserver is unavailable in this WebView.");
            return false;
        }
        stopWatch();
        if (element !== state.selected && !inspectElement(element)) return false;
        state.changeLog.length = 0;
        // Observe the chosen subtree and direct child lists along its ancestor chain.
        state.observer = new MutationObserver(handleMutations);
        state.observer.observe(element, {
            attributes: true, childList: true, characterData: true, subtree: true,
            attributeFilter: ["class", "id", "role", "aria-expanded", "hidden", "disabled", "data-state"]
        });
        state.watching = true;
        info(`DOM watch enabled: ${describe(element)}`);
        updateInspector();
        return true;
    }
    function moveSelection(direction) {
        const selected = state.selected;
        if (!isElement(selected)) return;
        const next = direction === "parent" ? selected.parentElement : selected.firstElementChild;
        if (next && next !== document.body && next !== document.documentElement) inspectElement(next);
    }
    function inspectElement(element) {
        if (!active() || !isElement(element) || !element.isConnected || (element.ownerDocument && element.ownerDocument !== document) || isOurUI(element) || !ensureUI()) return false;
        if (state.watching && state.selected !== element) stopWatch();
        state.selected = element;
        observeParents();
        if (state.resizeObserver) state.resizeObserver.disconnect();
        if (typeof ResizeObserver === "function") {
            state.resizeObserver = new ResizeObserver(onViewportChanged);
            state.resizeObserver.observe(element);
        }
        state.changeLog.length = 0;
        showPanel("inspect");
        info(`DOM selected: ${describe(element)} | ${makeSelector(element)}`);
        return true;
    }
    function inspect() {
        if (!active() || !showPanel("inspect")) return false;
        startPicker();
        return true;
    }
    function stopInspection() {
        stopPicker();
        stopWatch();
        state.selected = null;
        if (state.parentObserver) state.parentObserver.disconnect();
        state.parentObserver = null;
        state.ancestors = [];
        if (state.resizeObserver) state.resizeObserver.disconnect();
        state.resizeObserver = null;
        state.changeLog.length = 0;
        removeHighlight();
        setViewportListeners(false);
        if (!state.destroyed && state.root && state.root.isConnected && !state.root.hidden) showPanel("logs");
        state.panelMode = "logs";
        if (state.inspectorText) state.inspectorText.textContent = "";
    }
    async function copyInspection(button = null) {
        if (state.destroyed) return false;
        if (!active() || !state.selected || !state.selected.isConnected) { showCopyResult(button, "No selection"); return false; }
        const result = await writeClipboard(getInspectionReport());
        showCopyResult(button, result ? "Copied!" : "Failed");
        return result;
    }

    /* ---------- Optional, local activity recorder ---------- */
    // Opening the UI never enables recording. Only a trusted Start action does.
    // No background bridge, raw packet store, request payload or event replay.
    let recorder = null;
    function showRecorder() {
        if (!active() || !ensureUI()) return false;
        if (state.panelMode === "inspect") stopInspection();
        if (!recorder) recorder = createRecorder();
        showPanel("record");
        recorder.expand();
        return true;
    }

    function createRecorder() {
        const root = state.root;
        const LIMIT = 65536, MAX_EVENTS = 500, MAX_ROUNDS = 500;
        const events = [], rounds = [];
        let current = null, seq = 0, session = 0, evicted = 0, queued = false, disposed = false, copyEpoch = 0;
        let notice = "Ready. Open the game or page yourself, then choose Start.";
        const games = ["Horse bet", "Slots", "Roulette", "Hack", "Reset", "Other"];
        const choices = ["Left", "Right", "Green", "Favorite", "Underdog", "Red", "Black", "Spin", "Hack", "Reset"];
        const roles = ["Favorite", "Underdog"];
        const symbols = ["Cane", "Reindeer", "Santa", "Star"];
        const outcomes = ["Win", "Loss", "Draw", "Left", "Right", "Green", "Red", "Black", "Favorite", "Underdog",
            ...symbols, "Success", "Failed", "Allowed", "Denied", "Forced", "Reset", "No hit"];
        const decisions = ["Allowed", "Denied", "Forced", "Unavailable", "Completed"];
        const normalize = s => s.toLowerCase().replace(/[\s_-]/g, "");
        function label(v, options) {
            if (typeof v !== "string" || v.length > 26) return null;
            const name = normalize(v);
            return options.find(x => normalize(x) === name) || null;
        }
        function numeric(v) {
            if (typeof v === "string" && v.length <= 20 && /^-?(?:\d{1,12}|\d{1,3}(?:,\d{3}){1,3})(?:\.\d{1,4})?$/.test(v))
                v = Number(v.replace(/,/g, ""));
            return typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e12 ? v : null;
        }
        function difference(after, before) {
            return Number((after - before).toFixed(4));
        }
        function own(o, k) {
            const d = Object.getOwnPropertyDescriptor(o, k);
            return d && "value" in d ? d.value : undefined;
        }
        // Fixed output names and finite value vocabularies. Unknown branches,
        // arbitrary strings, identifiers, free text and request input stay out.
        const aliases = new Map();
        for (const [name, keys] of Object.entries({
            game:"game gameName gameType", bet_role:"betRole horseRole", choice:"choice selection side betSide picked",
            outcome:"outcome result winner symbol winningSymbol", won:"won isWin",
            cost:"cost stake spinCost betAmount wager", payout:"payout grossPayout prize",
            chip_balance_before:"chipBalanceBefore chipsBefore balanceBefore previousChips oldChips",
            chip_balance_after:"chipBalanceAfter chipsAfter balanceAfter newChips",
            chips:"chips chipBalance", balance:"balance", reported_delta:"delta netChange chipDelta",
            reset_allowed:"canReset resetAllowed canHack hackAllowed", forced:"forced forcedReset resetForced",
            reset_cost:"resetCost hackCost", floor:"floor minimumBalance minChips chipFloor",
            cooldown:"cooldown", cooldown_seconds:"cooldownSeconds cooldownSec",
            reset_state:"resetState hackState", reels:"reels symbols",
            energy:"energy", nerve:"nerve", life:"life", points:"points", credits:"credits",
            quantity:"quantity qty", count:"count", price:"price", progress:"progress", level:"level"
        })) for (const key of keys.split(" ")) aliases.set(normalize(key), name);
        function scalar(key, value) {
            if (key === "game") {
                if (typeof value === "string" && /^(horse|horses|horse racing|horse race)$/i.test(value)) return "Horse bet";
                return label(value, games);
            }
            if (key === "choice") return label(value, choices);
            if (key === "bet_role") return label(value, roles);
            if (key === "outcome") return label(value, outcomes);
            if (key === "reset_state") return label(value, decisions);
            if (key === "won" || key === "forced" || key === "reset_allowed")
                return typeof value === "boolean" ? value : null;
            if (key === "reels") {
                if (!Array.isArray(value) || !value.length || value.length > 5) return null;
                const list = [];
                for (let i = 0; i < value.length; i++) {
                    const item = label(own(value, i), symbols);
                    if (!item) return null;
                    list.push(item);
                }
                return list.join("|");
            }
            return numeric(value);
        }
        function extract(data) {
            // Do not merge neighboring branches into an invented round. Pick
            // one object with the most useful fields and flag other matches.
            let best = null, score = 0, matches = 0, budget = 250, nodes = 0;
            const containers = /^(data|result|response|state|game|round|reward|rewards|stats|gameState|details|casino|christmasTown|balance|playerState)$/i;
            function walk(o, depth) {
                if (!o || typeof o !== "object" || depth > 5 || ++nodes > 32 || budget <= 0) return;
                if (Array.isArray(o)) {
                    if (o.length === 1) walk(own(o, 0), depth + 1);
                    else if (o.length === 2 && typeof own(o, 0) === "string" &&
                        /^(game|update|result|round|balance|christmasTown|casino|state)$/i.test(own(o, 0)))
                        walk(own(o, 1), depth + 1);
                    return;
                }
                const row = Object.create(null), branches = [], seen = new Set();
                let weight = 0, ambiguous = false;
                for (const raw in o) {
                    if (--budget < 0) break;
                    if (raw.length > 32 || !Object.prototype.hasOwnProperty.call(o, raw)) continue;
                    if (/^(?:type|channel|event|topic)$/i.test(raw)) {
                        const kind = own(o, raw);
                        if (typeof kind === "string" && /chat|message|private|login|captcha|auth|mail|forum/i.test(kind.slice(0, 128))) return;
                    }
                    if (/^(?:chat|mail|messageBody|password|authorization|cookie|secret|token|apiKey|private|session|credentials?|captcha|csrf)$/i.test(normalize(raw))) return;
                    const key = aliases.get(normalize(raw));
                    if (!key && !containers.test(raw)) continue;
                    const value = own(o, raw);
                    if (containers.test(raw) && value && typeof value === "object") branches.push(value);
                    if (!key) continue;
                    const safe = scalar(key, value);
                    if (safe === null) continue;
                    if (seen.has(key)) { if (row[key] !== safe) ambiguous = true; continue; }
                    seen.add(key);
                    row[key] = safe;
                    weight += /^(?:game|choice|outcome|cost|payout|chip|reset|reels)/.test(key) ? 3 : 1;
                }
                if (weight && !ambiguous) {
                    matches++;
                    if (weight > score) { best = row; score = weight; }
                }
                for (const child of branches) walk(child, depth + 1);
            }
            if (data && typeof data === "object" && own(data, "error") != null && own(data, "error") !== false)
                return {detail:"error"};
            walk(data, 0);
            if (!best) return {detail:"unmapped"};
            if (best.chip_balance_before != null && best.chip_balance_after != null)
                best.delta = difference(best.chip_balance_after, best.chip_balance_before);
            return {detail:matches > 1 ? "partial" : "fields", ...best};
        }
        function parseText(raw, socket = false) {
            if (typeof raw !== "string") return {detail:"binary"};
            if (raw.length > LIMIT) return {detail:"oversize"};
            if (socket && raw.startsWith("42[")) raw = raw.slice(2);
            if (!/^\s*[\[{]/.test(raw)) return {detail:"non-json"};
            try { return extract(JSON.parse(raw)); } catch (_) { return {detail:"malformed"}; }
        }
        function template(url, socket = false) {
            try {
                if (typeof url !== "string" || !url || url.length > 4096) return null;
                const u = new URL(url, location.href);
                if (u.username || u.password) return null;
                if (socket) {
                    if (u.protocol !== "wss:" || u.port || !/^(?:(?:www|ws|websocket|socket)\.)?torn\.com$/i.test(u.hostname)) return null;
                } else if (u.origin !== location.origin || u.protocol !== "https:") return null;
                if (/(?:login|logout|register|forgot|password|captcha|authenticate|chat|message|mailbox|forum|preference|settings|support|security|token|api[_-]?key|[?&]key=|\/api[./])/i.test(decodeURIComponent(u.pathname + u.search))) return null;
                if (socket) return "Torn socket";
                const endpoint = /^\/(page|loader|christmastown|christmastownData|index|item|jobs|missions|casino|bazaar|shops|city|events|gym|factions)\.php$/i.exec(u.pathname);
                const sid = u.searchParams.get("sid");
                const area = label(sid, ["ChristmasTown","ItemMarket","Missions","Crimes","Bookie","Racing","Travel","Stocks","Casino"]);
                return (endpoint ? endpoint[1].toLowerCase() + ".php" : "Torn page") + (area ? " / " + area : "");
            } catch (_) { return null; }
        }
        function foreground() {
            return !disposed && active() && document.visibilityState === "visible" &&
                typeof document.hasFocus === "function" && document.hasFocus() &&
                root.isConnected && !root.hidden && state.panelMode === "record" &&
                window.top === window.self && /^https:\/\/(?:www\.)?torn\.com$/.test(location.origin);
        }
        // Only a transient navigation comparison, never a retained URL.
        function routeStamp() {
            const s = location.href;
            let h = 0;
            for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
            return h;
        }
        function live(run) {
            if (!run || run !== current) return false;
            if (!foreground() || run.stamp !== routeStamp() || !root.hasAttribute("data-tw-recording")) {
                stop("Recording stopped on focus or page change.");
                return false;
            }
            return true;
        }
        function note(run, origin, details) {
            if (!live(run)) return;
            const item = {seq:++seq, session, timestamp:new Date().toISOString(), source:origin, ...details};
            if (events.length >= MAX_EVENTS) { events.shift(); evicted++; }
            events.push(item);
            if (origin === "fetch" || origin === "xhr" || origin === "ws") run.count[origin]++;
            schedule();
        }
        function quietly(job) { try { job(); } catch (_) { /* Diagnostics cannot break play. */ } }
        function listen(run, target, type, fn, capture = false) {
            target.addEventListener(type, fn, capture);
            run.off.push(() => target.removeEventListener(type, fn, capture));
        }
        // Restore only our own descriptor. If another script took over, an
        // escaped proxy becomes a transparent forwarder with no observer.
        function hook(run, obj, key, handler) {
            try {
                const prior = Object.getOwnPropertyDescriptor(obj, key);
                if (!prior || typeof prior.value !== "function" || !prior.writable) return false;
                const proxy = new Proxy(prior.value, handler);
                const undo = () => {
                    delete handler.apply;
                    delete handler.construct;
                    if (Object.getOwnPropertyDescriptor(obj, key)?.value === proxy)
                        Object.defineProperty(obj, key, prior);
                };
                run.off.push(undo);
                Object.defineProperty(obj, key, {...prior, value:proxy});
                return obj[key] === proxy;
            } catch (_) { return false; }
        }
        function elapsed(since) { return Math.max(0, Math.round(performance.now() - since)); }
        function isJSON(mime) {
            return /^(?:application\/(?:[\w.+-]+\+)?json|text\/json)(?:\s*;|$)/i.test(mime || "");
        }
        async function readClone(run, response) {
            if (!isJSON(response.headers.get("content-type"))) return {detail:"non-json"};
            if (Number(response.headers.get("content-length")) > LIMIT) return {detail:"oversize"};
            if (!response.body || !response.body.getReader || typeof TextDecoder !== "function") return {detail:"unreadable"};
            if (run.readers.size >= 4) return {detail:"busy"};
            const reader = response.clone().body.getReader();
            run.readers.add(reader);
            let complete = false;
            try {
                const decoder = new TextDecoder("utf-8", {fatal:true});
                let size = 0, text = "";
                while (live(run)) {
                    const part = await reader.read();
                    if (!live(run)) break;
                    if (part.done) {
                        complete = true;
                        return parseText(text + decoder.decode());
                    }
                    size += part.value.byteLength;
                    if (size > LIMIT) return {detail:"oversize"};
                    text += decoder.decode(part.value, {stream:true});
                }
                return {detail:"stopped"};
            } finally {
                run.readers.delete(reader);
                if (!complete) quietly(() => reader.cancel().catch(() => {}));
                quietly(() => reader.releaseLock());
            }
        }
        async function onResponse(run, response, since, request) {
            if (!live(run)) return;
            const route = template(response.url);
            if (!route || response.redirected) return;
            const status = numeric(response.status), ms = elapsed(since);
            let fields = {detail:"http-error"};
            if (status >= 200 && status < 300) {
                try { fields = await readClone(run, response); }
                catch (_) { fields = {detail:"unreadable"}; }
            }
            note(run, "fetch", {request, route, status, ms, ...fields});
        }
        // Keep the pending callbacks separate from the call arguments.
        function observePromise(run, result, since, request, route) {
            Promise.prototype.then.call(result,
                response => onResponse(run, response, since, request),
                () => { if (route) note(run, "fetch", {request, route, detail:"failed", ms:elapsed(since)}); }
            ).catch(() => {});
        }
        function attachHTTP(run, page) {
            const fetchOK = hook(run, page, "fetch", {apply(target, receiver, args) {
                let since = 0;
                quietly(() => { since = performance.now(); });
                const result = Reflect.apply(target, receiver, args);
                quietly(() => {
                    if (!live(run)) return;
                    // Do not touch Request bodies, headers, options or getters.
                    const plain = typeof args[0] === "string";
                    const route = plain ? template(args[0]) : null;
                    if (plain && !route) return;
                    observePromise(run, result, since, ++run.requests, route);
                });
                return result;
            }});
            const xhrOK = hook(run, page.XMLHttpRequest?.prototype, "send", {apply(target, xhr, args) {
                let drop = null;
                quietly(() => {
                    if (!live(run) || run.xhrs.size >= 64 || run.xhrs.has(xhr)) return;
                    const since = performance.now(), request = ++run.requests;
                    function done() {
                        drop();
                        quietly(() => {
                            if (!live(run)) return;
                            const route = template(xhr.responseURL);
                            if (!route) return;
                            const status = numeric(xhr.status), base = {request, route, status, ms:elapsed(since)};
                            let fields = {detail:"http-error"};
                            if (status >= 200 && status < 300) {
                                try {
                                    if (!isJSON(xhr.getResponseHeader("Content-Type"))) fields = {detail:"non-json"};
                                    else if (Number(xhr.getResponseHeader("Content-Length")) > LIMIT) fields = {detail:"oversize"};
                                    else if (xhr.responseType === "json") fields = extract(xhr.response);
                                    else if (!xhr.responseType || xhr.responseType === "text") fields = parseText(xhr.responseText);
                                    else fields = {detail:"binary"};
                                } catch (_) { fields = {detail:"unreadable"}; }
                            }
                            note(run, "xhr", {...base, ...fields});
                        });
                    }
                    drop = () => {
                        run.xhrs.delete(xhr);
                        quietly(() => xhr.removeEventListener("loadend", done));
                    };
                    xhr.addEventListener("loadend", done);
                    run.xhrs.set(xhr, drop);
                });
                try { return Reflect.apply(target, xhr, args); }
                catch (e) { if (drop) drop(); throw e; }
            }});
            if (fetchOK) run.hooks.push("Fetch");
            if (xhrOK) run.hooks.push("XHR");
        }
        function attachSockets(run, page) {
            function join(ws) {
                if (!live(run) || run.sockets.has(ws) || run.sockets.size >= 10 || !template(ws.url, true)) return;
                function receive(e) {
                    quietly(() => {
                        if (!live(run)) return;
                        const fields = parseText(e.data, true);
                        // Ignore regular ping/keep-alive traffic and unknown protocols.
                        if (fields.detail !== "non-json" && fields.detail !== "binary")
                            note(run, "ws", {route:"Torn socket", ...fields});
                    });
                }
                function drop() {
                    run.sockets.delete(ws);
                    quietly(() => ws.removeEventListener("message", receive));
                    quietly(() => ws.removeEventListener("close", drop));
                }
                run.sockets.set(ws, drop);
                ws.addEventListener("message", receive);
                ws.addEventListener("close", drop);
            }
            const proto = page.WebSocket?.prototype;
            const made = hook(run, page, "WebSocket", {construct(target, args, newTarget) {
                const ws = Reflect.construct(target, args, newTarget);
                quietly(() => join(ws));
                return ws;
            }});
            // The next successful native send identifies an existing socket.
            // Its arguments are forwarded untouched and never inspected.
            const reused = hook(run, proto, "send", {apply(target, ws, args) {
                const result = Reflect.apply(target, ws, args);
                quietly(() => join(ws));
                return result;
            }});
            if (made || reused) run.hooks.push(made && reused ? "WS" : made ? "WS new" : "WS reused");
        }
        /* The number picker has its own lifecycle. Do not save page text or
         * element paths. Failed reads break continuity until an explicit pick. */
        function pageNumber(el) {
            if (!el || el.ownerDocument !== document || !el.isConnected ||
                el.closest("[data-tw-debug-ui],#wdc-host,#wdc-launch,[data-wdc-client],form,input,textarea,select,button,a,[contenteditable],[role=textbox],[role=button],[hidden],[inert],[aria-hidden=true],script,style,noscript") ||
                el.childNodes.length !== 1 || el.firstChild.nodeType !== 3 || el.firstChild.length > 48) return null;
            if (el.checkVisibility && !el.checkVisibility({opacityProperty:true,visibilityProperty:true})) return null;
            const rect = el.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.right <= 0 ||
                rect.top >= innerHeight || rect.left >= innerWidth || getComputedStyle(el).visibility !== "visible") return null;
            const m = /^(?:(?:chips?|balance|cash|credits?|energy|nerve|life|points?)\s*:?\s*)?\$?\s*(-?[\d,.]+)(?:\s*(?:chips?|credits?|points?))?$/i
                .exec(el.firstChild.data.trim().replace(/\u2212/g, "-"));
            return m ? numeric(m[1]) : null;
        }
        function releaseNumber(run) {
            if (run.watch) run.watch.disconnect();
            if (run.parents) run.parents.disconnect();
            if (run.valueFrame != null) cancelAnimationFrame(run.valueFrame);
            run.watch = run.parents = run.node = run.value = run.valueFrame = null;
            run.numberId = null;
        }
        function readNumber(run, first = false) {
            if (!live(run) || !run.node) return null;
            const n = pageNumber(run.node);
            if (n === null) {
                releaseNumber(run);
                notice = "Number hidden, replaced or unclear. Pick a single visible number again.";
                schedule();
                return null;
            }
            if (first || run.value !== n) {
                const before = run.value;
                run.value = n;
                note(run, "dom", first ? {detail:"picked", value_after:n} :
                    {detail:"change", value_before:before, value_after:n, delta:difference(n,before)});
            }
            return n;
        }
        function watchNumber(run, el) {
            if (!live(run)) return;
            if (typeof MutationObserver !== "function" || pageNumber(el) === null) {
                notice = "Choose a visible, single number outside forms and buttons.";
                schedule();
                return;
            }
            releaseNumber(run);
            run.node = el;
            run.numberId = Symbol();
            function refresh() {
                if (!live(run) || run.valueFrame != null) return;
                run.valueFrame = requestAnimationFrame(() => {
                    run.valueFrame = null;
                    if (run.node === el) readNumber(run);
                });
            }
            run.watch = new MutationObserver(refresh);
            run.watch.observe(el, {characterData:true, childList:true, subtree:true, attributes:true,
                attributeFilter:["class","hidden","aria-hidden","style"]});
            // Rebind the parent chain after a move, never follow a guessed replacement.
            function observeChain() {
                run.parents.disconnect();
                for (let p = el.parentNode; p; p = parentOf(p)) run.parents.observe(p, {childList:true});
            }
            run.parents = new MutationObserver(records => {
                if (!live(run) || run.node !== el) return;
                if (!el.isConnected) { readNumber(run); return; }
                if (records.some(r => Array.prototype.some.call(r.removedNodes, n => n === el || n.contains(el)))) {
                    observeChain();
                    refresh();
                }
            });
            observeChain();
            notice = "Watching one number. Confirm each round separately.";
            readNumber(run, true);
        }
        function cancelPick(run) {
            if (!run?.pick) return;
            for (const unbind of run.pick) quietly(unbind);
            run.pick = null;
            schedule();
        }
        function pickNumber() {
            const run = current;
            if (!live(run)) return;
            if (run.pick) { cancelPick(run); expand(); return; }
            run.pick = [];
            function bind(type, fn) {
                document.addEventListener(type, fn, {capture:true,passive:false});
                run.pick.push(() => document.removeEventListener(type, fn, true));
            }
            function outside(e) { if (!isOurUI(e.target)) e.stopImmediatePropagation(); }
            for (const type of ["pointerdown","pointerup","touchstart","touchend","mousedown","mouseup"]) bind(type, outside);
            bind("click", e => {
                if (isOurUI(e.target)) return;
                e.preventDefault();
                e.stopImmediatePropagation();
                if (!e.isTrusted) return;
                cancelPick(run);
                if (live(run) && isElement(e.target)) watchNumber(run, e.target);
                expand();
            });
            bind("keydown", e => {
                if (e.key === "Escape") {
                    e.stopImmediatePropagation();
                    e.preventDefault();
                    cancelPick(run);
                    expand();
                }
            });
            minimize();
        }

        /* ---------- Recording sessions and explicit confirmations ---------- */
        function start(network) {
            if (current || !foreground()) {
                notice = "Open a focused, visible Torn page first.";
                paint();
                return;
            }
            if (document.querySelector("[data-tw-recording]")) {
                notice = "A debugger is already recording this page. Stop it first.";
                paint();
                return;
            }
            if (typeof MutationObserver !== "function") {
                notice = "This WebView cannot monitor panel removal. Recording unavailable.";
                paint();
                return;
            }
            const run = {stamp:routeStamp(), off:[], count:{fetch:0,xhr:0,ws:0}, requests:0,
                hooks:[], readers:new Set(), xhrs:new Map(), sockets:new Map(), value:null};
            current = run;
            copyEpoch++;
            session++;
            root.setAttribute("data-tw-recording", "");
            const end = () => { if (run === current) stop("Recording stopped. Start again when ready."); };
            try {
                listen(run, window, "blur", end);
                listen(run, window, "pagehide", end);
                listen(run, window, "hashchange", end);
                listen(run, window, "popstate", end);
                listen(run, document, "visibilitychange", () => { if (!foreground()) end(); });
                listen(run, document, "freeze", end);
                if (window.navigation?.addEventListener)
                    listen(run, window.navigation, "currententrychange", () => { live(run); });
                const guard = new MutationObserver(() => {
                    if (!live(run) || !ui.panel.isConnected || !ui.dock.isConnected ||
                        (ui.panel.hidden && ui.dock.hidden)) end();
                });
                run.off.push(() => guard.disconnect());
                guard.observe(root, {attributes:true,attributeFilter:["hidden","data-tw-recording"],childList:true});
                for (const n of [ui.panel,ui.dock]) guard.observe(n, {attributes:true,attributeFilter:["hidden"]});
                if (network) {
                    // Hosts may grant unsafeWindow. No string injection or eval.
                    // A sandbox window may see only its own requests.
                    quietly(() => {
                        const page = typeof unsafeWindow !== "undefined" && unsafeWindow ? unsafeWindow : window;
                        if (page.document !== document || page.location.origin !== location.origin) return;
                        quietly(() => attachHTTP(run, page));
                        quietly(() => attachSockets(run, page));
                    });
                }
                notice = network ? (run.hooks.length ?
                    "Hooks installed. Zero counts can mean an isolated WebView or no matching traffic." :
                    "Network hooks unavailable. Use Pick number or manual rounds.") :
                    "Network off. Use Pick number or manual rounds.";
            } catch (_) { stop("Recording unavailable. No hooks left active."); }
            paint();
            ui.panel.scrollTop = 0;
        }
        function stop(message = "Stopped. Review or export your records.") {
            const run = current;
            if (!run) return;
            current = null;
            for (const fn of run.off.splice(0).reverse()) quietly(fn);
            for (const drop of [...run.xhrs.values(), ...run.sockets.values()]) quietly(drop);
            for (const reader of run.readers) quietly(() => reader.cancel().catch(() => {}));
            run.readers.clear();
            releaseNumber(run);
            cancelPick(run);
            root.removeAttribute("data-tw-recording");
            notice = message + (draft ? " Unconfirmed entry discarded." : "");
            discard();
            if (!disposed) { expand(); ui.panel.scrollTop = 0; }
        }
        function clearRecords() {
            if (current) return;
            copyEpoch++;
            events.length = rounds.length = evicted = seq = session = 0;
            ui.preview.value = "";
            ui.preview.hidden = true;
            ui.confirmClear.hidden = true;
            notice = "Recorder data cleared. Script logs are separate.";
            paint();
        }
        function close() {
            copyEpoch++;
            stop();
            root.removeAttribute("data-tw-mini");
            root.removeAttribute("data-tw-top");
            ui.panel.hidden = ui.dock.hidden = true;
            ui.preview.value = "";
            ui.preview.hidden = true;
            ui.confirmClear.hidden = true;
        }
        function dispose() {
            disposed = true;
            close();
            events.length = rounds.length = 0;
        }

        let draft = null;
        const fields = Object.create(null);
        function discard() {
            draft = null;
            for (const field of Object.values(fields)) field.value = "";
            ui.form.hidden = true;
            ui.suggest.hidden = true;
            ui.problem.textContent = "";
        }
        function begin() {
            const run = current;
            if (!live(run) || draft) return;
            if (rounds.length >= MAX_ROUNDS) {
                notice = "Round log full. Stop, export, then clear.";
                paint();
                return;
            }
            const n = readNumber(run);
            draft = {at:new Date().toISOString(), seq, numberId:run.numberId, review:false};
            if (n !== null) fields.chip_balance_before.value = String(n);
            notice = "Start marked. Play one round yourself, then tap Review.";
            minimize();
        }
        function review() {
            if (!live(current) || !draft) return;
            if (!draft.review && draft.numberId && draft.numberId === current.numberId) {
                const n = readNumber(current);
                if (n !== null) fields.chip_balance_after.value = String(n);
            }
            draft.review = true;
            ui.form.hidden = false;
            showSuggestion();
            notice = "Check both balances. Leave unknown fields blank.";
            expand();
            ui.form.scrollIntoView({block:"start"});
            if (!ui.suggest.hidden) ui.suggest.querySelector("button").focus({preventScroll:true});
            else fields.game.focus({preventScroll:true});
        }
        // A response is never a round by itself. Fill blanks only on request
        // from one explicitly displayed row. Never combine multiple messages.
        function showSuggestion() {
            const pick = events.slice().reverse().find(row =>
                row.session === session && row.seq > draft.seq && row.detail === "fields" &&
                (row.game || row.payout != null || row.chip_balance_after != null || row.reset_state) &&
                Object.keys(fields).some(key => !fields[key].value && own(row,key) != null));
            draft.candidate = pick?.seq;
            ui.suggest.hidden = !pick || !!draft.from;
            if (ui.suggest.hidden) return;
            ui.source.textContent = "#" + pick.seq + "  " + pick.source + "  " +
                Object.keys(fields).filter(k => own(pick,k) != null).map(k => k.replace(/_/g," ") + "=" + pick[k]).join(" • ");
        }
        function fillBlanks() {
            if (!live(current) || !draft?.review || draft.from) return;
            const item = events.find(x => x.seq === draft.candidate && x.session === session && x.seq > draft.seq);
            if (!item) { ui.problem.textContent = "Observation expired. Check the values manually."; ui.suggest.hidden = true; return; }
            for (const [name, el] of Object.entries(fields)) {
                const value = own(item, name);
                if (!el.value && value != null) el.value = String(value);
            }
            draft.from = item.seq;
            ui.suggest.hidden = true;
            ui.problem.textContent = "Check the fields from #" + item.seq + " before saving.";
        }
        function saveRound() {
            if (!live(current) || !draft?.review) return;
            const row = Object.create(null);
            for (const [key, control] of Object.entries(fields)) {
                if (!control.value) continue;
                const value = scalar(key, control.value);
                if (value === null || (["cost","payout","cooldown_seconds","reset_cost"].includes(key) && value < 0)) {
                    ui.problem.textContent = "Check " + key.replace(/_/g, " ") + ". Use a valid number or leave it blank.";
                    return;
                }
                row[key] = value;
            }
            if (!row.game || row.chip_balance_before == null || row.chip_balance_after == null) {
                ui.problem.textContent = "Choose a game and enter both balances. Zero and negative balances are valid.";
                return;
            }
            row.delta = difference(row.chip_balance_after, row.chip_balance_before);
            const saved = {seq:++seq, session, timestamp:new Date().toISOString(), source:"confirmed",
                started:draft.at, after_seq:draft.seq, ...(draft.from ? {from_seq:draft.from} : {}), ...row};
            rounds.push(saved);
            notice = "Saved round " + rounds.length + ". Observed net " + row.delta + ".";
            discard();
            paint();
            ui.panel.scrollTop = 0;
        }

        const columns = ["seq","session","timestamp","source","game","choice","cost","payout",
            "chip_balance_before","chip_balance_after","delta","outcome","won","reels","bet_role",
            "reset_allowed","reset_state","forced","reset_cost","floor","cooldown_seconds","cooldown",
            "chips","balance","reported_delta","value_before","value_after","energy","nerve","life",
            "points","credits","quantity","count","price","progress","level","route","status","ms",
            "request","detail","started","after_seq","from_seq"];
        function csv(rows) {
            function cell(v) {
                if (v == null) return "";
                if (typeof v === "number") return String(v);
                let s = String(v);
                if (/^[\s=+@-]/.test(s)) s = "'" + s;
                return '"' + s.replace(/"/g, '""') + '"';
            }
            return [columns.join(","), ...rows.map(row => columns.map(key =>
                cell(own(row, key))).join(","))].join("\r\n");
        }
        function exportText(format) {
            if (format === "rounds") return rounds.length ? csv(rounds) : "";
            if (!events.length && !rounds.length) return "";
            if (format === "json") return JSON.stringify({schema:1,evicted,observations:events,rounds}, null, 2);
            return csv([...events, ...rounds].sort((a,b) => a.seq - b.seq));
        }
        async function copyRecords(format, button) {
            if (!foreground() || current) return;
            const text = exportText(format);
            if (!text) { showCopyResult(button, "Empty"); return; }
            const epoch = ++copyEpoch;
            const ok = await writeClipboard(text);
            if (epoch !== copyEpoch || disposed || current || !foreground()) return;
            showCopyResult(button, ok ? "Copied!" : "Select below");
            ui.preview.hidden = ok;
            ui.preview.value = ok ? "" : text;
            if (!ok) { ui.preview.focus(); ui.preview.select(); }
        }
        /* ---------- Touch and keyboard controls, created on demand ---------- */
        const ui = Object.create(null);
        function block(tag = "div", cls = "", text = "") {
            const el = document.createElement(tag);
            if (cls) el.className = id + "-" + cls;
            if (text) el.textContent = text;
            return el;
        }
        function action(name, task, title = name) {
            return createButton(name, title, function(e) {
                if (e.isTrusted && !disposed && state.panelMode === "record" && !root.hidden)
                    task(this);
            });
        }
        function input(key, name, options) {
            const wrapper = block("label", "", name);
            const el = block(options ? "select" : "input");
            el.setAttribute("aria-label", name);
            el.autocomplete = "off";
            if (options) {
                for (const s of ["", ...options]) {
                    const opt = block("option", "", s || "Unknown");
                    opt.value = s;
                    el.append(opt);
                }
            } else {
                el.type = "text";
                el.maxLength = 18;
                el.inputMode = key.includes("balance") ? "text" : "decimal";
                el.placeholder = key.includes("balance") ? "Required" : "Optional";
            }
            fields[key] = el;
            wrapper.append(el);
            return wrapper;
        }
        function schedule() {
            if (queued || disposed) return;
            queued = true;
            scheduleFrame(() => { queued = false; if (!disposed) paint(); });
        }
        function expand() {
            if (disposed || state.panelMode !== "record") return;
            if (current?.pick) cancelPick(current);
            root.removeAttribute("data-tw-mini");
            root.removeAttribute("data-tw-top");
            ui.dock.hidden = true;
            ui.panel.hidden = false;
            paint();
        }
        function minimize() {
            if (!live(current)) return;
            root.setAttribute("data-tw-mini", "");
            ui.panel.hidden = true;
            ui.dock.hidden = false;
            paint();
        }
        function paint() {
            if (disposed || state.panelMode !== "record") return;
            const run = current;
            const counts = events.length + (events.length === 1 ? " observation" : " observations") +
                " • " + rounds.length + (rounds.length === 1 ? " round" : " rounds") +
                (evicted ? " • " + evicted + " older observations dropped" : "");
            ui.badge.textContent = run?.pick ? "Pick a number" : "REC " + events.length +
                (run?.value != null ? " • " + run.value : "");
            ui.dockRound.hidden = !!run?.pick;
            ui.dockRound.textContent = draft ? "Review" : "Begin round";
            ui.dockRound.setAttribute("aria-label", ui.dockRound.textContent);
            ui.open.textContent = run?.pick ? "Cancel" : "Open";
            if (!ui.dock.hidden) return;
            ui.status.textContent = (run ? "Recording" : "Stopped") + " • " + counts;
            ui.note.textContent = notice;
            ui.intro.hidden = ui.startRow.hidden = ui.exports.hidden = !!run;
            ui.actions.hidden = ui.live.hidden = !run;
            ui.stop.hidden = !run;
            ui.mark.hidden = !!draft;
            ui.review.hidden = !draft || draft.review;
            ui.discard.hidden = !draft;
            ui.unpick.hidden = !run?.node;
            ui.pick.hidden = !!draft;
            if (run) {
                ui.preview.value = "";
                ui.preview.hidden = ui.confirmClear.hidden = true;
                ui.live.textContent = "Hooks " + (run.hooks.join(", ") || "off") +
                    "   |   Responses " + run.count.fetch + " fetch, " + run.count.xhr + " XHR, " + run.count.ws + " WS" +
                    (run.value == null ? "" : "   |   Value " + run.value);
            }
            ui.history.textContent = [...events.slice(-8),...rounds.slice(-8)].sort((a,b) => b.seq - a.seq)
                .slice(0,8).map(row => "#" + row.seq + "  " + row.timestamp.slice(11,19) + "  " + row.source +
                    "  " + Object.entries(row).filter(([k]) => !["seq","session","timestamp","source","started","after_seq","request"].includes(k))
                        .map(([k,v]) => k + "=" + v).join("  ")).join("\n\n") ||
                "No records yet. A response may contain no recognized fields.";
        }

        ui.panel = block("div", "rec");
        ui.panel.hidden = true;
        ui.dock = block("div", "bar");
        ui.dock.hidden = true;
        ui.badge = block("strong");
        ui.open = action("Open", expand, "Open recorder or cancel picking");
        ui.dockRound = action("Begin round", () => draft ? review() : begin());
        ui.dock.append(ui.badge, ui.dockRound, ui.open,
            action("↕", () => root.toggleAttribute("data-tw-top"), "Move recording strip"),
            action("Stop", () => stop(), "Stop recording"));
        ui.status = block("strong", "rstatus");
        ui.status.setAttribute("role","status");
        ui.note = block("div", "hint");
        ui.live = block("div", "hint");
        ui.intro = block("div", "intro",
            "Start reads selected fields from Torn page responses while this tab has focus. Values only skips network hooks. No uploads. Copy before reload.");
        ui.startRow = block("div", "bar");
        ui.startRow.append(action("Start", () => start(true), "Start recording network and values"),
            action("Values only", () => start(false), "Record values without network hooks"));
        ui.actions = block("div", "bar");
        ui.pick = action("Pick number", pickNumber);
        ui.unpick = action("Unpin", () => { if (current) { releaseNumber(current); notice = "Number released."; paint(); } });
        ui.mark = action("Begin round", begin);
        ui.review = action("Review", review);
        ui.discard = action("Cancel round", () => { discard(); notice = "Unconfirmed entry discarded."; paint(); });
        ui.stop = action("Stop", () => stop(), "Stop recording");
        ui.actions.append(ui.stop, action("Minimize", minimize), ui.pick, ui.unpick, ui.mark, ui.review, ui.discard);
        ui.form = block("div", "entry");
        ui.form.hidden = true;
        ui.suggest = block("div","hint");
        ui.suggest.hidden = true;
        ui.source = block("div");
        ui.suggest.append(ui.source,action("Fill blanks from this row",fillBlanks));
        const grid = block("div", "fields");
        grid.append(input("game","Game",games), input("choice","Choice",choices),
            input("chip_balance_before","Balance before"), input("chip_balance_after","Balance after"),
            input("cost","Cost"), input("payout","Gross payout"), input("outcome","Result",outcomes),
            input("reset_state","Reset status",decisions), input("reset_cost","Reset cost"),
            input("cooldown_seconds","Cooldown in seconds"), input("bet_role","Horse odds",roles));
        ui.problem = block("div", "issue");
        ui.problem.setAttribute("role","alert");
        ui.form.append(ui.suggest, grid, ui.problem, action("Confirm round", saveRound));
        ui.exports = block("div","bar");
        ui.exports.append(action("Copy JSON", b => void copyRecords("json",b)),
            action("Copy CSV", b => void copyRecords("csv",b)),
            action("Rounds CSV", b => void copyRecords("rounds",b)),
            action("Clear records", () => { ui.confirmClear.hidden = !ui.confirmClear.hidden; }));
        ui.confirmClear = block("div","bar");
        ui.confirmClear.hidden = true;
        ui.confirmClear.append(action("Erase all records", clearRecords),
            action("Keep records", () => { ui.confirmClear.hidden = true; }));
        ui.preview = block("textarea");
        ui.preview.readOnly = true;
        ui.preview.hidden = true;
        ui.preview.setAttribute("aria-label","Select records to copy manually");
        ui.history = block("pre","recent");
        ui.panel.append(ui.status,ui.intro,ui.startRow,ui.actions,ui.note,ui.live,ui.form,ui.exports,
            ui.confirmClear,ui.preview,block("strong","recentTitle","Recent records · UTC"),ui.history);
        root.append(ui.panel, ui.dock);
        return {expand,close,dispose};
    }

    /* ---------- Compact UI, created on first use ---------- */
    function createButton(text, label, handler) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = text;
        button.title = label;
        button.setAttribute("aria-label", label);
        button.className = `${id}-btn`;
        button.addEventListener("click", handler);
        state.controls.set(button, handler);
        return button;
    }
    function ensureStyles() {
        if (state.destroyed) return;
        if (state.style && state.style.isConnected) return;
        if (!document.head && !document.body) return;
        const style = document.createElement("style");
        markUI(style);
        style.id = `${id}-styles`;
        style.textContent = `
          @keyframes ${id}-reset {from{opacity:.7}to{opacity:1}}
          .${id}-flash{animation:${id}-reset 1.3s ease 1}
          #${id}{position:fixed;right:12px;bottom:12px;width:min(430px,calc(100vw - 24px));
            height:320px;max-height:70vh;display:flex;flex-direction:column;gap:8px;padding:10px;
            background:#191919;color:#e2ffe7;border:1px solid #46db85;border-radius:8px;
            box-shadow:0 6px 25px #0009;box-sizing:border-box;font:12px/1.45 monospace;
            z-index:2147483647;touch-action:manipulation}
          #${id}[hidden],#${id} [hidden]{display:none!important}
          #${id} button{font:11px/1.2 sans-serif;min-height:30px;cursor:pointer}
          #${id} .${id}-btn{border:1px solid #616161;border-radius:4px;background:#292929;
            color:#fff;padding:6px;touch-action:manipulation}
          #${id} .${id}-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:4px}
          #${id} .${id}-title{font-weight:bold;flex:1 1 120px;min-width:0;overflow:hidden;text-overflow:ellipsis}
          #${id} .${id}-body{flex:1;min-height:0;overflow:auto;white-space:pre-wrap;
            overflow-wrap:anywhere;user-select:text}
          #${id} .${id}-actions{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:5px}
          #${id} .${id}-status{font-size:11px;color:#ace3fc}
          #${id} button:focus-visible{outline:2px solid #91dfff;outline-offset:2px}
          @media(max-width:480px){#${id}{right:8px;bottom:8px;width:calc(100vw - 16px);
            height:290px;font-size:11px}}
          #${id}[data-tw-mode="record"]{height:min(570px,84vh);height:min(570px,84dvh);
            max-height:88vh;max-height:88dvh;background:#101b25;color:#edf5f8;
            font:13px/1.42 system-ui,sans-serif;border-color:#58d7c6;padding:12px;
            bottom:max(10px,env(safe-area-inset-bottom));text-align:left;overflow:hidden}
          #${id}[data-tw-mode="record"] *{box-sizing:border-box}
          #${id}[data-tw-mode="record"] button{font:600 13px/1.2 system-ui,sans-serif;background:#1b3346;
            color:#e6f5ff;border:1px solid #456578;min-height:38px;border-radius:7px;padding:6px 10px}
          #${id}[data-tw-mode="record"] .${id}-toolbar > button:not(:last-child):not([data-back]){display:none}
          #${id}:not([data-tw-mode="record"]) [data-back]{display:none}
          #${id} .${id}-rec{display:flex;flex-direction:column;min-height:0;gap:9px;overflow:auto;overscroll-behavior:contain;padding:1px 4px 1px 1px}
          #${id} .${id}-rec>*{flex:none}
          #${id} .${id}-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
          #${id} .${id}-rstatus{display:block;color:#7aecd5;font-size:14px;line-height:1.4}
          #${id} .${id}-hint{color:#bad9ee;font-size:12px}
          #${id} .${id}-issue{color:#ffbf81;margin:5px 0}
          #${id} .${id}-intro{color:#dde8f3}
          #${id} .${id}-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 9px}
          #${id} .${id}-fields label{display:flex;flex-direction:column;gap:3px;color:#c2e7f8;font:12px/1.45 system-ui,sans-serif}
          #${id} .${id}-rec :is(input,select,textarea){appearance:auto;display:block;margin:0;max-width:100%;min-width:0;
            width:100%;min-height:38px;padding:5px 6px;border-radius:5px;font:16px/1.3 system-ui,sans-serif;
            border:1px solid #4b6b7f;color:#f5fbff;background:#0a141e}
          #${id} .${id}-rec input::placeholder{color:#91a8b8;font-size:13px}
          #${id} .${id}-rec textarea{height:105px;user-select:text}
          #${id} .${id}-recent{font:12px/1.5 ui-monospace,monospace;padding:9px;background:#0b131b;color:#d9e9f3;
            margin:0;border-radius:6px;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text}
          #${id} .${id}-recentTitle{border-top:1px solid #355267;padding-top:10px}
          #${id}[data-tw-mode="record"] :is(button[aria-label^="Start"],button[aria-label^="Confirm"]){background:#86efd9;color:#0e2732}
          #${id}[data-tw-mode="record"] button[aria-label^="Stop"]{background:#502c32;color:#ffe1d7;border-color:#b17567}
          #${id}[data-tw-mini]{width:fit-content;max-width:calc(100vw - 12px);height:auto;padding:5px;right:6px}
          #${id}[data-tw-mini] .${id}-toolbar{display:none}
          #${id}[data-tw-mini] .${id}-bar{gap:4px}
          #${id}[data-tw-mini] button{font-size:12px;padding:5px 7px}
          #${id}[data-tw-mini] strong{color:#8bf6de;padding:0 4px}
          #${id}[data-tw-top]{bottom:auto;top:max(8px,env(safe-area-inset-top))}
          #${id} button:focus-visible,#${id} :is(select,input):focus-visible{outline:2px solid #91dfff;outline-offset:1px}
          @media(prefers-reduced-motion:reduce){.${id}-flash{animation:none}}
        `;
        (document.head || document.body).appendChild(style);
        state.style = style;
    }
    function ensureUI() {
        if (state.destroyed || typeof document === "undefined") return false;
        if (state.root && state.root.isConnected && state.observedBody === document.body) { ensureStyles(); return true; }
        if (state.root && !state.uiObserver && state.root.isConnected) { ensureStyles(); return true; }
        if (state.root) releasePanel();
        if (!document.body) return false;
        ensureStyles();
        const root = document.createElement("section");
        markUI(root);
        root.id = id;
        root.hidden = true;
        root.setAttribute("aria-label", `Debug console: ${namespace}`);
        const toolbar = document.createElement("div");
        toolbar.className = `${id}-toolbar`;
        const title = document.createElement("span");
        title.className = `${id}-title`;
        title.textContent = `🪲 ${namespace}`;
        const back = createButton("Logs", "Return to logs and stop recording", () => showPanel("logs"));
        back.setAttribute("data-back", "");
        toolbar.append(title,
            createButton("Copy", "Copy logs", function () { void copy(this); }),
            createButton("Clear", "Clear logs", clear),
            createButton("🔍", "Inspect Torn DOM element", inspect),
            createButton("Record", "Open activity recorder", showRecorder), back,
            createButton("Hide", "Hide debugger", () => toggleView()));
        const logArea = document.createElement("pre");
        logArea.className = `${id}-body`;
        logArea.style.margin = "0";
        const inspector = document.createElement("div");
        inspector.className = `${id}-body`;
        inspector.hidden = true;
        const actions = document.createElement("div");
        actions.className = `${id}-actions`;
        actions.append(
            createButton("Pick", "Pick element by tapping it", startPicker),
            createButton("↑ Parent", "Inspect parent element", () => moveSelection("parent")),
            createButton("↓ Child", "Inspect first child element", () => moveSelection("child")),
            createButton("Watch", "Watch selected element for DOM mutations", () => { watchElement(); }),
            createButton("Stop watch", "Stop recording changes", stopWatch),
            createButton("Copy DOM", "Copy sanitized DOM report", function () { void copyInspection(this); }),
            createButton("Exit", "Close inspector", stopInspection));
        const status = document.createElement("div");
        status.className = `${id}-status`;
        const details = document.createElement("pre");
        details.style.cssText = "white-space:pre-wrap;overflow-wrap:anywhere;margin:5px 0;font:inherit";
        inspector.append(actions, status, details);
        root.append(toolbar, logArea, inspector);
        document.body.appendChild(root);
        Object.assign(state, { root, logArea, inspector, inspectorText: details, statusBar: status });
        attachUIObserver();
        return true;
    }
    function releasePanel() {
        if (recorder) { recorder.dispose(); recorder = null; }
        if (state.uiObserver) state.uiObserver.disconnect();
        state.uiObserver = state.observedBody = null;
        for (const [button, handler] of state.controls) {
            button.removeEventListener("click", handler);
            const saved = state.statuses.get(button);
            if (saved) {
                clearTimeout(saved.timer);
                button.replaceChildren(...saved.nodes);
                state.statuses.delete(button);
            }
        }
        state.controls.clear();
        stopInspection();
        if (state.root) state.root.remove();
        state.root = state.logArea = state.inspector = state.inspectorText = state.statusBar = null;
    }
    function attachUIObserver() {
        if (typeof MutationObserver === "undefined" || !document.body) return;
        if (state.uiObserver) state.uiObserver.disconnect();
        // Only direct children of body, not the constantly changing React subtree.
        state.uiObserver = new MutationObserver(() => {
            if (state.root && (!state.root.isConnected || state.observedBody !== document.body)) {
                releasePanel();
            }
        });
        state.uiObserver.observe(document.body, { childList: true });
        if (document.documentElement) state.uiObserver.observe(document.documentElement, { childList: true });
        state.observedBody = document.body;
    }
    function showPanel(panel) {
        if (!ensureUI()) return false;
        if (state.panelMode === "record" && panel !== "record" && recorder) recorder.close();
        state.root.hidden = false;
        state.root.setAttribute("data-tw-mode", panel);
        state.panelMode = panel;
        setViewportListeners(panel === "inspect");
        state.logArea.hidden = panel !== "logs";
        state.inspector.hidden = panel !== "inspect";
        if (panel === "logs") renderLogs();
        else if (panel === "inspect") updateInspector();
        return true;
    }
    function toggleView() {
        if (!ensureUI()) return false;
        if (!state.root.hidden) {
            // A hidden debugger must not keep an active DOM picker or watch.
            stopInspection();
            state.root.hidden = true;
            return false;
        }
        showPanel("logs");
        return true;
    }

    function destroy() {
        if (state.destroyed) return;
        state.destroyed = true;
        releasePanel();

        for (const handle of state.frames) {
            if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(handle);
        }
        state.frames.clear();
        for (const [button, saved] of state.statuses) {
            clearTimeout(saved.timer);
            button.replaceChildren(...saved.nodes);
        }
        state.statuses.clear();
        if (state.style) state.style.remove();
        removeHighlight();
        state.root = state.logArea = state.inspector = state.inspectorText = state.statusBar = state.style = null;
        clear();
    }

    return Object.freeze({
        log, info, warn, error, copy, clear, toggleView,
        inspect, inspectElement, watchElement, stopInspection,
        getInspectionReport, copyInspection, destroy, showRecorder
    });
}
