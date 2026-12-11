import Darwin
import Foundation
import ImageIO
import UniformTypeIdentifiers

// By AlexEmme
struct ImportedWallpaper: Sendable {
    enum Fit: String, Codable, Sendable {
        case cover, contain
    }

    enum ClickEffect: String, Codable, Sendable {
        case none, ripple
    }

    struct Manifest: Codable, Sendable {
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

    struct Media: Sendable {
        let image: URL
        let mimeType: String
        let poster: URL?
        private let bundledResource: Bool

        init(image: URL, mimeType: String, poster: URL?, bundledResource: Bool = false) {
            self.image = image
            self.mimeType = mimeType
            self.poster = poster
            self.bundledResource = bundledResource
        }

        func data(forPoster: Bool) throws -> Data? {
            guard let url = forPoster ? poster : image else { return nil }
            let limit = forPoster ? WallpaperLibrary.legacyPosterLimit : WallpaperLibrary.imageLimit
            if bundledResource {
                let file = try FileHandle(forReadingFrom: url)
                defer { try? file.close() }
                return try WallpaperLibrary.readBounded(from: file, limit: limit)
            }
            return try WallpaperLibrary.readFile(at: url, limit: limit)
        }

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

struct WallpaperLibrary: Sendable {
    fileprivate static let imageLimit = 40 * 1_024 * 1_024
    // Older versions saved the entire first frame as a PNG. Keep those posters readable.
    fileprivate static let legacyPosterLimit = 96 * 1_024 * 1_024
    private static let posterMaxSide = 2_560
    private static let types: [String: (suffix: String, mime: String)] = [
        UTType.png.identifier: ("png", "image/png"),
        UTType.jpeg.identifier: ("jpg", "image/jpeg"),
        UTType.gif.identifier: ("gif", "image/gif"),
        "org.webmproject.webp": ("webp", "image/webp")
    ]

    private let folder: URL
    private let bundledCoast: URL?
    private var fileManager: FileManager { .default }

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
            media: .init(image: bundledCoast, mimeType: "image/jpeg", poster: nil, bundledResource: true)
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
            #if MAREE_STORE || MAREE_STORE_FINDER
            guard description.image == nil else { throw ImportError.selectThemeFolder }
            image = nil
            #else
            image = try description.image.map { try regularFile(named: $0, in: source.deletingLastPathComponent()) }
            #endif
        } else {
            image = source
            description = .init(version: 1, name: source.deletingPathExtension().lastPathComponent,
                                image: source.lastPathComponent)
        }
        let name = try Self.wallpaperName(description.name)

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
        let encoding = try JSONEncoder().encode(imported)
        guard encoding.count <= 16_384 else { throw ImportError.invalidManifest }
        try encoding.write(to: staging.appendingPathComponent("theme.json"), options: .atomic)

        // Validate the completed record while it is still outside the visible library.
        guard let result = load(staging, id: id) else { throw ImportError.invalidManifest }
        try fileManager.moveItem(at: staging, to: destination)
        let media = result.media.map {
            ImportedWallpaper.Media(image: destination.appendingPathComponent($0.image.lastPathComponent),
                                    mimeType: $0.mimeType,
                                    poster: $0.poster.map { destination.appendingPathComponent($0.lastPathComponent) })
        }
        return ImportedWallpaper(id: id, manifest: result.manifest, media: media)
    }

    private func storeImage(_ image: URL, in directory: URL) throws -> String {
        // The bytes that pass ImageIO checks are the same bytes saved in the library.
        let contents = try Self.readFile(at: image, limit: Self.imageLimit)
        let options = [kCGImageSourceShouldCache: false] as CFDictionary
        guard let sourceImage = CGImageSourceCreateWithData(contents as CFData, options),
              let identifier = CGImageSourceGetType(sourceImage) as String?,
              let format = Self.types[identifier],
              let dimensions = CGImageSourceCopyPropertiesAtIndex(sourceImage, 0, nil) as? [CFString: Any],
              let width = dimensions[kCGImagePropertyPixelWidth] as? Int,
              let height = dimensions[kCGImagePropertyPixelHeight] as? Int,
              (1...8_192).contains(width), (1...8_192).contains(height),
              width * height <= 24_000_000 else { throw ImportError.unsupportedImage }
        let frames = CGImageSourceGetCount(sourceImage)
        guard (1...120).contains(frames), CGImageSourceGetStatus(sourceImage) == .statusComplete,
              frames == 1 || (identifier == UTType.gif.identifier && width * height * frames <= 38_000_000),
              CGImageSourceCreateImageAtIndex(sourceImage, 0, options) != nil else {
            throw ImportError.unsupportedImage
        }
        let imageName = "background." + format.suffix
        try contents.write(to: directory.appendingPathComponent(imageName))
        if frames > 1 {
            let url = directory.appendingPathComponent("poster.png")
            let thumbnailOptions: [CFString: Any] = [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: Self.posterMaxSide
            ]
            guard let poster = CGImageSourceCreateThumbnailAtIndex(sourceImage, 0, thumbnailOptions as CFDictionary),
                  let output = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil) else {
                throw ImportError.unsupportedImage
            }
            CGImageDestinationAddImage(output, poster, nil)
            guard CGImageDestinationFinalize(output) else { throw ImportError.unsupportedImage }
        }
        return imageName
    }

