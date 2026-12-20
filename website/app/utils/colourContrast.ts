export type RGB = [number, number, number]

/** WCAG minimums: 4.5 for normal text, 3 for large text / UI elements, 7 for AAA. */
export const CONTRAST_AA = 4.5
export const CONTRAST_AA_LARGE = 3
export const CONTRAST_AAA = 7

export function parseColor(color: string): RGB {
    const c = color.trim()

    const rgbMatch = c.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i)
    if (rgbMatch) return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])]

    const hex = c.replace('#', '')
    const full = hex.length === 3 ? [...hex].map(ch => ch + ch).join('') : hex
    if (!/^[0-9a-f]{6}$/i.test(full)) throw new Error(`Unsupported colour: ${color}`)
    const n = parseInt(full, 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function rgbToHex([r, g, b]: RGB): string {
    return '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')
}

export function relativeLuminance([r, g, b]: RGB): number {
    const [R, G, B] = [r, g, b].map((v) => {
        const c = v / 255
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * R! + 0.7152 * G! + 0.0722 * B!
}

export function contrastRatio(a: string, b: string): number {
    const [l1, l2] = [relativeLuminance(parseColor(a)), relativeLuminance(parseColor(b))]
        .sort((x, y) => y - x) as [number, number]
    return (l1 + 0.05) / (l2 + 0.05)
}

export function meetsContrast(color: string, bg: string, minRatio = CONTRAST_AA): boolean {
    return contrastRatio(color, bg) >= minRatio
}

/**
 * Lightens `color` toward white until it reaches `minRatio` against `bg`.
 * Colours that already pass are returned unchanged (as hex).
 */
export function ensureContrast(color: string, bg = '#121212', minRatio = CONTRAST_AA): string {
    const rgb = parseColor(color)
    for (let i = 0; i <= 20; i++) {
        const t = i * 0.05
        const hex = rgbToHex(rgb.map(v => v + (255 - v) * t) as RGB)
        if (contrastRatio(hex, bg) >= minRatio) return hex
    }
    return '#ffffff'
}

/** A colour stored as a number, as "#rrggbb" for a colour input or CSS. */
export function hexColour(n: number) {
    return `#${n.toString(16).padStart(6, '0')}`
}
