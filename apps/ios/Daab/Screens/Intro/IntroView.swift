import SwiftUI

/// Figma «M00a / M00b / M00c — تعريف»: three swipeable intro pages (contracts, invoices, Dauob).
/// «تخطّي» jumps to the last page; every page offers «التالي» / «ابدأ الآن» and «عندي حساب، سجّل دخول».
struct IntroView: View {
    enum Exit { case getStarted, signIn }

    @Environment(AppSettings.self) private var settings
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    var onFinish: (Exit) -> Void

    @State private var page = 0
    private let pageCount = 3

    init(onFinish: @escaping (Exit) -> Void) {
        self.onFinish = onFinish
        #if DEBUG
        // Screenshot runs: `-daab.debug.introPage 2` opens on that page.
        _page = State(initialValue: min(max(UserDefaults.standard.integer(forKey: "daab.debug.introPage"), 0), pageCount - 1))
        #endif
    }

    var body: some View {
        let lang = settings.language
        VStack(spacing: 0) {
            // Top row: page counter at the start, «تخطّي» at the end (hidden on the last page).
            HStack {
                Text(verbatim: "\u{2066}\(page + 1) / \(pageCount)\u{2069}")
                    .font(DaabFont.display(13, weight: .medium, language: lang))
                    .foregroundStyle(DaabColor.inkMuted)
                    .accessibilityLabel(settings.t("intro.pageOf").replacingOccurrences(of: "{current}", with: "\(page + 1)").replacingOccurrences(of: "{total}", with: "\(pageCount)"))
                Spacer()
                if page < pageCount - 1 {
                    Button(settings.t("intro.skip")) { go(to: pageCount - 1) }
                        .font(DaabFont.body(DaabFontSize.label, weight: .medium, language: lang))
                        .foregroundStyle(DaabColor.inkMuted)
                        .frame(minWidth: DaabSize.control, minHeight: DaabSize.control)
                        .contentShape(Rectangle())
                }
            }
            .frame(height: DaabSize.control)
            .padding(.horizontal, DaabSpace.s6)
            .padding(.top, DaabSpace.s2)

            TabView(selection: $page) {
                ForEach(0..<pageCount, id: \.self) { index in
                    IntroPage(index: index, pageCount: pageCount).tag(index)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))

            VStack(spacing: DaabSpace.s5) {
                Button(settings.t(page == pageCount - 1 ? "intro.getStarted" : "intro.next")) {
                    if page == pageCount - 1 { onFinish(.getStarted) } else { go(to: page + 1) }
                }
                .buttonStyle(DaabButtonStyle(variant: .primary, height: 52, language: lang))

                Button(settings.t("intro.haveAccount")) { onFinish(.signIn) }
                    .buttonStyle(DaabButtonStyle(variant: .plain, language: lang))
            }
            .padding(.horizontal, DaabSpace.s6)
            .padding(.bottom, DaabSpace.s2)
        }
        .background(DaabColor.surface.ignoresSafeArea())
    }

    private func go(to target: Int) {
        withAnimation(reduceMotion ? nil : DaabMotion.standard(0.35)) { page = target }
    }
}

/// One intro page: illustration card, pagination, title and body.
private struct IntroPage: View {
    @Environment(AppSettings.self) private var settings
    let index: Int
    let pageCount: Int

    private static let illustrationHeight: CGFloat = 360
    private var key: String { ["contracts", "invoices", "dauob"][index] }

    var body: some View {
        let lang = settings.language
        VStack(alignment: .leading, spacing: DaabSpace.s5) {
            // Drawn at the Figma size (360pt tall) and scaled down as a whole on shorter phones,
            // so the text below always has room.
            GeometryReader { proxy in
                let scale = min(1, proxy.size.height / Self.illustrationHeight)
                Group {
                    switch index {
                    case 0: ContractsIllustration()
                    case 1: InvoicesIllustration()
                    default: DauobIllustration()
                    }
                }
                .frame(width: proxy.size.width / scale, height: Self.illustrationHeight)
                .scaleEffect(scale, anchor: .top)
                .frame(width: proxy.size.width, height: proxy.size.height, alignment: .top)
            }
            .frame(minHeight: 200, maxHeight: Self.illustrationHeight)
            .accessibilityHidden(true)

            Pagination(current: index, count: pageCount)
                .padding(.top, DaabSpace.s2)

            Text(settings.t("intro.\(key).title"))
                .font(DaabFont.display(28, weight: .bold, language: lang))
                .foregroundStyle(DaabColor.ink)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)

            Text(settings.t("intro.\(key).body"))
                .font(DaabFont.body(DaabFontSize.body, language: lang))
                .foregroundStyle(DaabColor.inkMuted)
                .lineSpacing(10)
                .fixedSize(horizontal: false, vertical: true)

            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, DaabSpace.s6)
        .padding(.top, DaabSpace.s5)
    }
}

