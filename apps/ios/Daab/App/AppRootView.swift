import SwiftUI

/// Top-level flow: splash (M00) → intro (M00a–c, first launch only) → the next screen.
/// Sign-in and onboarding are the next iOS phases; until they exist both intro exits land on the
/// tokens preview.
struct AppRootView: View {
    enum Phase: Equatable { case splash, intro, app }

    @Environment(AppSettings.self) private var settings
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var phase: Phase = .splash

    init() {}

    var body: some View {
        ZStack {
            switch phase {
            case .splash:
                SplashView { show(settings.hasSeenIntro ? .app : .intro) }
                    .transition(.opacity)
            case .intro:
                IntroView { _ in
                    settings.hasSeenIntro = true
                    show(.app)
                }
                .transition(.opacity)
            case .app:
                TokensPreviewView()
                    .transition(.opacity)
            }
        }
    }

    private func show(_ next: Phase) {
        withAnimation(reduceMotion ? .easeOut(duration: 0.2) : DaabMotion.standard(0.35)) { phase = next }
    }
}
