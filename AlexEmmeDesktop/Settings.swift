import Foundation
import SwiftUI

struct ThemeManifest: Decodable {
    let title: String
    let adaptive: Bool
    var groups: [ParameterGroup]
}

struct ParameterGroup: Decodable, Identifiable {
    var id: String { name }
    let name: String
    let params: [ThemeParameter]
}

struct ThemeParameter: Decodable, Identifiable {
    var id: String { key }
    let key: String
    let label: String
    let hint: String?
    let initial: Double
    let minimum: Double?
    let maximum: Double?
    let step: Double?
    let options: [String]?
    let unit: String?
    let format: String?

    enum CodingKeys: String, CodingKey {
        case key, label, hint, step, options, unit, format
        case initial = "default"
        case minimum = "min"
        case maximum = "max"
    }

    init(key: String, label: String, initial: Double, minimum: Double, maximum: Double,
         step: Double, unit: String? = nil, hint: String? = nil) {
        self.key = key
        self.label = label
        self.initial = initial
        self.minimum = minimum
        self.maximum = maximum
        self.step = step
        self.unit = unit
        self.hint = hint
        self.format = nil
        self.options = nil
    }

    func validated(_ value: Double) -> Double {
        guard value.isFinite else { return initial }
        if let options, !options.isEmpty {
            return max(0, min(Double(options.count - 1), value.rounded()))
        }
        guard let minimum, let maximum, minimum <= maximum else { return initial }
        let accepted = isTimerDuration || key == "tsunamiInterval" ? value.rounded() : value
        return max(minimum, min(maximum, accepted))
    }

    func valueLabel(_ value: Double) -> String {
        if ["dawnTime", "dayTime", "sunsetTime", "nightTime"].contains(key) {
            let time = max(0, min(1439, Int(value)))
            return String(format: "%02d:%02d", time / 60, time % 60)
        }
        switch format {
        case "percent": return (value * 100).formatted(.number.precision(.fractionLength(0))) + "%"
        case "percentValue": return value.formatted(.number.precision(.fractionLength(0))) + "%"
        case "times": return value.formatted(.number.precision(.fractionLength(0...2))) + "×"
        default:
            let number = value.formatted(.number.precision(.fractionLength(0...2)))
            return unit.map { number + " " + $0 } ?? number
        }
    }

    var description: String? {
        if ["dawnTime", "dayTime", "sunsetTime", "nightTime"].contains(key) { return nil }
        return hint
    }

    var isTimerDuration: Bool {
        ["workMinutes", "shortBreakMinutes", "longBreakMinutes"].contains(key)
    }
}

struct WallpaperChoice: Identifiable {
    let id: String
    let name: String
}

@MainActor
final class SettingsStore: ObservableObject {
    static let generalID = "Generale"
    static let guideID = "Guida"
    private static let preferenceKey = "theme.AlexEmmeBeach.preferences"
    private static let finderKey = "desktop.readFinderIcons"
    private static let autoPauseKey = "desktop.pauseWhenCovered"
    private let defaults: UserDefaults
    private let parameters: [String: ThemeParameter]
    private let initialValues: [String: Double]
    private var activePresetID: String?
    private var presetDefaults: [String: Double]?

    let manifest: ThemeManifest
    let finderAutomationAvailable: Bool
    let brightness = ThemeParameter(key: "brightness", label: "Luminosità", initial: 100,
                                    minimum: 30, maximum: 100, step: 1, unit: "%")
    @Published private(set) var values: [String: Double]
    @Published private(set) var finderEnabled: Bool
    @Published private(set) var automaticPause: Bool
    @Published var finderStatus = ""
    @Published var wallpaperChoices: [WallpaperChoice] = []
    @Published var wallpaperID = ""
    @Published private(set) var showsImageWallpaper = false
    @Published var isImportingWallpaper = false
    var onWallpaperImport: (() -> Void)?
    var onWallpaperSelect: ((String) -> Void)?
    @Published var selectedSection: String? = SettingsStore.generalID
    @Published var confirmReset = false
    var onValuesChange: (([String: Double], Bool) -> Void)?
    var onFinderChange: ((Bool, Bool) -> Void)?
    var onAutomaticPauseChange: ((Bool) -> Void)?

