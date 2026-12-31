// herdr 창에 딱 붙는 웹 화면. 앱의 mod 는 3D 를 못 그려서, 테두리 없는 창을 mod 가 그린 자리 위에 겹친다.
// 키보드는 herdr 에 남고(포커스를 안 받는다) 마우스만 여기서 받는다. herdr 창을 따라다니고, herdr 가 꺼지면 같이 꺼진다.
//   herdr-glass <쪽.html> '{"top": 57, "scale": 1.3, …}'   쪽의 say(json) 을 부른다. 안 떠 있으면 띄운다. top 은 위에 비울 px
//     "hole": [오른쪽, 아래, 가로, 세로]                     오른쪽 아래에서 잰 그 자리는 뚫어서 밑의 herdr 가 보이고 눌리게 한다(알림)
//   herdr-glass <쪽.html> '{"hide": true}'                  치운다. 다시 부르면 바로 뜨게 10분은 살려 둔다
// 쪽은 webkit.messageHandlers.glass 로 말한다: "ready" 면 say 를 받을 수 있고, "shown" 이면 다 그렸다(그때부터 마우스를 받는다). 나머지는 `herdr-app do <말>` 이 된다.
import AppKit
import WebKit

let args = CommandLine.arguments, env = ProcessInfo.processInfo.environment
guard args.count == 3 else { print("herdr-glass <쪽.html> <json>"); exit(2) }

// 부르는 쪽: 떠 있는 창에 넘기고 끝난다. 없으면 저를 하나 더 띄워 창으로 삼는다. 창은 부른 herdr 마다 하나다
let herdr = Int32(env["HERDR_GLASS"] ?? "") ?? getppid(), port = "dev.herdr.glass.\(herdr)" as CFString
if env["HERDR_GLASS"] == nil {
  if let to = CFMessagePortCreateRemote(nil, port), CFMessagePortSendRequest(to, 0, Data(args[2].utf8) as CFData, 1, 0, nil, nil) == kCFMessagePortSuccess { exit(0) }
  let me = Process()
  me.executableURL = Bundle.main.executableURL
  me.arguments = Array(args.dropFirst())
  me.environment = env.merging(["HERDR_GLASS": "\(herdr)"]) { $1 }
  (me.standardInput, me.standardOutput, me.standardError) = (FileHandle.nullDevice, FileHandle.nullDevice, FileHandle.nullDevice)
  try me.run()
  var n = 0 // 새 창이 들을 때까지 기다렸다 끝난다. 그래야 바로 이어진 다음 말이 창을 하나 더 띄우지 않고, 차례도 안 바뀐다
  while n < 300, CFMessagePortCreateRemote(nil, port) == nil { n += 1; usleep(10_000) }
  exit(0)
}

var glass: Glass!
guard let ear = CFMessagePortCreateLocal(nil, port, { _, _, data, _ in glass.hear(String(decoding: data! as Data, as: UTF8.self)); return nil }, nil, nil) else { exit(0) } // 이미 떠 있으면 그쪽이 창이다

// 웹 화면은 키 창에서만 마우스가 지나가는 것을 듣고 커서를 바꾼다. 키보드는 안 받으면서 키 창인 척한다
final class Panel: NSPanel { override var isKeyWindow: Bool { true } }
final class Page: WKWebView {
  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true } // 포커스가 없어도 첫 누름부터 듣는다
  override func mouseDown(with event: NSEvent) { // 다른 앱을 쓰다 여기를 누르면 herdr 창을 누른 것과 같다
    if let app = NSRunningApplication(processIdentifier: herdr), !app.isActive { app.activate() }
    super.mouseDown(with: event)
  }
}
// 뒤에 있는 앱도 커서 모양을 바꾸게 하는 비공개 손잡이
@_silgen_name("CGSMainConnectionID") func CGSMainConnectionID() -> Int32
@_silgen_name("CGSSetConnectionProperty") func CGSSetConnectionProperty(_: Int32, _: Int32, _: CFString, _: CFTypeRef) -> Int32

