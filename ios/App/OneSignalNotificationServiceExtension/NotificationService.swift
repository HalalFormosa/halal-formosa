import ImageIO
import UserNotifications

// Adds the picture to a push notification. send-push puts its address in "image".
class NotificationService: UNNotificationServiceExtension {

    private var contentHandler: ((UNNotificationContent) -> Void)?
    private var content: UNMutableNotificationContent?
    private var download: URLSessionDataTask?

    override func didReceive(_ request: UNNotificationRequest, withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
        self.contentHandler = contentHandler
        content = request.content.mutableCopy() as? UNMutableNotificationContent

        guard let address = request.content.userInfo["image"] as? String,
              let url = URL(string: address), url.scheme == "https" else {
            return show()
        }
        download = URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
            DispatchQueue.main.async {
                if let data = data, let picture = NotificationService.attachment(from: data) {
                    self?.content?.attachments = [picture]
                }
                self?.show()
            }
        }
        download?.resume()
    }

    // Called when iOS gives us no more time: show it without the picture.
    override func serviceExtensionTimeWillExpire() {
        download?.cancel()
        show()
    }

    private func show() {
        guard let contentHandler = contentHandler, let content = content else { return }
        self.contentHandler = nil
        contentHandler(content)
    }

    // Notifications accept JPEG, PNG and GIF, but many of our photos are WebP, so every picture is saved as a
    // JPEG. Made small while reading, because an extension may use very little memory.
    private static func attachment(from data: Data) -> UNNotificationAttachment? {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 1024,
        ]
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).jpg")
        guard let target = CGImageDestinationCreateWithURL(file as CFURL, "public.jpeg" as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(target, image, nil)
        guard CGImageDestinationFinalize(target) else { return nil }
        return try? UNNotificationAttachment(identifier: "picture", url: file)
    }
}
