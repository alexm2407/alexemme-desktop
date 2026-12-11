import Foundation
import ImageIO
import UniformTypeIdentifiers

// By AlexEmme
struct ImportedWallpaper {
    enum Fit: String, Codable {
        case cover, contain
    }

    enum ClickEffect: String, Codable {
        case none, ripple
    }

    struct Manifest: Codable {
        let version: Int
        let name: String
        let image: String?
        let fit: Fit?
        let clickEffect: ClickEffect?
        let settings: [String: Double]?

        init(version: Int, name: String, image: String? = nil,
             fit: Fit? = nil, clickEffect: ClickEffect? = nil, settings: [String: Double]? = nil) {
            self.version = version
            self.name = name
            self.image = image
            self.fit = fit
            self.clickEffect = clickEffect
            self.settings = settings
        }
    }

    struct Media {
        let image: URL
        let mimeType: String
        let poster: URL?

        var rendererConfiguration: [String: String] {
            var result = ["image": "alexemme-media://wallpaper/image"]
            if poster != nil { result["poster"] = "alexemme-media://wallpaper/poster" }
            return result
        }
    }

    let id: String
    let manifest: Manifest
    let media: Media?

    var rendererConfiguration: [String: String]? {
        guard var result = media?.rendererConfiguration else { return nil }
        result["fit"] = (manifest.fit ?? .cover).rawValue
        result["clickEffect"] = (manifest.clickEffect ?? .ripple).rawValue
        return result
    }
}

struct WallpaperLibrary {
    private static let types: [String: (suffix: String, mime: String)] = [
        UTType.png.identifier: ("png", "image/png"),
        UTType.jpeg.identifier: ("jpg", "image/jpeg"),
        UTType.gif.identifier: ("gif", "image/gif"),
        "org.webmproject.webp": ("webp", "image/webp")
    ]

    private let folder: URL
    private let bundledCoast: URL?
    private let fileManager = FileManager.default

    init(folder: URL = URL.applicationSupportDirectory
        .appendingPathComponent("AlexEmme Desktop/Wallpapers", isDirectory: true),
         bundledCoast: URL? = Bundle.main.url(forResource: "costa-fotografica", withExtension: "jpg", subdirectory: "theme/assets")) {
        self.folder = folder
        self.bundledCoast = bundledCoast
    }

    func wallpapers() -> [ImportedWallpaper] {
        let entries = (try? fileManager.contentsOfDirectory(
            at: folder, includingPropertiesForKeys: nil, options: [.skipsHiddenFiles]
        )) ?? []
        let imported = entries.compactMap(load).sorted {
            $0.manifest.name.localizedStandardCompare($1.manifest.name) == .orderedAscending
        }
        guard let bundledCoast, fileManager.isReadableFile(atPath: bundledCoast.path) else { return imported }
        let coast = ImportedWallpaper(
            id: "costa-fotografica",
            manifest: .init(version: 1, name: "Costa fotografica", image: bundledCoast.lastPathComponent),
            media: .init(image: bundledCoast, mimeType: "image/jpeg", poster: nil)
        )
        return [coast] + imported
    }

    func importWallpaper(from selection: URL) throws -> ImportedWallpaper {
        let source = selection.resolvingSymlinksInPath()
        let properties = try source.resourceValues(forKeys: [.isDirectoryKey])
        let description: ImportedWallpaper.Manifest
        let image: URL?
        if properties.isDirectory == true {
            description = try readManifest(at: regularFile(named: "theme.json", in: source))
            image = try description.image.map { try regularFile(named: $0, in: source) }
        } else if ["json", "alexemmetheme"].contains(source.pathExtension.lowercased()) {
            description = try readManifest(at: source)
            image = try description.image.map { try regularFile(named: $0, in: source.deletingLastPathComponent()) }
        } else {
            image = source
            description = .init(version: 1, name: source.deletingPathExtension().lastPathComponent,
                                image: source.lastPathComponent)
        }
        let name = description.name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty, name.count <= 120 else { throw ImportError.invalidManifest }

        try fileManager.createDirectory(at: folder, withIntermediateDirectories: true)
        let id = UUID().uuidString.lowercased()
        let staging = folder.appendingPathComponent("." + id, isDirectory: true)
        let destination = folder.appendingPathComponent(id, isDirectory: true)
        try fileManager.createDirectory(at: staging, withIntermediateDirectories: false)
        defer { try? fileManager.removeItem(at: staging) }

        let imageName = try image.map { try storeImage($0, in: staging) }
        let imported = ImportedWallpaper.Manifest(version: description.version, name: name, image: imageName,
                                                 fit: description.fit, clickEffect: description.clickEffect,
                                                 settings: description.settings)
        try JSONEncoder().encode(imported).write(to: staging.appendingPathComponent("theme.json"), options: .atomic)
        try fileManager.moveItem(at: staging, to: destination)
        guard let result = load(destination) else { throw ImportError.invalidManifest }
        return result
    }

