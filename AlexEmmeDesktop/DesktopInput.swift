import AppKit
import CoreGraphics
import Foundation
#if !MAREE_STORE || MAREE_STORE_FINDER
import CoreServices

private func appleCode(_ value: String) -> OSType {
    value.utf8.reduce(0) { ($0 << 8) | OSType($1) }
}
#endif

struct FinderSnapshot: Sendable {
    struct Item: Sendable {
        let position: CGPoint?
        let bounds: CGRect?
    }

    struct Geometry: Sendable {
        let islands: [CGRect]
        let hitAreas: [CGRect]
        let complete: Bool
    }

    let items: [Item]
    let itemCount: Int
    let iconSize: CGFloat
    let textSize: CGFloat
    let labelsOnRight: Bool
    let showsItemInfo: Bool

    func geometry(in displayBounds: [CGRect]) -> Geometry {
        guard !displayBounds.isEmpty else { return Geometry(islands: [], hitAreas: [], complete: false) }
        let halfIcon = iconSize / 2
        let labelWidth = min(180, max(iconSize + 12, 12 * textSize))
        let labelHeight = textSize * (showsItemInfo ? 3.9 : 2.6)
        let displays = displayBounds.map { $0.insetBy(dx: -16, dy: -16) }
        var known = Set<[CGFloat]>()
        var islands: [CGRect] = []
        var hitAreas: [CGRect] = []
        for item in items {
            guard let point = item.position, point.x.isFinite, point.y.isFinite,
                  displays.contains(where: { $0.contains(point) }) else { continue }
            guard known.insert([point.x, point.y]).inserted else { continue }

            // Anchor the island to the icon itself. A long label should not
            // turn an isolated icon into a wide sandbar or join its neighbours.
            islands.append(CGRect(x: point.x - halfIcon - 6, y: point.y - halfIcon - 6,
                                  width: iconSize + 12, height: iconSize + 18))
            let estimate: CGRect
            if labelsOnRight {
                estimate = CGRect(
                    x: point.x - halfIcon - 5, y: point.y - max(halfIcon, labelHeight / 2) - 5,
                    width: iconSize + labelWidth + 18, height: max(iconSize, labelHeight) + 10
                )
            } else {
                estimate = CGRect(
                    x: point.x - labelWidth / 2 - 5, y: point.y - halfIcon - 5,
                    width: labelWidth + 10, height: iconSize + labelHeight + 15
                )
            }

            // Finder can report bounds relative to a different content space.
            // Only use a measured rectangle that agrees with the desktop point.
            if let bounds = item.bounds,
               bounds.width >= 8, bounds.height >= 8,
               bounds.width <= 360, bounds.height <= 360,
               bounds.insetBy(dx: -8, dy: -8).contains(point) {
                hitAreas.append(estimate.union(bounds.insetBy(dx: -5, dy: -5)))
            } else {
                hitAreas.append(estimate)
            }
        }
        return Geometry(islands: islands, hitAreas: hitAreas, complete: islands.count == itemCount)
    }
}

private enum FinderRead: Sendable {
    case snapshot(FinderSnapshot)
    case consentNeeded
    case denied
    case arranged
    case hidden
    case unavailable
}

#if !MAREE_STORE || MAREE_STORE_FINDER
// Apple Events can block while Finder handles another operation. The compiled script
// belongs to this serial queue and is accessed only inside its scheduled work.
private final class FinderDesktop: @unchecked Sendable {
    static let isAvailable = true

    private let queue = DispatchQueue(label: "app.alexemme.desktop.finder", qos: .utility)
    private var script: NSAppleScript?
    private static let source = """
    tell application "/System/Library/CoreServices/Finder.app"
        with timeout of 2 seconds
            set numberOfItems to count of items of desktop
            if numberOfItems > 400 then return {}
            try
                set positionsFromFinder to desktop position of every item of desktop
            on error errorText number errorNumber
                if errorNumber is -1712 or errorNumber is -1743 then error errorText number errorNumber
                set positionsFromFinder to {}
                set sampleCount to numberOfItems
                if sampleCount > 48 then set sampleCount to 48
                repeat with iconIndex from 1 to sampleCount
                    try
                        set end of positionsFromFinder to desktop position of item iconIndex of desktop
                    on error errorText number errorNumber
                        if errorNumber is -1712 or errorNumber is -1743 then error errorText number errorNumber
                        set end of positionsFromFinder to missing value
                    end try
                end repeat
            end try
            set boundsFromFinder to {}
            try
                set boundsFromFinder to bounds of every item of desktop
            end try
            set appearanceValues to {}
            try
                tell icon view options of window of desktop
                    set appearanceValues to {arrangement, icon size, text size, label position, shows item info}
                end tell
            end try
            return {numberOfItems, positionsFromFinder, boundsFromFinder, appearanceValues}
        end timeout
    end tell
    """

