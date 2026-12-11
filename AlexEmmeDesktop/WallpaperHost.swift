import AppKit
import CoreGraphics
import WebKit

// NotificationCenter delivers power changes on the posting thread.
func observeOnMainActor(_ name: Notification.Name, in center: NotificationCenter,
                        action: @escaping @MainActor @Sendable (Notification.Name) -> Void) -> NSObjectProtocol {
    center.addObserver(forName: name, object: nil, queue: nil) { notification in
        let name = notification.name
        Task { @MainActor in action(name) }
    }
}

/// Owns the desktop windows and the native side of the bundled theme's bridge.
@MainActor
final class WallpaperHost: NSObject {
    private let themeFolder: URL
    private let defaults: UserDefaults
    private var importedWallpaper: ImportedWallpaper?
    private lazy var palmURLs = Self.localPalmURLs(in: themeFolder)
    private var surfaces: [CGDirectDisplayID: WallpaperSurface] = [:]
    private var activePointerDisplay: CGDirectDisplayID?
    private var settings: [String: Double] = [:]
    private var desktopIcons: [CGRect] = []
    private var desktopWidgets: [CGRect] = []
    private var blocker: WKContentRuleList?
    private var startup: Task<Void, Never>?
    private var coverageTimer: Timer?
    private var observations: [(NotificationCenter, NSObjectProtocol)] = []
    private var observationGeneration = 0
    private var isRunning = false
    private var displaysSleeping = false
    private var systemSleeping = false
    private var sessionInactive = false
    private var autoPause = true
    private var visible = false

    private(set) var isManuallyPaused = false
    var onVisibleChange: ((Bool) -> Void)?
    var onTimerState: (([String: Any]) -> Void)?
    var onTimerSettings: (() -> Void)?
    var onError: ((String) -> Void)?

    init(themeFolder: URL, defaults: UserDefaults = .standard) {
        self.themeFolder = themeFolder.resolvingSymlinksInPath().standardizedFileURL
        self.defaults = defaults
        super.init()
    }

    func start(settings: [String: Double]) {
        self.settings = settings.filter { $0.value.isFinite }
        if isRunning {
            sendSettings()
            return
        }
        let entry = themeFolder.appendingPathComponent("index.html")
        guard FileManager.default.isReadableFile(atPath: entry.path) else {
            onError?("Il file index.html di AlexEmme Maree non è disponibile.")
            return
        }
        isRunning = true
        let displays = NSScreen.screens.compactMap(\.alexemmeDisplayID)
        displaysSleeping = !displays.isEmpty && displays.allSatisfy { CGDisplayIsAsleep($0) != 0 }
        bindNotifications()
        if blocker != nil {
            reconcileScreens()
            return
        }
        startup = Task { [weak self] in
            do {
                let list = try await Self.buildOfflineRuleList()
                guard let self, !Task.isCancelled, self.isRunning else { return }
                self.startup = nil
                self.blocker = list
                self.reconcileScreens()
            } catch {
                guard let self, !Task.isCancelled, self.isRunning else { return }
                self.stop()
                self.onError?("WebKit non ha potuto isolare le risorse del tema.")
            }
        }
    }

    func stop() {
        isRunning = false
        startup?.cancel()
        startup = nil
        coverageTimer?.invalidate()
        coverageTimer = nil
        observationGeneration += 1
        for (center, token) in observations { center.removeObserver(token) }
        observations.removeAll()
        activePointerDisplay = nil
        for surface in surfaces.values { surface.close() }
        surfaces.removeAll()
        displaysSleeping = false
        systemSleeping = false
        sessionInactive = false
        updateVisible(false)
    }

    func reload() {
        for surface in surfaces.values { surface.reload() }
        refreshVisibility()
    }

    func setImportedWallpaper(_ wallpaper: ImportedWallpaper?) {
        guard wallpaper?.id != importedWallpaper?.id else { return }
        let needsNewDocument = wallpaper?.media != nil || importedWallpaper?.media != nil
        importedWallpaper = wallpaper
        guard isRunning, needsNewDocument else { return }
        // Recreate the document so an imported image never starts the WebGL renderer.
        for surface in surfaces.values { surface.close() }
        surfaces.removeAll()
        activePointerDisplay = nil
        reconcileScreens()
    }

    func setSettings(_ values: [String: Double]) {
        settings = values.filter { $0.value.isFinite }
        sendSettings()
    }

    func resetSettings(_ values: [String: Double]) {
        settings = values.filter { $0.value.isFinite }
        for surface in surfaces.values {
            surface.updateSettings(settings, reset: true)
        }
    }

    func setManuallyPaused(_ value: Bool) {
        guard isManuallyPaused != value else { return }
        isManuallyPaused = value
        refreshVisibility()
    }

