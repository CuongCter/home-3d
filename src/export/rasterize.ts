export const canvasToPng = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Không tạo được ảnh'))), 'image/png'),
  )

/**
 * Chuyển tờ bản vẽ đang hiện trên trang thành ảnh. Nét và mảng màu đi qua ảnh SVG,
 * còn chữ được viết thẳng lên canvas bằng phông trang đã nạp: phông nhúng trong ảnh
 * SVG có thể chưa kịp mở lúc chụp và làm mất chữ.
 */
export async function sheetToPng(svg: SVGSVGElement, dpi = 200): Promise<Blob> {
  const { width, height } = svg.viewBox.baseVal
  const factor = dpi / 96
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * factor)
  canvas.height = Math.round(height * factor)
  const ctx = canvas.getContext('2d')!

  const copy = svg.cloneNode(true) as SVGSVGElement
  copy.querySelectorAll('text').forEach((t) => t.remove())
  copy.setAttribute('width', String(canvas.width))
  copy.setAttribute('height', String(canvas.height))
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  } finally {
    URL.revokeObjectURL(url)
  }

  await document.fonts.ready
  const toSheet = svg.getScreenCTM()!.inverse()
  ctx.lineJoin = 'round'
  for (const text of svg.querySelectorAll('text')) {
    const style = getComputedStyle(text)
    const m = toSheet.multiply(text.getScreenCTM()!)
    ctx.setTransform(factor * m.a, factor * m.b, factor * m.c, factor * m.d, factor * m.e, factor * m.f)
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    ctx.textAlign = ({ middle: 'center', end: 'right' } as const)[style.textAnchor as 'middle' | 'end'] ?? 'left'
    const x = Number(text.getAttribute('x') ?? 0)
    const y = Number(text.getAttribute('y') ?? 0)
    if (style.stroke !== 'none') {
      ctx.strokeStyle = style.stroke
      ctx.lineWidth = parseFloat(style.strokeWidth)
      ctx.strokeText(text.textContent, x, y)
    }
    ctx.fillStyle = style.fill
    ctx.fillText(text.textContent, x, y)
  }
  return canvasToPng(canvas)
}
