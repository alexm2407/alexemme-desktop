import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

let size = 1024
let space = CGColorSpace(name: CGColorSpace.sRGB)!
let image = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8,
                      bytesPerRow: size * 4, space: space,
                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
image.setAllowsAntialiasing(true)
image.translateBy(x: 0, y: CGFloat(size))
image.scaleBy(x: 1, y: -1)

func color(_ hex: UInt32, alpha: CGFloat = 1) -> CGColor {
    let components = [CGFloat((hex >> 16) & 255) / 255, CGFloat((hex >> 8) & 255) / 255, CGFloat(hex & 255) / 255]
    return CGColor(colorSpace: space, components: components + [alpha])!
}

func gradient(_ stops: [CGColor], from start: CGPoint, to end: CGPoint) {
    let fill = CGGradient(colorsSpace: space, colors: stops as CFArray, locations: nil)!
    image.drawLinearGradient(fill, start: start, end: end, options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
}

func outline(_ path: CGPath, _ paint: CGColor, width: CGFloat) {
    image.addPath(path)
    image.setStrokeColor(paint)
    image.setLineWidth(width)
    image.setLineCap(.round)
    image.setLineJoin(.round)
    image.strokePath()
}

let tile = CGPath(roundedRect: CGRect(x: 104, y: 94, width: 816, height: 816),
                  cornerWidth: 180, cornerHeight: 180, transform: nil)
image.setShadow(offset: CGSize(width: 0, height: -19), blur: 29, color: color(0x001623, alpha: 0.42))
image.setFillColor(color(0x063249))
image.addPath(tile)
image.fillPath()
image.setShadow(offset: .zero, blur: 0, color: nil)
image.saveGState()
image.addPath(tile)
image.clip()
gradient([color(0x07314a), color(0x0b6280), color(0x137f84)],
         from: CGPoint(x: 160, y: 130), to: CGPoint(x: 870, y: 870))

func wave(_ y: CGFloat, shift: CGFloat) -> CGPath {
    let path = CGMutablePath()
    path.move(to: CGPoint(x: -10, y: y + 100))
    path.addCurve(to: CGPoint(x: 1040, y: y - 100),
                  control1: CGPoint(x: 345, y: y - 105 + shift),
                  control2: CGPoint(x: 612, y: y + 107 - shift))
    return path
}

for (y, shift, alpha) in [(388.0, -22.0, 0.09), (463, 25, 0.13), (545, 65, 0.10), (680, -12, 0.10), (746, 17, 0.14)] {
    outline(wave(y, shift: shift), color(0xabe3df, alpha: alpha), width: 2.8)
}

let shore = CGMutablePath()
shore.move(to: CGPoint(x: 452, y: 659))
shore.addCurve(to: CGPoint(x: 556, y: 493), control1: CGPoint(x: 427, y: 599), control2: CGPoint(x: 484, y: 512))
shore.addCurve(to: CGPoint(x: 736, y: 407), control1: CGPoint(x: 627, y: 472), control2: CGPoint(x: 663, y: 413))
shore.addCurve(to: CGPoint(x: 823, y: 517), control1: CGPoint(x: 802, y: 401), control2: CGPoint(x: 841, y: 458))
shore.addCurve(to: CGPoint(x: 649, y: 692), control1: CGPoint(x: 807, y: 579), control2: CGPoint(x: 732, y: 671))
shore.addCurve(to: CGPoint(x: 452, y: 659), control1: CGPoint(x: 561, y: 723), control2: CGPoint(x: 475, y: 713))
shore.closeSubpath()

let islet = CGMutablePath()
islet.move(to: CGPoint(x: 290, y: 377))
islet.addCurve(to: CGPoint(x: 363, y: 318), control1: CGPoint(x: 285, y: 350), control2: CGPoint(x: 320, y: 323))
islet.addCurve(to: CGPoint(x: 439, y: 351), control1: CGPoint(x: 405, y: 310), control2: CGPoint(x: 440, y: 322))
islet.addCurve(to: CGPoint(x: 370, y: 417), control1: CGPoint(x: 441, y: 377), control2: CGPoint(x: 402, y: 411))
islet.addCurve(to: CGPoint(x: 290, y: 377), control1: CGPoint(x: 323, y: 427), control2: CGPoint(x: 297, y: 405))
islet.closeSubpath()

func island(_ path: CGPath, width: CGFloat) {
    outline(path, color(0x55baa9, alpha: 0.33), width: width * 2.2)
    outline(path, color(0x86d4bc, alpha: 0.63), width: width * 1.26)
    outline(path, color(0xe4f6e5, alpha: 0.79), width: width * 0.63)
    image.saveGState()
    image.addPath(path)
    image.clip()
    let bounds = path.boundingBoxOfPath
    gradient([color(0xffedb5), color(0xdeae72)],
             from: CGPoint(x: bounds.minX, y: bounds.minY), to: CGPoint(x: bounds.maxX, y: bounds.maxY))
    image.restoreGState()
}

island(shore, width: 28)
island(islet, width: 19)
let sandCurve = CGMutablePath()
sandCurve.move(to: CGPoint(x: 522, y: 639))
sandCurve.addCurve(to: CGPoint(x: 750, y: 466),
                   control1: CGPoint(x: 641, y: 646), control2: CGPoint(x: 728, y: 553))
outline(sandCurve, color(0xb77f49, alpha: 0.29), width: 6)

image.restoreGState()
let arguments = CommandLine.arguments
guard arguments.count == 2, let rendered = image.makeImage(),
      let png = CGImageDestinationCreateWithURL(URL(fileURLWithPath: arguments[1]) as CFURL,
                                                UTType.png.identifier as CFString, 1, nil) else {
    fatalError("Uso: swift scripts/draw-app-icon.swift icon-512@2x.png")
}
CGImageDestinationAddImage(png, rendered, nil)
precondition(CGImageDestinationFinalize(png), "Scrittura PNG non riuscita")