    func setAutomaticPauseEnabled(_ value: Bool) {
        guard autoPause != value else { return }
        autoPause = value
        refreshVisibility()
    }

    /// Input coordinates and icon rectangles are in Quartz global points (origin at the top left).
    func setDesktopIcons(_ icons: [CGRect]) {
        let valid = icons.filter { rect in
            rect.minX.isFinite && rect.minY.isFinite &&
                rect.width.isFinite && rect.height.isFinite && rect.width > 0 && rect.height > 0
        }
        guard desktopIcons != valid else { return }
        desktopIcons = valid
        for surface in surfaces.values { updateIcons(on: surface) }
    }

    func pointer(atQuartzPoint point: CGPoint?, down: Bool = false) {
        let surface = point.flatMap { surface(atQuartzPoint: $0) }
        let nextID = surface?.paused == false ? surface?.displayID : nil
        if let oldID = activePointerDisplay, oldID != nextID {
            surfaces[oldID]?.sendPointer(nil)
        }
        activePointerDisplay = nextID
        if nextID != nil, let surface, let point {
            surface.sendPointer(surface.themePoint(from: point), down: down)
        }
    }

    func prepareClick(atQuartzPoint point: CGPoint, sequence: Int) {
        guard let (surface, local) = clickableSurface(atQuartzPoint: point) else { return }
        surface.sendPress(local, sequence: sequence)
    }

    func click(atQuartzPoint point: CGPoint, sequence: Int) {
        guard let (surface, local) = clickableSurface(atQuartzPoint: point) else { return }
        surface.sendClick(local, sequence: sequence)
    }

    private func clickableSurface(atQuartzPoint point: CGPoint) -> (WallpaperSurface, CGPoint)? {
        guard isRunning, !isManuallyPaused, !isSystemPaused,
              let surface = surface(atQuartzPoint: point), surface.isInitialized else { return nil }
        let local = surface.themePoint(from: point)
        guard !surface.blocksInteraction(at: local) else { return nil }
        // The global monitor already verified this point. Window-list bounds can briefly lag Finder.
        if surface.paused {
            surface.confirmDesktopClick(at: ProcessInfo.processInfo.systemUptime)
            refreshVisibility()
        }
        return surface.paused ? nil : (surface, local)
    }

    func performTimerAction(_ action: String) {
        guard ["primary", "reset", "request"].contains(action) else { return }
        timerSurface()?.sendTimerAction(action)
    }

    private static func buildOfflineRuleList() async throws -> WKContentRuleList {
        // This is applied before any content is loaded, including subresources.
        let rules = """
        [{"trigger":{"url-filter":"^https?://"},"action":{"type":"block"}},
         {"trigger":{"url-filter":"^wss?://"},"action":{"type":"block"}}]
        """
        return try await withCheckedThrowingContinuation { continuation in
            WKContentRuleListStore.default().compileContentRuleList(
                forIdentifier: "alexemme-local-web-v1", encodedContentRuleList: rules
            ) { list, error in
                if let list {
                    continuation.resume(returning: list)
                } else {
                    continuation.resume(throwing: error ?? NSError(domain: "AlexEmmeDesktop.Wallpaper", code: 1))
                }
            }
        }
    }

    private func sendSettings() {
        for surface in surfaces.values { surface.updateSettings(settings) }
    }

    private func updateIcons(on surface: WallpaperSurface) {
        surface.updateIcons(localRects(desktopIcons, on: surface))
        surface.updateWidgets(localRects(desktopWidgets, on: surface))
    }

    private func localRects(_ rectangles: [CGRect], on surface: WallpaperSurface) -> [CGRect] {
        let display = CGDisplayBounds(surface.displayID)
        return rectangles.compactMap { rect -> CGRect? in
            let part = rect.intersection(display)
            guard !part.isNull, !part.isEmpty else { return nil }
            let topLeft = surface.themePoint(from: part.origin)
            let bottomRight = surface.themePoint(from: CGPoint(x: part.maxX, y: part.maxY))
            return CGRect(
                x: topLeft.x, y: topLeft.y,
                width: bottomRight.x - topLeft.x, height: bottomRight.y - topLeft.y
            )
        }
    }

    private func surface(atQuartzPoint point: CGPoint) -> WallpaperSurface? {
        surfaces.values.first { CGDisplayBounds($0.displayID).contains(point) }
    }

    private func timerSurface() -> WallpaperSurface? {
        let mouse = NSEvent.mouseLocation
        let underPointer = NSScreen.screens.first { $0.frame.contains(mouse) }
        if let id = (underPointer ?? NSScreen.main)?.alexemmeDisplayID, let surface = surfaces[id] {
            return surface
        }
        return surfaces[CGMainDisplayID()] ?? surfaces.values.first
    }

