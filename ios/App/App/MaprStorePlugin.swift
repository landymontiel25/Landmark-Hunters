import Foundation
import Capacitor
import StoreKit

/// Local Capacitor plugin wrapping StoreKit 2 purchases for the paywall.
/// JS name: `MaprStore`.
@objc(MaprStorePlugin)
public class MaprStorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MaprStorePlugin"
    public let jsName = "MaprStore"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getProducts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "currentEntitlements", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showManageSubscriptions", returnType: CAPPluginReturnPromise)
    ]

    private var updatesTask: Task<Void, Never>?

    override public func load() {
        // Finish transactions that arrive outside a purchase() call
        // (renewals, Ask to Buy approvals, purchases on another device).
        updatesTask = Task.detached { [weak self] in
            for await result in Transaction.updates {
                guard case .verified(let transaction) = result else { continue }
                await transaction.finish()
                // The signed transaction goes along so the app can hand it to
                // the server (/api/store-verify), which decides entitlement.
                self?.notifyListeners("transactionUpdated", data: [
                    "productId": transaction.productID,
                    "transactionId": String(transaction.id),
                    "jws": result.jwsRepresentation
                ])
            }
        }
    }

    deinit {
        updatesTask?.cancel()
    }

    // MARK: - Plugin methods

    @objc func getProducts(_ call: CAPPluginCall) {
        let productIds = call.getArray("productIds", String.self) ?? []
        Task {
            do {
                let products = try await Product.products(for: productIds)
                var payload: [[String: Any]] = []
                for product in products {
                    var trialEligible = false
                    var item: [String: Any] = [
                        "id": product.id,
                        "displayPrice": product.displayPrice,
                        "type": Self.typeString(product.type),
                        // The plain number and currency, so the app can show a
                        // per-month figure in the store's own currency.
                        "price": NSDecimalNumber(decimal: product.price).doubleValue,
                        "currencyCode": product.priceFormatStyle.currencyCode
                    ]
                    if let subscription = product.subscription {
                        item["period"] = Self.periodDict(subscription.subscriptionPeriod)
                        if let intro = subscription.introductoryOffer, intro.paymentMode == .freeTrial {
                            trialEligible = await subscription.isEligibleForIntroOffer
                            item["trialPeriod"] = Self.periodDict(intro.period)
                        }
                    }
                    item["trialEligible"] = trialEligible
                    payload.append(item)
                }
                let resolved = payload
                await MainActor.run { call.resolve(["products": resolved]) }
            } catch {
                await MainActor.run { call.reject(error.localizedDescription) }
            }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let productId = call.getString("productId") else {
            call.reject("productId is required")
            return
        }
        let tokenString = call.getString("appAccountToken")
        Task {
            do {
                guard let product = try await Product.products(for: [productId]).first else {
                    await MainActor.run { call.reject("Product unavailable") }
                    return
                }
                var options: Set<Product.PurchaseOption> = []
                if let tokenString = tokenString, let token = UUID(uuidString: tokenString) {
                    options.insert(.appAccountToken(token))
                }
                let result = try await product.purchase(options: options)
                var payload: [String: Any] = ["productId": productId]
                switch result {
                case .success(let verification):
                    switch verification {
                    case .verified(let transaction):
                        await transaction.finish()
                        payload["status"] = "purchased"
                        payload["transactionId"] = String(transaction.id)
                        payload["jws"] = verification.jwsRepresentation
                    case .unverified:
                        payload["status"] = "unverified"
                    }
                case .userCancelled:
                    payload["status"] = "cancelled"
                case .pending:
                    payload["status"] = "pending"
                @unknown default:
                    payload["status"] = "cancelled"
                }
                let resolved = payload
                await MainActor.run { call.resolve(resolved) }
            } catch {
                await MainActor.run { call.reject(error.localizedDescription) }
            }
        }
    }

    @objc func restore(_ call: CAPPluginCall) {
        Task {
            do {
                try await AppStore.sync()
                let entitlements = await Self.loadEntitlements()
                await MainActor.run { call.resolve(["entitlements": entitlements]) }
            } catch {
                await MainActor.run { call.reject(error.localizedDescription) }
            }
        }
    }

    @objc func currentEntitlements(_ call: CAPPluginCall) {
        Task {
            let entitlements = await Self.loadEntitlements()
            await MainActor.run { call.resolve(["entitlements": entitlements]) }
        }
    }

    /// Apple's own manage-subscriptions sheet. Rejects when there is no
    /// window scene to show it in, so the app falls back to the web page.
    @objc func showManageSubscriptions(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = self.bridge?.viewController?.view.window?.windowScene else {
                call.reject("No window scene")
                return
            }
            do {
                try await AppStore.showManageSubscriptions(in: scene)
                call.resolve()
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    // MARK: - Helpers

    private static func periodDict(_ period: Product.SubscriptionPeriod) -> [String: Any] {
        let unit: String
        switch period.unit {
        case .day: unit = "day"
        case .week: unit = "week"
        case .month: unit = "month"
        case .year: unit = "year"
        @unknown default: unit = "unknown"
        }
        return ["unit": unit, "value": period.value]
    }

    /// Verified, non-revoked current entitlements. Consumables never appear here.
    private static func loadEntitlements() async -> [[String: Any]] {
        var entitlements: [[String: Any]] = []
        for await result in Transaction.currentEntitlements {
            guard case .verified(let transaction) = result,
                  transaction.revocationDate == nil else { continue }
            var item: [String: Any] = [
                "productId": transaction.productID,
                "transactionId": String(transaction.id),
                "revoked": false,
                "jws": result.jwsRepresentation
            ]
            if let expiration = transaction.expirationDate {
                item["expirationDate"] = expiration.timeIntervalSince1970 * 1000
            }
            entitlements.append(item)
        }
        return entitlements
    }

    private static func typeString(_ type: Product.ProductType) -> String {
        switch type {
        case .autoRenewable: return "autoRenewable"
        case .nonConsumable: return "nonConsumable"
        case .consumable: return "consumable"
        default: return "other"
        }
    }
}
