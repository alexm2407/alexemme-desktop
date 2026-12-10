import CoreGraphics

@main
struct WallpaperCoverageTests {
    static func main() {
        let display = CGRect(x: -1_920, y: -1_080, width: 1_920, height: 1_080)
        let left = CGRect(x: -1_920, y: -1_080, width: 960, height: 1_080)
        let right = CGRect(x: -960, y: -1_080, width: 960, height: 1_080)
        let withGap = CGRect(x: -940, y: -1_080, width: 940, height: 1_080)
        let otherDisplay = CGRect(x: 0, y: 0, width: 1_728, height: 1_117)
        let overhang = CGRect(x: -2_000, y: -1_100, width: 2_500, height: 1_300)
        expect(!WallpaperCoverage.isCovered(display, by: []), "Desktop scoperto")
        expect(!WallpaperCoverage.isCovered(display, by: [left]), "Mezzo schermo scoperto")
        expect(!WallpaperCoverage.isCovered(display, by: [otherDisplay]), "Copertura su un altro monitor")
        expect(!WallpaperCoverage.isCovered(display, by: [left, withGap]), "Due finestre con interstizio")
        expect(WallpaperCoverage.isCovered(display, by: [left, right]), "Due finestre adiacenti")
        expect(WallpaperCoverage.isCovered(display, by: [overhang]), "Finestra che eccede il monitor")
        expect(!WallpaperCoverage.isCovered(.zero, by: [overhang]), "Geometria nulla")

        let screen = CGRect(x: -1_920, y: 1_117, width: 1_920, height: 1_080)
        let visible = CGRect(x: -1_850, y: 1_177, width: 1_850, height: 990)
        let workArea = WallpaperCoverage.workArea(display: display, screen: screen, visible: visible)
        let maximized = CGRect(x: -1_850, y: -1_050, width: 1_850, height: 990)
        expect(workArea == maximized, "Barra dei menu e Dock esclusi su un monitor secondario")
        expect(!WallpaperCoverage.isCovered(display, by: [maximized]), "I bordi del monitor non sono coperti")
        expect(WallpaperCoverage.isCovered(workArea, by: [maximized]), "Una finestra ingrandita copre la scrivania utile")
        expect(!WallpaperCoverage.isCovered(workArea, by: [left]), "Una finestra a metà lascia visibile la scrivania")
        expect(WallpaperCoverage.workArea(display: display, screen: screen, visible: .zero) == display,
               "Ripiego sulla geometria del monitor")
        let iconLayer = CGWindowLevelForKey(.desktopIconWindow)
        let widget = CGRect(x: 8, y: 41, width: 180, height: 180)
        expect(WallpaperCoverage.isDesktopWidget(rect: widget, layer: iconLayer + 2, iconLayer: iconLayer,
                                                  ownerID: "com.apple.notificationcenterui"), "Widget del Centro Notifiche")
        expect(!WallpaperCoverage.isDesktopWidget(rect: widget, layer: 0, iconLayer: iconLayer,
                                                   ownerID: "com.apple.notificationcenterui"), "Pannello ordinario")
        expect(!WallpaperCoverage.isDesktopWidget(rect: widget, layer: iconLayer + 2, iconLayer: iconLayer,
                                                   ownerID: "com.apple.finder"), "Finestra estranea ai widget")
        expect(!WallpaperCoverage.isDesktopWidget(rect: display, layer: iconLayer + 2, iconLayer: iconLayer,
                                                   ownerID: "com.apple.notificationcenterui"), "Pannello grande come lo schermo")
        print("Verificate la copertura dei monitor e la geometria dei widget della Scrivania.")
    }

    private static func expect(_ test: Bool, _ label: String) {
        precondition(test, label)
    }
}
