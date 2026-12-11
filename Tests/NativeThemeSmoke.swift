import AppKit
import Foundation
import WebKit

private func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}

@MainActor
private final class NativeThemeSmoke: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler {
    private let folder: URL
    private let probe: String
    private let snapshot: URL?
    private let palmJSON: String
    private let startPaused: Bool
    private var window: NSWindow!
    private var webView: WKWebView!
    private var savedTimer: String?
    private var timerReply: [String: Any]?
    private var results: [[String: Any]] = []
    private var restoring = false
    private var readyCount = 0
    private var timerSettingsRequests = 0

    init(folder: URL, probe: String, snapshot: URL?, startPaused: Bool) throws {
        self.folder = folder
        self.probe = probe
        self.snapshot = snapshot
        self.startPaused = startPaused
        let assets = folder.appendingPathComponent("assets", isDirectory: true)
        let palmFiles = try FileManager.default.contentsOfDirectory(at: assets, includingPropertiesForKeys: nil)
            .filter { $0.lastPathComponent.hasPrefix("beach-coconut-palm-") || $0.lastPathComponent.hasPrefix("shore-") }
        let palmURLs = try Dictionary(uniqueKeysWithValues: palmFiles.map {
            let mime = $0.pathExtension == "jpg" ? "image/jpeg" : "image/png"
            return ($0.lastPathComponent, "data:" + mime + ";base64," + (try Data(contentsOf: $0)).base64EncodedString())
        })
        let serialized = try JSONSerialization.data(withJSONObject: palmURLs)
        self.palmJSON = String(decoding: serialized, as: UTF8.self)
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1100, height: 660),
                          styleMask: [.titled], backing: .buffered, defer: false)
        window.title = "Verifica offline di AlexEmme Beach"
        window.center()
        loadTheme()
        window.makeKeyAndOrderFront(nil)
        NSApplication.shared.activate()
        DispatchQueue.main.asyncAfter(deadline: .now() + 30) { fail("Verifica WebKit scaduta.") }
    }

    private func loadTheme() {
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: "alexemmeHost")
        timerSettingsRequests = 0
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.inactiveSchedulingPolicy = .none
        config.userContentController.add(self, name: "alexemmeHost")
        let savedObject = savedTimer.map { $0 as Any } ?? NSNull()
        let savedData = try? JSONSerialization.data(withJSONObject: savedObject, options: [.fragmentsAllowed])
        let saved = savedData.map { String(decoding: $0, as: UTF8.self) } ?? "null"
        let script = """
        window.alexemmeHost = true;
        window.desklandPaused = \(startPaused);
        window.alexemmeTimerSaved = \(saved);
        window.alexemmePalmURLs = \(palmJSON);
        window.nativeSmokeDraws = [];
        window.nativeSmokeErrors = [];
        addEventListener('error', event => nativeSmokeErrors.push(event.message || String(event.target?.src || 'errore')));
        const smokeDrawImage = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
            const result = smokeDrawImage.call(this, image, ...args);
            if (image?.src?.endsWith('/leccamuffo-run.png')) {
                const {a, d, e, f} = this.getTransform();
                nativeSmokeDraws.push({x: e / a, y: f / d, frame: args[0] / args[2], width: args[6], height: args[7]});
                if (nativeSmokeDraws.length > 180) nativeSmokeDraws.shift();
            }
            return result;
        };
        """
        config.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart,
                                                                  forMainFrameOnly: true))
        webView = WKWebView(frame: NSRect(origin: .zero, size: window.frame.size), configuration: config)
        webView.navigationDelegate = self
        window.contentView = webView
        let file = folder.appendingPathComponent("index.html")
        let entry = file.appending(queryItems: [URLQueryItem(name: "wallpaper", value: "1")])
        webView.loadFileURL(entry, allowingReadAccessTo: folder)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any] else { return }
        switch body["type"] as? String {
        case "ready": readyCount += 1
        case "timerSave": savedTimer = body["value"] as? String
        case "timer": timerReply = body
        case "timerSettings": timerSettingsRequests += 1
        default: break
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error) {
        fail("Caricamento locale non riuscito: \(error)")
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: any Error) {
        fail("Navigazione locale non riuscita: \(error)")
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        Task { @MainActor in
            do {
                let output = try await webView.callAsyncJavaScript(probe, arguments: ["restoring": restoring],
                                                                    in: nil, contentWorld: .page)
                guard let checks = output as? [String: Any] else { fail("Il probe non ha prodotto un esito.") }
                if let expected = checks["richiesteImpostazioniTimer"] as? Int, expected != timerSettingsRequests {
                    fail("Il numero di richieste per le impostazioni del timer non corrisponde.")
                }
                guard timerReply?["status"] as? String == "paused",
                      timerReply?["remainingText"] as? String != nil,
                      let savedTimer, savedTimer.contains("\"status\":\"paused\"") else {
                    fail("Stato del timer assente dal canale nativo.")
                }
                results.append(checks)
                if restoring {
                    guard readyCount == 2 else { fail("Il canale nativo non ha segnalato entrambi i caricamenti.") }
                    let data = try JSONSerialization.data(withJSONObject: results, options: [.prettyPrinted, .sortedKeys])
                    print(String(decoding: data, as: UTF8.self))
                    exit(0)
                }
                if let snapshot {
                    let config = WKSnapshotConfiguration()
                    config.afterScreenUpdates = true
                    let image = try await webView.takeSnapshot(configuration: config)
                    guard let tiff = image.tiffRepresentation, let rgba = NSBitmapImageRep(data: tiff),
                          let png = rgba.representation(using: .png, properties: [:]) else {
                        fail("Anteprima WebKit non disponibile.")
                    }
                    try png.write(to: snapshot)
                }
                restoring = true
                loadTheme()
            } catch {
                fail("Verifica WebKit non riuscita: \(error)")
            }
        }
    }
}

@main
struct NativeThemeSmokeMain {
    @MainActor static func main() {
        let arguments = CommandLine.arguments
        guard arguments.count >= 3, let probe = try? String(contentsOfFile: arguments[2], encoding: .utf8) else {
            fail("Uso: NativeThemeSmoke cartella-del-tema controllo.js [anteprima.png] [--start-paused]")
        }
        let folder = URL(fileURLWithPath: arguments[1], isDirectory: true)
        let options = arguments.dropFirst(3)
        let snapshot = options.first { $0 != "--start-paused" }.map { URL(fileURLWithPath: $0) }
        let app = NSApplication.shared
        guard let test = try? NativeThemeSmoke(folder: folder, probe: probe, snapshot: snapshot,
                                               startPaused: options.contains("--start-paused")) else {
            fail("Impossibile leggere le risorse grafiche del tema.")
        }
        app.setActivationPolicy(.accessory)
        app.delegate = test
        app.run()
    }
}
