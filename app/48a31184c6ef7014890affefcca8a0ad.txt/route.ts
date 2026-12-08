import { defaultIndexNowKey, indexNowKeyFileResponse } from "@/lib/indexnowKey";

export const dynamic = "force-dynamic";

export function GET() {
  return indexNowKeyFileResponse(defaultIndexNowKey);
}
