// Native file access for the page, used in place of Chrome's File System Access API
// (which WebKit doesn't have). The page talks to it through native-fs.js.
import Cocoa
import WebKit

struct BridgeError: Error {
    let name: String, message: String
    var reply: String { "\(name): \(message)" }   // native-fs.js turns this into a DOMException
}

final class NativeBridge: NSObject, WKScriptMessageHandlerWithReply {
    weak var window: NSWindow?
    let testMode: Bool
    private var folders: [String: URL] = [:]      // folder id -> URL we are currently accessing
    private var saveTargets: [String: URL] = [:]  // save-panel token -> chosen file
    private let bookmarksKey = "folderBookmarks"

    init(testMode: Bool) { self.testMode = testMode }

    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard isAppPage(message) else { replyHandler(nil, "SecurityError: not allowed from this page"); return }
        guard let body = message.body as? [String: Any], let op = body["op"] as? String else {
            replyHandler(nil, "TypeError: bad message"); return
        }
        let str = { (k: String) in body[k] as? String ?? "" }
        do {
            switch op {
            case "pickFolder":     pickFolder(replyHandler); return
            case "pickSaveFile":   pickSaveFile(name: str("name"), replyHandler); return
            case "restoreFolder":  replyHandler(try restoreFolder(id: str("id")), nil)
            case "stat":           replyHandler(try stat(id: str("id"), path: str("path"), expect: str("expect")), nil)
            case "read":           replyHandler(try read(id: str("id"), path: str("path")), nil)
            case "write":          replyHandler(try write(id: str("id"), path: str("path"), b64: str("data")), nil)
            case "mkdir":          replyHandler(try mkdir(id: str("id"), path: str("path")), nil)
            case "remove":         replyHandler(try remove(id: str("id"), path: str("path")), nil)
            case "copyText":       // WebKit's clipboard API needs a fresh click; menu commands have none
                NSPasteboard.general.clearContents()
                NSPasteboard.general.setString(str("text"), forType: .string)
                replyHandler(["ok": true], nil)
            case "writeSaveFile":  replyHandler(try writeSaveFile(token: str("token"), b64: str("data")), nil)
            case "debugFolder" where testMode:   // self-test only: a folder inside the app's own container
                let url = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("selftest-folder")
                try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
                replyHandler(try register(url), nil)
            default: replyHandler(nil, "TypeError: unknown op \(op)")
            }
        } catch let e as BridgeError { replyHandler(nil, e.reply) }
        catch { replyHandler(nil, "Error: \(error.localizedDescription)") }
    }

    // MARK: folders (security-scoped bookmarks keep access across launches)
    private func pickFolder(_ reply: @escaping (Any?, String?) -> Void) {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.canCreateDirectories = true
        panel.prompt = "Use Folder"
        panel.message = "Choose a folder for Color Library to save your images and palettes in."
        let done: (NSApplication.ModalResponse) -> Void = { r in
            guard r == .OK, let url = panel.url else { reply(nil, "AbortError: The user aborted a request."); return }
            do { reply(try self.register(url), nil) } catch let e as BridgeError { reply(nil, e.reply) }
            catch { reply(nil, "Error: \(error.localizedDescription)") }
        }
        if let w = window { panel.beginSheetModal(for: w, completionHandler: done) } else { done(panel.runModal()) }
    }

    private func register(_ url: URL) throws -> [String: Any] {
        let data = try url.bookmarkData(options: .withSecurityScope, includingResourceValuesForKeys: nil, relativeTo: nil)
        let id = UUID().uuidString
        // Keep only the folder in use: older choices lose their access instead of piling up
        UserDefaults.standard.set([id: data], forKey: bookmarksKey)
        for (old, u) in folders where old != id { u.stopAccessingSecurityScopedResource(); folders[old] = nil }
        _ = url.startAccessingSecurityScopedResource()
        folders[id] = url
        return ["id": id, "name": url.lastPathComponent]
    }

    private func restoreFolder(id: String) throws -> [String: Any] {
        if let url = folders[id] { return ["id": id, "name": url.lastPathComponent] }
        var all = UserDefaults.standard.dictionary(forKey: bookmarksKey) as? [String: Data] ?? [:]
        guard let data = all[id] else { throw BridgeError(name: "NotFoundError", message: "No saved folder") }
        var stale = false
        guard let url = try? URL(resolvingBookmarkData: data, options: .withSecurityScope, relativeTo: nil,
                                 bookmarkDataIsStale: &stale),
              url.startAccessingSecurityScopedResource() else {
            throw BridgeError(name: "NotAllowedError", message: "The folder can't be opened anymore")
        }
        var isDir: ObjCBool = false
        guard FileManager.default.fileExists(atPath: url.path, isDirectory: &isDir), isDir.boolValue else {
            url.stopAccessingSecurityScopedResource()
            throw BridgeError(name: "NotFoundError", message: "The folder was moved or deleted")
        }
        if stale, let fresh = try? url.bookmarkData(options: .withSecurityScope, includingResourceValuesForKeys: nil, relativeTo: nil) {
            all[id] = fresh; UserDefaults.standard.set(all, forKey: bookmarksKey)
        }
        folders[id] = url
        return ["id": id, "name": url.lastPathComponent]
    }

    // A relative path inside an open folder, at its real location; refuses anything that leads out (see Paths.swift).
    private func resolve(_ id: String, _ path: String) throws -> URL {
        guard let root = folders[id] else { throw BridgeError(name: "NotAllowedError", message: "Folder not open") }
        guard let realRoot = realPath(root.path), let real = containedPath(path, in: realRoot) else {
            throw BridgeError(name: "SecurityError", message: "Path outside the folder")
        }
        return URL(fileURLWithPath: real)
    }

    // MARK: file operations
    private func stat(id: String, path: String, expect: String) throws -> [String: Any] {
        let url = try resolve(id, path)
        var isDir: ObjCBool = false
        guard FileManager.default.fileExists(atPath: url.path, isDirectory: &isDir) else {
            throw BridgeError(name: "NotFoundError", message: "\(path) not found")
        }
        if (expect == "dir") != isDir.boolValue {
            throw BridgeError(name: "TypeMismatchError", message: "\(path) is not a \(expect == "dir" ? "folder" : "file")")
        }
        return ["ok": true]
    }

    private func read(id: String, path: String) throws -> [String: Any] {
        let url = try resolve(id, path)
        guard let data = try? Data(contentsOf: url) else { throw BridgeError(name: "NotFoundError", message: "\(path) not found") }
        let mtime = (try? url.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate)??.timeIntervalSince1970 ?? 0
        return ["data": data.base64EncodedString(), "mtime": mtime * 1000]
    }

    private func write(id: String, path: String, b64: String) throws -> [String: Any] {
        let url = try resolve(id, path)
        guard let data = Data(base64Encoded: b64) else { throw BridgeError(name: "TypeError", message: "bad data") }
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: url, options: .atomic)
        return ["ok": true, "bytes": data.count]
    }

    private func mkdir(id: String, path: String) throws -> [String: Any] {
        try FileManager.default.createDirectory(at: try resolve(id, path), withIntermediateDirectories: true)
        return ["ok": true]
    }

    private func remove(id: String, path: String) throws -> [String: Any] {
        let url = try resolve(id, path)
        guard FileManager.default.fileExists(atPath: url.path) else { throw BridgeError(name: "NotFoundError", message: "\(path) not found") }
        try FileManager.default.removeItem(at: url)
        return ["ok": true]
    }

    // MARK: save panel (used by Export ▸ Save file)
    private func pickSaveFile(name: String, _ reply: @escaping (Any?, String?) -> Void) {
        if testMode {   // self-test: no dialog, write into the container (the name only, never a path)
            let file = (name as NSString).lastPathComponent
            let url = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent(file.isEmpty || file == ".." ? "Untitled" : file)
            let token = UUID().uuidString; saveTargets[token] = url
            reply(["token": token, "name": url.lastPathComponent, "path": url.path], nil); return
        }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        panel.canCreateDirectories = true
        let done: (NSApplication.ModalResponse) -> Void = { r in
            guard r == .OK, let url = panel.url else { reply(nil, "AbortError: The user aborted a request."); return }
            let token = UUID().uuidString; self.saveTargets[token] = url
            reply(["token": token, "name": url.lastPathComponent], nil)
        }
        if let w = window { panel.beginSheetModal(for: w, completionHandler: done) } else { done(panel.runModal()) }
    }

    private func writeSaveFile(token: String, b64: String) throws -> [String: Any] {
        // one write per Save dialog: a token can't be used again to overwrite the file later
        guard let url = saveTargets.removeValue(forKey: token) else { throw BridgeError(name: "NotAllowedError", message: "Unknown save target") }
        guard let data = Data(base64Encoded: b64) else { throw BridgeError(name: "TypeError", message: "bad data") }
        try data.write(to: url, options: .atomic)
        return ["ok": true, "bytes": data.count]
    }
}
