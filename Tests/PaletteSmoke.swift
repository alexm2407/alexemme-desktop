import AppKit
import WebKit

private func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}

/// Runs the fixed palette comparison without starting the wallpaper or the Finder integration.
@MainActor
private final class PaletteSmoke: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    private let fixture: URL
    private let probe: String
    private let view: WKWebView
    private let window: NSWindow

    init(fixture: URL, probe: String) {
        self.fixture = fixture
        self.probe = probe
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        view = WKWebView(frame: .zero, configuration: config)
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 480, height: 320),
                          styleMask: [.titled], backing: .buffered, defer: false)
        super.init()
        view.navigationDelegate = self
        window.contentView = view
        window.title = "Confronto storico della palette"
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        window.center()
        window.orderFrontRegardless()
        view.loadFileURL(fixture, allowingReadAccessTo: fixture)
        DispatchQueue.main.asyncAfter(deadline: .now() + 30) { fail("Verifica palette scaduta.") }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        Task { @MainActor in
            do {
                let result = try await webView.callAsyncJavaScript(probe, arguments: [:], in: nil, contentWorld: .page)
                guard let result = result as? [String: Any] else { fail("La prova non ha prodotto misure.") }
                let data = try JSONSerialization.data(withJSONObject: result, options: [.prettyPrinted, .sortedKeys])
                print(String(decoding: data, as: UTF8.self))
                exit(0)
            } catch {
                fail("Verifica palette non riuscita: \(error)")
            }
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error) {
        fail("Caricamento palette non riuscito: \(error)")
    }
}

@main
struct PaletteSmokeMain {
    @MainActor static func main() {
        let arguments = CommandLine.arguments
        guard arguments.count == 3, let probe = try? String(contentsOfFile: arguments[2], encoding: .utf8) else {
            fail("Uso: PaletteSmoke confronto.html verifica.js")
        }
        let app = NSApplication.shared
        let smoke = PaletteSmoke(fixture: URL(fileURLWithPath: arguments[1]), probe: probe)
        app.setActivationPolicy(.accessory)
        app.delegate = smoke
        withExtendedLifetime(smoke) { app.run() }
    }
}
