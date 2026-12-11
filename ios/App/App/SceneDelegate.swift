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
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
