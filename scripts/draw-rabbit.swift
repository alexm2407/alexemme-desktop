import CoreGraphics
import Foundation
import ImageIO

guard CommandLine.arguments.count == 2 else {
    fatalError("Uso: swift draw-rabbit.swift percorso-dell-atlante.png")
}

let frameWidth = 40
let frameHeight = 46
let context = CGContext(data: nil, width: frameWidth * 16, height: frameHeight, bitsPerComponent: 8,
                        bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!

func ink(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat) -> CGColor {
    CGColor(red: r, green: g, blue: b, alpha: 1)
}

let outline = ink(0.27, 0.21, 0.18)
let body = ink(0.67, 0.55, 0.42)
let chest = ink(0.85, 0.73, 0.59)
let tail = ink(0.94, 0.88, 0.74)
let ears = ink(0.63, 0.37, 0.32)

func ellipse(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ angle: CGFloat,
             color: CGColor, edge: CGFloat = 0) {
    context.saveGState()
    context.translateBy(x: x, y: y)
    context.rotate(by: angle)
    context.addEllipse(in: CGRect(x: -w / 2, y: -h / 2, width: w, height: h))
    context.setFillColor(color)
    if edge > 0 {
        context.setStrokeColor(outline)
        context.setLineWidth(edge)
        context.drawPath(using: .fillStroke)
    } else {
        context.fillPath()
    }
    context.restoreGState()
}

for column in 0..<16 {
    let pose = CGFloat(column % 8) / 7
    let rise = sin(.pi * pose)
    let stride = sin(2 * .pi * pose)
    context.saveGState()
    context.translateBy(x: CGFloat(column * frameWidth + frameWidth / 2), y: 2)
    if column >= 8 { context.scaleBy(x: -1, y: 1) }
    context.translateBy(x: 0, y: 6 * rise)
    ellipse(-12 + stride, 10, 7, 7, 0.35, color: tail, edge: 0.9)
    ellipse(-8 - 3.5 * stride, 3.3, 10, 4.1, -0.29 - 0.28 * stride, color: body, edge: 1.0)
    ellipse(7 + 4 * stride, 2.4, 9.0, 3.5, 0.14 - 0.55 * stride, color: chest, edge: 1.0)
    ellipse(-2, 8.6, 22.4 + 2.1 * rise, 12.9, 0.17, color: body, edge: 1.1)
    ellipse(-6.3, 8.3, 10, 9.5, -0.28, color: body, edge: 0.7)
    ellipse(5.5, 10.1, 8.8, 10.1, -0.17, color: chest)
    ellipse(6.7, 19.6, 4.9, 15.6, 0.55 - 0.27 * rise, color: body, edge: 1)
    ellipse(11.6, 20.5, 5.3, 16.9, 0.30 - 0.31 * rise, color: chest, edge: 1)
    ellipse(11.7, 21.3, 2.4, 10.0, 0.30 - 0.31 * rise, color: ears)
    ellipse(9.8, 12.5, 11.6, 10.3, -0.38, color: body, edge: 1)
    ellipse(13.9, 10.8, 5.8, 4.8, -0.23, color: chest)
    ellipse(16.0, 11.5, 2.7, 2.2, 0.04, color: outline)
    ellipse(11.9, 14.0, 3.5, 3.6, 0, color: outline)
    ellipse(12.4, 14.6, 1.2, 1.2, 0, color: tail)
    context.restoreGState()
}

let output = URL(fileURLWithPath: CommandLine.arguments[1])
let writer = CGImageDestinationCreateWithURL(output as CFURL, "public.png" as CFString, 1, nil)!
CGImageDestinationAddImage(writer, context.makeImage()!, nil)
precondition(CGImageDestinationFinalize(writer))
