import type { SchemaNode } from "@/lib/seo/schema/types";
import { serializeJsonLd } from "@/lib/seo/schema/site-config";
import {
  generatePageSchemaGraph,
  type PageSchemaPayload,
} from "@/lib/seo/schema/generate-schema";
import { getSeoSchemaSettings } from "@/lib/seo/schema/settings";

export function StructuredDataScript({ data }: { data: SchemaNode | null | undefined }) {
  if (!data) return null;
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}

/**
 * Server Component helper that loads cached admin schema settings,
 * builds a complete @graph Schema.org payload for the route, and emits JSON-LD.
 */
export async function PageStructuredData({
  payload,
  origin,
}: {
  payload: PageSchemaPayload;
  origin?: string;
}) {
  const settings = await getSeoSchemaSettings().catch(() => null);
  const graph = generatePageSchemaGraph(payload, {
    origin,
    settings,
  });
  return <StructuredDataScript data={graph} />;
}
