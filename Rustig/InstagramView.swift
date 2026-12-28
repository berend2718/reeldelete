import SwiftUI
import UIKit
import WebKit

/// Toont instagram.com met het filterscript. De inlog blijft bewaard in de app zelf.
struct InstagramView: UIViewRepresentable {
    static let startURL = URL(string: "https://www.instagram.com/?variant=following")!

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        // Zonder deze toevoeging herkent Instagram de app niet als gewone Safari.
        configuration.applicationNameForUserAgent = "Version/18.0 Mobile/15E148 Safari/604.1"
        let script = Self.filterScript()
        // Het datafilter moet in de pagina zelf draaien, om de feed te filteren voordat Instagram hem tekent.
        configuration.userContentController.addUserScript(
            WKUserScript(
                source: "const RUSTIG_ALLEEN_DATA = true;\n" + script,
                injectionTime: .atDocumentStart,
                forMainFrameOnly: true,
                in: .page
            )
        )
        // De rest draait apart, zodat Instagram er niet bij kan.
        configuration.userContentController.addUserScript(
            WKUserScript(
                source: script,
                injectionTime: .atDocumentStart,
                forMainFrameOnly: true,
                in: .defaultClient
            )
        )

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.load(URLRequest(url: Self.startURL))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}

    private static func filterScript() -> String {
        guard let url = Bundle.main.url(forResource: "rustig-instagram.user", withExtension: "js"),
              let source = try? String(contentsOf: url, encoding: .utf8)
        else {
            // Liever niet starten dan Instagram ongefilterd tonen.
            fatalError("Het filterscript ontbreekt in de app.")
        }
        return source
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            guard let url = navigationAction.request.url else {
                decisionHandler(.cancel)
                return
            }
            // Links in ingesloten frames horen bij de pagina zelf.
            if let frame = navigationAction.targetFrame, !frame.isMainFrame {
                decisionHandler(.allow)
                return
            }
            if Self.belongsInApp(url) {
                decisionHandler(.allow)
                return
            }
            decisionHandler(.cancel)
            openInSafari(url)
        }

        /// Links die een nieuw venster willen openen.
        func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for navigationAction: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            if let url = navigationAction.request.url {
                if Self.belongsInApp(url) {
                    webView.load(navigationAction.request)
                } else {
                    openInSafari(url)
                }
            }
            return nil
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            webView.reload()
        }

        func webView(
            _ webView: WKWebView,
            didFailProvisionalNavigation navigation: WKNavigation!,
            withError error: Error
        ) {
            let code = (error as NSError).code
            // Een afgebroken navigatie, zoals bij een omleiding, is geen fout.
            if code == NSURLErrorCancelled || (error as NSError).domain == "WebKitErrorDomain" { return }

            let alert = UIAlertController(
                title: "Instagram laadt niet",
                message: error.localizedDescription,
                preferredStyle: .alert
            )
            alert.addAction(UIAlertAction(title: "Opnieuw proberen", style: .default) { _ in
                webView.load(URLRequest(url: InstagramView.startURL))
            })
            webView.window?.rootViewController?.present(alert, animated: true)
        }

        private static func belongsInApp(_ url: URL) -> Bool {
            if url.scheme == "about" { return true }
            guard url.scheme == "https", let host = url.host?.lowercased() else { return false }
            // Uitgaande links lopen via l.instagram.com en horen in Safari.
            if host == "l.instagram.com" { return false }
            // Facebook is nodig voor "Inloggen met Facebook" en het accountcentrum.
            return ["instagram.com", "facebook.com", "meta.com"].contains { host == $0 || host.hasSuffix("." + $0) }
        }

        private func openInSafari(_ url: URL) {
            // instagram:// en soortgelijke adressen zouden de gewone app openen.
            guard url.scheme == "https" || url.scheme == "http" else { return }
            UIApplication.shared.open(url)
        }
    }
}
