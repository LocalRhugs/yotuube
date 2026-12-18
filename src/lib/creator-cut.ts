/** Cuts one long recording into short parts inside the browser. The picture is copied, not re-encoded, so it is fast and keeps its quality. */
export const PART_SECONDS = 50;
const EVERY = 58; // one part for every 58 seconds of recording
const MAX_PARTS = 10;

export interface Song { id: string; credit: string }
export interface CutPart { blob: Blob; seconds: number; song: string | null }

export function partCount(duration: number): number {
  return Math.max(1, Math.min(MAX_PARTS, Math.floor(duration / EVERY)));
}

export function videoDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(file);
    const t = setTimeout(() => done(0), 20000);
    const done = (d: number) => {
      clearTimeout(t); URL.revokeObjectURL(url);
      if (d > 0 && isFinite(d)) resolve(d);
      else cutterDuration(file).then(resolve, reject); // the browser can't play it, but the cutter may still read it
    };
    v.preload = "metadata";
    v.onloadedmetadata = () => done(v.duration);
    v.onerror = () => done(0);
    v.src = url;
  });
}

async function loadFFmpeg() {
  const { FFmpeg } = await import("@ffmpeg/ffmpeg");
  const { toBlobURL } = await import("@ffmpeg/util");
  for (const base of ["https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm", "https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm"]) {
    const ff = new FFmpeg();
    try {
      await ff.load({ coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, "text/javascript"), wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, "application/wasm") });
      return ff;
    } catch { ff.terminate(); }
  }
  throw new Error("The video cutter didn't load. Refresh the page and try again.");
}

async function cutterDuration(file: File): Promise<number> {
  const ff = await loadFFmpeg();
  try {
    let d = 0;
    ff.on("log", ({ message }: { message: string }) => { const m = message.match(/Duration: (\d+):(\d+):([\d.]+)/); if (m) d = +m[1] * 3600 + +m[2] * 60 + +m[3]; });
    await ff.createDir("/in");
    await ff.mount("WORKERFS" as any, { blobs: [{ name: "rec", data: file }] } as any, "/in");
    await ff.exec(["-i", "/in/rec"]);
    if (!d) throw new Error("This file can't be read. Save the recording as MP4 and try again.");
    return d;
  } finally { ff.terminate(); }
}

export async function cutVideo(
  file: File, duration: number, songs: Song[], getSong: (id: string) => Promise<Uint8Array>, onStep: (done: number, total: number) => void,
): Promise<CutPart[]> {
  const total = partCount(duration);
  const picks = [...songs].sort(() => Math.random() - 0.5).slice(0, total);
  const ff = await loadFFmpeg();
  try {
    await ff.createDir("/in");
    // the recording is read straight from disk, so a big file doesn't fill the memory
    await ff.mount("WORKERFS" as any, { blobs: [{ name: "rec", data: file }] } as any, "/in");
    const out: CutPart[] = [];
    const step = duration / total;
    for (let i = 0; i < total; i++) {
      onStep(i, total);
      const start = Math.min(i * step + 3, Math.max(0, duration - PART_SECONDS - 1));
      const len = Math.min(PART_SECONDS, duration - start);
      const song = picks[i] || null;
      const input = ["-noaccurate_seek", "-ss", start.toFixed(2), "-i", "/in/rec"];
      const tail = ["-t", len.toFixed(2), "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-avoid_negative_ts", "make_zero", "out.mp4"];
      let code = 1;
      if (song) {
        await ff.writeFile("song.mp3", await getSong(song.id));
        const mix = `[0:a]volume=0.4[g];[1:a]volume=0.5,afade=t=out:st=${Math.max(0, len - 2).toFixed(2)}:d=2[m];[g][m]amix=inputs=2:duration=longest:normalize=0[a]`;
        code = await ff.exec([...input, "-i", "song.mp3", "-filter_complex", mix, "-map", "0:v:0", "-map", "[a]", ...tail]);
        if (code !== 0) code = await ff.exec([...input, "-i", "song.mp3", "-map", "0:v:0", "-map", "1:a:0", ...tail]); // recording without sound
      } else {
        code = await ff.exec([...input, "-map", "0:v:0", "-map", "0:a:0?", ...tail]);
      }
      const data = code === 0 ? ((await ff.readFile("out.mp4")) as Uint8Array) : new Uint8Array();
      if (data.length < 10000) throw new Error("This recording couldn't be cut. Save it as MP4 (H.264) and try again.");
      out.push({ blob: new Blob([data.slice().buffer as ArrayBuffer], { type: "video/mp4" }), seconds: Math.round(len), song: song ? song.credit : null });
      await ff.deleteFile("out.mp4");
    }
    onStep(total, total);
    return out;
  } finally {
    ff.terminate();
  }
}
