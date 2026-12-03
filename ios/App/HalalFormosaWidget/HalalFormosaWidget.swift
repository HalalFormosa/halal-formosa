import SwiftUI
import WidgetKit

// Must match the key names written by WidgetSyncPlugin.swift in the app target.
private enum Shared {
    static let appGroup = "group.com.rcreative.halalformosa"
    static let loggedIn = "widget_logged_in"
    static let scansRemaining = "widget_scans_remaining"
    static let scanMethod = "widget_scan_method"
    static let qibla = "widget_qibla"
    static let qiblaPoint = "widget_qibla_point"
    static let prayerKeys = ["fajr", "dhuhr", "asr", "maghrib", "isha"]
    static func prayerKey(_ name: String) -> String { "widget_prayer_\(name)" }
}

private let prayerNames = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"]

// Brand carrot. Text accent is darker on light backgrounds so it stays readable.
private let carrot = Color(red: 0xE6 / 255, green: 0x7E / 255, blue: 0x22 / 255)
private let accent = Color(light: 0xB85F12, dark: 0xEA9550)

// MARK: - Entry

struct HalalEntry: TimelineEntry {
    let date: Date
    let loggedIn: Bool
    let scansRemaining: String   // "" = unknown, "∞" = unlimited, else a number
    let scanMethod: String       // ask | camera | gallery | auto | live
    let qibla: String            // "286.6", "" until the app knows the location
    let qiblaPoint: String       // "WNW"
    let prayers: [String]        // "HH:mm" x5, empty until the app has synced
    let nextPrayer: Int          // index into prayers; 0 after Isha (tomorrow's Fajr)
    let prevAt: Date             // start of the current prayer period
    let nextAt: Date             // start of the next prayer

    var hasPrayers: Bool { !prayers.isEmpty }

    static var placeholder: HalalEntry {
        let now = Date()
        return HalalEntry(
            date: now, loggedIn: true, scansRemaining: "3", scanMethod: "ask",
            qibla: "286.6", qiblaPoint: "WNW",
            prayers: ["05:12", "12:04", "15:28", "17:51", "19:08"], nextPrayer: 2,
            prevAt: now.addingTimeInterval(-2 * 3600), nextAt: now.addingTimeInterval(3600 + 23 * 60)
        )
    }
}

private func minutes(_ hhmm: String) -> Int? {
    let parts = hhmm.split(separator: ":")
    guard parts.count == 2, let h = Int(parts[0]), let m = Int(parts[1]),
          (0..<24).contains(h), (0..<60).contains(m) else { return nil }
    return h * 60 + m
}

// MARK: - Provider

struct HalalProvider: TimelineProvider {
    func placeholder(in context: Context) -> HalalEntry { .placeholder }

    func getSnapshot(in context: Context, completion: @escaping (HalalEntry) -> Void) {
        completion(context.isPreview ? .placeholder : makeEntry(at: Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<HalalEntry>) -> Void) {
        let now = Date()
        var entries = [makeEntry(at: now)]

        // One entry at the start of every remaining prayer, so the highlight, countdown and
        // progress bar move on by themselves. Between entries the countdown and bar animate live.
        let cal = Calendar.current
        let startOfDay = cal.startOfDay(for: now)
        for key in Shared.prayerKeys {
            guard let hhmm = defaults?.string(forKey: Shared.prayerKey(key)),
                  let mins = minutes(hhmm),
                  let at = cal.date(byAdding: .minute, value: mins, to: startOfDay),
                  at > now else { continue }
            entries.append(makeEntry(at: at.addingTimeInterval(1)))
        }

        // Refresh after midnight too; the app will usually push fresh times sooner.
        let nextMidnight = cal.date(byAdding: .day, value: 1, to: startOfDay) ?? now.addingTimeInterval(3600 * 6)
        completion(Timeline(entries: entries, policy: .after(nextMidnight)))
    }

    private var defaults: UserDefaults? { UserDefaults(suiteName: Shared.appGroup) }

    private func makeEntry(at date: Date) -> HalalEntry {
        let d = defaults
        let prayers = Shared.prayerKeys.map { d?.string(forKey: Shared.prayerKey($0)) ?? "" }
        let mins = prayers.compactMap(minutes)
        let valid = mins.count == prayers.count

        var next = 0
        var prevAt = date
        var nextAt = date
        if valid {
            let cal = Calendar.current
            let start = cal.startOfDay(for: date)
            let at = mins.map { start.addingTimeInterval(TimeInterval($0 * 60)) }
            let day: TimeInterval = 24 * 3600
            if let i = at.firstIndex(where: { $0 > date }) {
                next = i
                nextAt = at[i]
                prevAt = i == 0 ? at[4].addingTimeInterval(-day) : at[i - 1]
            } else {
                // After Isha: tomorrow's Fajr (today's time is a close estimate).
                next = 0
                nextAt = at[0].addingTimeInterval(day)
                prevAt = at[4]
            }
        }

        return HalalEntry(
            date: date,
            loggedIn: d?.string(forKey: Shared.loggedIn) == "1",
            scansRemaining: d?.string(forKey: Shared.scansRemaining) ?? "",
            scanMethod: d?.string(forKey: Shared.scanMethod) ?? "ask",
            qibla: d?.string(forKey: Shared.qibla) ?? "",
            qiblaPoint: d?.string(forKey: Shared.qiblaPoint) ?? "",
            prayers: valid ? prayers : [],
            nextPrayer: next,
            prevAt: prevAt,
            nextAt: nextAt
        )
    }
}

// MARK: - Actions

private struct Action {
    let url: String
    let symbol: String
    let title: String