    private func observe(_ name: Notification.Name, in center: NotificationCenter,
                         action: @escaping @MainActor @Sendable (WallpaperHost, Notification.Name) -> Void) {
        let generation = observationGeneration
        let token = observeOnMainActor(name, in: center) { [weak self] received in
            guard let self, self.isRunning, self.observationGeneration == generation else { return }
            action(self, received)
        }
        observations.append((center, token))
    }

    private func bindNotifications() {
        let local = NotificationCenter.default
        observe(NSApplication.didChangeScreenParametersNotification, in: local) { host, _ in
            host.reconcileScreens()
        }
        for name in [Notification.Name.NSProcessInfoPowerStateDidChange, ProcessInfo.thermalStateDidChangeNotification] {
            observe(name, in: local) { host, _ in host.renderPowerStateChanged() }
        }
        let workspace = NSWorkspace.shared.notificationCenter
        for name in [NSWorkspace.activeSpaceDidChangeNotification, NSWorkspace.didActivateApplicationNotification] {
            observe(name, in: workspace) { host, _ in host.refreshVisibility() }
        }
        for name in [
            NSWorkspace.screensDidSleepNotification, NSWorkspace.screensDidWakeNotification,
            NSWorkspace.willSleepNotification, NSWorkspace.didWakeNotification,
            NSWorkspace.sessionDidResignActiveNotification, NSWorkspace.sessionDidBecomeActiveNotification
        ] {
            observe(name, in: workspace) { host, name in host.powerOrSessionChanged(name) }
        }
    }

    private var reducesRenderingPower: Bool {
        let process = ProcessInfo.processInfo
        return process.isLowPowerModeEnabled || [.serious, .critical].contains(process.thermalState)
    }

    private func renderPowerStateChanged() {
        let reduced = reducesRenderingPower
        for surface in surfaces.values { surface.setReducedPower(reduced) }
    }

    @objc private func coverageTick(_ timer: Timer) { refreshVisibility() }

    private func powerOrSessionChanged(_ notification: Notification.Name) {
        switch notification {
        case NSWorkspace.screensDidSleepNotification: displaysSleeping = true
        case NSWorkspace.screensDidWakeNotification: displaysSleeping = false
        case NSWorkspace.willSleepNotification: systemSleeping = true
        case NSWorkspace.didWakeNotification:
            systemSleeping = false
            displaysSleeping = false
        case NSWorkspace.sessionDidResignActiveNotification: sessionInactive = true
        case NSWorkspace.sessionDidBecomeActiveNotification: sessionInactive = false
        default: break
        }
        if !isSystemPaused {
            reconcileScreens()
        } else {
            refreshVisibility()
        }
    }

    private var isSystemPaused: Bool { displaysSleeping || systemSleeping || sessionInactive }

    private static func localPalmURLs(in folder: URL) -> String {
        let filenames = ["beach-coconut-palm-v2.png", "beach-coconut-palm-curved.png",
                         "beach-coconut-palm-airy.png", "beach-coconut-palm-windswept.png",
                         "beach-coconut-palm-arch.png", "shore-sand.jpg", "shore-stones.png"]
        let resources = folder.appendingPathComponent("assets", isDirectory: true)
        var images: [String: String] = [:]
        for filename in filenames {
            if let data = try? Data(contentsOf: resources.appendingPathComponent(filename)) {
                let mime = filename.hasSuffix(".jpg") ? "image/jpeg" : "image/png"
                images[filename] = "data:" + mime + ";base64," + data.base64EncodedString()
            }
        }
        guard let json = try? JSONSerialization.data(withJSONObject: images, options: [.withoutEscapingSlashes]),
              let source = String(data: json, encoding: .utf8) else { return "{}" }
        return source
    }

    private func reconcileScreens() {
        guard isRunning, let blocker else { return }
        let screens = NSScreen.screens.compactMap { screen in screen.alexemmeDisplayID.map { ($0, screen) } }
        let currentIDs = Set(screens.map { $0.0 })
        for id in Array(surfaces.keys) where !currentIDs.contains(id) {
            surfaces.removeValue(forKey: id)?.close()
            if activePointerDisplay == id { activePointerDisplay = nil }
        }
        for (id, screen) in screens {
            if let surface = surfaces[id] {
                surface.updateScreen(screen)
                updateIcons(on: surface)
                continue
            }
            let surface = WallpaperSurface(
                displayID: id, screen: screen, themeFolder: themeFolder, blocker: blocker,
                defaults: defaults, palmURLs: importedWallpaper?.media == nil ? palmURLs : "{}",
                importedWallpaper: importedWallpaper, reducedPower: reducesRenderingPower
            )
            surface.onReadyChange = { [weak self] in self?.publishVisibility() }
            surface.onFailure = { [weak self] message in self?.onError?(message) }
            surface.onTimerState = { [weak self] message in
                guard let self, self.timerSurface()?.displayID == id else { return }
                self.onTimerState?(message)
            }
            surface.onTimerSettings = { [weak self] in self?.onTimerSettings?() }
            surfaces[id] = surface
            surface.updateSettings(settings)
            updateIcons(on: surface)
            surface.present()
        }
        refreshVisibility()
    }

