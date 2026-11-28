import SwiftUI
import UIKit

/// Fonts by role and language: Alexandria / IBM Plex Sans Arabic for Arabic,
/// Sora / IBM Plex Sans for English. Until the font files are bundled in Resources/Fonts
/// (and listed under UIAppFonts) this falls back to the system font at the same size and weight;
/// a missing custom font would otherwise lose the weight and render everything regular.
enum DaabFont {
    static func display(_ size: CGFloat, weight: Font.Weight = .bold, language: AppSettings.Language) -> Font {
        font(language == .ar ? DaabFontFamily.displayAr : DaabFontFamily.displayEn, size: size, weight: weight)
    }

    static func body(_ size: CGFloat = DaabFontSize.body, weight: Font.Weight = .regular, language: AppSettings.Language) -> Font {
        font(language == .ar ? DaabFontFamily.bodyAr : DaabFontFamily.bodyEn, size: size, weight: weight)
    }

    private static func font(_ family: String, size: CGFloat, weight: Font.Weight) -> Font {
        if isInstalled(family) {
            return .custom(family, size: size).weight(weight)
        }
        return .system(size: size, weight: weight)
    }

    private static var installed: [String: Bool] = [:]

    private static func isInstalled(_ family: String) -> Bool {
        if let known = installed[family] { return known }
        let found = !UIFont.fontNames(forFamilyName: family).isEmpty
        installed[family] = found
        return found
    }
}
