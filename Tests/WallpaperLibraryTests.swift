import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

@main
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
        precondition(still.manifest.name == "Paesaggio" && still.poster == nil && still.mimeType == "image/png")

        let manifest = package.appendingPathComponent("theme.json")
        func writeManifest(name: String, image: String, version: Int = 1) throws {
            let spec = ImportedWallpaper.Manifest(version: version, name: name, image: image,
                                                  fit: .contain, clickEffect: ImportedWallpaper.ClickEffect.none)
            try JSONEncoder().encode(spec).write(to: manifest)
        }

        try writeManifest(name: "Tramonto", image: image.lastPathComponent)
        let animated = try library.importWallpaper(from: package)
        precondition(animated.manifest.name == "Tramonto" && animated.poster != nil && animated.mimeType == "image/gif")
        precondition(animated.rendererConfiguration["fit"] == "contain")
        precondition(animated.rendererConfiguration["clickEffect"] == "none")
        precondition(library.wallpapers().map(\.id) == [still.id, animated.id])

        let symlink = package.appendingPathComponent("link.png")
        try FileManager.default.createSymbolicLink(at: symlink, withDestinationURL: stillImage)
        for reference in ["../Paesaggio.png", "/Paesaggio.png", "link.png"] {
            try writeManifest(name: "Tramonto", image: reference)
            precondition((try? library.importWallpaper(from: package)) == nil)
        }

        try writeManifest(name: "Tramonto", image: image.lastPathComponent, version: 2)
        precondition((try? library.importWallpaper(from: package)) == nil)
        let unknownImage = root.appendingPathComponent("Falso.png")
        try Data("<svg/>".utf8).write(to: unknownImage)
        precondition((try? library.importWallpaper(from: unknownImage)) == nil)
        precondition(library.wallpapers().count == 2)
        print("Verificati importazione di PNG/GIF, fotogramma statico, opzioni e percorsi non validi.")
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