/// Figma «Pagination»: 8pt dots, the current page a 26pt brand pill, counted from the start side.
private struct Pagination: View {
    let current: Int
    let count: Int

    var body: some View {
        HStack(spacing: 6) {
            ForEach(0..<count, id: \.self) { i in
                Capsule()
                    .fill(i == current ? DaabColor.brand : DaabColor.line)
                    .frame(width: i == current ? 26 : 8, height: 8)
            }
        }
        .accessibilityHidden(true)
    }
}

// MARK: - Illustrations (decorative; the page title and body carry the meaning)

/// M00a: a contract with a clause Dauob flagged, and its key facts.
private struct ContractsIllustration: View {
    @Environment(AppSettings.self) private var settings

    var body: some View {
        let lang = settings.language
        VStack(alignment: .leading, spacing: DaabSpace.s3) {
            VStack(alignment: .leading, spacing: 10) {
                Text(settings.t("intro.contracts.docTitle"))
                    .font(DaabFont.display(15, weight: .semibold, language: lang))
                    .foregroundStyle(DaabColor.ink)
                TextLines(fractions: [1, 0.85, 0.96])

                VStack(alignment: .leading, spacing: DaabSpace.s2) {
                    Text(settings.t("intro.contracts.flagTag"))
                        .font(DaabFont.body(11, weight: .medium, language: lang))
                        .foregroundStyle(DaabColor.onBrand)
                        .padding(.horizontal, DaabSpace.s2)
                        .padding(.vertical, 2)
                        .background(DaabColor.brand, in: Capsule())
                    Text(settings.t("intro.contracts.flagText"))
                        .font(DaabFont.body(DaabFontSize.label, weight: .medium, language: lang))
                        .foregroundStyle(DaabColor.onTint)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(DaabSpace.s3)
                .background(DaabColor.tint, in: RoundedRectangle(cornerRadius: 14))
                .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(DaabColor.brand, lineWidth: 1))

                TextLines(fractions: [0.92, 0.69])
            }
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(DaabColor.surface, in: RoundedRectangle(cornerRadius: 20))

            HStack(spacing: DaabSpace.s2) {
                ForEach(["intro.contracts.factDate", "intro.contracts.factDuration", ""], id: \.self) { key in
                    Group {
                        if key.isEmpty { MoneyText(amount: "18,000") } else { Text(settings.t(key)) }
                    }
                    .font(DaabFont.body(12, weight: .medium, language: lang))
                    .foregroundStyle(DaabColor.onDark)
                    .lineLimit(1)
                    .padding(.horizontal, DaabSpace.s3)
                    .padding(.vertical, 6)
                    .background(DaabColor.sidebar, in: Capsule())
                }
            }
        }
        .padding(22)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(DaabColor.surfaceRaised, in: RoundedRectangle(cornerRadius: 32))
    }
}

/// An amount with its currency, laid out left to right in both languages so Arabic reads
/// «18,000 ر.س» and English «SAR 18,000» (inside Arabic text the run would otherwise flip).
private struct MoneyText: View {
    @Environment(AppSettings.self) private var settings
    let amount: String

    var body: some View {
        HStack(spacing: DaabSpace.s1) {
            if settings.language == .en { Text(settings.t("intro.currency")) }
            Text(verbatim: amount)
            if settings.language == .ar { Text(settings.t("intro.currency")) }
        }
        .environment(\.layoutDirection, .leftToRight)
        .accessibilityElement(children: .combine)
    }
}

/// Grey placeholder lines standing for contract text.
private struct TextLines: View {
    let fractions: [CGFloat]

    var body: some View {
        GeometryReader { proxy in
            VStack(alignment: .leading, spacing: 10) {
                ForEach(Array(fractions.enumerated()), id: \.offset) { _, fraction in
                    RoundedRectangle(cornerRadius: 4)
                        .fill(DaabColor.line)
                        .frame(width: proxy.size.width * fraction, height: 8)
                }
            }
        }
        .frame(height: CGFloat(fractions.count) * 8 + CGFloat(fractions.count - 1) * 10)
    }
}

