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
        let copiedStill = try still.media?.data(forPoster: false)
        let sourceStill = try Data(contentsOf: stillImage)
        precondition(copiedStill == sourceStill)

        let bundledJPEG = root.appendingPathComponent("Costa fotografica.jpg")
        writeFixture(to: bundledJPEG, type: .jpeg, frames: 1)
        let bundledLibrary = WallpaperLibrary(folder: storage, bundledCoast: bundledJPEG)
        let builtIn = bundledLibrary.wallpapers().first { $0.id == "costa-fotografica" }
        let bundledData = try builtIn?.media?.data(forPoster: false)
        let sourceData = try Data(contentsOf: bundledJPEG)
        precondition(builtIn?.media?.mimeType == "image/jpeg" && bundledData == sourceData)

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

        let pickerStorage = root.appendingPathComponent("PickerLibrary")
        let pickerLibrary = WallpaperLibrary(folder: pickerStorage)
        #if MAREE_STORE || MAREE_STORE_FINDER
        do {
            _ = try pickerLibrary.importWallpaper(from: manifest)
            preconditionFailure("Un tema con un’immagine richiede l’accesso alla sua cartella")
        } catch {
            precondition(error.localizedDescription.contains("seleziona la cartella"))
        }
        precondition(pickerLibrary.wallpapers().isEmpty)
        #else
        let standalone = try pickerLibrary.importWallpaper(from: manifest)
        precondition(standalone.media?.mimeType == "image/gif")
        #endif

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
        let incomplete = root.appendingPathComponent("Incompleto.png")
        try Data(sourceStill.prefix(18)).write(to: incomplete)
        precondition((try? library.importWallpaper(from: incomplete)) == nil)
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
        let finderPreference = "desktop.readFinderIcons"
        preferences.removeObject(forKey: finderPreference)
        let finderCandidate = try SettingsStore(themeFolder: builtin, defaults: preferences,
                                                finderAutomationAvailable: true, finderEnabledByDefault: false)
        precondition(!finderCandidate.finderEnabled && finderCandidate.rendererValues["adaptive"] == 0)
        var requestedFinderAccess = false
        finderCandidate.onFinderChange = { enabled, request in requestedFinderAccess = enabled && request }
        finderCandidate.requestFinderAccess()
        precondition(requestedFinderAccess && finderCandidate.finderEnabled)
        precondition(preferences.bool(forKey: finderPreference))
        let fallback = try SettingsStore(themeFolder: builtin, defaults: preferences,
                                         finderAutomationAvailable: false, finderEnabledByDefault: false)
        precondition(!fallback.finderEnabled && fallback.rendererValues["adaptive"] == 0)
        fallback.onFinderChange = { _, _ in preconditionFailure("Finder non è disponibile in questa build") }
        fallback.requestFinderAccess()
        fallback.setFinderEnabled(true)
        precondition(!fallback.finderEnabled && fallback.rendererValues["adaptive"] == 0)
        precondition(preferences.bool(forKey: finderPreference))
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

        let sea = settings.manifest.groups.first { $0.params.contains { $0.key == "tsunamiInterval" } }!
        let interval = sea.params.first { $0.key == "tsunamiInterval" }!
        settings.selectedSection = sea.id
        settings.selectPreset(still)
        precondition(settings.showsImageWallpaper && settings.selectedSection == SettingsStore.generalID)
        precondition(settings.availableParameters(in: sea).isEmpty)
        precondition(settings.rendererValues["brightness"] == 90 && settings.rendererValues["workMinutes"] == 32)
        settings.set(57, for: settings.brightness)
        settings.set(48.6, for: timer)
        settings.selectPreset(animated)
        precondition(settings.rendererValues["brightness"] == 90 && settings.rendererValues["workMinutes"] == 49)
        settings.selectPreset(nil)
        precondition(!settings.showsImageWallpaper && settings.rendererValues["brightness"] == 90)
        precondition(settings.availableParameters(in: sea).count == sea.params.count)
        settings.set(139.6, for: interval)
        precondition(settings.rendererValues["tsunamiInterval"] == 140)
        settings.resetAppearance()
        precondition(settings.rendererValues["workMinutes"] == 49)
        let reloaded = try SettingsStore(themeFolder: builtin, defaults: preferences)
        reloaded.selectPreset(still)
        precondition(reloaded.rendererValues["brightness"] == 57 && reloaded.rendererValues["workMinutes"] == 49)

        let panorama = root.appendingPathComponent("Panorama.gif")
        writeFixture(to: panorama, type: .gif, frames: 2, width: 3_000, height: 24)
        let panoramic = try library.importWallpaper(from: panorama)
        let originalData = try panoramic.media?.data(forPoster: false)
        let posterData = try panoramic.media?.data(forPoster: true)
        precondition(width(of: originalData) == 3_000)
        precondition(width(of: posterData) == 2_560)
        try writeManifest(name: "Due\nrighe", image: image.lastPathComponent)
        let normalized = try library.importWallpaper(from: package)
        precondition(normalized.manifest.name == "Due righe")

        let storedImage = still.media!.image
        let oversized = try FileHandle(forWritingTo: storedImage)
        try oversized.truncate(atOffset: 41 * 1_024 * 1_024)
        try oversized.close()
        precondition((try? still.media?.data(forPoster: false)) == nil)
        precondition(!library.wallpapers().contains { $0.id == still.id })
        print("Verificati importazione di PNG/GIF, verifica dei contenuti, poster ridotto, preferenze per tema e timer condiviso.")
    }

    private static func width(of data: Data?) -> Int? {
        guard let data, let source = CGImageSourceCreateWithData(data as CFData, nil),
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
        else { return nil }
        return properties[kCGImagePropertyPixelWidth] as? Int
    }

    private static func writeFixture(to url: URL, type: UTType, frames: Int, width: Int = 64, height: Int = 48) {
        let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        let writer = CGImageDestinationCreateWithURL(url as CFURL, type.identifier as CFString, frames, nil)!
        for frame in 0..<frames {
            context.setFillColor(red: Double(frame), green: 0.45, blue: 0.75, alpha: 1)
            context.fill(CGRect(x: 0, y: 0, width: width, height: height))
            CGImageDestinationAddImage(writer, context.makeImage()!, nil)
        }
        precondition(CGImageDestinationFinalize(writer))
    }
}
