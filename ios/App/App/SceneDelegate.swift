import UIKit
import Capacitor
import FirebaseAuth

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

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
