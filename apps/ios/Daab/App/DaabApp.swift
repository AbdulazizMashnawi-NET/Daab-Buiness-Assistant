import SwiftUI

@main
struct DaabApp: App {
    @State private var settings = AppSettings()

    var body: some Scene {
        WindowGroup {
            TokensPreviewView()
                .environment(settings)
                .environment(\.locale, settings.language.locale)
                .environment(\.layoutDirection, settings.language.layoutDirection)
                .preferredColorScheme(settings.appearance.colorScheme)
        }
    }
}
