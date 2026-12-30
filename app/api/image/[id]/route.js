import { imageStore, checkHost } from "../../../../lib/store.mjs";
export async function GET(req, { params }) {
  const { id } = await params;
  if (checkHost(req) && /^[a-f0-9-]{36}$/.test(id)) {
    try {
      const data = await imageStore(id);
      if (data)
        return new Response(data, {
          headers: {
            "Content-Type": "image/webp",
            "Cache-Control": "public, max-age=31536000, immutable",
          },
        });
    } catch {}
  }
  return new Response(null, { status: 404 });
}
