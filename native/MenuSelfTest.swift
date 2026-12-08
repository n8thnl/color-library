// --selftest-menus: drives the real menu bar (validate + perform, like a click) and checks the page.
// Leaves the user's data as it found it: every change is undone and settings are restored.
import Cocoa
import WebKit

@MainActor final class MenuSelfTest {
    let web: WKWebView, menus: MenuController
    var log: [String] = [], fails = 0
    init(web: WKWebView, menus: MenuController) { self.web = web; self.menus = menus }

    func item(_ path: [String]) -> (NSMenu, Int)? {
        var menu = NSApp.mainMenu!
        for (n, t) in path.enumerated() {
            guard let i = menu.items.firstIndex(where: { ($0.submenu?.title ?? $0.title) == t || $0.title == t }) else { return nil }
            if n == path.count - 1 { return (menu, i) }
            guard let sub = menu.items[i].submenu else { return nil }
            menu = sub
        }
        return nil
    }
    func enabled(_ path: [String]) -> Bool {
        guard let (m, i) = item(path) else { return false }
        return menus.validateMenuItem(m.items[i])
    }
    func checked(_ path: [String]) -> Bool {
        guard let (m, i) = item(path) else { return false }
        _ = menus.validateMenuItem(m.items[i]); return m.items[i].state == .on
    }
    func click(_ path: [String]) async {
        guard let (m, i) = item(path) else { check(false, "menu item \(path.joined(separator: " ▸ ")) exists"); return }
        guard menus.validateMenuItem(m.items[i]) else { check(false, "\(path.last!) enabled"); return }
        m.performActionForItem(at: i)
        try? await Task.sleep(nanoseconds: 500_000_000)   // page runs the action and posts its state back
    }
    @MainActor func js(_ s: String) async -> Any? {
        try? await web.callAsyncJavaScript(s, arguments: [:], in: nil, contentWorld: .page)
    }
    func check(_ ok: Bool, _ what: String) { log.append((ok ? "PASS " : "FAIL ") + what); if !ok { fails += 1 } }

