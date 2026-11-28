import SwiftUI

/// Figma «M00 — الشاشة الافتتاحية»: logo and tagline on the dark sidebar colour, with the three-diamond
/// loader near the bottom. The logo and tagline rise in once (Motion 01 «Sunrise»); with Reduce Motion
/// they only fade. Nothing loops (Motion rules), and the splash hands over as soon as `onFinish` fires.
struct SplashView: View {
    @Environment(AppSettings.self) private var settings
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    var onFinish: () -> Void

    @State private var shown = false

    init(onFinish: @escaping () -> Void) {
        self.onFinish = onFinish
    }

    var body: some View {
        ZStack {
            DaabColor.sidebar.ignoresSafeArea()

            VStack(spacing: DaabSpace.s5) {
                Image("IntroLogo")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 150, height: 128)
                    .accessibilityHidden(true)

                VStack(spacing: 2) {
                    Text(settings.t("splash.taglineLine1"))
                        .foregroundStyle(DaabColor.onDark)
                    Text(settings.t("splash.taglineLine2"))
                        .foregroundStyle(DaabColor.brand)
                }
                .font(DaabFont.display(22, weight: .bold, language: settings.language))
                .multilineTextAlignment(.center)
            }
            .opacity(shown ? 1 : 0)
            .offset(y: shown || reduceMotion ? 0 : 12)
            .accessibilityElement(children: .combine)
            .accessibilityLabel(settings.t("splash.accessibilityLabel"))

            VStack {
                Spacer()
                DiamondLoader()
                    .padding(.bottom, DaabSpace.s12)
                    .opacity(shown ? 1 : 0)
            }
        }
        .task {
            withAnimation(reduceMotion ? .easeOut(duration: 0.2) : DaabMotion.standard(0.4)) { shown = true }
            // Let the entrance finish and be read, then hand over. There is no startup work to wait for yet.
            try? await Task.sleep(for: .milliseconds(900))
            #if DEBUG
            // Screenshot runs: `-daab.debug.holdSplash YES` keeps the splash on screen.
            if UserDefaults.standard.bool(forKey: "daab.debug.holdSplash") { return }
            #endif
            onFinish()
        }
    }
}

/// Figma «Loader»: three brand diamonds at 30 %, 60 % and full strength. Drawn left to right in both
/// languages, like the Figma frame.
private struct DiamondLoader: View {
    var body: some View {
        HStack(spacing: DaabSpace.s2) {
            ForEach([0.3, 0.6, 1.0], id: \.self) { strength in
                Rectangle()
                    .fill(DaabColor.brand.opacity(strength))
                    .frame(width: 10, height: 10)
                    .rotationEffect(.degrees(45))
                    .frame(width: 14.142, height: 14.142)
            }
        }
        .environment(\.layoutDirection, .leftToRight)
        .accessibilityHidden(true)
    }
}

#Preview("Splash") {
    SplashView {}
        .environment(AppSettings())
        .environment(\.layoutDirection, .rightToLeft)
}
