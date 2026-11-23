/** Fonts for next/og share images (Satori needs the font files themselves). */

/**
 * The app's own fonts for the image (the default one has no ₦). Google Fonts serves TrueType to a plain server
 * fetch, subset to the characters drawn; cached per process.
 */
const fontCache = new Map<string, Promise<ArrayBuffer | null>>();

export function googleFont(family: string, weight: number, text: string): Promise<ArrayBuffer | null> {
  const key = `${family}:${weight}:${text}`;
  let font = fontCache.get(key);
  if (!font) {
    font = (async () => {
      try {
        const query = `family=${family.replace(/ /g, "+")}:wght@${weight}&text=${encodeURIComponent(text)}`;
        const css = await (await fetch(`https://fonts.googleapis.com/css2?${query}`)).text();
        const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
        return url ? await (await fetch(url)).arrayBuffer() : null;
      } catch {
        return null;
      }
    })();
    fontCache.set(key, font);
  }
  return font;
}