    init(themeFolder: URL, defaults: UserDefaults = .standard,
         finderAutomationAvailable: Bool = true, finderEnabledByDefault: Bool = true) throws {
        self.defaults = defaults
        self.finderAutomationAvailable = finderAutomationAvailable
        self.manifest = try JSONDecoder().decode(
            ThemeManifest.self,
            from: Data(contentsOf: themeFolder.appendingPathComponent("deskland.json"))
        )
        let params = manifest.groups.flatMap(\.params) + [brightness]
        self.parameters = Dictionary(params.map { ($0.key, $0) }, uniquingKeysWith: { first, _ in first })
        let initialPairs = params.map { ($0.key, $0.initial) }
        self.initialValues = Dictionary(initialPairs, uniquingKeysWith: { first, _ in first })
        self.finderEnabled = finderAutomationAvailable &&
            (defaults.object(forKey: Self.finderKey) as? Bool ?? finderEnabledByDefault)
        self.automaticPause = defaults.object(forKey: Self.autoPauseKey) as? Bool ?? true
        var restored = initialValues
        let saved = defaults.dictionary(forKey: Self.preferenceKey) ?? [:]
        for (key, parameter) in parameters {
            if let value = (saved[key] as? NSNumber)?.doubleValue {
                restored[key] = parameter.validated(value)
            }
        }
        let storedSeed = (saved["seed"] as? NSNumber)?.doubleValue
        restored["seed"] = storedSeed.flatMap { $0.isFinite && $0 >= 1 && $0 <= 9_999_999 ? $0.rounded() : nil }
            ?? Double(Int.random(in: 1...9_999_999))
        self.values = restored
        defaults.set(restored, forKey: Self.preferenceKey)
    }

    var rendererValues: [String: Double] {
        var renderer = values
        renderer["adaptive"] = manifest.adaptive && finderEnabled ? 1 : 0
        return renderer
    }

    func value(for parameter: ThemeParameter) -> Double {
        values[parameter.key] ?? parameter.initial
    }

    func set(_ value: Double, for parameter: ThemeParameter) {
        let key = parameter.key
        guard let parameter = parameters[key] else { return }
        let accepted = parameter.validated(value)
        guard accepted != values[key] else { return }
        values[key] = accepted
        saveTheme(reset: false)
    }

    func setFinderEnabled(_ enabled: Bool) {
        guard finderAutomationAvailable, enabled != finderEnabled else { return }
        finderEnabled = enabled
        defaults.set(enabled, forKey: Self.finderKey)
        onValuesChange?(rendererValues, false)
        onFinderChange?(enabled, enabled)
    }

    func requestFinderAccess() {
        guard finderAutomationAvailable else { return }
        if finderEnabled {
            onFinderChange?(true, true)
        } else {
            setFinderEnabled(true)
        }
    }

    func showFinderSettings() {
        selectedSection = Self.generalID
    }

    func showGuide() {
        selectedSection = Self.guideID
    }

    func showTimerSettings() {
        if let group = manifest.groups.first(where: { $0.params.contains(where: \.isTimerDuration) }) {
            selectedSection = group.id
        }
    }

    func setAutomaticPause(_ enabled: Bool) {
        guard enabled != automaticPause else { return }
        automaticPause = enabled
        defaults.set(enabled, forKey: Self.autoPauseKey)
        onAutomaticPauseChange?(enabled)
    }

    func selectPreset(_ preset: ImportedWallpaper?) {
        let nextID = preset?.id
        guard nextID != activePresetID else { return }
        let base = restoredValues(key: Self.preferenceKey, startingWith: initialValues)
        activePresetID = nextID
        showsImageWallpaper = preset?.media != nil
        if let group = manifest.groups.first(where: { $0.id == selectedSection }), availableParameters(in: group).isEmpty {
            selectedSection = Self.generalID
        }
        if let nextID {
            let configuration = preset?.manifest.settings ?? [:]
            // Image-only themes initially inherit the settings they used before per-theme storage.
            var profile = configuration.isEmpty ? base : initialValues
            profile["seed"] = base["seed"]
            for (key, value) in configuration {
                if key == "seed", value.isFinite {
                    profile[key] = max(1, min(9_999_999, value.rounded()))
                } else if let parameter = parameters[key], !parameter.isTimerDuration {
                    profile[key] = parameter.validated(value)
                }
            }
            presetDefaults = profile
            values = restoredValues(key: presetKey(nextID), startingWith: profile)
            restoreTimerDurations(from: base)
        } else {
            presetDefaults = nil
            values = base
        }
        onValuesChange?(rendererValues, false)
    }

    func availableParameters(in group: ParameterGroup) -> [ThemeParameter] {
        guard showsImageWallpaper else { return group.params }
        return group.params.filter { parameter in
            parameter.key == "interactiveEffects" || parameter.isTimerDuration ||
                ["clock", "timer", "widget"].contains { parameter.key.hasPrefix($0) }
        }
    }

