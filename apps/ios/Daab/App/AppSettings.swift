import Observation
import SwiftUI

/// App-wide preferences: language (Arabic by default, right-to-left) and appearance
/// (follows the device by default, with a manual override in Settings). Persisted in UserDefaults.
@Observable
final class AppSettings {
    enum Language: String, CaseIterable, Identifiable {
        case ar, en
        var id: String { rawValue }
        var locale: Locale { Locale(identifier: rawValue) }
        var layoutDirection: LayoutDirection { self == .ar ? .rightToLeft : .leftToRight }
    }

    enum Appearance: String, CaseIterable, Identifiable {
        case system, light, dark
        var id: String { rawValue }
        var colorScheme: ColorScheme? {
            switch self {
            case .system: nil
            case .light: .light
            case .dark: .dark
            }
        }
    }

    var language: Language {
        didSet { UserDefaults.standard.set(language.rawValue, forKey: Keys.language) }
    }

    var appearance: Appearance {
        didSet { UserDefaults.standard.set(appearance.rawValue, forKey: Keys.appearance) }
    }

    /// Set once the intro (M00a–c) has been finished, so later launches go from the splash straight on.
    var hasSeenIntro: Bool {
        didSet { UserDefaults.standard.set(hasSeenIntro, forKey: Keys.hasSeenIntro) }
    }

    init() {
        let defaults = UserDefaults.standard
        language = Language(rawValue: defaults.string(forKey: Keys.language) ?? "") ?? .ar
        appearance = Appearance(rawValue: defaults.string(forKey: Keys.appearance) ?? "") ?? .system
        hasSeenIntro = defaults.bool(forKey: Keys.hasSeenIntro)
    }

    /// Looks up a string in Localizable.xcstrings for the in-app language
    /// (which can differ from the device language).
    func t(_ key: String) -> String {
        let bundle = Bundle.main.path(forResource: language.rawValue, ofType: "lproj").flatMap(Bundle.init(path:)) ?? .main
        return bundle.localizedString(forKey: key, value: key, table: nil)
    }

    private enum Keys {
        static let language = "daab.language"
        static let appearance = "daab.appearance"
        static let hasSeenIntro = "daab.hasSeenIntro"
    }
}
