import Foundation

@main
struct DesktopInputGeometryTests {
    @MainActor static func main() {
        #if MAREE_STORE && !MAREE_STORE_FINDER
        precondition(!DesktopInput.finderAutomationAvailable && !DesktopInput.finderEnabledByDefault)
        #elseif MAREE_STORE_FINDER
        precondition(DesktopInput.finderAutomationAvailable && !DesktopInput.finderEnabledByDefault)
        #else
        precondition(DesktopInput.finderAutomationAvailable && DesktopInput.finderEnabledByDefault)
        #endif

        let mainDisplay = CGRect(x: 0, y: 0, width: 1440, height: 900)
        let upperLeftDisplay = CGRect(x: -600, y: -1024, width: 1280, height: 1024)
        let acrossBoundary = CGRect(x: -10, y: -14, width: 35, height: 30)
        let mainOnly = CGRect(x: 1430, y: 870, width: 30, height: 70)
        let outsideDisplay = CGRect(x: 2000, y: 2000, width: 50, height: 60)

        precondition(DesktopInput.localPoint(CGPoint(x: -570, y: -980), in: upperLeftDisplay) == CGPoint(x: 30, y: 44))
        precondition(DesktopInput.localRects([acrossBoundary, mainOnly, outsideDisplay], in: mainDisplay) == [
            ["x": 0, "y": 0, "w": 25, "h": 16], ["x": 1430, "y": 870, "w": 10, "h": 30]
        ])
        precondition(DesktopInput.localRects([acrossBoundary], in: upperLeftDisplay) == [
            ["x": 590, "y": 1010, "w": 35, "h": 14]
        ])
        precondition(DesktopInput.localRects([outsideDisplay], in: mainDisplay).isEmpty)

        let valid = FinderSnapshot.Item(position: CGPoint(x: 1250, y: 120),
                                        bounds: CGRect(x: 1216, y: 86, width: 68, height: 68))
        let onSecondDisplay = FinderSnapshot.Item(position: CGPoint(x: -520, y: -910), bounds: nil)
        let unknown = FinderSnapshot.Item(position: nil, bounds: nil)
        let offScreen = FinderSnapshot.Item(position: CGPoint(x: 2900, y: 3100), bounds: nil)
        let partial = FinderSnapshot(items: [valid, onSecondDisplay, unknown, offScreen, valid], itemCount: 5,
                                     iconSize: 64, textSize: 12, labelsOnRight: false, showsItemInfo: false)
            .geometry(in: [mainDisplay, upperLeftDisplay])
        precondition(partial.islands.count == 2 && !partial.complete)
        precondition(partial.islands[0].width == 76 && partial.islands[0].midX == 1250)
        precondition(partial.hitAreas[0].width > partial.islands[0].width)
        precondition(DesktopInput.localRects(partial.islands, in: mainDisplay).count == 1)
        precondition(DesktopInput.localRects(partial.islands, in: upperLeftDisplay).count == 1)

        let complete = FinderSnapshot(items: [valid], itemCount: 1, iconSize: 64,
                                      textSize: 12, labelsOnRight: true, showsItemInfo: true)
            .geometry(in: [mainDisplay])
        precondition(complete.complete && complete.islands[0] == partial.islands[0])
        precondition(complete.hitAreas[0].maxX > partial.hitAreas[0].maxX)

        let iconLevel: Int32 = -2_147_483_603
        precondition(DesktopInput.exposesDesktop(windowLayer: iconLevel, iconLayer: iconLevel, ownerID: "com.apple.finder"))
        precondition(DesktopInput.exposesDesktop(windowLayer: iconLevel - 20, iconLayer: iconLevel, ownerID: nil))
        precondition(!DesktopInput.exposesDesktop(windowLayer: iconLevel, iconLayer: iconLevel, ownerID: "com.apple.WindowManager"))
        precondition(!DesktopInput.exposesDesktop(windowLayer: 0, iconLayer: iconLevel, ownerID: "com.apple.finder"))
        precondition(!DesktopInput.exposesDesktop(windowLayer: 19, iconLayer: iconLevel, ownerID: "com.apple.WindowManager"))
        precondition(DesktopInput.isWithinClickSlop(.zero, CGPoint(x: 3, y: 4)))
        precondition(!DesktopInput.isWithinClickSlop(.zero, CGPoint(x: 4, y: 4)))
        // A partial or unavailable Finder read must not swallow a press on a moving object.
        let water = CGPoint(x: 880, y: 440)
        let press = DesktopInput.Press(point: water, time: 10, startedOnIcon: false, sequence: 12)
        precondition(press.acceptsRelease(at: water, timestamp: 10.1, iconAreas: []))
        precondition(press.acceptsRelease(at: water, timestamp: 10.1, iconAreas: partial.hitAreas))
        precondition(!press.acceptsRelease(at: water, timestamp: 11, iconAreas: []))
        precondition(!press.acceptsRelease(at: CGPoint(x: 886, y: 440), timestamp: 10.1, iconAreas: []))
        let arrivingIcon = CGRect(x: 872, y: 432, width: 16, height: 16)
        precondition(!press.acceptsRelease(at: water, timestamp: 10.1, iconAreas: [arrivingIcon]))
        let iconPress = DesktopInput.Press(point: water, time: 10, startedOnIcon: true, sequence: 13)
        precondition(!iconPress.acceptsRelease(at: water, timestamp: 10.1, iconAreas: []))
        var drag = press
        drag.dragged = true
        precondition(!drag.acceptsRelease(at: water, timestamp: 10.1, iconAreas: []))
        print("Geometria, clic con dati Finder parziali o assenti e protezione degli oggetti della Scrivania verificati.")
    }
}