    @MainActor func run() async -> String {
        try? await Task.sleep(nanoseconds: 2_000_000_000)
        let names = "return JSON.stringify(await new Promise(res => { const q = indexedDB.open('image-color-picker'); q.onsuccess = () => { const g = q.result.transaction('images').objectStore('images').getAll(); g.onsuccess = () => { res(g.result.map(i => i.name + (i.bytes ? '' : ' (old Blob format)'))); q.result.close(); }; }; }))"
        // clear leftovers from earlier interrupted runs through the app itself (select, then Delete Image)
        for _ in 0..<20 {
            let left = await js("""
                const t = [...document.querySelectorAll('.thumb')].find(x => x.querySelector('.name').textContent === 'menu-selftest.png');
                if (!t) return false; t.click(); return true;
                """) as? Bool ?? false
            if !left { break }
            try? await Task.sleep(nanoseconds: 400_000_000)
            await click(["Image", "Delete Image"])
        }
        try? await Task.sleep(nanoseconds: 1_000_000_000)
        let startNames = await js(names) as? String ?? "?"
        log.append("saved images at start: " + startNames)
        let top = NSApp.mainMenu!.items.compactMap { $0.submenu?.title }
        check(top == ["Color Library", "File", "Edit", "Image", "View", "Window"], "top-level menus: \(top)")
        let startTheme = menus.state["theme"] as? String ?? "system"
        let startAutosave = menus.state["autosave"] as? Bool ?? true

        // Appearance
        await click(["View", "Appearance", "Dark"])
        check(await js("return document.documentElement.dataset.theme") as? String == "dark", "View ▸ Appearance ▸ Dark applies the dark theme")
        check(checked(["View", "Appearance", "Dark"]) && !checked(["View", "Appearance", "Light"]), "Dark is checked, Light isn't")
        await click(["View", "Appearance", "Light"])
        check(await js("return document.documentElement.dataset.theme") as? String == "light", "Light applies the light theme")

        // Autosave toggle
        await click(["File", "Autosave"])
        check(checked(["File", "Autosave"]) == !startAutosave, "File ▸ Autosave toggles its checkmark")
        check(await js("return document.querySelector('#autosave').checked") as? Bool == !startAutosave, "…and the page's autosave setting")
        await click(["File", "Autosave"])

        // Image items: disabled with no image; then add a test image and exercise them
        let hadImage = menus.state["hasImage"] as? Bool ?? false
        if !hadImage { check(!enabled(["Edit", "New Palette"]), "New Palette disabled with no image open") }
        // a 40×30 red PNG, added the same way File ▸ Add Images… hands files to the page
        let png = await js("""
            const c = document.createElement('canvas'); c.width = 40; c.height = 30;
            const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 40, 30);
            return c.toDataURL('image/png').split(',')[1];
            """) as? String ?? ""
        log.append("gallery: " + (await js("return JSON.stringify([...document.querySelectorAll('.thumb .name')].map(e => e.textContent))") as? String ?? "?"))
        let before = await js("return document.querySelectorAll('.thumb').length") as? Int ?? -1
        menus.run("addImages", [["name": "menu-selftest.png", "type": "image/png", "data": png]])
        try? await Task.sleep(nanoseconds: 1_500_000_000)
        check(await js("return document.querySelectorAll('.thumb').length") as? Int == before + 1, "Add Images adds to the gallery")
        check(enabled(["Edit", "New Palette"]) && enabled(["View", "Zoom to Fit"]), "image items enabled once an image is open")

        let pals = "return document.querySelectorAll('#palList > li:not(.empty)').length"
        let p0 = await js(pals) as? Int ?? -1
        await click(["Edit", "New Palette"])
        let p1 = await js(pals) as? Int ?? -1
        check(p1 == p0 + 1, "Edit ▸ New Palette adds a palette (\(p0) → \(p1))")
        check(enabled(["Edit", "Undo"]), "Undo enabled after a change")
        await click(["Edit", "Undo"])
        check(await js(pals) as? Int == p0, "Edit ▸ Undo removes it")
        check(enabled(["Edit", "Redo"]), "Redo enabled after undo")

        await click(["Image", "Color Sample", "5 × 5 Average"])
        check(await js("return document.querySelector('#sample').value") as? String == "5" && checked(["Image", "Color Sample", "5 × 5 Average"]), "Image ▸ Color Sample ▸ 5 × 5 sets and checks it")
        await click(["Image", "Color Sample", "1 Pixel"])

        let scale = "return getComputedStyle(document.querySelector('#world')).transform"
        let s0 = await js(scale) as? String
        await click(["View", "Zoom In"])
        check(await js(scale) as? String != s0, "View ▸ Zoom In changes the zoom")
        await click(["View", "Zoom to Fit"])
        await click(["Image", "Resize…"])
        check(await js("return document.activeElement && document.activeElement.id") as? String == "w", "Image ▸ Resize… focuses the width field")
        _ = await js("document.activeElement.blur(); document.querySelectorAll('.menu.open').forEach(m => m.classList.remove('open'))")

        // Remove the test image without the confirm dialog: undo back past the add
        for _ in 0..<10 where (await js("return document.querySelectorAll('.thumb').length") as? Int ?? 0) > before {
            await click(["Edit", "Undo"])
        }
        log.append("gallery: " + (await js("return JSON.stringify([...document.querySelectorAll('.thumb .name')].map(e => e.textContent))") as? String ?? "?"))
        check(await js("return document.querySelectorAll('.thumb').length") as? Int == before, "test image undone; gallery back to \(before)")

        await click(["View", "Appearance", startTheme == "dark" ? "Dark" : startTheme == "light" ? "Light" : "Match System"])
        // wait for the save to finish (the page reports dirty = false once it's written)
        for _ in 0..<40 {
            _ = await js("await window.__app.run('save')")
            try? await Task.sleep(nanoseconds: 250_000_000)
            if menus.state["dirty"] as? Bool == false { break }
        }
        try? await Task.sleep(nanoseconds: 500_000_000)
        try? await Task.sleep(nanoseconds: 1_500_000_000)
        check(menus.state["dirty"] as? Bool == false, "everything saved (no save error)")
        let endNames = await js(names) as? String ?? "?"
        check(endNames == startNames, "saved storage matches the start: \(endNames)")
        return log.joined(separator: "\n") + "\n\(fails == 0 ? "ALL PASSED" : "\(fails) FAILED")"
    }
}
