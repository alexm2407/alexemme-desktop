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
        let image: String
        let fit: Fit?
        let clickEffect: ClickEffect?
    }

    let id: String
    let manifest: Manifest
    let image: URL
    let mimeType: String
    let poster: URL?

    var rendererConfiguration: [String: String] {
        var result = [
            "image": "alexemme-media://wallpaper/image",
            "fit": (manifest.fit ?? .cover).rawValue,
            "clickEffect": (manifest.clickEffect ?? .ripple).rawValue
        ]
        if poster != nil { result["poster"] = "alexemme-media://wallpaper/poster" }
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
    private let fileManager = FileManager.default

    init(folder: URL = URL.applicationSupportDirectory
        .appendingPathComponent("AlexEmme Desktop/Wallpapers", isDirectory: true)) {
        self.folder = folder
    }

    func wallpapers() -> [ImportedWallpaper] {
        let entries = (try? fileManager.contentsOfDirectory(
            at: folder, includingPropertiesForKeys: nil, options: [.skipsHiddenFiles]
        )) ?? []
        return entries.compactMap(load).sorted {
            $0.manifest.name.localizedStandardCompare($1.manifest.name) == .orderedAscending
        }
    }

    func importWallpaper(from selection: URL) throws -> ImportedWallpaper {
        let source = selection.resolvingSymlinksInPath()
        let properties = try source.resourceValues(forKeys: [.isDirectoryKey])
        let description: ImportedWallpaper.Manifest
        let image: URL
        if properties.isDirectory == true {
            description = try readManifest(in: source)
            image = try regularFile(named: description.image, in: source)
        } else {
            image = source
            description = .init(version: 1, name: source.deletingPathExtension().lastPathComponent,
                                image: source.lastPathComponent, fit: nil, clickEffect: nil)
        }
        let name = description.name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty, name.count <= 120 else { throw ImportError.invalidManifest }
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

        try fileManager.createDirectory(at: folder, withIntermediateDirectories: true)
        let id = UUID().uuidString.lowercased()
        let staging = folder.appendingPathComponent("." + id, isDirectory: true)
        let destination = folder.appendingPathComponent(id, isDirectory: true)
        try fileManager.createDirectory(at: staging, withIntermediateDirectories: false)
        defer { try? fileManager.removeItem(at: staging) }

        let imageName = "background." + format.suffix
        let imported = ImportedWallpaper.Manifest(version: 1, name: name, image: imageName,
                                                 fit: description.fit, clickEffect: description.clickEffect)
        try fileManager.copyItem(at: image, to: staging.appendingPathComponent(imageName))
        if frames > 1 {
            let url = staging.appendingPathComponent("poster.png")
            guard let output = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil) else {
                throw ImportError.unsupportedImage
            }
            CGImageDestinationAddImage(output, firstFrame, nil)
            guard CGImageDestinationFinalize(output) else { throw ImportError.unsupportedImage }
        }
        try JSONEncoder().encode(imported).write(to: staging.appendingPathComponent("theme.json"), options: .atomic)
        try fileManager.moveItem(at: staging, to: destination)
        guard let result = load(destination) else { throw ImportError.invalidManifest }
        return result
    }

    private func load(_ directory: URL) -> ImportedWallpaper? {
        let id = directory.lastPathComponent
        guard UUID(uuidString: id) != nil,
              let resource = try? directory.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey]),
              resource.isDirectory == true, resource.isSymbolicLink != true,
              let manifest = try? readManifest(in: directory),
              let image = try? regularFile(named: manifest.image, in: directory),
              let mime = Self.types.values.first(where: { $0.suffix == image.pathExtension })?.mime
        else { return nil }
        return .init(id: id, manifest: manifest, image: image, mimeType: mime,
                     poster: try? regularFile(named: "poster.png", in: directory))
    }

    private func readManifest(in directory: URL) throws -> ImportedWallpaper.Manifest {
        let url = try regularFile(named: "theme.json", in: directory)
        try checkSize(of: url, maxBytes: 16_384)
        guard let manifest = try? JSONDecoder().decode(ImportedWallpaper.Manifest.self, from: Data(contentsOf: url)),
              manifest.version == 1 else { throw ImportError.invalidManifest }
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
            case .invalidManifest: return "Il pacchetto deve contenere un theme.json versione 1 e un’immagine nella stessa cartella."
            case .unsupportedImage: return "Usa un PNG, JPEG, WebP statico o GIF compatibile con i limiti indicati nella guida."
            case .invalidSize: return "Il file è vuoto o supera il limite di dimensione previsto."
            }
        }
    }
}