    private func restoredValues(key: String, startingWith initial: [String: Double]) -> [String: Double] {
        let stored = defaults.dictionary(forKey: key) ?? [:]
        var result = initial
        for (name, value) in stored {
            guard let numeric = (value as? NSNumber)?.doubleValue, numeric.isFinite else { continue }
            if name == "seed" {
                result[name] = max(1, min(9_999_999, numeric.rounded()))
            } else if let parameter = parameters[name] {
                result[name] = parameter.validated(numeric)
            }
        }
        return result
    }

    private func restoreTimerDurations(from base: [String: Double]) {
        for parameter in parameters.values where parameter.isTimerDuration {
            values[parameter.key] = base[parameter.key]
        }
    }

    private func presetKey(_ id: String) -> String {
        "theme.imported." + id + ".preferences"
    }

    func resetAppearance() {
        let prior = values
        values = presetDefaults ?? initialValues
        values["seed"] = prior["seed"]
        restoreTimerDurations(from: prior)
        saveTheme(reset: true)
    }

    func regenerate() {
        let oldSeed = Int(values["seed"] ?? 1)
        let offset = Int.random(in: 1...9_999_998)
        values["seed"] = Double((oldSeed - 1 + offset) % 9_999_999 + 1)
        saveTheme(reset: false)
    }

    private func saveTheme(reset: Bool) {
        if let activePresetID {
            defaults.set(values, forKey: presetKey(activePresetID))
            var base = defaults.dictionary(forKey: Self.preferenceKey) ?? [:]
            for parameter in parameters.values where parameter.isTimerDuration {
                base[parameter.key] = values[parameter.key]
            }
            defaults.set(base, forKey: Self.preferenceKey)
        } else {
            defaults.set(values, forKey: Self.preferenceKey)
        }
        onValuesChange?(rendererValues, reset)
    }
}

struct DesktopSettingsView: View {
    @ObservedObject var settings: SettingsStore

    private let sectionSymbols = ["slider.horizontal.3", "sun.max", "water.waves", "beach.umbrella",
                                  "sailboat", "hare", "clock"]
    private static let guideSections: [(title: String, paragraphs: [String])] = [
        ("Usa lo sfondo sulla Scrivania", [
            "Maree Desktop trasforma lo sfondo del Mac in una scena animata. Apri il menu con l’icona delle onde nella barra dei menu per scegliere uno sfondo, mettere in pausa l’animazione o aprire le impostazioni.",
            "Mostra la Scrivania con il gesto del trackpad o con la scorciatoia di macOS, poi fai clic direttamente sullo sfondo. Se il clic richiama le finestre, apri Impostazioni di Sistema → Scrivania e Dock. Per «Fai clic sullo sfondo per mostrare la scrivania», scegli «Solo in Stage Manager» e tieni Stage Manager disattivato."
        ]),
        ("Interagisci con la spiaggia", [
            "Nel tema AlexEmme Beach, attiva «Effetti del puntatore» in «Preset e prestazioni». Fai clic sul mare per creare increspature o su un oggetto, anche sulla sua ombra visibile, per vedere la sua reazione. Per gli uccelli puoi attivare «Reazione degli uccelli al clic» in «Animali e passeggiatori». Un clic su un veliero, una canoa o un pellicano avvia una virata graduale verso una nuova rotta.",
            "Un clic sulla palma fa oscillare le fronde e la loro ombra. Tre clic rapidi consecutivi sulla stessa palma fanno cadere le noci di cocco. Se cadono in mare, vedrai schizzi e cerchi sull’acqua. Un clic sul faro inverte il senso di rotazione della luce.",
            "I conigli si incontrano e si riproducono. Quando la colonia raggiunge il massimo impostato, fino a 15 esemplari, torna gradualmente a due. Vicino alla riva puoi vedere i granchi e le razze. Al largo puoi scorgere pinne di squalo e pesci che saltano."
        ]),
        ("Regola lo tsunami", [
            "Apri «Mare e onde» per accendere o spegnere «Effetto Tsunami» e cambiare l’intervallo. Quando l’effetto è attivo, passano 5 minuti di animazione tra un’onda e la successiva con l’impostazione iniziale. Puoi scegliere da 42 secondi a un’ora.",
            "L’onda spinge a riva gli oggetti in mare che incontra. Quelli trascinati svaniscono e altri ricompaiono in punti diversi. Sulla terra possono soccombere solo gli animali e i personaggi raggiunti dall’acqua vicino alla riva."
        ]),
        ("Crea isole e cambia tema", [
            "Nel tema AlexEmme Beach la costa si adatta ai widget della Scrivania, come Calendario e Meteo. Se in «Generale» trovi «Adatta la costa alle icone del Finder», puoi attivarla e concedere l’accesso quando macOS lo chiede. Le icone vicine possono condividere la stessa isola.",
            "Per aggiungere uno sfondo, scegli «Sfondi» → «Importa temi o sfondi…» dal menu. Puoi importare immagini PNG, JPEG, GIF o WebP, un file di tema o una cartella con un file theme.json. Scegli poi il nome del tema dal menu «Sfondi» o da «Tema attivo» in «Generale». Scegli «Costa fotografica» per una vista aerea statica con orologio e timer."
        ]),
        ("Imposta il timer di concentrazione", [
            "Il timer alterna sessioni di lavoro e pause. Puoi avviarlo, metterlo in pausa, riprenderlo o azzerarlo dal widget o dal menu «Timer di concentrazione».",
            "In «Orologio e timer» puoi cambiare la durata della sessione e delle pause. Le nuove durate valgono dalla fase successiva o subito dopo aver premuto «Azzera»."
        ]),
        ("Riduci il carico sul Mac", [
            "In «Generale», lascia attiva la sospensione automatica per fermare l’animazione quando una finestra copre lo schermo. L’animazione riprende quando torni alla Scrivania.",
            "Per ridurre il carico anche mentre lo sfondo è visibile, scegli «Bassa» in «Preset e prestazioni» → «Qualità grafica». Puoi fermare o riattivare lo sfondo dal menu nella barra dei menu. Se la scena rimane ferma dopo aver ripreso l’animazione, scegli «Ricarica sfondo»."
        ])
    ]

