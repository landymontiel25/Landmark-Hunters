import Foundation
import Capacitor
import CoreSpotlight
import UniformTypeIdentifiers

/// Local Capacitor plugin that puts landmarks, itineraries and key screens in
/// iPhone Spotlight (item 19). JS name: `Spotlight` (src/lib/spotlight.js).
/// Each item's uniqueIdentifier is "<domain>|<landmarkhunters:// url>", so a
/// tapped result opens its link (SceneDelegate) and the same place can be in
/// two domains (a public landmark and a favorite) without one replacing the other.
@objc(SpotlightPlugin)
public class SpotlightPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SpotlightPlugin"
    public let jsName = "Spotlight"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "index", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "removeDomain", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "removeAll", returnType: CAPPluginReturnPromise)
    ]

    static let allowedDomains: Set<String> = ["landmark", "itinerary", "screen", "favorite"]

    // MARK: - Plugin methods

    @objc func index(_ call: CAPPluginCall) {
        guard CSSearchableIndex.isIndexingAvailable() else {
            call.resolve(["indexed": 0])
            return
        }
        let raw = call.getArray("items", JSObject.self) ?? []
        var items: [CSSearchableItem] = []
        for entry in raw {
            guard let id = entry["id"] as? String, !id.isEmpty,
                  let title = entry["title"] as? String, !title.isEmpty,
                  let urlString = entry["url"] as? String,
                  let url = URL(string: urlString), Self.isAppLink(url),
                  let kind = entry["kind"] as? String, Self.allowedDomains.contains(kind) else { continue }
            let attributes = CSSearchableItemAttributeSet(contentType: UTType.content)
            attributes.title = title
            attributes.displayName = title
            if let subtitle = entry["subtitle"] as? String, !subtitle.isEmpty {
                attributes.contentDescription = subtitle
            }
            if let keywords = entry["keywords"] as? [String] {
                attributes.keywords = keywords.filter { !$0.isEmpty }
            }
            attributes.contentURL = url
            items.append(CSSearchableItem(uniqueIdentifier: id, domainIdentifier: kind, attributeSet: attributes))
        }
        if items.isEmpty {
            call.resolve(["indexed": 0])
            return
        }
        let count = items.count
        CSSearchableIndex.default().indexSearchableItems(items) { error in
            DispatchQueue.main.async {
                if let error = error {
                    call.reject(error.localizedDescription)
                } else {
                    call.resolve(["indexed": count])
                }
            }
        }
    }

    @objc func removeDomain(_ call: CAPPluginCall) {
        guard let domain = call.getString("domain"), Self.allowedDomains.contains(domain) else {
            call.reject("domain is required")
            return
        }
        CSSearchableIndex.default().deleteSearchableItems(withDomainIdentifiers: [domain]) { error in
            DispatchQueue.main.async {
                if let error = error { call.reject(error.localizedDescription) } else { call.resolve() }
            }
        }
    }

    @objc func removeAll(_ call: CAPPluginCall) {
        CSSearchableIndex.default().deleteAllSearchableItems { error in
            DispatchQueue.main.async {
                if let error = error { call.reject(error.localizedDescription) } else { call.resolve() }
            }
        }
    }

    // MARK: - Opening a tapped result

    static func isAppLink(_ url: URL) -> Bool {
        url.scheme?.lowercased() == "landmarkhunters"
    }

    /// The link a tapped Spotlight result opens: the part of its identifier
    /// after "<domain>|". Nil for anything that isn't one of ours.
    static func url(forActivity userActivity: NSUserActivity) -> URL? {
        guard userActivity.activityType == CSSearchableItemActionType,
              let identifier = userActivity.userInfo?[CSSearchableItemActivityIdentifier] as? String else { return nil }
        let link = identifier.split(separator: "|", maxSplits: 1).last.map(String.init) ?? identifier
        guard let url = URL(string: link), isAppLink(url) else { return nil }
        return url
    }
}
