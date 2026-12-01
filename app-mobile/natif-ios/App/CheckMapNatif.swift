import UIKit
import Capacitor
import WidgetKit
import AppIntents
import StoreKit

// MARK: - Données partagées avec le widget (App Group)

enum Partage {
    static let groupe = "group.com.aminerifi.checkmap"
    static let cleQuartier = "quartier"
    static let cleAction = "action"
    static var defaults: UserDefaults { UserDefaults(suiteName: groupe) ?? .standard }
}

extension Notification.Name {
    static let checkmapAction = Notification.Name("checkmapAction")
}

struct Quartier: Codable {
    struct Categorie: Codable {
        var nom: String
        var minutes: Int?
        var nombre: Int
    }
    var label: String
    var score: Int?
    var verdict: String
    var rayon: Int
    var date: Double
    var categories: [Categorie]
    var transports: String?

    static func charger() -> Quartier? {
        guard let data = Partage.defaults.data(forKey: Partage.cleQuartier) else { return nil }
        return try? JSONDecoder().decode(Quartier.self, from: data)
    }
}

// MARK: - Contrôleur principal : enregistre le plugin de l'appli

class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(MonQuartierPlugin())
        bridge?.registerPluginInstance(AchatsPlugin())
    }
}

// MARK: - Plugin MonQuartier (appelé depuis index.html)

@objc(MonQuartierPlugin)
public class MonQuartierPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MonQuartierPlugin"
    public let jsName = "MonQuartier"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "enregistrer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "actionEnAttente", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(signalerAction), name: UIApplication.didBecomeActiveNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(signalerAction), name: .checkmapAction, object: nil)
    }

    @objc func signalerAction() {
        guard Partage.defaults.dictionary(forKey: Partage.cleAction) != nil else { return }
        notifyListeners("action", data: [:])
    }

    // Dernier quartier analysé, au format JSON, pour le widget et Siri
    @objc func enregistrer(_ call: CAPPluginCall) {
        guard let json = call.getString("json"), let data = json.data(using: .utf8),
              (try? JSONDecoder().decode(Quartier.self, from: data)) != nil else {
            call.reject("Données invalides")
            return
        }
        Partage.defaults.set(data, forKey: Partage.cleQuartier)
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    // Action demandée par un raccourci Siri, lue une seule fois
    @objc func actionEnAttente(_ call: CAPPluginCall) {
        var resultat: [String: Any] = [:]
        if let action = Partage.defaults.dictionary(forKey: Partage.cleAction) {
            for (cle, valeur) in action { resultat[cle] = valeur }
            Partage.defaults.removeObject(forKey: Partage.cleAction)
        }
        call.resolve(resultat)
    }
}

// MARK: - Achat unique « CheckMap complet » (StoreKit 2, appelé depuis index.html)
// Produit à créer dans App Store Connect : achat intégré non consommable, identifiant = identifiant de l'appli + « .complet »
// (par exemple com.aminerifi.checkmap.complet). Le prix affiché vient de l'App Store, dans la devise de l'utilisateur.

