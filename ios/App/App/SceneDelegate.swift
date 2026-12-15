import UIKit
import Capacitor
import FirebaseAuth

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    // Waits for the bridge on a cold start from a Home Screen shortcut.
    private var shortcutObserver: NSObjectProtocol?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = MainViewController()
        window?.makeKeyAndVisible()

        // A cold start from a link: let Firebase Auth take its own
        // (reCAPTCHA return) URLs first. Capacitor still gets the launch
        // options as before.
        for context in connectionOptions.urlContexts {
            _ = Auth.auth().canHandle(context.url)
        }

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)

        // A cold start from a Spotlight result: the web app isn't listening
        // yet, so open its link once the bridge's view is up (the same
        // signal Capacitor waits for), a moment later for the JS to load.
        // appUrlOpen is held until JS listens, and getLaunchUrl sees it too.
        if let url = connectionOptions.userActivities.lazy.compactMap(SpotlightPlugin.url(forActivity:)).first {
            var token: NSObjectProtocol?
            token = NotificationCenter.default.addObserver(forName: .capacitorViewDidAppear, object: nil, queue: .main) { _ in
                if let token { NotificationCenter.default.removeObserver(token) }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
                    Self.openAppLink(url)
                }
            }
        }

        // A cold start from a Home Screen shortcut (long-press the app icon,
        // Info.plist UIApplicationShortcutItems). The App plugin isn't loaded
        // yet, so wait for the bridge's first viewDidAppear, the same moment
        // Capacitor replays a cold-start link, then open the shortcut's URL.
        if let url = Self.url(for: connectionOptions.shortcutItem) {
            shortcutObserver = NotificationCenter.default.addObserver(forName: .capacitorViewDidAppear, object: nil, queue: .main) { [weak self] _ in
                if let observer = self?.shortcutObserver {
                    NotificationCenter.default.removeObserver(observer)
                    self?.shortcutObserver = nil
                }
                Self.openAppLink(url)
            }
        }
    }

    // A Home Screen shortcut while the app is already running.
    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        guard let url = Self.url(for: shortcutItem) else {
            completionHandler(false)
            return
        }
        Self.openAppLink(url)
        completionHandler(true)
    }

    // Each shortcut carries its landmarkhunters:// link in its userInfo.
    private static func url(for shortcutItem: UIApplicationShortcutItem?) -> URL? {
        guard let link = shortcutItem?.userInfo?["url"] as? String else { return nil }
        return URL(string: link)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        // Phone sign-in falls back to a reCAPTCHA in Safari when the silent
        // push isn't available, and comes back through the
        // REVERSED_CLIENT_ID URL scheme. With scenes Firebase never sees
        // that URL unless it's offered here, so offer each one to Firebase
        // Auth first and pass the rest to Capacitor.
        let rest = URLContexts.filter { !Auth.auth().canHandle($0.url) }
        if !rest.isEmpty {
            SceneDelegateProxy.shared.scene(scene, openURLContexts: rest)
        }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        // A tapped Spotlight result (item 19) carries its landmarkhunters://
        // link in the item's identifier; hand it to Capacitor like any opened
        // link, so JS appUrlOpen routes to its screen.
        if let url = SpotlightPlugin.url(forActivity: userActivity) {
            Self.openAppLink(url)
            return
        }
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }

    private static func openAppLink(_ url: URL) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
    }
}