    private func refreshVisibility() {
        guard isRunning, !surfaces.isEmpty else {
            coverageTimer?.invalidate()
            coverageTimer = nil
            updateVisible(false)
            return
        }
        let forcedPause = isManuallyPaused || isSystemPaused
        let observingDesktop = !forcedPause
        let snapshot = observingDesktop ? WallpaperCoverage.desktopSnapshot() : .init()
        if observingDesktop, snapshot.widgets != desktopWidgets {
            desktopWidgets = snapshot.widgets
            for surface in surfaces.values { updateIcons(on: surface) }
        }
        var hasCoveredDisplay = false
        let now = ProcessInfo.processInfo.systemUptime
        for surface in surfaces.values {
            let covered = autoPause && observingDesktop && WallpaperCoverage.isCovered(surface.coverageBounds, by: snapshot.windows)
            hasCoveredDisplay = hasCoveredDisplay || covered
            surface.setPaused(WallpaperCoverage.shouldPause(
                forced: forcedPause, covered: covered, desktopClickUntil: surface.desktopClickUntil, now: now
            ))
            surface.checkAnimationHealth()
        }
        if let id = activePointerDisplay, surfaces[id]?.paused != false {
            activePointerDisplay = nil
        }
        publishVisibility()
        // Show Desktop can uncover a display without activating a different application.
        let interval: TimeInterval = hasCoveredDisplay ? 0.4 : 2
        if observingDesktop, coverageTimer?.timeInterval != interval {
            coverageTimer?.invalidate()
            let timer = Timer(
                timeInterval: interval, target: self, selector: #selector(coverageTick(_:)),
                userInfo: nil, repeats: true
            )
            timer.tolerance = min(0.35, interval * 0.2)
            RunLoop.main.add(timer, forMode: .common)
            coverageTimer = timer
        } else if !observingDesktop {
            coverageTimer?.invalidate()
            coverageTimer = nil
        }
    }

    private func publishVisibility() {
        updateVisible(surfaces.values.contains { !$0.paused && $0.isInitialized })
    }

    private func updateVisible(_ next: Bool) {
        guard visible != next else { return }
        visible = next
        onVisibleChange?(next)
    }
}

private extension NSScreen {
    var alexemmeDisplayID: CGDirectDisplayID? {
        (deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value
    }
}

private final class DesktopWallpaperWindow: NSWindow {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

/// Compares window bounds without capturing any screen content.
enum WallpaperCoverage {
    struct DesktopSnapshot {
        var windows: [CGRect] = []
        var widgets: [CGRect] = []
    }