    func read(requestPermission: Bool, completion: @escaping @Sendable (FinderRead) -> Void) {
        queue.async { [self] in
            let result = autoreleasepool { fetch(requestPermission: requestPermission) }
            completion(result)
        }
    }

    private func fetch(requestPermission: Bool) -> FinderRead {
        let finder = NSAppleEventDescriptor(bundleIdentifier: "com.apple.finder")
        let authority = AEDeterminePermissionToAutomateTarget(
            finder.aeDesc, appleCode("core"), appleCode("getd"), requestPermission
        )
        switch authority {
        case noErr: break
        case OSStatus(errAEEventWouldRequireUserConsent): return .consentNeeded
        case OSStatus(errAEEventNotPermitted): return .denied
        default: return .unavailable
        }

        #if !MAREE_STORE && !MAREE_STORE_FINDER
        if Self.isDesktopHidden { return .hidden }
        // Some automatically arranged desktops expose stale positions through the dictionary.
        let view = Self.desktopView
        if Self.isGroupedOrSorted(view) { return .arranged }
        let preferences = view["IconViewSettings"] as? [String: Any]
        #else
        let preferences: [String: Any]? = nil
        #endif

        if script == nil { script = NSAppleScript(source: Self.source) }
        var error: NSDictionary?
        guard let result = script?.executeAndReturnError(&error) else {
            if (error?[NSAppleScript.errorNumber] as? NSNumber)?.intValue == Int(errAEEventNotPermitted) {
                return .denied
            }
            return .unavailable
        }

        guard result.numberOfItems == 4,
              let itemCount = result.atIndex(1),
              let points = result.atIndex(2),
              let rectangles = result.atIndex(3),
              let appearance = result.atIndex(4),
              (0...400).contains(itemCount.int32Value),
              points.numberOfItems <= Int(itemCount.int32Value) else { return .unavailable }
        if let positionMode = appearance.atIndex(1)?.enumCodeValue, positionMode != 0,
           ![appleCode("narr"), appleCode("grda")].contains(positionMode) { return .arranged }

        let exactPairing = rectangles.numberOfItems == points.numberOfItems
        let items = (0..<points.numberOfItems).map { offset in
            let position = Self.components(of: points.atIndex(offset + 1), count: 2)
                .map { CGPoint(x: $0[0], y: $0[1]) }
            let bounds = exactPairing ? Self.components(of: rectangles.atIndex(offset + 1), count: 4)
                .map { CGRect(x: $0[0], y: $0[1], width: $0[2] - $0[0], height: $0[3] - $0[1]) } : nil
            return FinderSnapshot.Item(position: position, bounds: bounds)
        }
        let labelsOnRight: Bool
        if let label = appearance.atIndex(4)?.enumCodeValue,
           [appleCode("lrgt"), appleCode("lbot")].contains(label) {
            labelsOnRight = label == appleCode("lrgt")
        } else {
            labelsOnRight = (preferences?["labelOnBottom"] as? Bool) == false
        }
        let iconSize = Self.dimension(appearance.atIndex(2), preference: preferences?["iconSize"], range: 16...256, fallback: 64)
        let textSize = Self.dimension(appearance.atIndex(3), preference: preferences?["textSize"], range: 8...40, fallback: 12)
        return .snapshot(FinderSnapshot(items: items, itemCount: Int(itemCount.int32Value),
                                       iconSize: iconSize, textSize: textSize, labelsOnRight: labelsOnRight,
                                       showsItemInfo: appearance.atIndex(5)?.booleanValue
                                           ?? (preferences?["showItemInfo"] as? Bool) ?? false))
    }

