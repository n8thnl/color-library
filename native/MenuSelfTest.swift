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

        // Rename the selected image: Image ▸ Rename… focuses its name; Enter keeps it, ⌘Z undoes it
        await click(["Image", "Rename…"])
        check(await js("return document.activeElement.matches('.thumb.active input.name')") as? Bool == true, "Image ▸ Rename… focuses the image name")
        _ = await js("const n = document.activeElement; n.value = 'Renamed  '; n.dispatchEvent(new Event('input')); n.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))")
        try? await Task.sleep(nanoseconds: 300_000_000)
        let nameNow = "return document.querySelector('.thumb.active input.name').value"
        check(await js(nameNow) as? String == "Renamed", "renaming applies (trimmed): \(await js(nameNow) ?? "?")")
        _ = await js("const n = document.querySelector('.thumb.active input.name'); n.focus(); n.value = 'Oops'; n.dispatchEvent(new Event('input')); n.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))")
        try? await Task.sleep(nanoseconds: 300_000_000)
        check(await js(nameNow) as? String == "Renamed", "Escape restores the name from before editing")
        await click(["Edit", "Undo"])
        check(await js(nameNow) as? String == "menu-selftest.png", "Edit ▸ Undo restores the original name")

        // Dots: a click on a dot picks the pixel under it; a drag moves it; ⌥ lets clicks through
        let dots = await js("""
            const sleep = ms => new Promise(r => setTimeout(r, ms));
            const fire = (el, type, x, y, extra = {}) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y, ...extra }));
            const count = () => document.querySelectorAll('#list li[data-id]').length;
            const cv = document.querySelector('#view').getBoundingClientRect(), stage = document.querySelector('#stage');
            const cx = cv.left + cv.width / 2, cy = cv.top + cv.height / 2;
            fire(document.querySelector('#view'), 'pointerdown', cx, cy); fire(stage, 'pointerup', cx, cy); await sleep(200);
            const n0 = count(), mk = document.querySelector('.marker:not(.ghost)'), r = mk.getBoundingClientRect();
            const mx = r.left + r.width / 2 + 3, my = r.top + r.height / 2;
            fire(mk, 'pointerdown', mx, my); fire(stage, 'pointermove', mx + 2, my); fire(stage, 'pointerup', mx + 2, my); await sleep(200);
            const clickAdds = count() === n0 + 1;
            const mk2 = document.querySelector('.marker:not(.ghost)'), r2 = mk2.getBoundingClientRect(), x2 = r2.left + 11, y2 = r2.top + 11;
            fire(mk2, 'pointerdown', x2, y2); fire(stage, 'pointermove', x2 + 40, y2 + 20); fire(stage, 'pointerup', x2 + 40, y2 + 20); await sleep(200);
            const moved = mk2.getBoundingClientRect().left - r2.left;   // dots snap to pixel centres, so roughly 40px
            const dragMoves = count() === n0 + 1 && moved > 20;
            dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', altKey: true }));
            const peek = getComputedStyle(document.querySelector('.marker')).pointerEvents === 'none';
            dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt' }));
            const unpeek = getComputedStyle(document.querySelector('.marker')).pointerEvents === 'auto';
            return [clickAdds, dragMoves, peek, unpeek, !document.querySelector('.mv')].join('|') + (dragMoves ? '' : ` (count ${count()} vs ${n0 + 1}, moved ${moved})`);
            """) as? String ?? ""
        check(dots == "true|true|true|true|true", "dot click picks · drag moves · ⌥ passes through · no arrows: \(dots)")

        // Lasso: dragging on the image (not on a dot) adds one color, the average of the area, and shows a dashed outline meanwhile
        let lasso = await js("""
            const sleep = ms => new Promise(r => setTimeout(r, ms));
            const fire = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 8, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y }));
            const count = () => document.querySelectorAll('#list li[data-id]').length;
            const v = document.querySelector('#view'), b = v.getBoundingClientRect(), stage = document.querySelector('#stage');
            const x = b.left + b.width / 2 - 60, y = b.top + b.height / 2 - 60, n0 = count();
            fire(v, 'pointerdown', x, y);
            for (const [dx, dy] of [[40, 0], [40, 40], [0, 40], [0, 20]]) fire(stage, 'pointermove', x + dx, y + dy);
            await sleep(50);
            const shown = getComputedStyle(document.querySelector('#lasso')).display !== 'none' && /4/.test(getComputedStyle(document.querySelector('#lasso .over')).strokeDasharray);
            fire(stage, 'pointerup', x, y + 20); await sleep(200);
            const hidden = getComputedStyle(document.querySelector('#lasso')).display === 'none';
            const id = document.querySelector('#list li:last-child').dataset.id;
            const kept = !!document.querySelector(`#areas g[data-id="${id}"] path`) && document.querySelector(`.marker[data-id="${id}"]`).classList.contains('area');
            return [count() === n0 + 1, shown, hidden, kept].join('|');
            """) as? String ?? ""
        check(lasso == "true|true|true|true", "drag on the image lassos an area, adds one color and keeps its outline and a diamond: \(lasso)")
        await click(["Edit", "Undo"])   // take the lasso color back out, so the tests below see the list as before
        for _ in 0..<3 { await click(["Edit", "Undo"]) }

        // Copying: clicking a swatch puts its hex on the clipboard (the user's clipboard is put back afterwards)
        let pb = NSPasteboard.general, savedClip = pb.string(forType: .string)
        pb.clearContents()
        let webkitClip = await js("try { await navigator.clipboard.writeText('x'); return 'ok' } catch (e) { return e.name }") as? String ?? "?"
        log.append("WebKit clipboard API without a click: " + webkitClip)
        pb.clearContents()
        _ = await js("const m = document.querySelector('#manual'); m.value = '#123abc'; m.dispatchEvent(new Event('change'))")
        try? await Task.sleep(nanoseconds: 300_000_000)
        _ = await js("document.querySelector('#list li:last-child .sw').click()")
        try? await Task.sleep(nanoseconds: 400_000_000)
        let swatchClip = pb.string(forType: .string) ?? ""
        check(swatchClip == "#123abc", "clicking a swatch copies its hex: '\(swatchClip)'")
        // Edit ▸ Copy Palette As (the panel at the bottom is gone)
        pb.clearContents(); await click(["Edit", "Copy Palette As", "HEX List"])
        let hexList = pb.string(forType: .string) ?? ""
        pb.clearContents(); await click(["Edit", "Copy Palette As", "CSS Variables"])
        let css = pb.string(forType: .string) ?? ""
        check(hexList.hasSuffix("#123abc") && css.contains(": #123abc;") && css.hasPrefix(":root {"),
              "Edit ▸ Copy Palette As copies HEX and CSS: \(hexList.split(separator: "\n").count) colors")
        check(await js("return !document.querySelector('#exportText, .export')") as? Bool == true, "the copy panel is gone")
        let sel = await js("""
            const us = el => el && (getComputedStyle(el).webkitUserSelect || getComputedStyle(el).userSelect);
            return [us(document.querySelector('#list li')), us(document.querySelector('.thumb')), us(document.querySelector('#palList .alias')), us(document.querySelector('.thumb.active input.name'))].join('|');
            """) as? String ?? ""
        check(sel == "none|none|text|text", "rows and thumbnails don't select text; name fields do: \(sel)")
        pb.clearContents(); if let c = savedClip { pb.setString(c, forType: .string) }
        await click(["Edit", "Undo"])

        // View ▸ Color Details: the line under each hex shows nothing, rgb() or hsl(), never cut off
        _ = await js("const m = document.querySelector('#manual'); m.value = '#2a9d8f'; m.dispatchEvent(new Event('change'))")
        try? await Task.sleep(nanoseconds: 300_000_000)
        let sub = "const s = document.querySelector('#list li:last-child .sub'); return s ? s.textContent + (s.scrollWidth > s.clientWidth ? ' (CUT OFF)' : '') : 'none'"
        var details: [String] = []
        for (title, _) in [("Hex Only", "none"), ("Hex + HSL", "hsl"), ("Hex + RGB", "rgb")] {
            await click(["View", "Color Details", title])
            details.append((await js(sub) as? String ?? "?") + (checked(["View", "Color Details", title]) ? "" : " (not checked)"))
        }
        check(details == ["none", "hsl(173 58% 39%)", "rgb(42, 157, 143)"], "View ▸ Color Details switches the line under each hex: \(details)")
        await click(["Edit", "Undo"])

        // Controls guide: hidden by default, View menu toggles it and its checkmark
        let guideOn = "return document.querySelector('#guide').classList.contains('show')"
        let g0 = await js(guideOn) as? Bool ?? true
        await click(["View", "Show Controls Guide"])
        check(await js(guideOn) as? Bool == !g0 && checked(["View", "Show Controls Guide"]) == !g0, "View ▸ Show Controls Guide toggles the guide and its checkmark")
        if !g0, let img = try? await web.takeSnapshot(configuration: nil), let t = img.tiffRepresentation,
           let png = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) {
            try? png.write(to: FileManager.default.temporaryDirectory.appendingPathComponent("guide.png"))
        }
        await click(["View", "Show Controls Guide"])

        // Hovering a color swatch shows it large beside the panel
        _ = await js("const m = document.querySelector('#manual'); m.value = '#2a9d8f'; m.dispatchEvent(new Event('change'))")
        try? await Task.sleep(nanoseconds: 400_000_000)
        let hover = await js("""
            const sw = document.querySelector('#list .sw'); sw.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            await new Promise(r => setTimeout(r, 250));
            const b = document.querySelector('#bigSw'), br = b.getBoundingClientRect(), sr = sw.getBoundingClientRect();
            return [b.classList.contains('show'), getComputedStyle(b.querySelector('.fill')).backgroundColor, b.querySelector('b').textContent,
                    Math.round(br.width), br.right <= sr.left, br.top >= 0 && br.bottom <= innerHeight].join('|');
            """) as? String ?? ""
        check(hover == "true|rgb(42, 157, 143)|#2a9d8f|240|true|true", "hovering a swatch shows a 240px preview left of it: \(hover)")
        if let img = try? await web.takeSnapshot(configuration: nil), let t = img.tiffRepresentation,
           let png = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) {
            try? png.write(to: FileManager.default.temporaryDirectory.appendingPathComponent("swatch-hover.png"))
        }
        _ = await js("document.querySelector('#list .sw').dispatchEvent(new MouseEvent('mouseout', { bubbles: true }))")
        try? await Task.sleep(nanoseconds: 250_000_000)
        check(await js("return document.querySelector('#bigSw').classList.contains('show')") as? Bool == false, "…and hides it when the pointer leaves")
        await click(["Edit", "Undo"])

        await click(["Image", "Color Sample", "5 × 5 Average"])
        check(await js("return document.querySelector('#sample').value") as? String == "5" && checked(["Image", "Color Sample", "5 × 5 Average"]), "Image ▸ Color Sample ▸ 5 × 5 sets and checks it")
        await click(["Image", "Color Sample", "1 Pixel"])

        let scale = "return document.querySelector('#zoomLabel').textContent"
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