    var body: some View {
        NavigationSplitView {
            List(selection: $settings.selectedSection) {
                Label(SettingsStore.generalID, systemImage: "gearshape")
                    .tag(SettingsStore.generalID)
                ForEach(Array(settings.manifest.groups.enumerated()), id: \.element.id) { index, group in
                    if !settings.availableParameters(in: group).isEmpty {
                        Label(group.name, systemImage: sectionSymbols.indices.contains(index) ? sectionSymbols[index] : "slider.horizontal.3")
                            .tag(group.id)
                    }
                }
                Label(SettingsStore.guideID, systemImage: "book.closed")
                    .tag(SettingsStore.guideID)
            }
            .navigationSplitViewColumnWidth(min: 190, ideal: 220, max: 250)
        } detail: {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    if settings.selectedSection == SettingsStore.guideID {
                        guide
                    } else if let group = settings.manifest.groups.first(where: { $0.id == settings.selectedSection }) {
                        Text(group.name).font(.title2.weight(.semibold))
                        let available = settings.availableParameters(in: group)
                        let durations = available.filter(\.isTimerDuration)
                        let otherParameters = available.filter { !$0.isTimerDuration }
                        if !durations.isEmpty {
                            controls(for: durations)
                            Text("Le modifiche si applicano dalla prossima fase o dopo aver premuto Azzera.")
                                .font(.callout)
                                .foregroundStyle(.secondary)
                        }
                        if !otherParameters.isEmpty {
                            controls(for: otherParameters)
                        }
                    } else {
                        Text(settings.manifest.title).font(.title2.weight(.semibold))
                        general
                    }
                }
                .frame(maxWidth: 620, alignment: .leading)
                .padding(24)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .id(settings.selectedSection)
        }
        .navigationSplitViewStyle(.balanced)
        .frame(minWidth: 690, minHeight: 485)
        .confirmationDialog("Ripristinare le impostazioni del tema?", isPresented: $settings.confirmReset, titleVisibility: .visible) {
            Button("Ripristina", role: .destructive) { settings.resetAppearance() }
            Button("Annulla", role: .cancel) {}
        }
    }

    private var guide: some View {
        VStack(alignment: .leading, spacing: 22) {
            Text("Guida ad Maree Desktop").font(.title2.weight(.semibold))
                .accessibilityAddTraits(.isHeader)
            ForEach(Self.guideSections, id: \.title) { section in
                VStack(alignment: .leading, spacing: 8) {
                    Text(section.title).font(.headline)
                        .accessibilityAddTraits(.isHeader)
                    ForEach(section.paragraphs, id: \.self) { paragraph in
                        Text(paragraph)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
        .textSelection(.enabled)
    }

    private var general: some View {
        VStack(alignment: .leading, spacing: 18) {
            controls(for: [settings.brightness])
            GroupBox("Temi e sfondi") {
                HStack {
                    Picker("Tema attivo", selection: Binding(
                        get: { settings.wallpaperID },
                        set: { settings.onWallpaperSelect?($0) }
                    )) {
                        Text(settings.manifest.title).tag("")
                        ForEach(settings.wallpaperChoices) { choice in
                            Text(choice.name).tag(choice.id)
                        }
                    }
                    Spacer()
                    Button("Importa temi o sfondi…") { settings.onWallpaperImport?() }
                        .disabled(settings.isImportingWallpaper)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(8)
            }
            GroupBox("Scrivania") {
                VStack(alignment: .leading, spacing: 12) {
                    if settings.finderAutomationAvailable {
                        Toggle(settings.showsImageWallpaper ? "Rileva le icone del Finder" : "Adatta la costa alle icone del Finder", isOn: Binding(
                            get: { settings.finderEnabled }, set: { settings.setFinderEnabled($0) }
                        ))
                        Text(settings.finderStatus.isEmpty
                             ? "Le icone vicine condividono un’isola. Finché Finder non fornisce le posizioni, vedi un arcipelago dimostrativo."
                             : settings.finderStatus)
                            .font(.callout)
                            .foregroundStyle(.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                        if settings.finderEnabled {
                            Button("Consenti accesso al Finder", action: settings.requestFinderAccess)
                        }
                        Divider()
                    } else if !settings.showsImageWallpaper {
                        Text("Questo tema usa i widget visibili o un arcipelago dimostrativo per tracciare la costa.")
                            .font(.callout)
                            .foregroundStyle(.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Toggle("Sospendi l’animazione quando una finestra copre lo schermo", isOn: Binding(
                        get: { settings.automaticPause }, set: { settings.setAutomaticPause($0) }
                    ))
                    Text("L’animazione riprende da sola quando torni alla Scrivania.")
                        .font(.callout)
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(8)
            }
            HStack {
                if !settings.showsImageWallpaper {
                    Button("Rigenera la costa", action: settings.regenerate)
                }
                Spacer()
                Button("Ripristina impostazioni…") { settings.confirmReset = true }
            }
        }
    }

    private func controls(for params: [ThemeParameter]) -> some View {
        GroupBox {
            VStack(alignment: .leading, spacing: 14) {
                ForEach(params) { parameter in
                    parameterRow(parameter)
                    if parameter.id != params.last?.id { Divider() }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(8)
        }
    }

    @ViewBuilder
    private func parameterRow(_ parameter: ThemeParameter) -> some View {
        let binding = Binding(get: { settings.value(for: parameter) }, set: { settings.set($0, for: parameter) })
        VStack(alignment: .leading, spacing: 4) {
            if let options = parameter.options {
                Picker(parameter.label, selection: binding) {
                    ForEach(Array(options.enumerated()), id: \.offset) { index, name in
                        Text(name).tag(Double(index))
                    }
                }
                .pickerStyle(.menu)
            } else if let minimum = parameter.minimum, let maximum = parameter.maximum,
                      let step = parameter.step, minimum < maximum, step > 0 {
                if parameter.isTimerDuration || parameter.key == "tsunamiInterval" {
                    durationRow(parameter, range: Int(minimum)...Int(maximum), value: binding,
                                inSeconds: !parameter.isTimerDuration)
                } else {
                    HStack {
                        Text(parameter.label)
                        Spacer()
                        Text(parameter.valueLabel(binding.wrappedValue))
                            .monospacedDigit()
                            .foregroundStyle(.secondary)
                    }
                    Slider(value: binding, in: minimum...maximum, step: step) {
                        Text(parameter.label)
                    }
                    .labelsHidden()
                }
            }
            if let description = parameter.description {
                Text(description)
                    .font(.callout)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func durationRow(_ parameter: ThemeParameter, range: ClosedRange<Int>, value: Binding<Double>,
                             inSeconds: Bool) -> some View {
        let duration = Binding(get: { Int(value.wrappedValue.rounded()) }, set: { value.wrappedValue = Double($0) })
        return HStack {
            Text(parameter.label)
            Spacer()
            TextField(parameter.label, value: duration, format: .number.grouping(.never))
                .labelsHidden()
                .monospacedDigit()
                .multilineTextAlignment(.trailing)
                .frame(width: 58)
                .accessibilityLabel(inSeconds ? "\(parameter.label) in secondi" : "\(parameter.label) in minuti")
            Text(inSeconds ? "s" : "min").foregroundStyle(.secondary)
            Stepper(parameter.label, value: duration, in: range)
                .labelsHidden()
        }
    }
}