final class Glass: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
  let panel = Panel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
  let web: Page
  var home: CGWindowID = 0, top = 0.0, hole = CGRect.zero, words = "", ready = false, shown = false, hidden = true, bye: DispatchWorkItem?

  override init() {
    let c = WKWebViewConfiguration()
    c.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs") // 쪽이 옆의 모듈과 자료를 읽는다
    web = Page(frame: .zero, configuration: c)
    super.init()
    c.userContentController.add(self, name: "glass")
    web.setValue(false, forKey: "drawsBackground") // 쪽이 그리기 전에는 밑의 그림이 비친다
    web.navigationDelegate = self
    web.isInspectable = true // 고장 나면 Safari 의 웹 검사기로 본다
    web.wantsLayer = true
    // 웹 화면은 키 창일 때만 마우스가 지나가는 것을 듣는다. 그것을 듣는 속 객체에 늘 알리게 하나 더 건다
    if let ear = web.trackingAreas.first(where: { $0.options.contains(.mouseMoved) })?.owner {
      web.addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseMoved, .mouseEnteredAndExited, .activeAlways, .inVisibleRect], owner: ear))
    }
    panel.contentView = web
    panel.isOpaque = false
    panel.backgroundColor = .clear
    panel.hasShadow = false
    panel.hidesOnDeactivate = false
    panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
    let page = URL(fileURLWithPath: args[1])
    web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent().deletingLastPathComponent())
  }

  func hear(_ s: String) {
    guard let m = try? JSONSerialization.jsonObject(with: Data(s.utf8)) as? [String: Any] else { return }
    words = s
    hidden = m["hide"] as? Bool ?? false
    bye?.cancel()
    panel.alphaValue = hidden ? 0 : 1
    if hidden {
      shown = false
      panel.ignoresMouseEvents = true
      bye = DispatchWorkItem { exit(0) }
      DispatchQueue.main.asyncAfter(deadline: .now() + 600, execute: bye!)
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { if self.hidden { self.panel.orderOut(nil) } } // 쪽이 스스로 비운 뒤에 내려야 다시 뜰 때 옛 그림이 안 비친다
    } else {
      top = m["top"] as? Double ?? 0
      web.pageZoom = m["scale"] as? Double ?? 1
      let h = m["hole"] as? [Double] ?? []
      hole = h.count == 4 ? CGRect(x: h[0], y: h[1], width: h[2], height: h[3]) : .zero
      follow()
      cut()
    }
    say()
  }
  // 아래 모서리는 herdr 창처럼 둥글게 깎고, 뚫을 자리는 뚫는다. 웹 화면의 층은 위에서부터 잰다
  func cut() {
    let all = CGMutablePath(), size = panel.frame.size, mask = CAShapeLayer()
    all.addRoundedRect(in: CGRect(x: 0, y: -40, width: size.width, height: size.height + 40), cornerWidth: 18, cornerHeight: 18)
    if !hole.isEmpty { all.addRoundedRect(in: CGRect(x: size.width - hole.maxX, y: size.height - hole.maxY, width: hole.width, height: hole.height), cornerWidth: 10, cornerHeight: 10) }
    mask.path = all
    mask.fillRule = .evenOdd
    web.layer?.mask = mask
  }
  func say() { if ready { web.callAsyncJavaScript("say(JSON.parse(m))", arguments: ["m": words], in: nil, in: .page) } }

  func userContentController(_: WKUserContentController, didReceive m: WKScriptMessage) {
    guard let s = m.body as? String else { return }
    if s == "ready" { (ready, shown) = (true, false); return say() }
    if s == "shown" { shown = true; return }
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/usr/bin/env")
    p.arguments = ["herdr-app", "do", s]
    try? p.run()
  }

  func webViewWebContentProcessDidTerminate(_ web: WKWebView) { (ready, shown) = (false, false); web.reload() }

  // herdr 창의 자리와 앞뒤를 따라간다
  func follow() {
    if kill(herdr, 0) != 0 { exit(0) }
    if hidden { return }
    let box = { (w: [String: Any]) in CGRect(dictionaryRepresentation: w["kCGWindowBounds"] as! CFDictionary)! }
    if home == 0 {
      let all = CGWindowListCopyWindowInfo([.excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
      home = all.filter { $0["kCGWindowOwnerPID"] as? Int32 == herdr }.max { box($0).width * box($0).height < box($1).width * box($1).height }?["kCGWindowNumber"] as? CGWindowID ?? 0
    }
    var id = [UnsafeRawPointer(bitPattern: UInt(home))]
    guard let w = (CGWindowListCreateDescriptionFromArray(CFArrayCreate(nil, &id, 1, nil)) as? [[String: Any]])?.first else { home = 0; return panel.orderOut(nil) }
    guard w["kCGWindowIsOnscreen"] as? Bool == true else { return panel.orderOut(nil) }
    let r = box(w), to = NSRect(x: r.minX, y: NSScreen.screens[0].frame.height - r.maxY, width: r.width, height: r.height - top)
    if panel.frame != to { panel.setFrame(to, display: true); cut() }
    let at = NSEvent.mouseLocation
    panel.ignoresMouseEvents = !shown || hole.contains(CGPoint(x: to.maxX - at.x, y: at.y - to.minY)) // 뚫은 자리의 마우스는 herdr 것이다
    let above = CGWindowListCopyWindowInfo([.optionOnScreenAboveWindow], home) as? [[String: Any]]
    if !panel.isVisible || above?.last?["kCGWindowNumber"] as? Int != panel.windowNumber { panel.order(.above, relativeTo: Int(home)) }
  }
}

NSApplication.shared.setActivationPolicy(.accessory)
_ = CGSSetConnectionProperty(CGSMainConnectionID(), CGSMainConnectionID(), "SetsCursorInBackground" as CFString, kCFBooleanTrue)
glass = Glass()
CFRunLoopAddSource(CFRunLoopGetMain(), CFMessagePortCreateRunLoopSource(nil, ear, 0), .commonModes)
glass.hear(args[2])
RunLoop.main.add(Timer(timeInterval: 1.0 / 30, repeats: true) { _ in glass.follow() }, forMode: .common)
NSApp.run()