    private static func components(of descriptor: NSAppleEventDescriptor?, count: Int) -> [CGFloat]? {
        guard let descriptor else { return nil }
        if let list = descriptor.coerce(toDescriptorType: DescType(typeAEList)), list.numberOfItems == count {
            let numbers = (1...count).compactMap { list.atIndex($0)?.coerce(toDescriptorType: DescType(typeSInt32)) }
            if numbers.count == count { return numbers.map { CGFloat($0.int32Value) } }
        }
        let point = count == 2 && descriptor.descriptorType == DescType(typeQDPoint)
        let rect = count == 4 && descriptor.descriptorType == DescType(typeQDRectangle)
        guard (point || rect), descriptor.data.count == count * 2 else { return nil }
        let data = [UInt8](descriptor.data)
        let coordinates = (0..<count).map { index in
            CGFloat(Int16(bitPattern: UInt16(data[index * 2]) << 8 | UInt16(data[index * 2 + 1])))
        }
        return point ? [coordinates[1], coordinates[0]]
            : [coordinates[1], coordinates[0], coordinates[3], coordinates[2]]
    }

    private static func dimension(_ measured: NSAppleEventDescriptor?, preference: Any?,
                                  range: ClosedRange<Double>, fallback: CGFloat) -> CGFloat {
        if let value = measured.map({ Double($0.int32Value) }), range.contains(value) {
            return CGFloat(value)
        }
        if let value = (preference as? NSNumber)?.doubleValue, range.contains(value) {
            return CGFloat(value)
        }
        return fallback
    }

    #if !MAREE_STORE && !MAREE_STORE_FINDER
    private static var isDesktopHidden: Bool {
        let created = CFPreferencesCopyAppValue("CreateDesktop" as CFString, "com.apple.finder" as CFString)
        let hidden = CFPreferencesCopyAppValue("StandardHideDesktopIcons" as CFString, "com.apple.WindowManager" as CFString)
        return (created as? Bool) == false || (hidden as? Bool) == true
    }

    private static var desktopView: [String: Any] {
        CFPreferencesCopyAppValue(
            "DesktopViewSettings" as CFString, "com.apple.finder" as CFString
        ) as? [String: Any] ?? [:]
    }

    private static func isGroupedOrSorted(_ view: [String: Any]) -> Bool {
        let iconView = view["IconViewSettings"] as? [String: Any]
        let group = (view["GroupBy"] as? String)?.lowercased()
        let order = (iconView?["arrangeBy"] as? String)?.lowercased()
        let grouped = group.map { !["", "none"].contains($0) } ?? false
        let sorted = order.map { !["", "none", "grid"].contains($0) } ?? false
        return grouped || sorted
    }
    #endif
}
#else
private struct FinderDesktop: Sendable {
    static let isAvailable = false

    func read(requestPermission: Bool, completion: @escaping @Sendable (FinderRead) -> Void) {
        completion(.unavailable)
    }
}
#endif

@MainActor
final class DesktopInput {
    static let finderAutomationAvailable = FinderDesktop.isAvailable
    #if MAREE_STORE || MAREE_STORE_FINDER
    static let finderEnabledByDefault = false
    #else
    static let finderEnabledByDefault = true
    #endif

    var onIcons: (([CGRect]) -> Void)?
    var onPointer: ((CGPoint, Bool, Bool) -> Void)?
    var onPress: ((CGPoint, Int) -> Void)?
    var onClick: ((CGPoint, Int) -> Void)?
    var onStatus: ((String) -> Void)?

    struct Press {
        let point: CGPoint
        let time: TimeInterval
        let startedOnIcon: Bool
        let sequence: Int
        var dragged = false

        var disturbsIconLayout: Bool { dragged || startedOnIcon }

        func acceptsRelease(at release: CGPoint, timestamp: TimeInterval, iconAreas: [CGRect]) -> Bool {
            !disturbsIconLayout && (0...0.8).contains(timestamp - time) &&
                DesktopInput.isWithinClickSlop(point, release) && !DesktopInput.hitsIcon(release, in: iconAreas)
        }
    }