    private func storeImage(_ image: URL, in directory: URL) throws -> String {
        try checkSize(of: image, maxBytes: 40 * 1_024 * 1_024)
        guard let sourceImage = CGImageSourceCreateWithURL(image as CFURL, nil),
              let identifier = CGImageSourceGetType(sourceImage) as String?,
              let format = Self.types[identifier],
              let dimensions = CGImageSourceCopyPropertiesAtIndex(sourceImage, 0, nil) as? [CFString: Any],
              let width = dimensions[kCGImagePropertyPixelWidth] as? Int,
              let height = dimensions[kCGImagePropertyPixelHeight] as? Int,
              (1...8_192).contains(width), (1...8_192).contains(height),
              width * height <= 24_000_000 else { throw ImportError.unsupportedImage }
        let frames = CGImageSourceGetCount(sourceImage)
        guard (1...120).contains(frames),
              frames == 1 || (identifier == UTType.gif.identifier && width * height * frames <= 38_000_000),
              let firstFrame = CGImageSourceCreateImageAtIndex(sourceImage, 0, nil) else {
            throw ImportError.unsupportedImage
        }
        let imageName = "background." + format.suffix
        try fileManager.copyItem(at: image, to: directory.appendingPathComponent(imageName))
        if frames > 1 {
            let url = directory.appendingPathComponent("poster.png")
            guard let output = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil) else {
                throw ImportError.unsupportedImage
            }
            CGImageDestinationAddImage(output, firstFrame, nil)
            guard CGImageDestinationFinalize(output) else { throw ImportError.unsupportedImage }
        }
        return imageName
    }

    private func load(_ directory: URL) -> ImportedWallpaper? {
        let id = directory.lastPathComponent
        guard UUID(uuidString: id) != nil,
              let resource = try? directory.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey]),
              resource.isDirectory == true, resource.isSymbolicLink != true,
              let url = try? regularFile(named: "theme.json", in: directory),
              let manifest = try? readManifest(at: url)
        else { return nil }
        let media: ImportedWallpaper.Media?
        if let filename = manifest.image {
            guard let image = try? regularFile(named: filename, in: directory),
                  let mime = Self.types.values.first(where: { $0.suffix == image.pathExtension })?.mime
            else { return nil }
            media = .init(image: image, mimeType: mime, poster: try? regularFile(named: "poster.png", in: directory))
        } else {
            media = nil
        }
        return .init(id: id, manifest: manifest, media: media)
    }

    private func readManifest(at url: URL) throws -> ImportedWallpaper.Manifest {
        try checkSize(of: url, maxBytes: 16_384)
        guard let manifest = try? JSONDecoder().decode(ImportedWallpaper.Manifest.self, from: Data(contentsOf: url)),
              (1...2).contains(manifest.version),
              manifest.settings.map({ $0.count <= 120 && $0.values.allSatisfy(\.isFinite) }) ?? true
        else { throw ImportError.invalidManifest }
        if manifest.image == nil {
            guard manifest.version == 2, manifest.settings?.isEmpty == false else { throw ImportError.invalidManifest }
        }
        if manifest.version == 1 && manifest.settings != nil { throw ImportError.invalidManifest }
        return manifest
    }

    private func regularFile(named name: String, in directory: URL) throws -> URL {
        guard !name.isEmpty, name != ".", name != "..", !name.contains("/"), !name.contains("\\"),
              !name.utf8.contains(0) else { throw ImportError.invalidManifest }
        let url = directory.appendingPathComponent(name, isDirectory: false)
        let attributes = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
        guard attributes.isRegularFile == true, attributes.isSymbolicLink != true else { throw ImportError.invalidManifest }
        return url
    }

    private func checkSize(of url: URL, maxBytes: Int) throws {
        let attributes = try url.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
        guard attributes.isRegularFile == true, let size = attributes.fileSize, (1...maxBytes).contains(size) else {
            throw ImportError.invalidSize
        }
    }

    private enum ImportError: LocalizedError {
        case invalidManifest
        case unsupportedImage
        case invalidSize

        var errorDescription: String? {
            switch self {
            case .invalidManifest: return "Scegli una cartella con theme.json oppure un file di tema versione 1 o 2. Il tema deve indicare un’immagine locale o le impostazioni della scena."
            case .unsupportedImage: return "Usa un PNG, JPEG, WebP statico o GIF compatibile con i limiti indicati nella guida."
            case .invalidSize: return "Il file è vuoto o supera il limite di dimensione previsto."
            }
        }
    }
}
