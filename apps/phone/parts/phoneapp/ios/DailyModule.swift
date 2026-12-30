import Security
import ExpoModulesCore
import UserNotifications

import UIKit

private let tapKey = "tempo.pendingTap"

// The sandbox marker disappears on uninstall and is excluded from backups.
// Only remove our own SecureStore records. Complete the marker last, so a
// locked keychain or interrupted cleanup can be retried before any reads.
private func prepareInstallation() throws {
  let files = FileManager.default
  let root = try files.url(for: .applicationSupportDirectory, in: .userDomainMask,
                           appropriateFor: nil, create: true)
  var folder = root.appendingPathComponent("TempoInstallation", isDirectory: true)
  let marker = folder.appendingPathComponent("ready")
  if files.fileExists(atPath: marker.path) { return }
  try files.createDirectory(at: folder, withIntermediateDirectories: true)
  var values = URLResourceValues()
  values.isExcludedFromBackup = true
  try folder.setResourceValues(values)
  for service in ["app", "app:no-auth"] {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecReturnAttributes as String: true,
      kSecMatchLimit as String: kSecMatchLimitAll
    ]
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    if status == errSecItemNotFound { continue }
    guard status == errSecSuccess, let rows = result as? [[String: Any]] else {
      throw NSError(domain: NSOSStatusErrorDomain, code: Int(status))
    }
    for row in rows {
      guard let data = row[kSecAttrGeneric as String] as? Data,
            let key = String(data: data, encoding: .utf8),
            key == "tempo.phone.refresh" || key.hasPrefix("tempo.writing.") else { continue }
      let item: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: service,
        kSecAttrGeneric as String: data,
        kSecAttrAccount as String: data
      ]
      let removed = SecItemDelete(item as CFDictionary)
      guard removed == errSecSuccess || removed == errSecItemNotFound else {
        throw NSError(domain: NSOSStatusErrorDomain, code: Int(removed))
      }
    }
  }
  UserDefaults.standard.removeObject(forKey: tapKey)
  try Data().write(to: marker, options: .atomic)
}

public final class DailySubscriber: ExpoAppDelegateSubscriber, UNUserNotificationCenterDelegate {
  public func application(_ application: UIApplication,
                          didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    UNUserNotificationCenter.current().delegate = self
    return true
  }

  public func userNotificationCenter(_ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {
    let id = response.notification.request.identifier
    if id.hasPrefix("tempo.") && response.actionIdentifier == UNNotificationDefaultActionIdentifier {
      UserDefaults.standard.set(id, forKey: tapKey)
    }
    completionHandler()
  }

  public func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
    completionHandler([.banner, .sound])
  }
}

public class DailyModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TempoDaily")
    Function("prepareInstallation") { () throws -> Void in try prepareInstallation() }
    Function("uuid") { UUID().uuidString.lowercased() }
    AsyncFunction("takeTap") { () -> String? in
      defer { UserDefaults.standard.removeObject(forKey: tapKey) }
      return UserDefaults.standard.string(forKey: tapKey)
    }.runOnQueue(.main)
    AsyncFunction("schedule") { (id: String, at: Double) async throws in
      let center = UNUserNotificationCenter.current()
      guard try await center.requestAuthorization(options: [.alert, .sound]) else {
        throw NSError(domain: "TempoDaily", code: 1)
      }
      let content = UNMutableNotificationContent()
      content.userInfo = ["at": at]
      content.title = "Tempo"
      content.body = "Time to check in."
      content.sound = .default
      let delay = at / 1000 - Date().timeIntervalSince1970
      guard delay > 0 else { throw NSError(domain: "TempoDaily", code: 2) }
      let trigger = UNTimeIntervalNotificationTrigger(timeInterval: delay, repeats: false)
      try await center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
    }
    AsyncFunction("list") { () async -> [[String: Any]] in
      let requests = await UNUserNotificationCenter.current().pendingNotificationRequests()
      let delivered = await UNUserNotificationCenter.current().deliveredNotifications()
      let previous: [[String: Any]] = delivered.filter { $0.request.identifier.hasPrefix("tempo.") }
        .map { ["id": $0.request.identifier, "at": 0] }
      return previous + requests.compactMap { request -> [String: Any]? in
        guard request.identifier.hasPrefix("tempo."),
          let date = request.content.userInfo["at"] as? Double else { return nil }
        return ["id": request.identifier, "at": date]
      }
    }
    AsyncFunction("cancel") { (id: String) in
      let center = UNUserNotificationCenter.current()
      center.removePendingNotificationRequests(withIdentifiers: [id])
      center.removeDeliveredNotifications(withIdentifiers: [id])
    }
  }
}
