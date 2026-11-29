import { ImageZoom } from "fumadocs-ui/components/image-zoom";

/**
 * An architecture diagram from .github/diagrams (Mermaid, Payday Paper colours): the light picture in light mode,
 * the dark one in dark mode, opening full size on a tap. Re-render with .github/diagrams/render.sh.
 */

const SIZE = {
  system: [1844, 1972],
  payment: [3000, 1440],
  "status-map": [2116, 2540],
  qie: [2612, 1012],
  mcp: [2874, 1550],
  drop: [3294, 1186],
} as const;

export function Diagram({ name, alt, caption }: { name: keyof typeof SIZE; alt: string; caption?: string }) {
  const [width, height] = SIZE[name];
  return (
    <figure className="not-prose my-8">
      <div className="overflow-hidden rounded-2xl border border-border">
        <ImageZoom src={`/docs/diagrams/${name}-light.png`} alt={alt} width={width} height={height} className="block w-full dark:hidden" />
        <ImageZoom src={`/docs/diagrams/${name}-dark.png`} alt={alt} width={width} height={height} className="hidden w-full dark:block" />
      </div>
      {caption ? <figcaption className="mt-2.5 text-[13px] text-muted-foreground">{caption}</figcaption> : null}
    </figure>
  );
}