    private func load(_ directory: URL) -> ImportedWallpaper? {
        load(directory, id: directory.lastPathComponent)
    }

    private func load(_ directory: URL, id: String) -> ImportedWallpaper? {
        guard UUID(uuidString: id) != nil,
              let resource = try? directory.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey]),
              resource.isDirectory == true, resource.isSymbolicLink != true,
              let url = try? regularFile(named: "theme.json", in: directory),
              let manifest = try? readManifest(at: url)
        else { return nil }
        let media: ImportedWallpaper.Media?
        if let filename = manifest.image {
            guard let image = try? regularFile(named: filename, in: directory, limit: Self.imageLimit),
                  let mime = Self.types.values.first(where: { $0.suffix == image.pathExtension })?.mime
            else { return nil }
            let poster = try? regularFile(named: "poster.png", in: directory, limit: Self.legacyPosterLimit)
            media = .init(image: image, mimeType: mime, poster: poster)
        } else {
            media = nil
        }
        return .init(id: id, manifest: manifest, media: media)
    }

    private func readManifest(at url: URL) throws -> ImportedWallpaper.Manifest {
        let contents = try Self.readFile(at: url, limit: 16_384)
        guard let manifest = try? JSONDecoder().decode(ImportedWallpaper.Manifest.self, from: contents),
              (1...2).contains(manifest.version),
              manifest.settings.map({ $0.count <= 120 && $0.values.allSatisfy(\.isFinite) }) ?? true
        else { throw ImportError.invalidManifest }
        if manifest.image == nil {
            guard manifest.version == 2, manifest.settings?.isEmpty == false else { throw ImportError.invalidManifest }
        }
        if manifest.version == 1 && manifest.settings != nil { throw ImportError.invalidManifest }
        let name = try Self.wallpaperName(manifest.name)
        return ImportedWallpaper.Manifest(version: manifest.version, name: name, image: manifest.image,
                                          fit: manifest.fit, clickEffect: manifest.clickEffect, settings: manifest.settings)
    }

    private static func wallpaperName(_ value: String) throws -> String {
        let singleLine = value.unicodeScalars.map { scalar in
            let control = scalar.value < 32 || (127...159).contains(scalar.value) || CharacterSet.newlines.contains(scalar)
            return control ? " " : String(scalar)
        }.joined()
        let name = singleLine.trimmingCharacters(in: .whitespaces)
        guard !name.isEmpty, name.count <= 120 else { throw ImportError.invalidManifest }
        return name
    }

    private func regularFile(named name: String, in directory: URL, limit: Int? = nil) throws -> URL {
        guard !name.isEmpty, name != ".", name != "..", !name.contains("/"), !name.contains("\\"),
              !name.utf8.contains(0) else { throw ImportError.invalidManifest }
        let url = directory.appendingPathComponent(name, isDirectory: false)
        let attributes = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
        guard attributes.isRegularFile == true, attributes.isSymbolicLink != true else { throw ImportError.invalidManifest }
        if let limit, !(1...limit).contains(attributes.fileSize ?? 0) { throw ImportError.invalidSize }
        return url
    }

    fileprivate static func readFile(at url: URL, limit: Int) throws -> Data {
        guard url.isFileURL else { throw ImportError.invalidManifest }
        let descriptor = url.withUnsafeFileSystemRepresentation { path in
            guard let path else { return Int32(-1) }
            return Darwin.open(path, O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK)
        }
        guard descriptor >= 0 else { throw ImportError.invalidManifest }
        let file = FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
        defer { try? file.close() }
        var metadata = stat()
        guard fstat(descriptor, &metadata) == 0, (metadata.st_mode & S_IFMT) == S_IFREG,
              (1...off_t(limit)).contains(metadata.st_size) else {
            throw ImportError.invalidSize
        }
        return try readBounded(from: file, limit: limit)
    }

    fileprivate static func readBounded(from file: FileHandle, limit: Int) throws -> Data {
        guard let data = try file.read(upToCount: limit + 1), (1...limit).contains(data.count) else {
            throw ImportError.invalidSize
        }
        return data
    }

    private enum ImportError: LocalizedError {
        case invalidManifest
        case selectThemeFolder
        case unsupportedImage
        case invalidSize

        var errorDescription: String? {
            switch self {
            case .invalidManifest: return "Scegli una cartella con theme.json oppure un file di tema versione 1 o 2. Il tema deve indicare un’immagine locale o le impostazioni della scena."
            case .selectThemeFolder: return "Per importare un tema con un’immagine, seleziona la cartella che contiene theme.json e l’immagine."
            case .unsupportedImage: return "Usa un PNG, JPEG, WebP statico o GIF compatibile con i limiti indicati nella guida."
            case .invalidSize: return "Il file è vuoto o supera il limite di dimensione previsto."
            }
        }
    }
}