    static func desktopSnapshot() -> DesktopSnapshot {
        guard let list = CGWindowListCopyWindowInfo(.optionOnScreenOnly, kCGNullWindowID) as? [[String: Any]]
        else { return .init() }
        let iconLevel = CGWindowLevelForKey(.desktopIconWindow)
        var snapshot = DesktopSnapshot()
        var owners: [pid_t: String] = [:]
        for info in list {
            guard let layer = (info[kCGWindowLayer as String] as? NSNumber)?.int32Value,
                  layer == 0 || (iconLevel...iconLevel + 5).contains(layer),
                  let bounds = info[kCGWindowBounds as String] as? [String: CGFloat],
                  let x = bounds["X"], let y = bounds["Y"], let width = bounds["Width"], let height = bounds["Height"],
                  width > 0, height > 0 else { continue }
            let rect = CGRect(x: x, y: y, width: width, height: height)
            let alpha = (info[kCGWindowAlpha as String] as? NSNumber)?.doubleValue ?? 1
            if layer == 0, alpha >= 0.96 {
                snapshot.windows.append(rect)
            } else if alpha > 0.1, layer >= iconLevel,
                      let pid = (info[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value {
                let owner = owners[pid] ?? NSRunningApplication(processIdentifier: pid)?.bundleIdentifier ?? ""
                owners[pid] = owner
                if isDesktopWidget(rect: rect, layer: layer, iconLayer: iconLevel, ownerID: owner) {
                    snapshot.widgets.append(rect)
                }
            }
        }
        snapshot.widgets.sort {
            ($0.minX, $0.minY, $0.width, $0.height) < ($1.minX, $1.minY, $1.width, $1.height)
        }
        return snapshot
    }

    static func isDesktopWidget(rect: CGRect, layer: Int32, iconLayer: Int32, ownerID: String) -> Bool {
        guard ownerID == "com.apple.notificationcenterui" else { return false }
        return (iconLayer...iconLayer + 5).contains(layer)
            && (45...720).contains(rect.width) && (45...720).contains(rect.height)
    }

    /// Converts the area between the menu bar and Dock into Quartz screen points.
    static func workArea(display: CGRect, screen: CGRect, visible: CGRect) -> CGRect {
        let usable = screen.intersection(visible)
        guard !usable.isEmpty, !usable.isNull else { return display }
        let xScale = display.width / screen.width
        let yScale = display.height / screen.height
        let area = CGRect(
            x: display.minX + (usable.minX - screen.minX) * xScale,
            y: display.minY + (screen.maxY - usable.maxY) * yScale,
            width: usable.width * xScale, height: usable.height * yScale
        ).intersection(display)
        return area.isNull || area.isEmpty ? display : area
    }

    static func shouldPause(forced: Bool, covered: Bool, desktopClickUntil: TimeInterval, now: TimeInterval) -> Bool {
        forced || (covered && now >= desktopClickUntil)
    }

    static func isCovered(_ display: CGRect, by windows: [CGRect]) -> Bool {
        guard !display.isEmpty else { return false }
        let widthMargin = min(3, display.width / 4)
        let heightMargin = min(3, display.height / 4)
        var exposed = [display.insetBy(dx: widthMargin, dy: heightMargin)]
        for window in windows where window.intersects(display) {
            exposed = exposed.flatMap { subtract(window, from: $0) }
            if exposed.isEmpty { return true }
            // Conservatively keep rendering if the set is unusually fragmented.
            if exposed.count > 128 { return false }
        }
        return false
    }

    private static func subtract(_ window: CGRect, from area: CGRect) -> [CGRect] {
        let overlap = window.intersection(area)
        if overlap.isNull || overlap.isEmpty { return [area] }
        let top = CGRect(x: area.minX, y: area.minY, width: area.width, height: overlap.minY - area.minY)
        let bottom = CGRect(x: area.minX, y: overlap.maxY, width: area.width, height: area.maxY - overlap.maxY)
        let left = CGRect(x: area.minX, y: overlap.minY, width: overlap.minX - area.minX, height: overlap.height)
        let right = CGRect(x: overlap.maxX, y: overlap.minY, width: area.maxX - overlap.maxX, height: overlap.height)
        return [top, bottom, left, right].filter { !$0.isEmpty }
    }
}

struct WallpaperRecovery {
    enum Step: Equatable {
        case reload, reportFailure, wait
    }

    private var attempts = 0
    private var lastRetry: TimeInterval?
    private var reportedFailure = false

    mutating func nextStep(at now: TimeInterval) -> Step {
        if attempts < 2 {
            attempts += 1
            lastRetry = now
            return .reload
        }
        guard !reportedFailure else { return .wait }
        reportedFailure = true
        return .reportFailure
    }

    mutating func rendererResponded(at now: TimeInterval) {
        if let lastRetry, now - lastRetry >= 60 { self = WallpaperRecovery() }
    }
}

@MainActor
private final class WallpaperSurface: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
    let displayID: CGDirectDisplayID
    private let folder: URL
    private let entry: URL
    private let defaults: UserDefaults
    private let timerKey: String
    private let palmURLs: String
    private let importedWallpaper: ImportedWallpaper?
    private var reducedPower: Bool
    private let window: DesktopWallpaperWindow
    private let webView: WKWebView
    private let messages = WeakThemeMessageHandler()
    private var screen: NSScreen
    private var settings: [String: Double] = [:]
    private var ready = false
    private var closed = false
    private var pointerInFlight = false
    private var pendingPointer: [String: Any]?
    private var pendingTimerActions: [String] = []
    private var recovery = WallpaperRecovery()
    private var currentNavigation: WKNavigation?
    private var navigationGeneration = 0
    private var lastProgressAt = ProcessInfo.processInfo.systemUptime
    private(set) var desktopClickUntil: TimeInterval = 0

    private(set) var icons: [CGRect] = []
    private var systemWidgets: [CGRect] = []
    private(set) var paused = true
    private(set) var isInitialized = false {
        didSet { if oldValue != isInitialized { onReadyChange?() } }
    }
    var onReadyChange: (() -> Void)?
    var onFailure: ((String) -> Void)?
    var onTimerState: (([String: Any]) -> Void)?
    var onTimerSettings: (() -> Void)?

    init(displayID: CGDirectDisplayID, screen: NSScreen, themeFolder: URL,
         blocker: WKContentRuleList, defaults: UserDefaults, palmURLs: String,
         importedWallpaper: ImportedWallpaper?, reducedPower: Bool) {
        self.displayID = displayID
        self.screen = screen
        self.palmURLs = palmURLs
        self.importedWallpaper = importedWallpaper
        self.reducedPower = reducedPower
        self.folder = themeFolder
        self.defaults = defaults
        timerKey = Self.timerStorageKey(for: displayID)
        let entryURL = themeFolder.appendingPathComponent("index.html")
        var parts = URLComponents(url: entryURL, resolvingAgainstBaseURL: false)
        parts?.queryItems = [URLQueryItem(name: "wallpaper", value: "1")]
        entry = parts?.url ?? entryURL

        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.preferences.inactiveSchedulingPolicy = .none
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.userContentController.add(blocker)
        if let media = importedWallpaper?.media {
            configuration.setURLSchemeHandler(WallpaperMediaHandler(media), forURLScheme: "alexemme-media")
        }
        webView = WKWebView(frame: .zero, configuration: configuration)
        window = DesktopWallpaperWindow(
            contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: true, screen: screen
        )
        super.init()

        messages.target = self
        webView.configuration.userContentController.add(messages, name: "alexemmeHost")

        webView.navigationDelegate = self
        webView.underPageBackgroundColor = NSColor(red: 0.05, green: 0.13, blue: 0.18, alpha: 1)
        window.contentView = webView
        window.backgroundColor = webView.underPageBackgroundColor
        window.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)))
        window.collectionBehavior = [.stationary, .ignoresCycle, .fullScreenNone]
        window.ignoresMouseEvents = true
        window.hasShadow = false
        window.isOpaque = true
        window.isRestorable = false
        window.isReleasedWhenClosed = false
        window.canHide = false
        updateScreen(screen)
    }

