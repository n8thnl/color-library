// Color Library — native macOS shell.
// Hosts the web page (dist/color-picker.html, copied in as web/index.html) in a WKWebView, served from the app bundle over a custom
// "colorlibrary://" scheme so the page gets a stable origin for its saved data.
import Cocoa
import WebKit

let kScheme = "colorlibrary"
#if APPSTORE
let kDevModes = false   // App Store build: no self-test or screenshot modes
#else
let kDevModes = true
#endif
/// True when a message comes from the app's own page (main frame, colorlibrary:// origin).
func isAppPage(_ m: WKScriptMessage) -> Bool {
    m.frameInfo.isMainFrame && m.frameInfo.securityOrigin.protocol == kScheme
}
let kStartURL = URL(string: "\(kScheme)://app/index.html")!

// MARK: - Serves files from Contents/Resources/web
final class BundleSchemeHandler: NSObject, WKURLSchemeHandler {
    let root: URL
    init(root: URL) { self.root = root.standardizedFileURL }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        let file = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            task.didFailWithError(NSError(domain: NSURLErrorDomain, code: NSURLErrorFileDoesNotExist))
            return
        }
        let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8",
                     "css": "text/css; charset=utf-8", "json": "application/json", "png": "image/png",
                     "svg": "image/svg+xml"]
        let mime = types[file.pathExtension.lowercased()] ?? "application/octet-stream"
        let resp = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                   headerFields: ["Content-Type": mime, "Content-Length": String(data.count),
                                                  "Cache-Control": "no-cache"])!
        task.didReceive(resp)
        task.didReceive(data)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

