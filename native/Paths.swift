// Keeping the page's file operations inside the working folder.
import Foundation

/// The real path of `p` (symlinks resolved), or nil if it doesn't exist.
func realPath(_ p: String) -> String? {
    guard let r = realpath(p, nil) else { return nil }
    defer { free(r) }
    return String(cString: r)
}

/// Whether anything (a file, a folder or a link, even one that points nowhere) is at `p`.
func entryExists(_ p: String) -> Bool {
    var st = stat()
    return lstat(p, &st) == 0
}

/// Where a path from the page (relative, "/"-separated, like "images/a.png") really is inside the folder
/// whose real path is `realRoot`; nil when it isn't a plain relative path or leads outside the folder.
/// Symlinks are followed as far as the path exists, so a link planted in a shared folder can't point
/// out of it; the parts after that don't exist yet, so they can't be links.
func containedPath(_ path: String, in realRoot: String) -> String? {
    let parts = path.split(separator: "/", omittingEmptySubsequences: false).map(String.init)
    guard !path.isEmpty, !path.contains("\0"), parts.allSatisfy({ !$0.isEmpty && $0 != "." && $0 != ".." }) else { return nil }
    var existing = 0, base = realRoot
    for i in stride(from: parts.count, to: 0, by: -1) {
        if let r = realPath(realRoot + "/" + parts[0..<i].joined(separator: "/")) { existing = i; base = r; break }
    }
    // the first part that doesn't resolve must not exist at all: a dangling link would be followed on write
    if existing < parts.count && entryExists(base + "/" + parts[existing]) { return nil }
    let result = ([base] + parts[existing...]).joined(separator: "/")
    return result.hasPrefix(realRoot + "/") ? result : nil
}