    private struct WindowHit {
        let number: Int
        let checkedAt: TimeInterval
        let exposesDesktop: Bool
    }

    private let finder = FinderDesktop()
    private var enabled = false
    private var wallpaperActive = false
    private var suspended = true
    private var canPoll = false
    private var reading = false
    private var hasGeometry = false
    private var generation = 0
    private var nextRefresh: TimeInterval = 0
    private var lastSnapshot: TimeInterval = -.infinity
    private var islandRects: [CGRect] = []
    private var rectangles: [CGRect] = []
    private var lastStatus = ""
    private var pulse: Timer?
    private var mouseMonitor: Any?
    private var press: Press?
    private var pressSequence = 0
    private var lastHover: CGPoint?
    private var lastProbePoint: CGPoint?
    private var lastProbeTime: TimeInterval = -.infinity
    private var windowHit: WindowHit?

    /// A background recheck never prompts. Pass true only for the user's
    /// explicit opt-in or retry action.
    func setEnabled(_ enabled: Bool, requestPermission: Bool = false) {
        guard Self.finderAutomationAvailable else { return }
        if enabled, self.enabled, !requestPermission { return }
        self.enabled = enabled
        generation += 1
        reading = false
        canPoll = enabled
        if enabled {
            publishStatus("Verifica dell’accesso alla Scrivania…")
            beginRead(requestPermission: requestPermission)
        } else {
            clearGeometry()
            publishStatus("Attiva le isole attorno alle icone per seguire la disposizione del Finder.")
        }
        updateMonitoring()
    }

    func setWallpaperActive(_ active: Bool) {
        guard wallpaperActive != active else { return }
        wallpaperActive = active
        updateMonitoring()
    }

    func setSuspended(_ suspended: Bool) {
        guard suspended != self.suspended else { return }
        self.suspended = suspended
        windowHit = nil
        lastProbePoint = nil
        if !suspended {
            nextRefresh = 0
            beginRead()
        }
        updateMonitoring()
    }

    /// The caller can invalidate hit testing when displays or Spaces change.
    func refresh() {
        nextRefresh = 0
        windowHit = nil
        lastProbePoint = nil
        guard enabled, !suspended else { return }
        beginRead()
    }

    private var now: TimeInterval { ProcessInfo.processInfo.systemUptime }

    private func publishStatus(_ text: String) {
        guard lastStatus != text else { return }
        lastStatus = text
        onStatus?(text)
    }

    private func clearGeometry() {
        if hasGeometry || !islandRects.isEmpty { onIcons?([]) }
        islandRects = []
        rectangles = []
        hasGeometry = false
        lastSnapshot = -.infinity
        leave()
    }

    private func beginRead(requestPermission: Bool = false) {
        guard enabled, canPoll, !reading else { return }
        reading = true
        let requestGeneration = generation
        finder.read(requestPermission: requestPermission) { [weak self] result in
            Task { @MainActor in
                guard let self, self.generation == requestGeneration else { return }
                self.accept(result)
            }
        }
    }

    private func accept(_ result: FinderRead) {
        reading = false
        nextRefresh = now + 2
        switch result {
        case .consentNeeded:
            clearGeometry()
            nextRefresh = now + 8
            publishStatus("Per formare isole attorno alle icone, consenti l’accesso al Finder.")
        case .denied:
            clearGeometry()
            nextRefresh = now + 8
            publishStatus("Abilita Finder in Impostazioni di Sistema → Privacy e sicurezza → Automazione.")
        case .arranged:
            clearGeometry()
            nextRefresh = now + 4
            publishStatus("Per leggere le posizioni, disattiva Usa pile e scegli Ordina per → Nessuno sul desktop.")
        case .hidden:
            clearGeometry()
            nextRefresh = now + 4
            publishStatus("Il Finder sta nascondendo gli elementi della Scrivania.")
        case .unavailable:
            pauseUnreliableGeometry()
            publishStatus("Posizioni delle icone temporaneamente non disponibili.")
        case let .snapshot(snapshot):
            let displays = Self.displayBounds
            let geometry = snapshot.geometry(in: displays)
            guard geometry.complete || !geometry.islands.isEmpty else {
                pauseUnreliableGeometry()
                publishStatus("Finder non ha restituito posizioni valide per gli schermi attuali.")
                updateMonitoring()
                return
            }
            let islands = geometry.islands.sorted {
                ($0.minX, $0.minY, $0.width, $0.height) < ($1.minX, $1.minY, $1.width, $1.height)
            }
            if !hasGeometry || islands != islandRects { onIcons?(islands) }
            islandRects = islands
            rectangles = geometry.hitAreas
            hasGeometry = true
            lastSnapshot = now
            if islands.isEmpty {
                publishStatus("Finder è collegato. Le isole seguiranno le icone quando compaiono sulla Scrivania.")
            } else if geometry.complete {
                publishStatus("Le isole seguono la disposizione delle icone del Finder.")
            } else {
                publishStatus("Le isole seguono le posizioni disponibili del Finder.")
            }
        }
        updateMonitoring()
    }

