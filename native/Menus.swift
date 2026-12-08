// The Mac menu bar. Items call actions in the page (window.__app.run); the page reports its state
// (undo available, autosave on, theme, …) through the "state" message so items can be enabled/checked.
import Cocoa
import WebKit
import UniformTypeIdentifiers

final class MenuController: NSObject, NSMenuItemValidation, WKScriptMessageHandler {
    weak var web: WKWebView?
    weak var window: NSWindow?
    private(set) var state: [String: Any] = [:]

    private struct Act { let name: String; let arg: Any? }

    // MARK: page → native state
    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard isAppPage(message), let d = message.body as? [String: Any] else { return }
        state = d
        window?.isDocumentEdited = (d["dirty"] as? Bool) ?? false   // dot in the close button when unsaved
    }

    // MARK: native → page actions
    func run(_ name: String, _ arg: Any? = nil) {
        web?.callAsyncJavaScript("if (window.__app) await window.__app.run(name, arg);",
                                 arguments: ["name": name, "arg": arg ?? NSNull()], in: nil, in: .page) { r in
            if case .failure(let e) = r { print("menu action \(name) failed: \(e)") }
        }
    }
    @objc private func act(_ sender: NSMenuItem) {
        if let a = sender.representedObject as? Act { run(a.name, a.arg) }
    }
    @objc func addImages(_ sender: Any?) { openFiles([.image], action: "addImages") }
    @objc func importFile(_ sender: Any?) {
        openFiles([UTType(filenameExtension: "icpal") ?? .json, .json], action: "importFiles")
    }
    @objc func pasteState(_ sender: Any?) { run("pasteText", NSPasteboard.general.string(forType: .string) ?? "") }

    private func openFiles(_ types: [UTType], action: String) {
        guard let window = window else { return }
        let panel = NSOpenPanel()
        panel.allowedContentTypes = types
        panel.allowsMultipleSelection = true
        panel.beginSheetModal(for: window) { r in
            guard r == .OK else { return }
            let files: [[String: Any]] = panel.urls.compactMap { url in
                guard let data = try? Data(contentsOf: url) else { return nil }
                return ["name": url.lastPathComponent,
                        "type": UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? "",
                        "data": data.base64EncodedString()]
            }
            if !files.isEmpty { self.run(action, files) }
        }
    }

    // MARK: enable / check items from the page's state
    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        guard let a = item.representedObject as? Act else { return true }
        let flag = { (k: String) in self.state[k] as? Bool ?? false }
        let folder = state["folder"] as? String ?? ""
        switch a.name {
        case "undo": return flag("canUndo")
        case "redo": return flag("canRedo")
        case "save": return flag("dirty")
        case "toggleAutosave": item.state = flag("autosave") ? .on : .off
        case "chooseFolder": item.title = folder.isEmpty ? "Save to a Folder on Disk…" : "Change Working Folder…"
        case "stopFolder":
            item.title = folder.isEmpty ? "Stop Using the Folder" : "Stop Using “\(folder)”"
            return !folder.isEmpty
        case "colorInfo": item.state = (state["colorInfo"] as? String ?? "rgb") == (a.arg as? String) ? .on : .off
        case "toggleGuide": item.state = flag("guide") ? .on : .off
        case "toggleShowAll": item.state = flag("showAll") ? .on : .off; return flag("hasImage")
        case "theme": item.state = (state["theme"] as? String ?? "system") == (a.arg as? String) ? .on : .off
        case "sample":
            item.state = (state["sample"] as? Int ?? 1) == (a.arg as? Int) ? .on : .off
        case "copyPaletteAs": return flag("hasColors")
        case "savePng", "renameImage", "resizePanel", "resetSize", "newPalette", "deleteImage",
             "zoomIn", "zoomOut", "actualSize", "fit":
            return flag("hasImage")
        default: break
        }
        return true
    }

    // MARK: building
    private func page(_ title: String, _ action: String, _ arg: Any? = nil,
                      key: String = "", mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
        let i = NSMenuItem(title: title, action: #selector(act(_:)), keyEquivalent: key)
        i.keyEquivalentModifierMask = mods
        i.target = self
        i.representedObject = Act(name: action, arg: arg)
        return i
    }
    private func mine(_ title: String, _ sel: Selector, key: String = "", mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
        let i = NSMenuItem(title: title, action: sel, keyEquivalent: key)
        i.keyEquivalentModifierMask = mods
        i.target = self
        return i
    }
    private func std(_ title: String, _ sel: Selector, key: String = "", mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
        let i = NSMenuItem(title: title, action: sel, keyEquivalent: key)   // goes up the responder chain
        i.keyEquivalentModifierMask = mods
        return i
    }
    private func submenu(_ title: String, _ items: [NSMenuItem]) -> NSMenuItem {
        let i = NSMenuItem(title: title, action: nil, keyEquivalent: "")
        let m = NSMenu(title: title); items.forEach { m.addItem($0) }
        i.submenu = m
        return i
    }

    func build() {
        let app = "Color Library"
        let main = NSMenu()
        func top(_ title: String, _ items: [NSMenuItem]) -> NSMenu {
            let item = NSMenuItem(); main.addItem(item)
            let m = NSMenu(title: title); items.forEach { m.addItem($0) }
            item.submenu = m
            return m
        }

        _ = top(app, [
            std("About \(app)", #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
            .separator(),
            std("Hide \(app)", #selector(NSApplication.hide(_:)), key: "h"),
            std("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), key: "h", mods: [.command, .option]),
            std("Show All", #selector(NSApplication.unhideAllApplications(_:))),
            .separator(),
            std("Quit \(app)", #selector(NSApplication.terminate(_:)), key: "q"),
        ])

        _ = top("File", [
            mine("Add Images…", #selector(addImages(_:)), key: "o"),
            mine("Import Color Library File…", #selector(importFile(_:)), key: "o", mods: [.command, .shift]),
            mine("Paste Copied State", #selector(pasteState(_:))),
            .separator(),
            page("Export or Copy as Text…", "export", key: "e"),
            page("Save Resized Image as PNG…", "savePng", key: "e", mods: [.command, .shift]),
            .separator(),
            page("Save Now", "save", key: "s"),
            page("Autosave", "toggleAutosave"),
            .separator(),
            page("Save to a Folder on Disk…", "chooseFolder"),
            page("Stop Using the Folder", "stopFolder"),
            .separator(),
            std("Close Window", #selector(NSWindow.performClose(_:)), key: "w"),
        ])

        _ = top("Edit", [
            page("Undo", "undo", key: "z"),
            page("Redo", "redo", key: "z", mods: [.command, .shift]),
            .separator(),
            std("Cut", #selector(NSText.cut(_:)), key: "x"),
            std("Copy", #selector(NSText.copy(_:)), key: "c"),
            std("Paste", #selector(NSText.paste(_:)), key: "v"),
            std("Select All", #selector(NSText.selectAll(_:)), key: "a"),
            .separator(),
            submenu("Copy Palette As", [
                page("HEX List", "copyPaletteAs", "hex", key: "c", mods: [.command, .shift]),
                page("CSS Variables", "copyPaletteAs", "css"),
                page("JSON", "copyPaletteAs", "json"),
                page("rgb() List", "copyPaletteAs", "rgb"),
            ]),
            .separator(),
            page("New Palette", "newPalette", key: "n", mods: [.command, .shift]),
            page("New Group", "newGroup"),
        ])

        _ = top("Image", [
            page("Rename…", "renameImage"),
            page("Resize…", "resizePanel", key: "r"),
            page("Reset to Original Size", "resetSize"),
            submenu("Color Sample", [
                page("1 Pixel", "sample", 1), page("3 × 3 Average", "sample", 3),
                page("5 × 5 Average", "sample", 5), page("9 × 9 Average", "sample", 9),
            ]),
            .separator(),
            page("Save Resized Image as PNG…", "savePng"),
            .separator(),
            page("Delete Image", "deleteImage"),
        ])

        _ = top("View", [
            page("Zoom In", "zoomIn", key: "="),
            page("Zoom Out", "zoomOut", key: "-"),
            page("Actual Size", "actualSize", key: "0"),
            page("Zoom to Fit", "fit", key: "9"),
            .separator(),
            page("Show Other Palettes’ Dots", "toggleShowAll"),
            page("Show Controls Guide", "toggleGuide", key: "/", mods: [.command, .shift]),
            submenu("Color Details", [
                page("Hex Only", "colorInfo", "none"), page("Hex + RGB", "colorInfo", "rgb"), page("Hex + HSL", "colorInfo", "hsl"),
            ]),
            .separator(),
            submenu("Appearance", [
                page("Match System", "theme", "system"), page("Light", "theme", "light"), page("Dark", "theme", "dark"),
            ]),
            .separator(),
            std("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), key: "f", mods: [.command, .control]),
        ])

        let windowMenu = top("Window", [
            std("Minimize", #selector(NSWindow.performMiniaturize(_:)), key: "m"),
            std("Zoom", #selector(NSWindow.performZoom(_:))),
            .separator(),
            std("Bring All to Front", #selector(NSApplication.arrangeInFront(_:))),
        ])

        NSApp.mainMenu = main
        NSApp.windowsMenu = windowMenu
    }
}
