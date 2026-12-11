import SwiftUI
import WebKit
import CryptoKit

enum StudioPageState { case loading, ready, failed }

struct StudioWebView: UIViewRepresentable {
    var settingsRevision = 0
    var retryRevision = 0
    var onState: (StudioPageState) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(onState: onState) }
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        for name in ["studioFrame", "studioReady"] {
            config.userContentController.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: name)
        }
        // Reveal the web UI once its buttons exist; do not wait for fonts, audio or other images.
        config.userContentController.addUserScript(WKUserScript(source: """
            document.addEventListener('DOMContentLoaded', () => {
              if (document.querySelector('#frame-options button') && document.getElementById('intro-start')) {
                requestAnimationFrame(() => window.webkit.messageHandlers.studioReady.postMessage(null));
              }
            }, {once:true});
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator
        let background = UIColor(named: "LaunchBackground")!
        web.isOpaque = false
        web.backgroundColor = background
        web.underPageBackgroundColor = background
        web.scrollView.backgroundColor = background
        web.allowsBackForwardNavigationGestures = false
        web.scrollView.bounces = false
        context.coordinator.open(web, setup: false)
        return web
    }
    func updateUIView(_ web: WKWebView, context: Context) {
        let c = context.coordinator
        if c.settingsRevision != settingsRevision {
            c.settingsRevision = settingsRevision
            c.open(web, setup: true)
        } else if c.retryRevision != retryRevision {
            c.retryRevision = retryRevision
            c.open(web, setup: c.lastSetup)
        }
    }
    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply {
        let onState: (StudioPageState) -> Void
        var settingsRevision = 0, retryRevision = 0, lastSetup = false
        private weak var activeWeb: WKWebView?
        private var loadingLocal = false, checkedForUpdate = false
        private var navigation: WKNavigation?
        private var watchdog: Task<Void, Never>?
        init(onState: @escaping (StudioPageState) -> Void) { self.onState = onState }
        func open(_ web: WKWebView, setup: Bool, useBundle: Bool = true) {
            activeWeb = web
            lastSetup = setup
            let url = URL(string: setup ? "https://askive.pages.dev/?setup=1" : "https://askive.pages.dev/")!
            let request = URLRequest(url: url)
            if useBundle, let pack = KioskLaunch.current() {
                loadingLocal = true
                navigation = web.loadSimulatedRequest(request, response: pack.response(for: url), responseData: Data(pack.html.utf8))
            } else {
                loadingLocal = false
                navigation = web.load(request)
            }
        }
        private func show(_ state: StudioPageState) {
            watchdog?.cancel()
            onState(state)
        }
        private func recover() {
            if loadingLocal, let web = activeWeb {
                KioskLaunch.discardUpdate()
                open(web, setup: lastSetup, useBundle: false)
            } else { show(.failed) }
        }
        func trusted(_ url: URL?) -> Bool {
            url?.scheme == "https" && url?.host == "askive.pages.dev" && (url?.port == nil || url?.port == 443)
        }
        func webView(_ webView: WKWebView, didStartProvisionalNavigation n: WKNavigation!) {
            guard navigation === n else { return }
            show(.loading)
            let delay = loadingLocal ? 5 : 20
            watchdog = Task { [weak self] in
                try? await Task.sleep(for: .seconds(delay))
                if !Task.isCancelled { self?.recover() }
            }
        }
        func webView(_ webView: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError error: Error) {
            if navigation === n { recover() }
        }
        func webView(_ webView: WKWebView, didFail n: WKNavigation!, withError error: Error) {
            if navigation === n { recover() }
        }
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { show(.failed) }
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                                   replyHandler: @escaping (Any?, String?) -> Void) {
            guard message.frameInfo.isMainFrame, trusted(message.frameInfo.request.url) else {
                replyHandler(nil, "Unsupported origin"); return
            }
            if message.name == "studioReady" {
                loadingLocal = false
                show(.ready)
                if !checkedForUpdate {
                    checkedForUpdate = true
                    Task(priority: .utility) { await KioskLaunch.refresh() }
                }
                replyHandler(nil, nil); return
            }
            // Only return the three public frame images, and only if they match this edition of the website.
            guard message.name == "studioFrame", let request = message.body as? [String:String],
                  let id = request["id"], ["butter","blue","red"].contains(id),
                  let url = Bundle.main.url(forResource: id, withExtension: "png"),
                  let data = try? Data(contentsOf: url),
                  SHA256.hash(data: data).map({ String(format: "%02x", $0) }).joined() == request["digest"] else {
                replyHandler(nil, nil); return
            }
            replyHandler(data.base64EncodedString(), nil)
        }
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            decisionHandler(trusted(action.request.url) ? .allow : .cancel)
        }
        func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
            decisionHandler(origin.protocol == "https" && origin.host == "askive.pages.dev" && [0,443].contains(origin.port) && trusted(webView.url) && frame.isMainFrame && type == .camera ? .grant : .deny)
        }
    }
}
