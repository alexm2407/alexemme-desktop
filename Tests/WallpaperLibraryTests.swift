import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

@main
@MainActor
struct WallpaperLibraryTests {
    static func main() throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let package = root.appendingPathComponent("Paesaggio")
        let storage = root.appendingPathComponent("Library")
        try FileManager.default.createDirectory(at: package, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: root) }
        let library = WallpaperLibrary(folder: storage)
        let image = package.appendingPathComponent("tramonto.gif")
        let stillImage = root.appendingPathComponent("Paesaggio.png")
        writeFixture(to: image, type: .gif, frames: 2)
        writeFixture(to: stillImage, type: .png, frames: 1)
        let still = try library.importWallpaper(from: stillImage)
        precondition(still.manifest.name == "Paesaggio" && still.media?.poster == nil && still.media?.mimeType == "image/png")

        let manifest = package.appendingPathComponent("theme.json")
        func writeManifest(name: String, image: String, version: Int = 1) throws {
            let spec = ImportedWallpaper.Manifest(version: version, name: name, image: image,
                                                  fit: .contain, clickEffect: ImportedWallpaper.ClickEffect.none)
            try JSONEncoder().encode(spec).write(to: manifest)
        }

        try writeManifest(name: "Tramonto", image: image.lastPathComponent)
        let animated = try library.importWallpaper(from: package)
        precondition(animated.manifest.name == "Tramonto" && animated.media?.poster != nil && animated.media?.mimeType == "image/gif")
        precondition(animated.rendererConfiguration?["fit"] == "contain")
        precondition(animated.rendererConfiguration?["clickEffect"] == "none")
        precondition(library.wallpapers().map(\.id) == [still.id, animated.id])

        let symlink = package.appendingPathComponent("link.png")
        try FileManager.default.createSymbolicLink(at: symlink, withDestinationURL: stillImage)
        for reference in ["../Paesaggio.png", "/Paesaggio.png", "link.png"] {
            try writeManifest(name: "Tramonto", image: reference)
            precondition((try? library.importWallpaper(from: package)) == nil)
        }

        try writeManifest(name: "Tramonto", image: image.lastPathComponent, version: 3)
        precondition((try? library.importWallpaper(from: package)) == nil)
        let unknownImage = root.appendingPathComponent("Falso.png")
        try Data("<svg/>".utf8).write(to: unknownImage)
        precondition((try? library.importWallpaper(from: unknownImage)) == nil)
        precondition(library.wallpapers().count == 2)

        let coastalTheme = root.appendingPathComponent("Costa.alexemmetheme")
        let profile = ImportedWallpaper.Manifest(version: 2, name: "Costa",
            settings: ["brightness": 67, "seed": 1234, "workMinutes": 5])
        try JSONEncoder().encode(profile).write(to: coastalTheme)
        let coastal = try library.importWallpaper(from: coastalTheme)
        precondition(coastal.media == nil && coastal.rendererConfiguration == nil)
        precondition(coastal.manifest.settings?["brightness"] == 67)
        let secondFolder = root.appendingPathComponent("Calma")
        try FileManager.default.createDirectory(at: secondFolder, withIntermediateDirectories: false)
        let second = ImportedWallpaper.Manifest(version: 2, name: "Calma", settings: ["brightness": 82])
        try JSONEncoder().encode(second).write(to: secondFolder.appendingPathComponent("theme.json"))
        let calm = try library.importWallpaper(from: secondFolder)
        precondition(library.wallpapers().count == 4)

        let suite = "AlexEmmeDeskTest." + UUID().uuidString
        let preferences = UserDefaults(suiteName: suite)!
        defer { preferences.removePersistentDomain(forName: suite) }
        let builtin = URL(fileURLWithPath: FileManager.default.currentDirectoryPath).appendingPathComponent("theme")
        let settings = try SettingsStore(themeFolder: builtin, defaults: preferences)
        let timer = settings.manifest.groups.flatMap(\.params).first { $0.key == "workMinutes" }!
        settings.set(43, for: timer)
        settings.set(90, for: settings.brightness)
        settings.selectPreset(coastal)
        precondition(settings.rendererValues["brightness"] == 67 && settings.rendererValues["seed"] == 1234)
        precondition(settings.rendererValues["workMinutes"] == 43)
        settings.set(73, for: settings.brightness)
        settings.set(32, for: timer)
        settings.selectPreset(calm)
        precondition(settings.rendererValues["brightness"] == 82 && settings.rendererValues["workMinutes"] == 32)
        settings.selectPreset(nil)
        precondition(settings.rendererValues["brightness"] == 90 && settings.rendererValues["workMinutes"] == 32)
        settings.selectPreset(coastal)
        precondition(settings.rendererValues["brightness"] == 73 && settings.rendererValues["workMinutes"] == 32)
        print("Verificati PNG/GIF, opzioni, percorsi protetti e selezione indipendente di due temi animati.")
    }

    private static func writeFixture(to url: URL, type: UTType, frames: Int) {
        let context = CGContext(data: nil, width: 64, height: 48, bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        let writer = CGImageDestinationCreateWithURL(url as CFURL, type.identifier as CFString, frames, nil)!
        for frame in 0..<frames {
            context.setFillColor(red: Double(frame), green: 0.45, blue: 0.75, alpha: 1)
            context.fill(CGRect(x: 0, y: 0, width: 64, height: 48))
            CGImageDestinationAddImage(writer, context.makeImage()!, nil)
        }
        precondition(CGImageDestinationFinalize(writer))
    }
}
