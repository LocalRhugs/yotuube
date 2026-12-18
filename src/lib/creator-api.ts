/** Talks to the cw-creator server (recordings, approvals, posting). Every call carries the signed-in Google session. */
import { supabase } from "@/integrations/supabase/client";

const BASE = "https://cw-creator.cw-tw7k.workers.dev";

export async function creatorFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${data.session?.access_token ?? ""}`);
  const res = await fetch(BASE + path, { ...init, headers });
  if (!res.ok) {
    const j = await res.json().catch(() => null);
    throw new Error(j?.error || "Something went wrong. Try again.");
  }
  return res;
}

export async function creatorApi<T = any>(path: string, body?: unknown): Promise<T> {
  const res = await creatorFetch(path, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return res.json();
}

/** Upload one piece, with retries, reporting the bytes sent. */
export async function putPiece(path: string, piece: Blob, onBytes: (n: number) => void): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      const { data } = await supabase.auth.getSession(); // refreshed by itself during long uploads
      await new Promise<void>((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open("PUT", BASE + path);
        x.setRequestHeader("Authorization", `Bearer ${data.session?.access_token ?? ""}`);
        x.upload.onprogress = (e) => onBytes(e.loaded);
        x.onload = () => (x.status === 200 ? resolve() : reject(new Error(JSON.parse(x.responseText || "{}").error || "Upload stopped")));
        x.onerror = () => reject(new Error("Your connection dropped"));
        x.send(piece);
      });
      return;
    } catch (e) {
      onBytes(0);
      if (attempt >= 5) throw e;
      await new Promise((r) => setTimeout(r, attempt * 2500));
    }
  }
}
