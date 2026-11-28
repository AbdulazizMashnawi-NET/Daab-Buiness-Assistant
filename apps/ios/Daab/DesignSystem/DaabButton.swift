import SwiftUI

/// Figma "Button": pill, 44pt tall by default (the intro's main action is 52pt).
/// Primary = brand fill with on-brand text, one per screen. Plain = text only, ink.
struct DaabButtonStyle: ButtonStyle {
    enum Variant { case primary, plain }

    var variant: Variant = .primary
    var height: CGFloat = DaabSize.control
    var language: AppSettings.Language

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(DaabFont.body(DaabFontSize.body, weight: .medium, language: language))
            .foregroundStyle(variant == .primary ? DaabColor.onBrand : DaabColor.ink)
            .lineLimit(1)
            .frame(maxWidth: .infinity, minHeight: height)
            .padding(.horizontal, DaabSpace.s5)
            .background(variant == .primary ? DaabColor.brand : Color.clear, in: Capsule())
            .contentShape(Capsule())
            .opacity(configuration.isPressed ? 0.85 : 1)
            .animation(.timingCurve(0.2, 0, 0, 1, duration: 0.12), value: configuration.isPressed)
    }
}

/// The Figma motion curve, cubic-bezier(0.2, 0, 0, 1).
enum DaabMotion {
    static func standard(_ duration: Double) -> Animation { .timingCurve(0.2, 0, 0, 1, duration: duration) }
}