    private func pauseUnreliableGeometry() {
        if !hasGeometry || now - lastSnapshot > 8 { clearGeometry() }
        nextRefresh = now + 2.5
    }

    private func updateMonitoring() {
        // Finder supplies exclusion rectangles when available. It does not own the click monitor.
        if wallpaperActive, mouseMonitor == nil {
            mouseMonitor = NSEvent.addGlobalMonitorForEvents(
                matching: [.leftMouseDown, .leftMouseDragged, .leftMouseUp]
            ) { [weak self] event in
                MainActor.assumeIsolated { self?.process(event) }
            }
        } else if !wallpaperActive {
            stopMouseMonitor()
        }

        if wallpaperActive, !suspended {
            guard pulse == nil else { return }
            let timer = Timer(timeInterval: 0.1, repeats: true) { [weak self] _ in
                MainActor.assumeIsolated { self?.tick() }
            }
            timer.tolerance = 0.025
            RunLoop.main.add(timer, forMode: .common)
            pulse = timer
        } else {
            pulse?.invalidate()
            pulse = nil
            leave()
        }
    }

    private func stopMouseMonitor() {
        if let mouseMonitor {
            NSEvent.removeMonitor(mouseMonitor)
            self.mouseMonitor = nil
        }
        press = nil
    }

    private func tick() {
        if enabled, now >= nextRefresh, press == nil, NSEvent.pressedMouseButtons == 0 {
            beginRead()
        }
        guard NSEvent.pressedMouseButtons == 0 else {
            leave()
            return
        }
        let point = Self.quartzPoint(NSEvent.mouseLocation)
        let checkedAt = now
        guard lastProbePoint != point || checkedAt - lastProbeTime >= 0.5 else { return }
        lastProbePoint = point
        lastProbeTime = checkedAt
        guard !insideIcon(point), desktopExposed(at: point, fresh: false) else {
            leave()
            return
        }
        if lastHover != point {
            lastHover = point
            onPointer?(point, true, false)
        }
    }

    private func process(_ event: NSEvent) {
        guard wallpaperActive else { return }
        let point = event.cgEvent?.location ?? Self.quartzPoint(NSEvent.mouseLocation)
        let extraModifiers: NSEvent.ModifierFlags = [.control, .command, .shift, .option]

        switch event.type {
        case .leftMouseDown:
            press = nil
            leave()
            guard event.modifierFlags.intersection(extraModifiers).isEmpty,
                  desktopExposed(at: point, fresh: true) else { return }
            pressSequence = (pressSequence + 1) % 1_000_000_000
            let onIcon = insideIcon(point)
            press = Press(point: point, time: event.timestamp, startedOnIcon: onIcon, sequence: pressSequence)
            if !onIcon {
                onPress?(point, pressSequence)
                onPointer?(point, true, true)
            }
        case .leftMouseDragged:
            if let started = press, !Self.isWithinClickSlop(started.point, point) {
                press?.dragged = true
            }
        case .leftMouseUp:
            let started = press
            press = nil
            if started?.disturbsIconLayout == true {
                nextRefresh = now + 0.2
                return
            }
            guard let started, started.acceptsRelease(at: point, timestamp: event.timestamp, iconAreas: rectangles),
                  event.modifierFlags.intersection(extraModifiers).isEmpty,
                  desktopExposed(at: point, fresh: true) else {
                onPointer?(point, false, false)
                return
            }
            onPointer?(point, true, false)
            onClick?(point, started.sequence)
        default:
            break
        }
    }

