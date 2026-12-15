import Foundation
import UIKit
import Capacitor

/// Local Capacitor plugin that hands a story image straight to Instagram or
/// Facebook Stories (item 20). The image goes on the pasteboard under the
/// keys each app reads, then its stories URL opens. Both need a Meta app ID
/// (`source_application` / `appID`), passed in from JS. Only used when
/// STORIES_DIRECT is on (src/lib/featureFlags.js); otherwise the app shares
/// the image through the normal share sheet.
/// JS name: `StoriesShare`.
@objc(StoriesSharePlugin)
public class StoriesSharePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StoriesSharePlugin"
    public let jsName = "StoriesShare"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise)
    ]

    private static let instagramURL = "instagram-stories://share"
    private static let facebookURL = "facebook-stories://share"
    // The pasteboard item only needs to live long enough for the other app to read it.
    private static let pasteboardLifetime: TimeInterval = 5 * 60

    /// Which of the two apps is installed. Needs both schemes listed under
    /// LSApplicationQueriesSchemes in Info.plist, or canOpenURL says no.
    @objc func available(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let app = UIApplication.shared
            let instagram = URL(string: Self.instagramURL).map { app.canOpenURL($0) } ?? false
            let facebook = URL(string: Self.facebookURL).map { app.canOpenURL($0) } ?? false
            call.resolve(["instagram": instagram, "facebook": facebook])
        }
    }

    /// share({ target: 'instagram' | 'facebook', image: <base64 PNG>, appId })
    @objc func share(_ call: CAPPluginCall) {
        guard let target = call.getString("target"), target == "instagram" || target == "facebook" else {
            call.reject("target must be instagram or facebook")
            return
        }
        guard let appId = call.getString("appId"), !appId.isEmpty else {
            call.reject("A Meta app ID is needed to share to Stories")
            return
        }
        guard let base64 = call.getString("image"), let data = Data(base64Encoded: base64) else {
            call.reject("No image to share")
            return
        }

        let item: [String: Any]
        let urlString: String
        if target == "instagram" {
            item = [
                "com.instagram.sharedSticker.backgroundImage": data,
                "com.instagram.sharedSticker.appID": appId
            ]
            urlString = "\(Self.instagramURL)?source_application=\(appId)"
        } else {
            item = [
                "com.facebook.sharedSticker.backgroundImage": data,
                "com.facebook.sharedSticker.appID": appId
            ]
            urlString = "\(Self.facebookURL)?source_application=\(appId)"
        }
        guard let url = URL(string: urlString) else {
            call.reject("Couldn't build the Stories link")
            return
        }

        DispatchQueue.main.async {
            let app = UIApplication.shared
            guard app.canOpenURL(url) else {
                call.reject("The app isn't installed", "NOT_INSTALLED")
                return
            }
            UIPasteboard.general.setItems(
                [item],
                options: [.expirationDate: Date().addingTimeInterval(Self.pasteboardLifetime)]
            )
            app.open(url, options: [:]) { opened in
                if opened {
                    call.resolve(["opened": true])
                } else {
                    call.reject("Couldn't open Stories")
                }
            }
        }
    }
}
