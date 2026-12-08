import { indexNowKeyFileResponse } from "@/lib/indexnowKey";

export const dynamic = "force-dynamic";

// Internal target for the root /<INDEXNOW_KEY>.txt rewrite.
export function GET() {
  return indexNowKeyFileResponse();
}
