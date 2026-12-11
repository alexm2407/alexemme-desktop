import CoreGraphics
import Foundation

@main
struct WallpaperCoverageTests {
    @MainActor static func main() async {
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
        let scaledDisplay = CGRect(x: -3_840, y: -2_160, width: 3_840, height: 2_160)
        let scaledWorkArea = CGRect(x: -3_700, y: -2_100, width: 3_700, height: 1_980)
        expect(WallpaperCoverage.workArea(display: scaledDisplay, screen: screen, visible: visible) == scaledWorkArea,
               "Area utile convertita anche quando le dimensioni Quartz e AppKit differiscono")
        expect(!WallpaperCoverage.shouldPause(forced: false, covered: true, desktopClickUntil: 10.9, now: 10.8),
               "Il clic verificato sul desktop supera temporaneamente la copertura automatica")
        expect(WallpaperCoverage.shouldPause(forced: false, covered: true, desktopClickUntil: 10.9, now: 10.9),
               "La copertura automatica riprende alla scadenza")
        expect(WallpaperCoverage.shouldPause(forced: true, covered: false, desktopClickUntil: 10.9, now: 10.8),
               "Il clic rispetta la pausa manuale o di sistema")
        expect(!WallpaperCoverage.shouldPause(forced: false, covered: false, desktopClickUntil: 0, now: 10.8),
               "La scrivania scoperta resta attiva")
        var recovery = WallpaperRecovery()
        expect(recovery.nextStep(at: 20) == .reload, "Primo recupero")
        recovery.rendererResponded(at: 24)
        expect(recovery.nextStep(at: 48) == .reload, "Secondo recupero")
        expect(recovery.nextStep(at: 72) == .reportFailure, "Avviso dopo il limite dei recuperi")
        expect(recovery.nextStep(at: 102) == .wait, "Nessun nuovo ciclo o avviso in assenza del renderer")
        recovery.rendererResponded(at: 109)
        expect(recovery.nextStep(at: 145) == .reload, "Nuovo recupero disponibile dopo il ritorno stabile del renderer")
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
        await checkPowerNotification()
        print("Verificati monitor, widget, primo clic, recupero WebKit e notifiche energetiche.")
    }

    @MainActor private static func checkPowerNotification() async {
        let center = NotificationCenter()
        let power = Notification.Name.NSProcessInfoPowerStateDidChange
        let (deliveries, continuation) = AsyncStream<Bool>.makeStream()
        let token = observeOnMainActor(power, in: center) { name in
            MainActor.preconditionIsolated()
            continuation.yield(Thread.isMainThread && name == power)
            continuation.finish()
        }
        defer { center.removeObserver(token) }
        await Task.detached {
            precondition(!Thread.isMainThread, "Notifica emessa da un thread secondario")
            center.post(name: power, object: nil)
        }.value
        for await deliveredOnMain in deliveries {
            expect(deliveredOnMain, "Notifica energetica consegnata sul thread principale")
        }
    }

    private static func expect(_ test: Bool, _ label: String) {
        precondition(test, label)
    }
}
