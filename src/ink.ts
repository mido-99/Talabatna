const lightInk = '#f7f1e3';
const darkInk = '#1c2a5e';

/**
 * Picks the readable ink for text on a Category colour, so the loud seed hues
 * (saffron, sky blue) stay legible without changing the field colour.
 */
export function readableInk(color: string): string {
  const hex = color.replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(hex)) {
    return darkInk;
  }
  const red = parseInt(hex.slice(0, 2), 16) / 255;
  const green = parseInt(hex.slice(2, 4), 16) / 255;
  const blue = parseInt(hex.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
  return luminance > 0.22 ? darkInk : lightInk;
}

function channel(value: number): number {
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}
