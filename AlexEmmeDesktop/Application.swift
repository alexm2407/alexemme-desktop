import AppKit
import SwiftUI

@main
enum AlexEmmeDesktop {
    @MainActor
    static func main() {
        let app = NSApplication.shared
        let controller = DesktopApplication()
        app.setActivationPolicy(.accessory)
        app.delegate = controller
        withExtendedLifetime(controller) {
            app.run()
        }
    }
}

@MainActor
final class DesktopApplication: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private static let displayName = "Maree Desktop"
    private var statusItem: NSStatusItem?
    private var preferencesWindow: NSWindow?
    private var settings: SettingsStore?
    private var host: WallpaperHost?
    private let desktopInput = DesktopInput()
    private let wallpaperLibrary = WallpaperLibrary()
    private let wallpaperMenu = NSMenu(title: "Sfondi")
    private var importWallpaperItem: NSMenuItem?
    private let selectedWallpaperKey = "desktop.selectedWallpaper"
    private var selectedWallpaper: ImportedWallpaper?
    private var wallpaperActive = true
    private var manuallyPaused = false

    private let activationItem = NSMenuItem(title: "Disattiva sfondo", action: #selector(toggleWallpaper), keyEquivalent: "")
    private let pauseItem = NSMenuItem(title: "Pausa animazione", action: #selector(togglePause), keyEquivalent: "")
    private let reloadItem = NSMenuItem(title: "Ricarica sfondo", action: #selector(reloadWallpaper), keyEquivalent: "")
    private let timerSummary = NSMenuItem(title: "Orologio del timer", action: nil, keyEquivalent: "")
    private let timerAction = NSMenuItem(title: "Avvia", action: #selector(timerPrimary), keyEquivalent: "")
    private let timerReset = NSMenuItem(title: "Azzera", action: #selector(timerResetPressed), keyEquivalent: "")

    func applicationDidFinishLaunching(_ notification: Notification) {
        configureMenu()
        guard let theme = Bundle.main.resourceURL?.appendingPathComponent("theme", isDirectory: true) else {
            showStartupError("La cartella del tema manca dall’app.")
            return
        }
        do {
            let model = try SettingsStore(
                themeFolder: theme,
                finderAutomationAvailable: DesktopInput.finderAutomationAvailable,
                finderEnabledByDefault: DesktopInput.finderEnabledByDefault
            )
            let renderer = WallpaperHost(themeFolder: theme)
            settings = model
            host = renderer
            let savedWallpaper = UserDefaults.standard.string(forKey: selectedWallpaperKey)
            selectedWallpaper = wallpaperLibrary.wallpapers().first { $0.id == savedWallpaper }
            model.selectPreset(selectedWallpaper)
            renderer.setImportedWallpaper(selectedWallpaper)
            updateWallpaperMenu()
            connect(model, renderer)
            renderer.setAutomaticPauseEnabled(model.automaticPause)
            desktopInput.setWallpaperActive(true)
            renderer.start(settings: model.rendererValues)
            desktopInput.setEnabled(model.finderEnabled)
        } catch {
            showStartupError("Le impostazioni del tema non si sono caricate. " + error.localizedDescription)
        }
    }

    private func connect(_ model: SettingsStore, _ renderer: WallpaperHost) {
        model.onWallpaperImport = { [weak self] in self?.importWallpaper() }
        model.onWallpaperSelect = { [weak self] id in self?.selectWallpaper(id: id) }
        model.onValuesChange = { [weak renderer] values, reset in
            if reset {
                renderer?.resetSettings(values)
            } else {
                renderer?.setSettings(values)
            }
        }
        model.onFinderChange = { [weak self] enabled, request in
            self?.desktopInput.setEnabled(enabled, requestPermission: request)
        }
        model.onAutomaticPauseChange = { [weak renderer] enabled in
            renderer?.setAutomaticPauseEnabled(enabled)
        }
        desktopInput.onIcons = { [weak renderer] icons in renderer?.setDesktopIcons(icons) }
        desktopInput.onPointer = { [weak renderer] point, inside, down in
            renderer?.pointer(atQuartzPoint: inside ? point : nil, down: down)
        }
        desktopInput.onPress = { [weak renderer] point, sequence in renderer?.prepareClick(atQuartzPoint: point, sequence: sequence) }
        desktopInput.onClick = { [weak renderer] point, sequence in renderer?.click(atQuartzPoint: point, sequence: sequence) }
        desktopInput.onStatus = { [weak model] status in model?.finderStatus = status }
        renderer.onTimerState = { [weak self] state in self?.showTimer(state) }
        renderer.onTimerSettings = { [weak self] in self?.openTimerSettings() }
        renderer.onVisibleChange = { [weak self] visible in self?.desktopInput.setSuspended(!visible) }
        renderer.onError = { message in NSLog("%@ · %@", Self.displayName, message) }
    }

    private func configureMenu() {
        let menu = NSMenu(title: Self.displayName)
        menu.delegate = self
        menu.autoenablesItems = false
        menu.addItem(activationItem)
        menu.addItem(pauseItem)
        menu.addItem(reloadItem)
        menu.addItem(.separator())

        let focus = NSMenu(title: "Timer di concentrazione")
        focus.delegate = self
        focus.autoenablesItems = false
        timerSummary.title = "Concentrazione · 25:00"
        timerSummary.isEnabled = false
        focus.addItem(timerSummary)
        focus.addItem(.separator())
        focus.addItem(timerAction)
        focus.addItem(timerReset)
        focus.addItem(.separator())
        let duration = NSMenuItem(title: "Durata del timer…", action: #selector(openTimerSettings), keyEquivalent: "")
        duration.target = self
        focus.addItem(duration)
        let timer = NSMenuItem(title: "Timer di concentrazione", action: nil, keyEquivalent: "")
        timer.submenu = focus
        menu.addItem(timer)

        let wallpapersItem = NSMenuItem(title: "Sfondi", action: nil, keyEquivalent: "")
        wallpapersItem.submenu = wallpaperMenu
        menu.addItem(wallpapersItem)
        wallpaperMenu.autoenablesItems = false
        updateWallpaperMenu()

        menu.addItem(.separator())
        if DesktopInput.finderAutomationAvailable {
            let islands = NSMenuItem(title: "Isole dalle icone…", action: #selector(openIslandsSettings), keyEquivalent: "")
            islands.target = self
            menu.addItem(islands)
        }
        let preferences = NSMenuItem(title: "Impostazioni…", action: #selector(openSettings), keyEquivalent: ",")
        menu.addItem(preferences)
        let guide = NSMenuItem(title: "Guida di Maree Desktop…", action: #selector(openGuide), keyEquivalent: "")
        guide.image = menuLogo()
        menu.addItem(guide)
        let quit = NSMenuItem(title: "Esci da \(Self.displayName)", action: #selector(quitApp), keyEquivalent: "q")
        menu.addItem(quit)
        for item in [activationItem, pauseItem, reloadItem, timerAction, timerReset, preferences, guide, quit] {
            item.target = self
        }

        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        item.menu = menu
        let symbol = NSImage(systemSymbolName: "water.waves", accessibilityDescription: Self.displayName)
        symbol?.isTemplate = true
        item.button?.image = symbol
        if symbol == nil { item.button?.title = "AE" }
        item.button?.setAccessibilityLabel(Self.displayName)
        item.button?.toolTip = Self.displayName
        statusItem = item
    }

    private func menuLogo() -> NSImage? {
        guard let url = Bundle.main.url(forResource: "alexemme-logo", withExtension: "png", subdirectory: "theme/assets"),
              let image = NSImage(contentsOf: url), image.size.height > 0 else {
            let icon = NSImage(named: NSImage.applicationIconName)?.copy() as? NSImage
            icon?.size = NSSize(width: 16, height: 16)
            return icon
        }
        image.size = NSSize(width: 16 * image.size.width / image.size.height, height: 16)
        image.isTemplate = true
        return image
    }

    private func updateWallpaperMenu() {
        wallpaperMenu.removeAllItems()
        let builtIn = addWallpaperItem("AlexEmme Beach", action: #selector(selectWallpaper(_:)))
        builtIn.state = selectedWallpaper == nil ? .on : .off
        let choices = wallpaperLibrary.wallpapers()
        settings?.wallpaperChoices = choices.map { .init(id: $0.id, name: $0.manifest.name) }
        settings?.wallpaperID = selectedWallpaper?.id ?? ""
        for wallpaper in choices {
            let item = addWallpaperItem(wallpaper.manifest.name, action: #selector(selectWallpaper(_:)))
            item.representedObject = wallpaper.id
            item.state = wallpaper.id == selectedWallpaper?.id ? .on : .off
        }
        wallpaperMenu.addItem(.separator())
        importWallpaperItem = addWallpaperItem("Importa temi o sfondi…", action: #selector(importWallpaper))
        importWallpaperItem?.isEnabled = settings?.isImportingWallpaper != true
    }

    @discardableResult
    private func addWallpaperItem(_ title: String, action: Selector) -> NSMenuItem {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: "")
        item.target = self
        wallpaperMenu.addItem(item)
        return item
    }

    @objc private func importWallpaper() {
        guard let settings, !settings.isImportingWallpaper else { return }
        settings.isImportingWallpaper = true
        importWallpaperItem?.isEnabled = false
        let panel = NSOpenPanel()
        #if MAREE_STORE || MAREE_STORE_FINDER
        panel.message = "Scegli un’immagine, un tema o una cartella. Per un tema con immagini, seleziona la cartella che contiene il manifest e le immagini."
        #else
        panel.message = "Scegli immagini, file di tema o cartelle AlexEmme."
        #endif
        panel.prompt = "Importa"
        panel.canChooseDirectories = true
        panel.canChooseFiles = true
        panel.allowsMultipleSelection = true
        NSApp.activate()
        panel.begin { [weak self] response in
            guard let self else { return }
            guard response == .OK else {
                self.settings?.isImportingWallpaper = false
                self.importWallpaperItem?.isEnabled = true
                return
            }
            let selections = panel.urls
            let library = self.wallpaperLibrary
            Task { [weak self] in
                let failures = await Task.detached(priority: .userInitiated) {
                    selections.compactMap { url -> String? in
                        // The open panel grants access to the selected URL for this import.
                        defer { url.stopAccessingSecurityScopedResource() }
                        do {
                            _ = try library.importWallpaper(from: url)
                            return nil
                        } catch {
                            return url.lastPathComponent + " — " + error.localizedDescription
                        }
                    }
                }.value
                guard let self else { return }
                self.settings?.isImportingWallpaper = false
                self.updateWallpaperMenu()
                guard !failures.isEmpty else { return }
                let alert = NSAlert()
                alert.alertStyle = .warning
                alert.messageText = "Alcuni temi non sono stati importati"
                alert.informativeText = failures.joined(separator: "\n")
                alert.runModal()
            }
        }
    }

    @objc private func selectWallpaper(_ item: NSMenuItem) {
        selectWallpaper(id: item.representedObject as? String ?? "")
    }

    private func selectWallpaper(id: String) {
        if id.isEmpty {
            applyWallpaper(nil)
        } else if let wallpaper = wallpaperLibrary.wallpapers().first(where: { $0.id == id }) {
            applyWallpaper(wallpaper)
        }
    }

    private func applyWallpaper(_ wallpaper: ImportedWallpaper?) {
        guard wallpaper?.id != selectedWallpaper?.id else { return }
        selectedWallpaper = wallpaper
        settings?.selectPreset(wallpaper)
        UserDefaults.standard.set(wallpaper?.id, forKey: selectedWallpaperKey)
        host?.setImportedWallpaper(wallpaper)
        updateWallpaperMenu()
    }

    func menuWillOpen(_ menu: NSMenu) {
        let ready = wallpaperActive && host != nil
        timerAction.isEnabled = ready
        timerReset.isEnabled = ready
        reloadItem.isEnabled = ready
        if ready { host?.performTimerAction("request") }
    }

    private func showTimer(_ state: [String: Any]) {
        guard let phase = state["phase"] as? String, let remaining = state["remainingText"] as? String else { return }
        timerSummary.title = "\(phase) · \(remaining)"
        timerAction.title = state["action"] as? String ?? "Avvia"
    }

    @objc private func timerPrimary() {
        host?.performTimerAction("primary")
    }

    @objc private func timerResetPressed() {
        host?.performTimerAction("reset")
    }

    @objc private func togglePause() {
        guard wallpaperActive, let host else { return }
        manuallyPaused.toggle()
        host.setManuallyPaused(manuallyPaused)
        updateMenuLabels()
    }

    @objc private func reloadWallpaper() {
        guard wallpaperActive else { return }
        host?.reload()
    }

    @objc private func toggleWallpaper() {
        guard let host, let settings else { return }
        wallpaperActive.toggle()
        desktopInput.setWallpaperActive(wallpaperActive)
        if wallpaperActive {
            host.setManuallyPaused(manuallyPaused)
            host.start(settings: settings.rendererValues)
        } else {
            desktopInput.setSuspended(true)
            host.stop()
        }
        updateMenuLabels()
    }

    private func updateMenuLabels() {
        activationItem.title = wallpaperActive ? "Disattiva sfondo" : "Attiva sfondo"
        pauseItem.title = manuallyPaused ? "Riprendi animazione" : "Pausa animazione"
        pauseItem.isEnabled = wallpaperActive
        statusItem?.button?.image = NSImage(systemSymbolName: wallpaperActive ? "water.waves" : "pause.circle",
                                           accessibilityDescription: Self.displayName)
    }

    @objc private func openIslandsSettings() {
        settings?.showFinderSettings()
        openSettings()
    }

    @objc private func openTimerSettings() {
        settings?.showTimerSettings()
        openSettings()
    }

    @objc private func openGuide() {
        settings?.showGuide()
        openSettings()
    }

    @objc private func openSettings() {
        guard let settings else { return }
        if preferencesWindow == nil {
            let window = NSWindow(contentViewController: NSHostingController(rootView: DesktopSettingsView(settings: settings)))
            window.title = "Impostazioni di \(Self.displayName)"
            window.styleMask = [.titled, .closable, .miniaturizable, .resizable]
            window.isReleasedWhenClosed = false
            window.setContentSize(NSSize(width: 760, height: 565))
            window.center()
            window.setFrameAutosaveName("AlexEmme Settings")
            preferencesWindow = window
        }
        NSApp.activate()
        preferencesWindow?.makeKeyAndOrderFront(nil)
    }

    @objc private func quitApp() {
        NSApp.terminate(self)
    }

    private func showStartupError(_ message: String) {
        activationItem.isEnabled = false
        pauseItem.isEnabled = false
        reloadItem.isEnabled = false
        NSApp.activate()
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = "Impossibile avviare \(Self.displayName)"
        alert.informativeText = message
        alert.addButton(withTitle: "Chiudi")
        alert.runModal()
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        openSettings()
        return false
    }

    func applicationWillTerminate(_ notification: Notification) {
        desktopInput.setWallpaperActive(false)
        host?.stop()
    }
}