    func present() {
        window.orderFrontRegardless()
        loadDocument()
    }

    func reload() {
        recovery = WallpaperRecovery()
        loadDocument()
    }

    private func loadDocument() {
        guard !closed else { return }
        navigationGeneration += 1
        ready = false
        isInitialized = false
        pointerInFlight = false
        pendingPointer = nil
        lastProgressAt = ProcessInfo.processInfo.systemUptime
        installDocumentScript()
        currentNavigation = webView.loadFileURL(entry, allowingReadAccessTo: folder)
    }

    func checkAnimationHealth() {
        guard !paused, !isInitialized || importedWallpaper?.media == nil else { return }
        let timeout: TimeInterval = isInitialized ? 35 : 18
        guard ProcessInfo.processInfo.systemUptime - lastProgressAt > timeout else { return }
        recoverAnimation()
    }

    private func recoverAnimation() {
        guard !closed else { return }
        switch recovery.nextStep(at: ProcessInfo.processInfo.systemUptime) {
        case .reload: loadDocument()
        case .reportFailure: onFailure?("Il paesaggio non riparte. Scegli «Ricarica sfondo» nel menu.")
        case .wait: break
        }
    }

    func confirmDesktopClick(at now: TimeInterval) {
        // Keep the first press and its release together until the next coverage samples settle.
        desktopClickUntil = now + 0.9
    }

    func close() {
        closed = true
        currentNavigation = nil
        ready = false
        isInitialized = false
        webView.stopLoading()
        webView.navigationDelegate = nil
        webView.configuration.userContentController.removeScriptMessageHandler(forName: "alexemmeHost")
        messages.target = nil
        window.orderOut(nil)
        window.close()
    }

    var coverageBounds: CGRect {
        WallpaperCoverage.workArea(display: CGDisplayBounds(displayID), screen: screen.frame, visible: screen.visibleFrame)
    }

    func updateScreen(_ screen: NSScreen) {
        self.screen = screen
        if window.frame != screen.frame { window.setFrame(screen.frame, display: true) }
        if ready { dispatch("alexemme:layout", insets()) }
    }

    func updateSettings(_ values: [String: Double], reset: Bool = false) {
        settings = values
        guard ready else { return }
        if reset { dispatch("deskland:reset", [:] as [String: Bool]) }
        dispatch("deskland:settings", values)
    }

    func updateIcons(_ next: [CGRect]) {
        guard icons != next else { return }
        icons = next
        dispatch("deskland:icons", rectPayload(icons))
    }

    func updateWidgets(_ next: [CGRect]) {
        guard systemWidgets != next else { return }
        systemWidgets = next
        dispatch("alexemme:widgets", rectPayload(next))
    }

    func blocksInteraction(at point: CGPoint) -> Bool {
        icons.contains { $0.contains(point) } || systemWidgets.contains { $0.contains(point) }
    }

