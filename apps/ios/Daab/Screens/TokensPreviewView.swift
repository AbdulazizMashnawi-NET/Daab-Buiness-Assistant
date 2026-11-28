import SwiftUI

/// Temporary root screen for Phase 1: shows every colour token in the current mode,
/// plus the language and appearance switches, so the token pipeline can be checked on a device.
/// Replaced by the splash/onboarding flow in the iOS screens phase.
struct TokensPreviewView: View {
    @Environment(AppSettings.self) private var settings

    private let swatches: [(String, Color)] = [
        ("brand", DaabColor.brand), ("brand-deep", DaabColor.brandDeep), ("brand-text", DaabColor.brandText), ("on-brand", DaabColor.onBrand),
        ("ink", DaabColor.ink), ("ink-muted", DaabColor.inkMuted), ("surface", DaabColor.surface),
        ("surface-raised", DaabColor.surfaceRaised), ("line", DaabColor.line), ("tint", DaabColor.tint),
        ("on-tint", DaabColor.onTint), ("sidebar", DaabColor.sidebar), ("on-dark", DaabColor.onDark),
        ("on-dark-muted", DaabColor.onDarkMuted), ("success", DaabColor.success), ("success-bg", DaabColor.successBg),
        ("danger", DaabColor.danger), ("danger-bg", DaabColor.dangerBg),
    ]

    var body: some View {
        @Bindable var settings = settings
        ScrollView {
            VStack(alignment: .leading, spacing: DaabSpace.s4) {
                Text(settings.t("tokens.title"))
                    .font(DaabFont.display(28, language: settings.language))
                    .foregroundStyle(DaabColor.ink)

                Picker(settings.t("settings.language"), selection: $settings.language) {
                    Text("العربية").tag(AppSettings.Language.ar)
                    Text("English").tag(AppSettings.Language.en)
                }
                .pickerStyle(.segmented)

                Picker(settings.t("settings.appearance"), selection: $settings.appearance) {
                    Text(settings.t("settings.appearance.system")).tag(AppSettings.Appearance.system)
                    Text(settings.t("settings.appearance.light")).tag(AppSettings.Appearance.light)
                    Text(settings.t("settings.appearance.dark")).tag(AppSettings.Appearance.dark)
                }
                .pickerStyle(.segmented)

                LazyVGrid(columns: [GridItem(.adaptive(minimum: 100), spacing: DaabSpace.s3)], spacing: DaabSpace.s3) {
                    ForEach(swatches, id: \.0) { name, color in
                        VStack(alignment: .leading, spacing: DaabSpace.s2) {
                            RoundedRectangle(cornerRadius: DaabRadius.field)
                                .fill(color)
                                .frame(height: 56)
                                .overlay(RoundedRectangle(cornerRadius: DaabRadius.field).stroke(DaabColor.line))
                            Text(name)
                                .font(DaabFont.body(DaabFontSize.caption, language: settings.language))
                                .foregroundStyle(DaabColor.inkMuted)
                                .environment(\.layoutDirection, .leftToRight)
                        }
                    }
                }

                // Temporary: lets the intro be checked again on the next launch.
                Button(settings.t("tokens.replayIntro")) { settings.hasSeenIntro = false }
                    .buttonStyle(DaabButtonStyle(variant: .plain, language: settings.language))
                    .disabled(!settings.hasSeenIntro)
            }
            .padding(DaabSpace.s6)
        }
        .background(DaabColor.surface)
    }
}

#Preview("Arabic · Light") {
    TokensPreviewView()
        .environment(AppSettings())
        .environment(\.layoutDirection, .rightToLeft)
        .preferredColorScheme(.light)
}

#Preview("Arabic · Dark") {
    TokensPreviewView()
        .environment(AppSettings())
        .environment(\.layoutDirection, .rightToLeft)
        .preferredColorScheme(.dark)
}