    // "myapp://scan" opens /scan, whose router guard honours the user's remembered method.
    static func scan(_ method: String) -> Action {
        switch method {
        case "auto": return Action(url: "myapp://scan", symbol: "camera.viewfinder", title: "Auto Capture")
        case "live": return Action(url: "myapp://scan", symbol: "dot.viewfinder", title: "Live Scan")
        case "gallery": return Action(url: "myapp://scan", symbol: "photo.on.rectangle", title: "Gallery")
        default: return Action(url: "myapp://scan", symbol: "camera.viewfinder", title: "Scan food")
        }
    }

    static let barcode = Action(url: "myapp://scan/barcode", symbol: "barcode.viewfinder", title: "Barcode")
    static let explore = Action(url: "myapp://explore", symbol: "map", title: "Explore")
    static let qibla = Action(url: "myapp://qibla", symbol: "safari", title: "Qibla")
}

// MARK: - Building blocks

private struct ActionTile: View {
    @Environment(\.widgetRenderingMode) private var mode
    let action: Action
    var primary = false
    var iconSize: CGFloat = 20

    var body: some View {
        let filled = primary && mode == .fullColor
        Link(destination: URL(string: action.url)!) {
            VStack(spacing: 4) {
                Image(systemName: action.symbol)
                    .font(.system(size: iconSize, weight: .semibold))
                    .widgetAccentable(primary)
                Text(action.title)
                    .font(.system(size: 11, weight: .semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
            // Brand rule: black on orange.
            .foregroundStyle(filled ? Color.black : Color.primary)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background {
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(filled ? AnyShapeStyle(carrot) : AnyShapeStyle(Color.primary.opacity(0.08)))
            }
            .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(.plain)
    }
}

private struct ActionGrid: View {
    let entry: HalalEntry
    var spacing: CGFloat = 8
    var rows = 2

    var body: some View {
        let actions = [Action.scan(entry.scanMethod), .barcode, .explore, .qibla]
        if rows == 1 {
            HStack(spacing: spacing) {
                ForEach(0..<4, id: \.self) { i in ActionTile(action: actions[i], primary: i == 0, iconSize: 22) }
            }
        } else {
            VStack(spacing: spacing) {
                HStack(spacing: spacing) {
                    ActionTile(action: actions[0], primary: true)
                    ActionTile(action: actions[1])
                }
                HStack(spacing: spacing) {
                    ActionTile(action: actions[2])
                    ActionTile(action: actions[3])
                }
            }
        }
    }
}

/// Next prayer name, time, a live countdown and a live progress bar.
private struct NextPrayerBlock: View {
    let entry: HalalEntry
    var timeSize: CGFloat = 30

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("Next prayer")
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(.secondary)
            Text(prayerNames[entry.nextPrayer])
                .font(.system(size: 15, weight: .bold))
                .foregroundStyle(accent)
                .widgetAccentable()
                .contentTransition(.interpolate)
            Text(entry.prayers[entry.nextPrayer])
                .font(.system(size: timeSize, weight: .bold, design: .rounded))
                .monospacedDigit()
                .minimumScaleFactor(0.7)
                .lineLimit(1)
                .contentTransition(.numericText())
            // Ticks every second on the Home Screen without waking the app.
            HStack(spacing: 3) {
                Text("in")
                Text(timerInterval: entry.date...entry.nextAt, countsDown: true)
                    .monospacedDigit()
            }
            .font(.system(size: 12, weight: .medium))
            .foregroundStyle(.secondary)
            .lineLimit(1)

            // Fills up live between the previous and the next prayer.
            ProgressView(timerInterval: entry.prevAt...entry.nextAt, countsDown: false) {
                EmptyView()
            } currentValueLabel: {
                EmptyView()
            }
            .progressViewStyle(.linear)
            .tint(accent)
            .widgetAccentable()
            .padding(.top, 4)
        }
    }
}

private struct BrandBlock: View {
    let entry: HalalEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Halal Formosa")
                .font(.system(size: 15, weight: .bold))
                .foregroundStyle(accent)
                .widgetAccentable()
            Text("Open the app once to show prayer times")
                .font(.system(size: 11))
                .foregroundStyle(.secondary)
                .lineLimit(2)
        }
    }
}

private struct PrayerStrip: View {
    let entry: HalalEntry

