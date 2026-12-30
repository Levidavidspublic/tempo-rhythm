import ExpoModulesCore
import UserNotifications

import UIKit

private let tapKey = "tempo.pendingTap"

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
