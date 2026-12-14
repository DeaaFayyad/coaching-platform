// Draws the sample "weekly review" the demo and the screenshots play: plain shapes and text, no people, no voice.
// macOS only; the result is committed, so this is needed only to change it:
//   swift scripts/demo/make-sample-video.swift scripts/demo/sample-review.mp4
import AVFoundation
import CoreGraphics
import CoreText
import Foundation

let out = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "sample-review.mp4")
let width = 640, height = 360, fps: Int32 = 10, seconds = 40
try? FileManager.default.removeItem(at: out)

let writer = try AVAssetWriter(outputURL: out, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height,
  AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 120_000, AVVideoMaxKeyFrameIntervalKey: 50, AVVideoProfileLevelKey: AVVideoProfileLevelH264MainAutoLevel],
])
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
  kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32ARGB, kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height,
])
writer.add(input)
guard writer.startWriting() else { fatalError("could not start writing") }
writer.startSession(atSourceTime: .zero)

func colour(_ hex: UInt32) -> CGColor {
  CGColor(red: CGFloat((hex >> 16) & 255) / 255, green: CGFloat((hex >> 8) & 255) / 255, blue: CGFloat(hex & 255) / 255, alpha: 1)
}
func text(_ c: CGContext, _ s: String, _ x: CGFloat, _ y: CGFloat, _ size: CGFloat, _ hex: UInt32, bold: Bool = false) {
  let font = CTFontCreateWithName((bold ? "HelveticaNeue-Bold" : "HelveticaNeue") as CFString, size, nil)
  let attributes = [kCTFontAttributeName: font, kCTForegroundColorAttributeName: colour(hex)] as CFDictionary
  let line = CTLineCreateWithAttributedString(CFAttributedStringCreate(nil, s as CFString, attributes)!)
  c.textPosition = CGPoint(x: x, y: CGFloat(height) - y)
  CTLineDraw(line, c)
}
func box(_ c: CGContext, _ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ hex: UInt32) {
  c.setFillColor(colour(hex))
  c.fill(CGRect(x: x, y: CGFloat(height) - y - h, width: w, height: h))
}

func draw(_ c: CGContext, _ t: Double) {
  box(c, 0, 0, CGFloat(width), CGFloat(height), 0x18181b)
  box(c, 0, 0, CGFloat(width), 6, 0x0f766e)
  text(c, "Weekly review", 36, 56, 28, 0xfafafa, bold: true)
  text(c, "Sample recording. The people and numbers are made up.", 36, 82, 14, 0xa1a1aa)

  if t < 12 {
    text(c, "Training this week", 36, 130, 20, 0x5eead4, bold: true)
    for (i, row) in ["Monday: lower body", "Wednesday: upper body", "Friday: full body"].enumerated() where t > Double(i) * 2.5 + 1 {
      let y = 170 + CGFloat(i) * 42
      box(c, 36, y - 16, 20, 20, 0x0f766e)
      text(c, "\u{2713}", 39, y + 1, 18, 0xffffff, bold: true)
      text(c, row, 72, y, 20, 0xe4e4e7)
    }
  } else if t < 26 {
    text(c, "Squat, last four weeks (kg)", 36, 130, 20, 0x5eead4, bold: true)
    for (i, kg) in [50.0, 52.5, 55.0, 57.5].enumerated() {
      let grown = min(1, max(0, (t - 12 - Double(i) * 1.8) / 1.2))
      let h = CGFloat((kg - 40) * 7 * grown)
      let x = 60 + CGFloat(i) * 110
      box(c, x, 300 - h, 60, h, 0x0f766e)
      if grown >= 1 { text(c, String(format: "%g", kg), x + 14, 292 - h, 16, 0xfafafa) }
      text(c, "Week \(i + 1)", x + 6, 322, 14, 0xa1a1aa)
    }
  } else {
    text(c, "Next week", 36, 130, 20, 0x5eead4, bold: true)
    for (i, row) in ["Same three sessions", "Add 2.5 kg to the squat if it moves well", "Aim for a consistent bedtime"].enumerated() where t > 26 + Double(i) * 3 {
      let y = 172 + CGFloat(i) * 40
      box(c, 40, y - 10, 8, 8, 0x5eead4)
      text(c, row, 62, y, 19, 0xe4e4e7)
    }
  }
  box(c, 36, 340, 568, 4, 0x3f3f46)
  box(c, 36, 340, 568 * CGFloat(t / Double(seconds)), 4, 0x0f766e)
}

for frame in 0..<(seconds * Int(fps)) {
  while !input.isReadyForMoreMediaData { Thread.sleep(forTimeInterval: 0.005) }
  var buffer: CVPixelBuffer?
  CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &buffer)
  let pixels = buffer!
  CVPixelBufferLockBaseAddress(pixels, [])
  let context = CGContext(
    data: CVPixelBufferGetBaseAddress(pixels), width: width, height: height, bitsPerComponent: 8,
    bytesPerRow: CVPixelBufferGetBytesPerRow(pixels), space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue)!
  draw(context, Double(frame) / Double(fps))
  CVPixelBufferUnlockBaseAddress(pixels, [])
  adaptor.append(pixels, withPresentationTime: CMTime(value: CMTimeValue(frame), timescale: fps))
}

input.markAsFinished()
writer.endSession(atSourceTime: CMTime(value: CMTimeValue(seconds * Int(fps)), timescale: fps))
let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
done.wait()
guard writer.status == .completed else { fatalError("writing failed: \(String(describing: writer.error))") }
print("Wrote \(out.path)")
