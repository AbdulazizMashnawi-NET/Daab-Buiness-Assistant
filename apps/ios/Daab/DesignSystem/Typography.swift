import SwiftUI

/// Fonts by role and language: Alexandria / IBM Plex Sans Arabic for Arabic,
/// Sora / IBM Plex Sans for English. Falls back to the system font until the
/// font files are bundled in Resources/Fonts and listed under UIAppFonts.
enum DaabFont {
    static func display(_ size: CGFloat, weight: Font.Weight = .bold, language: AppSettings.Language) -> Font {
        .custom(language == .ar ? DaabFontFamily.displayAr : DaabFontFamily.displayEn, size: size).weight(weight)
    }

    static func body(_ size: CGFloat = DaabFontSize.body, weight: Font.Weight = .regular, language: AppSettings.Language) -> Font {
        .custom(language == .ar ? DaabFontFamily.bodyAr : DaabFontFamily.bodyEn, size: size).weight(weight)
    }
}
