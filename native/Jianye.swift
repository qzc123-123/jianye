import AppKit
import WebKit
import Network
import UniformTypeIdentifiers

final class LocalServer {
    let root: URL
    let listener: NWListener
    let queue = DispatchQueue(label: "jianye.local.http", qos: .userInitiated)
    var evaluate: ((String, @escaping (Any?, Error?) -> Void) -> Void)?
    var snapshot: ((@escaping (Data?) -> Void) -> Void)?
    let qa: Bool
    init(root: URL, port: UInt16, qa: Bool) throws {
        self.root = root; self.qa = qa
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: port)!)
        parameters.allowLocalEndpointReuse = true
        listener = try NWListener(using: parameters)
    }
    func start(ready: @escaping () -> Void, failed: @escaping (Error) -> Void) {
        listener.stateUpdateHandler = { state in
            if case .ready = state { DispatchQueue.main.async(execute: ready) }
            if case .failed(let error) = state { DispatchQueue.main.async { failed(error) } }
        }
        listener.newConnectionHandler = { [weak self] connection in
            connection.start(queue: self!.queue)
            self?.receive(connection, buffer: Data())
        }
        listener.start(queue: queue)
    }
    func receive(_ connection: NWConnection, buffer: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, complete, error in
            guard let self = self else { return }
            var all = buffer; if let data = data { all.append(data) }
            if all.count > 131072 { connection.cancel(); return }
            if let text = String(data: all, encoding: .utf8), text.contains("\r\n\r\n") { self.handle(connection, text: text) }
            else if error == nil && !complete { self.receive(connection, buffer: all) }
            else { connection.cancel() }
        }
    }
    func send(_ connection: NWConnection, data: Data, type: String, status: String = "200 OK") {
        let header = "HTTP/1.1 \(status)\r\nContent-Type: \(type)\r\nContent-Length: \(data.count)\r\nCache-Control: no-cache\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\n\r\n"
        connection.send(content: header.data(using: .utf8)! + data, completion: .contentProcessed { _ in connection.cancel() })
    }
    func handle(_ connection: NWConnection, text: String) {
        let parts = (text.components(separatedBy: "\r\n").first ?? "").split(separator: " ")
        guard parts.count >= 2, parts[0] == "GET", let url = URLComponents(string: "http://127.0.0.1" + parts[1]) else { connection.cancel(); return }
        if qa && url.path == "/__qa" {
            let expression = url.queryItems?.first(where: { $0.name == "expression" })?.value ?? "null"
            DispatchQueue.main.async { [weak self] in
                self?.evaluate?(expression) { value, error in
                    let response: [String: Any] = ["ok": error == nil, "value": value ?? NSNull(), "error": error?.localizedDescription ?? ""]
                    let data = (try? JSONSerialization.data(withJSONObject: response)) ?? Data("{}".utf8)
                    self?.send(connection, data: data, type: "application/json; charset=utf-8")
                }
            }; return
        }
        if qa && url.path == "/__snapshot" {
            DispatchQueue.main.async { [weak self] in self?.snapshot? { data in self?.send(connection, data: data ?? Data(), type: "image/png") } }; return
        }
        let relative = url.path == "/" ? "index.html" : String(url.path.dropFirst())
        let file = root.appendingPathComponent(relative).standardizedFileURL
        guard file.path.hasPrefix(root.standardizedFileURL.path + "/") else { connection.cancel(); return }
        guard let data = try? Data(contentsOf: file) else { send(connection, data: Data("Not found".utf8), type: "text/plain", status: "404 Not Found"); return }
        let types = ["html":"text/html; charset=utf-8", "js":"text/javascript; charset=utf-8", "css":"text/css; charset=utf-8", "json":"application/json", "svg":"image/svg+xml", "png":"image/png", "jpg":"image/jpeg", "jpeg":"image/jpeg", "woff2":"font/woff2", "woff":"font/woff", "epub":"application/epub+zip"]
        send(connection, data: data, type: types[file.pathExtension] ?? "application/octet-stream")
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate, WKScriptMessageHandler {
    var window: NSWindow!
    var web: WKWebView!
    var server: LocalServer!
    let port: UInt16 = 5178
    var openedReadingCopy = false
    var terminationPending = false
    private let qaEnabled: Bool = {
        #if JIANYE_QA
        return CommandLine.arguments.contains("--qa")
        #else
        return false
        #endif
    }()
    func applicationDidFinishLaunching(_ notification: Notification) {
        createMenu()
        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "appearance")
        config.websiteDataStore = qaEnabled && !CommandLine.arguments.contains("--qa-persistent") ? .nonPersistent() : .default()
        if qaEnabled {
            config.userContentController.addUserScript(WKUserScript(source: "window.__jianyeErrors=[];window.addEventListener('error',e=>window.__jianyeErrors.push(String(e.message)));window.addEventListener('unhandledrejection',e=>window.__jianyeErrors.push(String(e.reason)));", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        web = WKWebView(frame: .zero, configuration: config)
        web.uiDelegate = self; web.navigationDelegate = self
        web.allowsBackForwardNavigationGestures = false
        web.setValue(false, forKey: "drawsBackground")
        if #available(macOS 13.3, *) { web.isInspectable = qaEnabled }
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1380, height: 900), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        window.title = "简页"; window.titleVisibility = .hidden; window.titlebarAppearsTransparent = true
        window.contentMinSize = NSSize(width: 850, height: 600)
        window.backgroundColor = NSColor(red: 0.984, green: 0.980, blue: 0.969, alpha: 1)
        window.isMovableByWindowBackground = false
        window.delegate = self
        window.contentView = web
        window.center(); window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        let root = Bundle.main.resourceURL!.appendingPathComponent("web")
        do {
            server = try LocalServer(root: root, port: port, qa: qaEnabled)
            server.evaluate = { [weak self] expression, done in self?.web.evaluateJavaScript(expression, completionHandler: done) }
            server.snapshot = { [weak self] done in
                self?.web.takeSnapshot(with: nil) { image, _ in
                    guard let image = image, let tiff = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff) else { done(nil); return }
                    done(bitmap.representation(using: .png, properties: [:]))
                }
            }
            server.start(ready: { [weak self] in guard let self = self else { return }; self.web.load(URLRequest(url: URL(string: "http://127.0.0.1:\(self.port)/?native=1")!)) }, failed: { [weak self] error in self?.showError("暂时无法打开简页", "本机阅读服务未能启动。请关闭重复打开的简页后重试。\n" + error.localizedDescription) })
        } catch {
            let alert = NSAlert(); alert.messageText = "暂时无法打开简页"; alert.informativeText = error.localizedDescription; alert.runModal()
        }
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "appearance", let body = message.body as? [String: Any], let hex = body["background"] as? String, let color = UInt32(hex.replacingOccurrences(of: "#", with: ""), radix: 16) else { return }
        window.backgroundColor = NSColor(red: CGFloat((color >> 16) & 255) / 255, green: CGFloat((color >> 8) & 255) / 255, blue: CGFloat(color & 255) / 255, alpha: 1)
        window.appearance = NSAppearance(named: (body["dark"] as? Bool == true) ? .darkAqua : .aqua)
    }
    func createMenu() {
        let menu = NSMenu()
        let appItem = NSMenuItem(); menu.addItem(appItem)
        let appMenu = NSMenu(); appItem.submenu = appMenu
        appMenu.addItem(withTitle: "关于简页", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "退出简页", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let fileItem = NSMenuItem(); menu.addItem(fileItem); let fileMenu = NSMenu(title: "文件"); fileItem.submenu = fileMenu
        fileMenu.addItem(withTitle: "打开电子书…", action: #selector(openBook), keyEquivalent: "o").target = self
        fileMenu.addItem(withTitle: "保存阅读副本…", action: #selector(saveCopy), keyEquivalent: "s").target = self
        let editItem = NSMenuItem(); menu.addItem(editItem); let editMenu = NSMenu(title: "编辑"); editItem.submenu = editMenu
        editMenu.addItem(withTitle: "撤销", action: #selector(undo), keyEquivalent: "z").target = self
        let redo = editMenu.addItem(withTitle: "重做", action: #selector(redo), keyEquivalent: "Z"); redo.target = self
        editMenu.addItem(.separator())
        for (title, selector, key) in [("剪切", "cut:", "x"), ("拷贝", "copy:", "c"), ("粘贴", "paste:", "v"), ("全选", "selectAll:", "a")] { editMenu.addItem(withTitle: title, action: Selector(selector), keyEquivalent: key) }
        let windowItem = NSMenuItem(); menu.addItem(windowItem); let windowMenu = NSMenu(title: "窗口"); windowItem.submenu = windowMenu
        windowMenu.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowMenu.addItem(withTitle: "缩放", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        let fullScreen = windowMenu.addItem(withTitle: "进入或退出全屏", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f"); fullScreen.keyEquivalentModifierMask = [.control, .command]
        NSApp.mainMenu = menu
        let helpItem = NSMenuItem(); menu.addItem(helpItem); let helpMenu = NSMenu(title: "帮助"); helpItem.submenu = helpMenu
        helpMenu.addItem(withTitle: "简页使用方法", action: #selector(showHelp), keyEquivalent: "?").target = self
        NSApp.helpMenu = helpMenu
    }
    func showError(_ title: String, _ details: String) {
        let alert = NSAlert(); alert.messageText = title; alert.informativeText = details
        alert.beginSheetModal(for: window)
    }
    @objc func showHelp() { web.evaluateJavaScript("document.dispatchEvent(new Event('jianye-help'))") }
    @objc func openBook() {
        let panel = NSOpenPanel(); panel.canChooseDirectories = false; panel.allowsMultipleSelection = false
        panel.allowedContentTypes = [UTType(filenameExtension: "epub")!, .json]
        panel.beginSheetModal(for: window) { [weak self] response in
            guard response == .OK, let url = panel.url else { return }
            let data: Data
            do { data = try Data(contentsOf: url) } catch { self?.showError("暂时无法读取文件", error.localizedDescription); return }
            self?.web.callAsyncJavaScript("const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));await window.jianye.openFile(new File([bytes],name));", arguments: ["data": data.base64EncodedString(), "name": url.lastPathComponent], in: nil, in: .page, completionHandler: { _ in })
        }
    }
    @objc func saveCopy() {
        web.callAsyncJavaScript("await window.jianye.flush().catch(()=>{});if(!window.jianye.document)throw Error('请先打开一本书');return JSON.stringify({format:'jianye-application',version:2,document:window.jianye.document});", in: nil, in: .page, completionHandler: { [weak self] result in
            guard let self = self else { return }
            guard case .success(let value) = result, let text = value as? String else { self.showError("暂时无法生成阅读副本", "请确认书籍已打开后重试。"); return }
            let panel = NSSavePanel(); panel.nameFieldStringValue = "简页阅读副本.jianye.json"; panel.canCreateDirectories = true
            panel.allowedContentTypes = [.json]
            panel.beginSheetModal(for: self.window) { response in if response == .OK, let url = panel.url { do { try text.write(to: url, atomically: true, encoding: .utf8) } catch { self.showError("阅读副本没有保存成功", "请换一个可写入的位置。\n" + error.localizedDescription) } } }
        })
    }
    @objc func undo() { web.evaluateJavaScript("(()=>{const e=document.activeElement;if(e?.closest('.book-flow')&&!e?.closest('[data-draft]')){document.dispatchEvent(new CustomEvent('jianye-history',{detail:{redo:false}}));}else if(e?.isContentEditable||['INPUT','TEXTAREA'].includes(e?.tagName)){document.execCommand('undo');}else{const t=window.jianye?.document?.reading.mode==='canvas'?document.querySelector('.canvas-host .excalidraw'):document;t?.dispatchEvent(new KeyboardEvent('keydown',{key:'z',code:'KeyZ',metaKey:true,bubbles:true,cancelable:true}));}})()") }
    @objc func redo() { web.evaluateJavaScript("(()=>{const e=document.activeElement;if(e?.closest('.book-flow')&&!e?.closest('[data-draft]')){document.dispatchEvent(new CustomEvent('jianye-history',{detail:{redo:true}}));}else if(e?.isContentEditable||['INPUT','TEXTAREA'].includes(e?.tagName)){document.execCommand('redo');}else{const t=window.jianye?.document?.reading.mode==='canvas'?document.querySelector('.canvas-host .excalidraw'):document;t?.dispatchEvent(new KeyboardEvent('keydown',{key:'z',code:'KeyZ',metaKey:true,shiftKey:true,bubbles:true,cancelable:true}));}})()") }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func windowShouldClose(_ sender: NSWindow) -> Bool { NSApp.terminate(nil); return false }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard !terminationPending else { return .terminateLater }
        terminationPending = true
        web.callAsyncJavaScript("if(window.jianye?.flush)await window.jianye.flush();return true;", in: nil, in: .page, completionHandler: { [weak self] result in
            if case .failure(let error) = result {
                let alert = NSAlert(); alert.messageText = "本机保存尚未完成"; alert.informativeText = error.localizedDescription
                alert.addButton(withTitle: "继续阅读"); alert.addButton(withTitle: "退出")
                let exit = alert.runModal() == .alertSecondButtonReturn
                self?.terminationPending = false; sender.reply(toApplicationShouldTerminate: exit)
            } else { sender.reply(toApplicationShouldTerminate: true) }
        })
        return .terminateLater
    }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel(); panel.allowsMultipleSelection = false; panel.canChooseDirectories = false
        panel.beginSheetModal(for: window) { result in completionHandler(result == .OK ? panel.urls : nil) }
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if navigationAction.shouldPerformDownload { decisionHandler(.download); return }
        if let url = navigationAction.request.url, !["127.0.0.1", "localhost"].contains(url.host ?? ""), ["http","https"].contains(url.scheme ?? "") { NSWorkspace.shared.open(url); decisionHandler(.cancel); return }
        decisionHandler(.allow)
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard qaEnabled, !openedReadingCopy, let index = CommandLine.arguments.firstIndex(of: "--open-reading-copy"), CommandLine.arguments.count > index + 1 else { return }
        openedReadingCopy = true
        guard let contents = try? String(contentsOfFile: CommandLine.arguments[index + 1], encoding: .utf8) else { return }
        webView.callAsyncJavaScript("for(let i=0;i<500&&!window.jianye?.openFile;i++)await new Promise(r=>setTimeout(r,30));if(window.jianye?.openFile)await window.jianye.openFile(new File([contents],'恢复副本.jianye.json',{type:'application/json'}));", arguments: ["contents": contents], in: nil, in: .page, completionHandler: { _ in })
    }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel(); panel.nameFieldStringValue = suggestedFilename; panel.canCreateDirectories = true
        panel.beginSheetModal(for: window) { result in completionHandler(result == .OK ? panel.url : nil) }
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
