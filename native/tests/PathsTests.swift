// Tests for Paths.swift. Run with native/test.sh.
import Foundation

@main struct PathsTests {
    static var failures = 0
    static func check(_ ok: Bool, _ what: String, line: Int = #line) {
        if !ok { failures += 1; print("FAIL line \(line): \(what)") }
    }

    static func main() throws {
        let fm = FileManager.default
        let tmp = realPath(NSTemporaryDirectory())! + "/paths-tests-\(UUID().uuidString)"
        let root = tmp + "/library", outside = tmp + "/outside"
        try fm.createDirectory(atPath: root + "/images", withIntermediateDirectories: true)
        try fm.createDirectory(atPath: outside, withIntermediateDirectories: true)
        try Data("x".utf8).write(to: URL(fileURLWithPath: root + "/images/a.png"))
        try fm.createSymbolicLink(atPath: root + "/escape", withDestinationPath: outside)          // a folder outside
        try fm.createSymbolicLink(atPath: root + "/dangling", withDestinationPath: outside + "/new") // to nothing, outside
        try fm.createSymbolicLink(atPath: root + "/self", withDestinationPath: root)                 // the folder itself
        try fm.createSymbolicLink(atPath: root + "/inside", withDestinationPath: root + "/images")  // a folder inside
        defer { try? fm.removeItem(atPath: tmp) }

        // plain paths inside the folder, existing or not
        check(containedPath("project.json", in: root) == root + "/project.json", "new file at the top")
        check(containedPath("images/a.png", in: root) == root + "/images/a.png", "existing file")
        check(containedPath("images/new/b.png", in: root) == root + "/images/new/b.png", "file in a new folder")
        check(containedPath("images", in: root) == root + "/images", "existing folder")
        check(containedPath("inside/a.png", in: root) == root + "/images/a.png", "a link that stays inside is followed")

        // not plain relative paths
        for p in ["", "/etc/hosts", "../outside", "images/../../outside", "./project.json", "images//a.png", "images/", "a\0b"] {
            check(containedPath(p, in: root) == nil, "refuses \(p.debugDescription)")
        }
        // links that lead out
        check(containedPath("escape", in: root) == nil, "a link to a folder outside")
        check(containedPath("escape/new.png", in: root) == nil, "a new file through a link to outside")
        check(containedPath("dangling", in: root) == nil, "a link to nothing")
        check(containedPath("dangling/x", in: root) == nil, "a path through a link to nothing")
        check(containedPath("self", in: root) == nil, "a link to the folder itself is not inside it")

        print(failures == 0 ? "PathsTests: all passed" : "PathsTests: \(failures) failed")
        exit(failures == 0 ? 0 : 1)
    }
}