    var body: some View {
        HStack(spacing: 0) {
            ForEach(0..<5, id: \.self) { i in
                let isNext = i == entry.nextPrayer
                VStack(spacing: 2) {
                    Text(prayerNames[i]).font(.system(size: 10, weight: isNext ? .bold : .regular))
                    Text(entry.prayers[i]).font(.system(size: 13, weight: .bold)).monospacedDigit()
                }
                .foregroundStyle(isNext ? accent : .primary)
                .widgetAccentable(isNext)
                .padding(.vertical, 6)
                .frame(maxWidth: .infinity)
                .background {
                    if isNext {
                        RoundedRectangle(cornerRadius: 10, style: .continuous).fill(accent.opacity(0.14))
                    }
                }
            }
        }
    }
}

private struct FooterLine: View {
    let entry: HalalEntry

    var body: some View {
        HStack {
            QuotaText(entry: entry)
            Spacer(minLength: 8)
            if !entry.qibla.isEmpty {
                Label("\(entry.qibla)° \(entry.qiblaPoint)", systemImage: "location.north.line.fill")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
        }
    }
}

private struct QuotaText: View {
    let entry: HalalEntry

    var body: some View {
        let (text, highlight): (String, Bool) = {
            if !entry.loggedIn { return ("Log in to start scanning", false) }
            if entry.scansRemaining == "∞" { return ("Unlimited scans", true) }
            if !entry.scansRemaining.isEmpty { return ("\(entry.scansRemaining) scans left today", true) }
            return ("Open the app to see your scans", false)
        }()
        Text(text)
            .font(.system(size: 11, weight: .semibold))
            .foregroundStyle(highlight ? accent : .secondary)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
    }
}

// MARK: - Sizes

// A small widget can only have one tap target, so it opens Scan and shows the prayer countdown.
private struct SmallView: View {
    let entry: HalalEntry

    var body: some View {
        let scan = Action.scan(entry.scanMethod)
        VStack(alignment: .leading, spacing: 0) {
            if entry.hasPrayers { NextPrayerBlock(entry: entry, timeSize: 26) } else { BrandBlock(entry: entry) }
            Spacer(minLength: 6)
            ScanPill(action: scan)
        }
        .widgetURL(URL(string: scan.url))
    }
}

private struct ScanPill: View {
    @Environment(\.widgetRenderingMode) private var mode
    let action: Action

    var body: some View {
        let filled = mode == .fullColor
        Label(action.title, systemImage: action.symbol)
            .font(.system(size: 12, weight: .bold))
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .foregroundStyle(filled ? Color.black : Color.primary)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
            .background(Capsule().fill(filled ? AnyShapeStyle(carrot) : AnyShapeStyle(Color.primary.opacity(0.1))))
            .widgetAccentable()
    }
}

private struct MediumView: View {
    let entry: HalalEntry

    var body: some View {
        HStack(spacing: 12) {
            Group {
                if entry.hasPrayers { NextPrayerBlock(entry: entry, timeSize: 28) } else { BrandBlock(entry: entry) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            ActionGrid(entry: entry, spacing: 6)
                .frame(maxWidth: .infinity)
        }
    }
}

private struct LargeView: View {
    let entry: HalalEntry

    var body: some View {
        VStack(spacing: 12) {
            if entry.hasPrayers {
                NextPrayerBlock(entry: entry, timeSize: 34)
                PrayerStrip(entry: entry)
            } else {
                BrandBlock(entry: entry).frame(maxWidth: .infinity, alignment: .leading)
            }
            ActionGrid(entry: entry, spacing: 8)
            FooterLine(entry: entry)
        }
    }
}

struct HalalWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: HalalEntry

    var body: some View {
        Group {
            switch family {
            case .systemSmall: SmallView(entry: entry)
            case .systemLarge: LargeView(entry: entry)
            default: MediumView(entry: entry)
            }
        }
        .widgetBackground()
    }
}

private extension View {
    // containerBackground is iOS 17+. Its content is removed automatically for the tinted and
    // clear Home Screen styles, so the wallpaper shows through there.
    @ViewBuilder func widgetBackground() -> some View {
        if #available(iOS 17.0, *) {
            containerBackground(for: .widget) { WidgetBackdrop() }
        } else {
            padding().background(WidgetBackdrop())
        }
    }
}

/// System surface with a faint brand glow in the corner, so it sits on any wallpaper.
private struct WidgetBackdrop: View {
    var body: some View {
        ZStack {
            Color(UIColor.systemBackground)
            RadialGradient(colors: [carrot.opacity(0.16), .clear], center: .topLeading, startRadius: 0, endRadius: 220)
        }
    }
}

// MARK: - Widget

struct HalalFormosaWidget: Widget {
    let kind = "HalalFormosaWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: HalalProvider()) { entry in
            HalalWidgetView(entry: entry)
        }
        .configurationDisplayName("Halal Formosa")
        .description("Next prayer with a live countdown, plus Scan, Barcode, Explore and Qibla.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

@main
struct HalalFormosaWidgetBundle: WidgetBundle {
    var body: some Widget { HalalFormosaWidget() }
}

private extension Color {
    init(light: UInt32, dark: UInt32) {
        self.init(UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light) })
    }
}

private extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
                  blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}
