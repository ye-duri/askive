import Foundation
import CryptoKit

// Only the public kiosk UI lives here. No photos, session data, cookies or API responses are cached.
struct KioskLaunch: Decodable {
    let schema: Int
    let scriptHash: String
    let html: String
    private static let remote = URL(string: "https://askive.pages.dev/ipad/launch.json")!
    private static let bundled = Bundle.main.url(forResource: "launch", withExtension: "json").flatMap { try? Data(contentsOf: $0) }
    private static let cached: URL? = bundled.flatMap { bytes in
        let key = SHA256.hash(data: bytes).prefix(10).map { String(format: "%02x", $0) }.joined()
        return FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first?
            .appendingPathComponent("kiosk-launch-" + key + ".json")
    }
    private static func decode(_ data: Data?) -> KioskLaunch? {
        guard let data, data.count <= 4_000_000, let pack = try? JSONDecoder().decode(Self.self, from: data),
              pack.schema == 1, let start = pack.html.range(of: "<script type=\"module\">"),
              let end = pack.html.range(of: "</script>", range: start.upperBound..<pack.html.endIndex),
              Data(SHA256.hash(data: Data(pack.html[start.upperBound..<end.lowerBound].utf8))).base64EncodedString() == pack.scriptHash
        else { return nil }
        return pack
    }
    static func current() -> KioskLaunch? {
        if let url = cached, let pack = decode(try? Data(contentsOf: url)) { return pack }
        return decode(bundled)
    }
    static func discardUpdate() {
        guard let url = cached else { return }
        try? FileManager.default.removeItem(at: url)
        try? FileManager.default.removeItem(at: url.appendingPathExtension("etag"))
    }
    static func refresh() async {
        guard let dest = cached else { return }
        let tagURL = dest.appendingPathExtension("etag")
        var req = URLRequest(url: remote, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 12)
        if FileManager.default.fileExists(atPath: dest.path), let tag = try? String(contentsOf: tagURL, encoding: .utf8) {
            req.setValue(tag, forHTTPHeaderField: "If-None-Match")
        }
        let cfg = URLSessionConfiguration.ephemeral
        cfg.httpShouldSetCookies = false
        cfg.urlCredentialStorage = nil
        let session = URLSession(configuration: cfg)
        defer { session.finishTasksAndInvalidate() }
        guard let (bytes, response) = try? await session.data(for: req),
              let http = response as? HTTPURLResponse, http.url == remote, http.statusCode == 200,
              http.mimeType == "application/json", decode(bytes) != nil else { return }
        do {
            try bytes.write(to: dest, options: .atomic)
            if let tag = http.value(forHTTPHeaderField: "ETag") {
                try tag.write(to: tagURL, atomically: true, encoding: .utf8)
            } else { try? FileManager.default.removeItem(at: tagURL) }
        } catch { /* A full or unavailable cache must not interrupt the kiosk. */ }
    }
    func response(for url: URL) -> HTTPURLResponse {
        // Same camera, origin and script restrictions as the live site; the hash allows this exact bundled module.
        let csp = "default-src 'self'; script-src 'self' 'sha256-\(scriptHash)'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' http://127.0.0.1:4178; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
        return HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: [
            "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp,
            "Permissions-Policy": "camera=(self), microphone=(), geolocation=()", "Referrer-Policy": "no-referrer",
            "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"
        ])!
    }
}
