import AppKit
import Foundation

let output = CommandLine.arguments[1]
let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 1024, pixelsHigh: 1024, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
NSColor(calibratedRed: 0.974, green: 0.963, blue: 0.937, alpha: 1).setFill()
NSBezierPath(roundedRect: NSRect(x: 50, y: 50, width: 924, height: 924), xRadius: 205, yRadius: 205).fill()
let shadow = NSShadow(); shadow.shadowColor = NSColor.black.withAlphaComponent(0.12); shadow.shadowBlurRadius = 20; shadow.shadowOffset = NSSize(width: 0, height: -12); shadow.set()
NSColor(calibratedRed: 0.77, green: 0.44, blue: 0.20, alpha: 1).setFill()
NSBezierPath(roundedRect: NSRect(x: 290, y: 223, width: 450, height: 588), xRadius: 38, yRadius: 38).fill()
NSShadow().set()
NSColor(calibratedRed: 1, green: 0.99, blue: 0.94, alpha: 1).setFill()
NSBezierPath(roundedRect: NSRect(x: 311, y: 240, width: 408, height: 54), xRadius: 17, yRadius: 17).fill()
NSColor.white.withAlphaComponent(0.6).setStroke()
let spine = NSBezierPath(); spine.lineWidth = 3; spine.move(to: NSPoint(x: 360, y: 323)); spine.line(to: NSPoint(x: 360, y: 775)); spine.stroke()
let words = NSBezierPath(); words.lineWidth = 10; words.lineCapStyle = .round
for (y, width) in [(644.0, 205.0), (591.0, 150.0)] { words.move(to: NSPoint(x: 413, y: y)); words.line(to: NSPoint(x: 413+width, y: y)) }; words.stroke()
NSGraphicsContext.restoreGraphicsState()
try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: output))