@objc(AchatsPlugin)
public class AchatsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AchatsPlugin"
    public let jsName = "Achats"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "etat", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "produit", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "acheter", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restaurer", returnType: CAPPluginReturnPromise)
    ]
    static var idProduit: String { (Bundle.main.bundleIdentifier ?? "com.aminerifi.checkmap") + ".complet" }
    private var ecoute: Task<Void, Never>?

    override public func load() {
        // Achats validés hors de l'appli (accord parental, remboursement…) : l'appli est prévenue
        ecoute = Task.detached { [weak self] in
            for await resultat in Transaction.updates {
                if case .verified(let t) = resultat { await t.finish() }
                await self?.signaler()
            }
        }
    }

    deinit { ecoute?.cancel() }

    private func possede() async -> Bool {
        for await resultat in Transaction.currentEntitlements {
            if case .verified(let t) = resultat, t.productID == AchatsPlugin.idProduit, t.revocationDate == nil { return true }
        }
        return false
    }

    private func signaler() async {
        let ok = await possede()
        await MainActor.run { self.notifyListeners("change", data: ["complet": ok]) }
    }

    private func charger() async throws -> Product? {
        try await Product.products(for: [AchatsPlugin.idProduit]).first
    }

    @objc func etat(_ call: CAPPluginCall) {
        Task { call.resolve(["complet": await possede(), "produit": AchatsPlugin.idProduit]) }
    }

    @objc func produit(_ call: CAPPluginCall) {
        Task {
            do {
                guard let p = try await charger() else { call.reject("Produit introuvable", "absent"); return }
                call.resolve(["id": p.id, "titre": p.displayName, "description": p.description, "prix": p.displayPrice])
            } catch {
                call.reject(error.localizedDescription, "reseau")
            }
        }
    }

    @objc func acheter(_ call: CAPPluginCall) {
        Task {
            do {
                guard let p = try await charger() else { call.reject("Produit introuvable", "absent"); return }
                switch try await p.purchase() {
                case .success(let verification):
                    guard case .verified(let t) = verification else { call.reject("Achat non vérifié", "verification"); return }
                    await t.finish()
                    call.resolve(["complet": true])
                case .pending:
                    call.resolve(["complet": false, "attente": true])
                case .userCancelled:
                    call.resolve(["complet": false, "annule": true])
                @unknown default:
                    call.resolve(["complet": false])
                }
            } catch {
                call.reject(error.localizedDescription, "achat")
            }
        }
    }

    // « Restaurer mes achats » (nouvel iPhone, réinstallation)
    @objc func restaurer(_ call: CAPPluginCall) {
        Task {
            try? await AppStore.sync()
            call.resolve(["complet": await possede()])
        }
    }
}

// MARK: - Raccourcis Siri

struct ScoreQuartierIntent: AppIntent {
    static let title: LocalizedStringResource = "Score de mon quartier"
    static let description: IntentDescription? = IntentDescription("Donne le score du dernier quartier analysé dans CheckMap.")

    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let q = Quartier.charger() else {
            return .result(dialog: "Aucun quartier analysé pour l'instant. Ouvrez CheckMap et recherchez une adresse.")
        }
        let score = q.score.map { "\($0) sur 100" } ?? "pas encore de score"
        let transports = q.transports.map { ". \($0)" } ?? ""
        return .result(dialog: "\(q.label) : \(score), \(q.verdict.lowercased())\(transports).")
    }
}

struct AnalyserIciIntent: AppIntent {
    static let title: LocalizedStringResource = "Analyser le quartier où je suis"
    static let description: IntentDescription? = IntentDescription("Ouvre CheckMap et note le quartier autour de votre position.")
    static let openAppWhenRun: Bool = true

    @MainActor
    func perform() async throws -> some IntentResult {
        Partage.defaults.set(["type": "position"], forKey: Partage.cleAction)
        NotificationCenter.default.post(name: .checkmapAction, object: nil)
        return .result()
    }
}

struct AnalyserAdresseIntent: AppIntent {
    static let title: LocalizedStringResource = "Analyser une adresse"
    static let description: IntentDescription? = IntentDescription("Ouvre CheckMap et note le quartier d'une adresse.")
    static let openAppWhenRun: Bool = true

    @Parameter(title: "Adresse", requestValueDialog: "Quelle adresse voulez-vous analyser ?")
    var adresse: String

    @MainActor
    func perform() async throws -> some IntentResult {
        Partage.defaults.set(["type": "adresse", "q": adresse], forKey: Partage.cleAction)
        NotificationCenter.default.post(name: .checkmapAction, object: nil)
        return .result()
    }
}

struct CheckMapRaccourcis: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: ScoreQuartierIntent(),
            phrases: [
                "Score de mon quartier avec \(.applicationName)",
                "Mon quartier dans \(.applicationName)"
            ],
            shortTitle: "Mon quartier",
            systemImageName: "map"
        )
        AppShortcut(
            intent: AnalyserIciIntent(),
            phrases: [
                "Analyse ce quartier avec \(.applicationName)",
                "Note ce quartier avec \(.applicationName)"
            ],
            shortTitle: "Analyser ici",
            systemImageName: "location"
        )
        AppShortcut(
            intent: AnalyserAdresseIntent(),
            phrases: [
                "Analyse une adresse avec \(.applicationName)"
            ],
            shortTitle: "Analyser une adresse",
            systemImageName: "magnifyingglass"
        )
    }
}
