# Torn debugger 1.0.5 | Maintenance report | 2026-12-12

**Ready for project replacement.** Use the top-level userscript-debugger-module.js.md as raw JavaScript. The existing project attachment has only a source file ID. No matching writable .js.md record was found. The separate legacy .js files were left alone. Replace the attachment in Programming with the delivered file and verify the digest below before any host build. No production embedding, publication, installation or live check took place.

| Artifact | Identity |
|---|---|
| userscript-debugger-module.js.md | 1.0.4 → 1.0.5, BSD-3-Clause, ShavedW00kie |
| Original SHA-256 | b11acfabc20c880deba17fa512e09a47902eaf46ae7c35134ddebef11ffc27d5 |
| Candidate SHA-256 | 3fc738b2b634bdaca4d191bec5bebef2c361ab16496ef1b0794be7dfd8cff11f |
| manifest.json | New schema 1, module release 1.0.5 |
| checker.js | New 1.0.0, disabled by default |
| Torn-api-master-codex(1).md and torn-api-usage-guide(1).md | Both 1.0.1, unchanged |
| Donation_UI_Module.user(3).js | 1.4, unchanged, host only |

The unnumbered userscript-debugger-module.js is 1.0.1 with log and toggleView. Suffix (1) is 1.0.2 with copy and clear. Suffixes (2), (3), (4) match the 1.0.3 ZIP module, which includes inspection but lacks destroy. The 1.0.4 ZIP matches the supplied project file exactly. No earlier 1.0.0, complete commit history or deployed-host inventory was established. inputs.sha256 records the original local names and digests. changes.diff covers the full module change. To roll back, restore rollback/userscript-debugger-module.js.md after verifying its original hash, remove the optional checker and withdraw the 1.0.5 manifest. Rebuild any affected host under a new host version. Rollback restores known privacy and counting faults.

## Findings and evidence

| Function | Finding and change | Checks in test.js or lifecycle.js |
|---|---|---|
| safeSerialize, fieldName | Two legitimate 16-character field names previously collapsed. Keep the two known labels as field names only. Disambiguate other masked or shortened names with numeric suffixes. | Both order checks, aliases, structured |
| redact, safeSerialize | Clipping could expose key fragments. Filter before clipping, omit nested private fields, mask symbols, avoid lazy stack formatting and omit DOM objects. | privacy, getters, cycle |
| getInspectionReport, firstChildren | Multiword attributes and paths could disclose content. Filter tokens, omit paths and visit at most 12 eligible children per level instead of allocating entire child collections. | report, parent, child, report benchmark |
| copyFallback, writeClipboard | Restoring document selection could overwrite input caret. Restore the applicable selection and continue through denied clipboard methods. | fallback, denial, feedback, legacy node restoration |
| handleMutations, updateInspector | Repainting every delivery forced repeated geometry reads. Batch paints, retain sampled history, skip UI-only records across instances. | independent, summary, highlight, watch benchmark |
| observeParents, stopInspection, releasePanel | Detached selections, hidden inspection and orphaned controls could persist. Rebind after moves, end inspection on removal, blur or page hide, disconnect resources and unbind controls. | detach, stopDetach, blur, hide, remount, cleanup, lifecycle |
| createDebuggerCheck | Separate advisory check, no executable remote content. | disabled through offline, including notice, conflict, invalid schema, cache and storage failures |

**Parity.** Both strict-host runs returned the same frozen 14-method interface, arities and async types. log(message, level="INFO"), info/warn/error(message), clear(), stopInspection() and destroy() return undefined. toggleView() reports visibility. inspect(), inspectElement(element) and watchElement(element=selection) return success flags. getInspectionReport() returns text. copy(button=null) and copyInspection(button=null) resolve to booleans. Hide clears inspection. Stop watch ends recording while a selection lifecycle observer remains. Copy and inspection require an active document. Re-pick replacements explicitly. History limits remain 9,564,160 UTF-16 units including separators, 65,536 per entry, 180 visible entries or 131,072 content units, 15,000 per report, 40 samples and up to eight per delivery.

**Privacy boundary.** Only feed reviewed event names, route templates, counts, duration, status and error codes. Arbitrary prose, unexpected field names, opaque identifiers, malicious proxies and application-specific secrets cannot be reliably classified. Review selectors and copied text before sharing. A fallback textarea briefly holds sanitized content in the document. Page scripts can inspect rendered DOM. No API credentials, persistent logs, traffic interception or gameplay actions are needed.

## Test record

Headless Chromium 133.0.6943.0 on Linux x86_64, 390 × 844 viewport, touch emulation, synthetic local DOM. 47/47 candidate checks including 16 checker fixtures. The original failed 10 of 31 shared checks. Both passed 23/23 archived Node 24.24.0 simulations. The archived harness changes only the input filename. Separate lifecycle instrumentation tracked zero active observer instances, listener functions, feedback timers, frames and UI nodes after candidate teardown. Baseline retained 11 button handler registrations on detached controls in the instrumented registry. This does not establish a permanent heap leak. No heap snapshot was taken.