    private func insideIcon(_ point: CGPoint) -> Bool {
        Self.hitsIcon(point, in: rectangles)
    }

    nonisolated static func hitsIcon(_ point: CGPoint, in rectangles: [CGRect]) -> Bool {
        rectangles.contains { $0.insetBy(dx: -4, dy: -4).contains(point) }
    }

    private func leave() {
        guard let lastHover else { return }
        self.lastHover = nil
        onPointer?(lastHover, false, false)
    }

    private func desktopExposed(at point: CGPoint, fresh: Bool) -> Bool {
        // Reflection between AppKit and Quartz's coordinate spaces is its own inverse.
        let screenPoint = Self.quartzPoint(point)
        guard NSScreen.screens.contains(where: { $0.visibleFrame.contains(screenPoint) }) else { return false }

        // Show Desktop uses display-sized, click-through system windows. AppKit's
        // mouse-down hit test skips those windows and still finds real overlays.
        let number = NSWindow.windowNumber(at: screenPoint, belowWindowWithWindowNumber: 0)
        guard let id = CGWindowID(exactly: number), id != kCGNullWindowID else { return false }
        if !fresh, let hit = windowHit, hit.number == number, now - hit.checkedAt < 1 {
            return hit.exposesDesktop
        }

        let windows = CGWindowListCopyWindowInfo(.optionIncludingWindow, id) as? [[String: Any]]
        let window = windows?.first { ($0[kCGWindowNumber as String] as? NSNumber)?.uint32Value == id }
        guard let layer = (window?[kCGWindowLayer as String] as? NSNumber)?.int32Value else { return false }
        let iconLevel = CGWindowLevelForKey(.desktopIconWindow)
        let appID: String?
        if layer == iconLevel, let pid = (window?[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value {
            appID = NSRunningApplication(processIdentifier: pid)?.bundleIdentifier
        } else {
            appID = nil
        }
        let exposed = Self.exposesDesktop(windowLayer: layer, iconLayer: iconLevel, ownerID: appID)
        windowHit = WindowHit(number: number, checkedAt: now, exposesDesktop: exposed)
        return exposed
    }

    nonisolated static func exposesDesktop(windowLayer: Int32, iconLayer: Int32, ownerID: String?) -> Bool {
        windowLayer < iconLayer || (windowLayer == iconLayer && ownerID == "com.apple.finder")
    }

    nonisolated static func isWithinClickSlop(_ start: CGPoint, _ end: CGPoint) -> Bool {
        hypot(start.x - end.x, start.y - end.y) <= 5
    }

    private static var displayBounds: [CGRect] {
        NSScreen.screens.map(quartzBounds(for:))
    }

    private static func quartzPoint(_ appPoint: CGPoint) -> CGPoint {
        let mainHeight = CGDisplayBounds(CGMainDisplayID()).maxY
        return CGPoint(x: appPoint.x, y: mainHeight - appPoint.y)
    }

    private static func quartzRect(_ appRect: CGRect) -> CGRect {
        let origin = quartzPoint(CGPoint(x: appRect.minX, y: appRect.maxY))
        return CGRect(origin: origin, size: appRect.size)
    }

    private static func quartzBounds(for screen: NSScreen) -> CGRect {
        if let display = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber {
            return CGDisplayBounds(CGDirectDisplayID(display.uint32Value))
        }
        return quartzRect(screen.frame)
    }

    nonisolated static func localPoint(_ point: CGPoint, in displayBounds: CGRect) -> CGPoint {
        CGPoint(x: point.x - displayBounds.minX, y: point.y - displayBounds.minY)
    }

    nonisolated static func localRects(_ rects: [CGRect], in displayBounds: CGRect) -> [[String: Double]] {
        rects.compactMap { item in
            let clipped = item.intersection(displayBounds)
            guard !clipped.isNull, !clipped.isEmpty else { return nil }
            let position = localPoint(clipped.origin, in: displayBounds)
            return ["x": Double(position.x), "y": Double(position.y),
                    "w": Double(clipped.width), "h": Double(clipped.height)]
        }
    }
}
