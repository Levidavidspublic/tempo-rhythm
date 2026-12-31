import ExpoModulesCore
import UserNotifications

public class DailyModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TempoDaily")
    Function("uuid") { UUID().uuidString.lowercased() }
    AsyncFunction("schedule") { (id: String, at: Double) async throws in
      let center = UNUserNotificationCenter.current()
      guard try await center.requestAuthorization(options: [.alert, .sound]) else {
        throw NSError(domain: "TempoDaily", code: 1)
      }
      let content = UNMutableNotificationContent()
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
      return requests.compactMap { request in
        guard request.identifier.hasPrefix("tempo."),
          let trigger = request.trigger as? UNTimeIntervalNotificationTrigger,
          let date = trigger.nextTriggerDate() else { return nil }
        return ["id": request.identifier, "at": date.timeIntervalSince1970 * 1000]
      }
    }
    AsyncFunction("cancel") { (id: String) in
      let center = UNUserNotificationCenter.current()
      center.removePendingNotificationRequests(withIdentifiers: [id])
      center.removeDeliveredNotifications(withIdentifiers: [id])
    }
  }
}