| Work per run | 1.0.4 work ms | 1.0.5 work ms | Through next frame ms, before → after |
|---|---:|---:|---:|
| 2,000 hidden structured logs | 8.5 | 6.2 | 16.7 → 16.6 |
| 2,000 visible structured logs | 7.1 | 6.6 | 19.4 → 18.8 |
| 25 reports on 2,500 children | 20.0 | 1.6 | 20.1 → 16.6 |
| 100 attribute changes in separate microtasks | 4.0 | 0.7 | 16.8 → 17.0 |

Medians of seven measured repetitions after one warm-up per workload and version. Work includes serialization and enqueueing or observer microtasks, excluding the next frame. Frame elapsed includes scheduling and is not a paint measurement. Hidden/visible scrollHeight reads stayed 0/1. Report getAttribute calls fell from 500 to 475. Watch calls fell from 401 to 104 and selected-element geometry reads from 100 to 1. Geometry reads are a layout proxy. Frame latency was effectively unchanged for watch. Logging differences are noisy. No device speedup is assumed. Full samples in results.json use columns work ms, through-frame ms, target rectangle reads, scrollHeight reads and getAttribute calls.

To reproduce, use an extracted working copy. With Node, Python 3, Playwright and Chromium installed, run these from the package directory. Set CHROME to an absolute Chromium executable if using a system build. verify.py regenerates results.json. Copy legacy.cjs beside the rollback file to repeat the archived tests there.

```sh
node --check < userscript-debugger-module.js.md
node --check checker.js
node legacy.cjs
python verify.py
```

## Host and update procedure

1. Extract the exact existing module bytes from the host. Compare version and SHA-256 with manifest.json. Diff any local change or higher version and reconcile before embedding. Preserve customized behavior. Embed one verified copy inside the strict host IIFE. Keep the host's own @name, filename, version, relevant @match and grants, project namespace, author and BSD-3-Clause. Increment the host independently. Re-extract and hash after building.
2. Initialize with `const MyDebug = initializeModularDebugger(GM_info.script.name);` when manager metadata exists. Otherwise pass the host's literal name. Route diagnostics through MyDebug.log. In the host settings mount one 🪲 button and one 📋 Copy Logs to Clipboard button beside support. Use toggleView() and a normal click function calling MyDebug.copy(this). Observe the settings parent only, guard remounts and destroy on teardown. Donation UI 1.4 starts itself on body and uses shared IDs. Adapt its placement and IDs inside each host. Per codex Acceptable usage, check webmaster permission before enabling voluntary real-money support in a published API tool.
3. No trusted URL was supplied. Leave createDebuggerCheck() unconfigured. For future activation publish only after authorization, serve manifest.json as application/json at a trusted static HTTPS URL with CORS for the host and no redirects. Pin its exact origin and full canonical URL as the two arguments in host source. Never derive them from the page. Create one checker per host and call the returned function with a connected settings status element when settings open. Do not await it in the startup path. The same-major policy assumes future releases preserve the interface. A notice means review the next tested host release. The digest is a comparison value, not a signature.
4. The check sends a credential-free GET with no referrer, player fields or logs. Normal transport metadata such as IP and browser Origin can still reach the server. It uses a 24-hour advisory cache, one pending request per checker, five-minute local failure cooldown and eight-second network abort. PDA_storage getMany/setMany precede GM, browser storage and memory. Browser cache is untrusted and can affect notices only. No cross-tab lock. CSP, CORS or blocked storage may prevent a check. Metadata is validated but an unadvertised oversized body is read before the length check. Never execute it.
5. For [Tampermonkey](https://www.tampermonkey.net/documentation.php#meta:updateURL) use a higher host @version and configured @updateURL and @downloadURL for the tested host. Check for updates in the dashboard. For [Torn PDA](https://www.tornpda.com/changelog/) review available remote user script updates in the app. For manually pasted scripts or unavailable updates, back up the existing entry and replace its entire source with the verified host release, save and reload. Avoid duplicate entries. Never install the .js.md module or point manager update fields at the JSON manifest.

## Unrun acceptance checks

On desktop Tampermonkey and physical Android/iOS Torn PDA, use a reviewed host on its manually opened match. Confirm one settings row after navigation and a React remount. Toggle with keyboard and tap. Pick a harmless link, verify no navigation, move parent and child, cancel with Escape or Exit, then watch and switch apps. On return require a fresh selection. Verify no extra Torn traffic. Copy known synthetic counters, deny clipboard access, check focus and label restoration after 1.3 seconds. Check native storage after restart with an authorized staging manifest, then test offline. Verify manager update and rollback using two signed-off host versions. Earlier capture listeners and platform-specific tap behavior require device validation. No live Torn session, real React runtime, physical manager, permission dialog, native bridge or live update server was tested.