/// M00b: overdue total on the dark card, a grid of invoices (collected ones in brand), and a sent chip.
private struct InvoicesIllustration: View {
    @Environment(AppSettings.self) private var settings

    var body: some View {
        let lang = settings.language
        VStack(alignment: .leading, spacing: DaabSpace.s3) {
            Text(settings.t("intro.invoices.overdueLabel"))
                .font(DaabFont.body(DaabFontSize.label, language: lang))
                .foregroundStyle(DaabColor.onDarkMuted)
            MoneyText(amount: "8,800")
                .font(DaabFont.display(40, weight: .bold, language: lang))
                .foregroundStyle(DaabColor.brand)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            VStack(spacing: 10) {
                ForEach(0..<3, id: \.self) { row in
                    Image(row < 2 ? "IntroDotsFull" : "IntroDotsPartial")
                        .resizable()
                        .scaledToFit()
                        .frame(maxWidth: 278)
                }
            }
            Text(settings.t("intro.invoices.sentChip"))
                .font(DaabFont.body(12, weight: .medium, language: lang))
                .foregroundStyle(DaabColor.sidebar)
                .padding(.horizontal, DaabSpace.s3)
                .padding(.vertical, 6)
                .background(DaabColor.onDark, in: Capsule())
        }
        .padding(22)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(DaabColor.sidebar, in: RoundedRectangle(cornerRadius: 32))
        .overlay(RoundedRectangle(cornerRadius: 32).strokeBorder(DaabColor.line, lineWidth: 1))
    }
}

/// M00c: Dauob's drafted reminder waiting for approval, on the brand card.
private struct DauobIllustration: View {
    @Environment(AppSettings.self) private var settings

    var body: some View {
        let lang = settings.language
        VStack(alignment: .leading, spacing: DaabSpace.s3) {
            DauobMark()
                .stroke(DaabColor.onBrand, style: StrokeStyle(lineWidth: 1.5, lineJoin: .round))
                .frame(width: 40, height: 40)
            Group {
                Text(settings.t("intro.dauob.cardLine1"))
                Text(settings.t("intro.dauob.cardLine2"))
            }
            .font(DaabFont.display(18, weight: .semibold, language: lang))
            .foregroundStyle(DaabColor.onBrand)

            Text(settings.t("intro.dauob.draft"))
                .font(DaabFont.body(13, language: lang))
                .foregroundStyle(DaabColor.onBrand)
                .lineSpacing(8)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(14)
                .background(DaabColor.onBrand.opacity(0.08), in: RoundedRectangle(cornerRadius: 16))

            HStack(spacing: DaabSpace.s2) {
                Text(settings.t("intro.dauob.approve"))
                    .foregroundStyle(DaabColor.onDark)
                    .frame(maxWidth: .infinity, minHeight: DaabSize.control)
                    .background(DaabColor.sidebar, in: Capsule())
                Text(settings.t("intro.dauob.edit"))
                    .foregroundStyle(DaabColor.onBrand)
                    .padding(.horizontal, DaabSpace.s5)
                    .frame(minHeight: DaabSize.control)
                    .overlay(Capsule().strokeBorder(DaabColor.onBrand, lineWidth: 1))
            }
            .font(DaabFont.body(DaabFontSize.body, weight: .medium, language: lang))
            .lineLimit(1)
        }
        .padding(22)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(DaabColor.brand, in: RoundedRectangle(cornerRadius: 32))
    }
}

/// The Dauob mark (Figma «icon/dauob»): a diamond, the same path as the web `IconDauob`.
private struct DauobMark: Shape {
    func path(in rect: CGRect) -> Path {
        let s = min(rect.width, rect.height) / 24
        var p = Path()
        p.move(to: CGPoint(x: rect.minX + 12 * s, y: rect.minY + 3 * s))
        p.addLine(to: CGPoint(x: rect.minX + 21 * s, y: rect.minY + 12 * s))
        p.addLine(to: CGPoint(x: rect.minX + 12 * s, y: rect.minY + 21 * s))
        p.addLine(to: CGPoint(x: rect.minX + 3 * s, y: rect.minY + 12 * s))
        p.closeSubpath()
        return p
    }
}

#Preview("Intro · Arabic · Light") {
    IntroView { _ in }
        .environment(AppSettings())
        .environment(\.layoutDirection, .rightToLeft)
        .preferredColorScheme(.light)
}

#Preview("Intro · Arabic · Dark") {
    IntroView { _ in }
        .environment(AppSettings())
        .environment(\.layoutDirection, .rightToLeft)
        .preferredColorScheme(.dark)
}
