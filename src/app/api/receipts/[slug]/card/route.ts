import ReceiptImage from "@/app/(app)/r/[slug]/opengraph-image";

/**
 * GET /api/receipts/[slug]/card: the receipt card image (the same picture a shared receipt unfurls into) at an
 * address that doesn't change between builds, for Telegram notices (C15) to send as a photo.
 */
export async function GET(_request: Request, ctx: { params: Promise<{ slug: string }> }) {
  const image = await ReceiptImage({ params: ctx.params });
  image.headers.set("cache-control", "public, max-age=300");
  return image;
}