    func setReducedPower(_ value: Bool) {
        guard reducedPower != value else { return }
        reducedPower = value
        dispatch("deskland:lowPower", ["enabled": value])
    }

    func setPaused(_ value: Bool) {
        guard paused != value else { return }
        paused = value
        lastProgressAt = ProcessInfo.processInfo.systemUptime
        if value { sendPointer(nil) }
        dispatch("deskland:pause", ["paused": paused])
    }

    func themePoint(from quartz: CGPoint) -> CGPoint {
        let display = CGDisplayBounds(displayID)
        return CGPoint(
            x: (quartz.x - display.minX) * screen.frame.width / max(display.width, 1),
            y: (quartz.y - display.minY) * screen.frame.height / max(display.height, 1)
        )
    }

    func sendPointer(_ point: CGPoint?, down: Bool = false) {
        if let point {
            pendingPointer = ["x": point.x, "y": point.y, "inside": true, "down": down]
        } else {
            pendingPointer = ["inside": false, "down": false]
        }
        deliverPointer()
    }

    private func deliverPointer() {
        guard ready, !pointerInFlight, let detail = pendingPointer else { return }
        pendingPointer = nil
        pointerInFlight = true
        let generation = navigationGeneration
        dispatch("deskland:pointer", detail) { [weak self] in
            guard let self, !self.closed, generation == self.navigationGeneration else { return }
            self.pointerInFlight = false
            self.deliverPointer()
        }
    }

    func sendPress(_ point: CGPoint, sequence: Int) {
        dispatch("alexemme:press", ["x": point.x, "y": point.y, "sequence": sequence])
    }

    func sendClick(_ point: CGPoint, sequence: Int) {
        dispatch("deskland:click", ["x": point.x, "y": point.y, "button": 0, "sequence": sequence])
    }

    func sendTimerAction(_ action: String) {
        if ready {
            dispatch("alexemme:timer", ["action": action])
        } else if pendingTimerActions.count < 8 {
            pendingTimerActions.append(action)
        }
    }

    private func dispatch(_ event: String, _ detail: Any, completion: (() -> Void)? = nil) {
        guard ready, !closed else { completion?(); return }
        webView.callAsyncJavaScript(
            "window.dispatchEvent(new CustomEvent(eventName, {detail: eventDetail}));",
            arguments: ["eventName": event, "eventDetail": detail],
            in: nil, in: .page
        ) { _ in
            completion?()
        }
    }

    private func rectPayload(_ rectangles: [CGRect]) -> [[String: CGFloat]] {
        rectangles.map { ["x": $0.minX, "y": $0.minY, "w": $0.width, "h": $0.height] }
    }

    private func insets() -> [String: CGFloat] {
        let frame = screen.frame
        let visible = screen.visibleFrame.intersection(frame)
        guard !visible.isNull, !visible.isEmpty else {
            return ["top": 0, "right": 0, "bottom": 0, "left": 0]
        }
        return [
            "top": max(0, frame.maxY - visible.maxY),
            "right": max(0, frame.maxX - visible.maxX),
            "bottom": max(0, visible.minY - frame.minY),
            "left": max(0, visible.minX - frame.minX)
        ]
    }

    private static func timerStorageKey(for displayID: CGDirectDisplayID) -> String {
        if let uuid = CGDisplayCreateUUIDFromDisplayID(displayID)?.takeRetainedValue(),
           let string = CFUUIDCreateString(kCFAllocatorDefault, uuid) {
            return "wallpaper.timer." + (string as String).lowercased()
        }
        return "wallpaper.timer.display-\(displayID)"
    }

