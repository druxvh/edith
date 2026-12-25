import { connection } from "next/server";
import { serverStatus } from "@/lib/server/llm";

/** Which providers this server already has keys for. Says yes or no, never the key. */
export async function GET() {
  await connection();
  return Response.json(serverStatus());
}