// MARK: - App
final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate,
                         WKDownloadDelegate, WKScriptMessageHandler {
    var window: NSWindow!
    var web: WKWebView!
    let selfTest = kDevModes && CommandLine.arguments.contains("--selftest")
    let selfTestFolder = kDevModes && CommandLine.arguments.contains("--selftest-folder")
    let selfTestMenus = kDevModes && CommandLine.arguments.contains("--selftest-menus")
    let screenshots = kDevModes && CommandLine.arguments.contains("--screenshots")
    let resetFolder = kDevModes && CommandLine.arguments.contains("--reset-folder")   // forget the working folder (dev/testing)
    lazy var bridge = NativeBridge(testMode: selfTest || selfTestFolder)
    let menus = MenuController()
    var headless: Bool { selfTest || selfTestFolder || resetFolder || selfTestMenus || screenshots }

    func applicationDidFinishLaunching(_ notification: Notification) {
        menus.build()

        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = screenshots || selfTestMenus ? .nonPersistent() : .default()   // tests never touch the user's library   // persistent: IndexedDB / localStorage survive relaunches
        let webRoot = Bundle.main.resourceURL!.appendingPathComponent("web")
        cfg.setURLSchemeHandler(BundleSchemeHandler(root: webRoot), forURLScheme: kScheme)

        // Forward page errors to stdout (visible when launched from Terminal) for debugging.
        let ucc = WKUserContentController()
        ucc.add(self, name: "log")
        ucc.add(menus, name: "state")   // page reports undo/autosave/theme… so menu items stay in sync
        ucc.addUserScript(WKUserScript(source: """
            (() => {
              const send = (k, a) => { try { webkit.messageHandlers.log.postMessage(k + ': ' + [...a].map(String).join(' ')); } catch {} };
              const ce = console.error; console.error = (...a) => { send('console.error', a); ce(...a); };
              addEventListener('error', e => send('error', [e.message, e.filename + ':' + e.lineno]));
              addEventListener('unhandledrejection', e => send('unhandledrejection', [e.reason]));
              addEventListener('securitypolicyviolation', e => send('csp-blocked', [e.effectiveDirective, e.blockedURI]));
            })();
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        // Native file access (folder picker, save panel) in place of Chrome's File System Access API
        ucc.addScriptMessageHandler(bridge, contentWorld: .page, name: "native")
        if let shim = try? String(contentsOf: webRoot.appendingPathComponent("native-fs.js"), encoding: .utf8) {
            ucc.addUserScript(WKUserScript(source: shim, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        cfg.userContentController = ucc

        web = WKWebView(frame: .zero, configuration: cfg)
        menus.web = web
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsMagnification = false
        if #available(macOS 13.3, *) { web.isInspectable = kDevModes }   // Safari ▸ Develop menu, in dev builds

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 920),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "Color Library"
        bridge.window = window
        menus.window = window
        window.collectionBehavior = [.fullScreenPrimary]
        window.minSize = NSSize(width: 760, height: 520)
        window.contentView = web
        window.center()
        if screenshots { window.setContentSize(NSSize(width: 1440, height: 900)) }   // App Store size (×2 on Retina)
        else { window.setFrameAutosaveName("MainWindow") }
        if !headless { window.makeKeyAndOrderFront(nil) }

        web.load(URLRequest(url: kStartURL))
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }


    // MARK: page → native log
    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "log", isAppPage(message) { print("[page] \(message.body)") }
    }

    // MARK: <input type=file> → open panel
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        panel.beginSheetModal(for: window) { r in completionHandler(r == .OK ? panel.urls : nil) }
    }

    // MARK: alert / confirm
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = NSAlert(); a.messageText = message
        a.beginSheetModal(for: window) { _ in completionHandler() }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = message
        a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
        a.beginSheetModal(for: window) { r in completionHandler(r == .alertFirstButtonReturn) }
    }

    // MARK: downloads (<a download>: .icpal export, PNG) → save panel
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload { decisionHandler(.download); return }
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        switch url.scheme {
        case kScheme?, "about"?: decisionHandler(.allow)   // the app's own page (downloads were handled above)
        case "http"?, "https"?, "mailto"?:   // links the user clicks open in their browser or mail app
            if action.navigationType == .linkActivated { NSWorkspace.shared.open(url) }
            decisionHandler(.cancel)
        default: decisionHandler(.cancel)   // file:, data:, other apps' schemes: never loaded in the app
        }
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.canCreateDirectories = true
        panel.beginSheetModal(for: window) { r in
            guard r == .OK, let url = panel.url else { completionHandler(nil); return }
            try? FileManager.default.removeItem(at: url)   // WKDownload refuses to overwrite
            completionHandler(url)
        }
    }

    // MARK: self-test (run with --selftest): checks the web features the page relies on
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard headless else { return }
        if screenshots {
            // sandboxed: the demo comes bundled in dev builds, the shots go in the app's container
            let demo = Bundle.main.url(forResource: "demo", withExtension: "icpal") ?? URL(fileURLWithPath: "/missing/demo.icpal")
            let out = FileManager.default.temporaryDirectory.appendingPathComponent("screenshots")
            Task { @MainActor in
                print("SCREENSHOTS \(out.path)\n" + (await Screenshots(web: web, menus: menus, out: out, demo: demo).run()))
                NSApp.terminate(nil)
            }
            return
        }
        if selfTestMenus {
            Task { @MainActor in
                print("SELFTEST\n" + (await MenuSelfTest(web: web, menus: menus).run()))
                NSApp.terminate(nil)
            }
            return
        }
        let js = """
        const $ = s => document.querySelector(s), sleep = ms => new Promise(res => setTimeout(res, ms));
        if (mode === 'reset') {
          const db = await new Promise((res, rej) => { const q = indexedDB.open('image-color-picker', 2); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
          await new Promise((res, rej) => { const t = db.transaction('meta', 'readwrite'); t.objectStore('meta').delete('dir'); t.oncomplete = res; t.onerror = () => rej(t.error); });
          return 'working folder forgotten; next launch uses browser storage';
        }
        if (mode === 'folder') {
          // Use a folder inside the app's container in place of the picker dialog, then go through
          // the real menu item, so this exercises the page's own folder code.
          await sleep(1500);
          window.showDirectoryPicker = () => window.__nativeFS.debugFolder();
          $('#where').click();
          await sleep(2500);
          const out = { status: $('#status').textContent, storage: $('#storageInfo').textContent };
          try {
            const h = await window.showSaveFilePicker({ suggestedName: 'export-test.icpal' });
            const w = await h.createWritable(); await w.write('{"format":"icpal"}'); await w.close();
            out.saveFile = 'ok: ' + h.name;
          } catch (e) { out.saveFile = 'FAIL ' + e.name + ' ' + e.message; }
          try { const d = await window.__nativeFS.debugFolder(); await d.getFileHandle('nope.txt'); out.notFound = 'no error?!'; }
          catch (e) { out.notFound = e.name; }
          try { const d = await window.__nativeFS.debugFolder(); await (await (await d.getDirectoryHandle('escape')).getFileHandle('hosts')).getFile(); out.symlinkEscape = 'NOT BLOCKED'; }
          catch (e) { out.symlinkEscape = 'blocked (' + e.name + ')'; }
          return JSON.stringify(out, null, 2);
        }
        const r = { origin: location.origin, secure: isSecureContext };
        const open = () => new Promise((res, rej) => { const q = indexedDB.open('selftest', 1);
          q.onupgradeneeded = () => q.result.createObjectStore('s'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
        try {
          const db = await open();
          r.priorRun = await new Promise(res => { const g = db.transaction('s').objectStore('s').get('k'); g.onsuccess = () => res(!!g.result); g.onerror = () => res('err'); });
          await new Promise((res, rej) => { const t = db.transaction('s', 'readwrite'); t.objectStore('s').put(new Blob(['x']), 'k'); t.oncomplete = res; t.onerror = () => rej(t.error); });
          r.indexedDB = 'ok';
        } catch (e) { r.indexedDB = 'FAIL ' + e; }
        try { localStorage.setItem('selftest', '1'); r.localStorage = localStorage.getItem('selftest') === '1' ? 'ok' : 'mismatch'; } catch (e) { r.localStorage = 'FAIL ' + e; }
        r.CompressionStream = typeof CompressionStream;
        r.ClipboardItem = typeof ClipboardItem;
        r.clipboardWrite = typeof (navigator.clipboard && navigator.clipboard.write);
        r.showDirectoryPicker = typeof window.showDirectoryPicker;
        r.showSaveFilePicker = typeof window.showSaveFilePicker;
        r.structuredClone = typeof structuredClone;
        r.createImageBitmap = typeof createImageBitmap;
        await new Promise(res => setTimeout(res, 2000));
        r.appUI = !!document.querySelector('#stage');
        r.galleryImages = document.querySelectorAll('.thumb').length;
        r.status = (document.querySelector('#status') || {}).textContent;
        r.storage = (document.querySelector('#storageInfo') || {}).textContent;
        r.nativeFS = typeof window.__nativeFS;
        // CSP: injected markup must not run script, and nothing may leave the app
        window.__inj = 0;
        const d = document.createElement('div'); d.innerHTML = '<img src="data:," onerror="window.__inj++">'; document.body.append(d);
        await new Promise(res => setTimeout(res, 300)); d.remove();
        r.injectedScriptBlocked = window.__inj === 0;
        try { await fetch('https://example.com/'); r.networkBlocked = false; } catch { r.networkBlocked = true; }
        return JSON.stringify(r, null, 2);
        """
        web.callAsyncJavaScript(js, arguments: ["mode": resetFolder ? "reset" : selfTestFolder ? "folder" : "basic"], in: nil, in: .page) { result in
            switch result {
            case .success(let v): print("SELFTEST \(v)")
            case .failure(let e): print("SELFTEST FAILED \(e)")
            }
            NSApp.terminate(nil)
        }
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        print("navigation failed: \(error)"); if headless { NSApp.terminate(nil) }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        print("load failed: \(error)"); if headless { NSApp.terminate(nil) }
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