    private func installDocumentScript() {
        let controller = webView.configuration.userContentController
        controller.removeAllUserScripts()
        let stored = defaults.string(forKey: timerKey)
        let saved = stored.flatMap { $0.utf8.count <= 4_096 ? $0 : nil }
        let savedLiteral = saved.flatMap { raw in
            try? JSONSerialization.data(withJSONObject: raw, options: [.fragmentsAllowed])
        }.flatMap { String(data: $0, encoding: .utf8) } ?? "null"
        let media = importedWallpaper?.rendererConfiguration.flatMap {
            try? JSONSerialization.data(withJSONObject: $0, options: [.withoutEscapingSlashes])
        }.flatMap { String(data: $0, encoding: .utf8) } ?? "null"
        let source = """
        window.alexemmeHost = true;
        window.alexemmeWallpaper = \(media);
        window.alexemmeReducePower = \(reducedPower);
        window.alexemmeTimerSaved = \(savedLiteral);
        window.alexemmePalmURLs = \(palmURLs);
        window.desklandPaused = true;
        """
        controller.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        guard action.targetFrame?.isMainFrame == true, let url = action.request.url, url.isFileURL,
              url.resolvingSymlinksInPath().standardizedFileURL.path == entry.standardizedFileURL.path else {
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard !closed, let navigation, navigation === currentNavigation else { return }
        ready = true
        lastProgressAt = ProcessInfo.processInfo.systemUptime
        let generation = navigationGeneration
        let events: [[String: Any]] = [
            ["name": "deskland:settings", "detail": settings],
            ["name": "deskland:icons", "detail": rectPayload(icons)],
            ["name": "alexemme:widgets", "detail": rectPayload(systemWidgets)],
            ["name": "alexemme:layout", "detail": insets()],
            ["name": "deskland:lowPower", "detail": ["enabled": reducedPower]],
            ["name": "deskland:pause", "detail": ["paused": paused]]
        ]
        webView.callAsyncJavaScript(
            "for (const event of events) window.dispatchEvent(new CustomEvent(event.name, {detail: event.detail}));",
            arguments: ["events": events], in: nil, in: .page
        ) { [weak self] result in
            guard let self, self.ready, !self.closed, generation == self.navigationGeneration else { return }
            if case .failure = result {
                self.recoverAnimation()
                return
            }
            self.isInitialized = true
            let actions = self.pendingTimerActions
            self.pendingTimerActions.removeAll()
            for action in actions { self.sendTimerAction(action) }
            self.deliverPointer()
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: any Error) {
        navigationFailed(navigation, error: error)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error) {
        navigationFailed(navigation, error: error)
    }

    private func navigationFailed(_ navigation: WKNavigation?, error: any Error) {
        guard !closed, let navigation, navigation === currentNavigation else { return }
        let failure = error as NSError
        guard failure.domain != NSURLErrorDomain || failure.code != NSURLErrorCancelled else { return }
        ready = false
        isInitialized = false
        recoverAnimation()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        recoverAnimation()
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard !closed, message.frameInfo.isMainFrame,
              let source = message.frameInfo.request.url, source.isFileURL,
              source.resolvingSymlinksInPath().standardizedFileURL.path == entry.standardizedFileURL.path,
              let data = message.body as? [String: Any], let type = data["type"] as? String else { return }
        switch type {
        case "renderAlive":
            let now = ProcessInfo.processInfo.systemUptime
            lastProgressAt = now
            recovery.rendererResponded(at: now)
        case "renderContextLost":
            // Give WebKit time to restore the graphics context before the watchdog reloads.
            lastProgressAt = ProcessInfo.processInfo.systemUptime - 23
        case "renderFailed":
            recoverAnimation()
        case "timer":
            let state = data["state"] as? [String: Any] ?? data
            onTimerState?(state)
        case "timerSettings":
            onTimerSettings?()
        case "timerSave":
            if data["value"] is NSNull {
                defaults.removeObject(forKey: timerKey)
            } else if let value = data["value"] as? String, value.utf8.count <= 4_096,
                      let payload = value.data(using: .utf8),
                      (try? JSONSerialization.jsonObject(with: payload)) is [String: Any] {
                defaults.set(value, forKey: timerKey)
            }
        default:
            break
        }
    }
}

@MainActor
private final class WallpaperMediaHandler: NSObject, WKURLSchemeHandler {
    private let media: ImportedWallpaper.Media
    private var pending: [ObjectIdentifier: Task<Void, Never>] = [:]

    init(_ media: ImportedWallpaper.Media) {
        self.media = media
    }

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        guard let request = task.request.url, request.host == "wallpaper",
              task.request.httpMethod == "GET" else {
            task.didFailWithError(URLError(.unsupportedURL))
            return
        }
        let isPoster: Bool
        let mimeType: String
        switch request.path {
        case "/image":
            isPoster = false
            mimeType = media.mimeType
        case "/poster":
            isPoster = true
            mimeType = "image/png"
        default:
            task.didFailWithError(URLError(.unsupportedURL))
            return
        }
        let id = ObjectIdentifier(task as AnyObject)
        pending[id] = Task { [weak self, media] in
            let body = await Task.detached(priority: .userInitiated) {
                try? media.data(forPoster: isPoster)
            }.value
            guard !Task.isCancelled, self?.pending.removeValue(forKey: id) != nil else { return }
            guard let data = body else {
                task.didFailWithError(URLError(.fileDoesNotExist))
                return
            }
            task.didReceive(URLResponse(url: request, mimeType: mimeType, expectedContentLength: data.count,
                                        textEncodingName: nil))
            task.didReceive(data)
            task.didFinish()
        }
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {
        pending.removeValue(forKey: ObjectIdentifier(task as AnyObject))?.cancel()
    }
}

@MainActor
private final class WeakThemeMessageHandler: NSObject, WKScriptMessageHandler {
    weak var target: WallpaperSurface?

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(controller, didReceive: message)
    }
}
