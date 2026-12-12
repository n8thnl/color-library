// --screenshots <folder>: makes the App Store screenshots. Runs on throwaway storage (the user's library is
// never touched), imports native/store/demo.icpal, sets up a few scenes and saves each as a PNG.
import Cocoa
import WebKit

@MainActor final class Screenshots {
    let web: WKWebView, menus: MenuController, out: URL, demo: URL
    init(web: WKWebView, menus: MenuController, out: URL, demo: URL) { self.web = web; self.menus = menus; self.out = out; self.demo = demo }

    func js(_ s: String) async -> Any? { try? await web.callAsyncJavaScript(s, arguments: [:], in: nil, contentWorld: .page) }
    func wait(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1e9)) }
    func open(_ name: String, palette: String? = nil) async {
        _ = await js("[...document.querySelectorAll('.thumb')].find(t => t.querySelector('.name').textContent === '\(name)').click()")
        await wait(0.8)
        if let p = palette {
            _ = await js("[...document.querySelectorAll('#palList > li')].find(li => li.querySelector('.alias').value === '\(p)').click(); document.activeElement.blur()")
        }
        menus.run("fit"); await wait(0.6)
    }
    func shot(_ file: String) async -> String {
        _ = await js("document.querySelectorAll('.toast, #toast').forEach(t => t.style.display = 'none')")
        await wait(0.4)
        let cfg = WKSnapshotConfiguration()
        guard let img = try? await web.takeSnapshot(configuration: cfg),
              let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
              let png = rep.representation(using: .png, properties: [:]) else { return "FAIL \(file)" }
        let url = out.appendingPathComponent(file)
        try? png.write(to: url)
        _ = await js("document.querySelectorAll('.toast, #toast').forEach(t => t.style.display = '')")
        return "\(file) \(rep.pixelsWide)×\(rep.pixelsHigh)"
    }

    func run() async -> String {
        try? FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
        await wait(2)
        guard let data = try? Data(contentsOf: demo) else { return "missing \(demo.path)" }
        menus.run("importFiles", [["name": "demo.icpal", "type": "application/json", "data": data.base64EncodedString()]])
        await wait(3)
        await open("Sample sunset.png"); menus.run("deleteImage"); await wait(0.8)   // the first-run sample
        var log: [String] = []

        menus.run("theme", "light")
        await open("Coastal sunset.png", palette: "Golden hour")
        log.append(await shot("1-palette-light.png"))

        menus.run("theme", "dark")
        await open("Alpine lake.png", palette: "Glacier")
        log.append(await shot("2-dark.png"))

        menus.run("theme", "light")
        await open("Autumn canopy.png", palette: "Leaves")
        _ = await js("const f = document.querySelector('#gfilter'); f.value = 'warm'; f.dispatchEvent(new Event('input'))")
        await wait(0.5)
        log.append(await shot("3-tags-filter.png"))
        _ = await js("const f = document.querySelector('#gfilter'); f.value = ''; f.dispatchEvent(new Event('input'))")

        menus.run("theme", "dark")
        await open("Ceramics.png", palette: "Glazes")
        menus.run("export"); await wait(0.8)
        log.append(await shot("4-export.png"))
        _ = await js("document.querySelector('#exportDlg').close()")

        menus.run("theme", "light")
        await open("Coastal sunset.png", palette: "Golden hour")
        menus.run("toggleGuide"); await wait(0.4)
        _ = await js("const s = document.querySelectorAll('#list .sw'); s[Math.min(2, s.length - 1)].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))")
        await wait(0.5)
        log.append(await shot("5-guide-preview.png"))
        menus.run("toggleGuide")
        return log.joined(separator: "\n")
    }
}
