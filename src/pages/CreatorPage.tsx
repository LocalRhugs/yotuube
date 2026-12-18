import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { getKeyGames, type KeyGame } from "@/lib/key-games";
import { creatorApi, creatorFetch, putPiece } from "@/lib/creator-api";
import { cutVideo, partCount, videoDuration, type Song } from "@/lib/creator-cut";
import { LANG } from "@/lib/creator-text";
import "@/styles/creator.css";

interface Link { universe_id: string; game_name: string; our_code: string; his_url: string | null }
interface Video { id: string; game_name: string; status: string; reason: string | null; created_at: string; creator_parts: { status: string; channel: string | null; publish_at: string | null; yt_id: string | null }[] }
interface Me { admin: boolean; email?: string; creator: { name: string; own: string | null } | null; links: Link[]; videos: Video[] }
interface Channel { id: string; name: string; lang: string; main: boolean; up: boolean; subs: number | null; views: number; videos: { id: string; t: string; at: string; v: number; i?: string }[] }

const day = (d: string) => new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const MAX = 900e6;

function state(v: Video): { tag: string; cls: string; text: string } {
  if (v.status === "waiting") return { tag: "Waiting for a check", cls: "", text: `Sent ${day(v.created_at)}` };
  if (v.status === "sent_back") return { tag: "Sent back", cls: "r", text: v.reason || "Ask us why" };
  if (v.status === "uploading") return { tag: "Not finished", cls: "", text: "The upload was stopped. Send it again." };
  const on = v.creator_parts.filter((p) => p.publish_at), now = Date.now();
  const out = on.filter((p) => p.yt_id && Date.parse(p.publish_at!) < now).length;
  if (on.length && out === on.length) return { tag: "Posted", cls: "g", text: `On ${out} ${out === 1 ? "channel" : "channels"}` };
  const next = on.map((p) => p.publish_at!).filter((t) => Date.parse(t) > now).sort()[0];
  return { tag: "Approved", cls: "g", text: `${out} of ${on.length} posted${next ? `, next on ${day(next)}` : ""}` };
}

const ChannelsView = () => {
  const [list, setList] = useState<Channel[] | null>(null), [seen, setSeen] = useState(0), [error, setError] = useState("");
  useEffect(() => { creatorApi<{ channels: Channel[] }>("/channels").then((r) => setList(r.channels), (e) => setError(e.message)); }, []);
  if (error) return <p className="msg err">{error}</p>;
  if (!list) return <p className="sub">Loading the channels...</p>;
  const c = list[seen];
  return (
    <>
      <div className="pick">{list.map((x, i) => <button key={x.id} type="button" className={i === seen ? "on" : ""} onClick={() => setSeen(i)}>{x.name}</button>)}</div>
      <p className="sub" style={{ marginBottom: 14 }}>
        {LANG[c.lang]}{c.subs != null ? `, ${c.subs.toLocaleString()} subscribers` : ""}, {c.views.toLocaleString()} views. {c.main ? "Videos here use our key link." : "Videos here use your link."}
      </p>
      {!c.up && <p className="msg err">YouTube says this channel is gone.</p>}
      <div className="grid">{c.videos.map((v) => (
        <a key={v.id} href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer">
          <img src={v.i} alt="" loading="lazy" /><b>{v.t}</b><small>{v.v.toLocaleString()} views, {day(v.at)}</small>
        </a>
      ))}</div>
    </>
  );
};

const CreatorPage = () => {
  const [session, setSession] = useState<Session | null>(null), [ready, setReady] = useState(false);
  const [me, setMe] = useState<Me | null>(null), [error, setError] = useState("");
  const [tab, setTab] = useState<"up" | "ch">("up");
  const [games, setGames] = useState<KeyGame[]>([]), [find, setFind] = useState(""), [game, setGame] = useState<KeyGame | null>(null);
  const [link, setLink] = useState<Link | null>(null), [edit, setEdit] = useState(false), [his, setHis] = useState(""), [linkErr, setLinkErr] = useState(""), [copied, setCopied] = useState(false);
  const [file, setFile] = useState<File | null>(null), [over, setOver] = useState(false), [music, setMusic] = useState<"us" | "him">("us");
  const [busy, setBusy] = useState(false), [pct, setPct] = useState(0), [msg, setMsg] = useState<{ t: string; c?: string } | null>(null);
  const [ownMsg, setOwnMsg] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    document.title = "Upload | COMBO_WICK";
    return () => subscription.unsubscribe();
  }, []);
  const email = session?.user?.email;
  const load = useCallback(() => creatorApi<Me>("/me").then((m) => { setMe(m); setError(""); }, (e) => setError(e.message)), []);
  useEffect(() => { if (email) load(); else setMe(null); }, [email, load]);
  const isCreator = !!me?.creator;
  useEffect(() => { if (isCreator) getKeyGames().then((g) => setGames(g.filter((x) => x.universe_id))); }, [isCreator]);
  useEffect(() => {
    if (!busy) return;
    const stay = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [busy]);

  const found = useMemo(() => {
    const f = find.trim().toLowerCase(), mine = new Set((me?.links || []).map((l) => l.universe_id));
    return games.filter((g) => !f || g.name.toLowerCase().includes(f)).sort((a, b) => Number(mine.has(b.universe_id!)) - Number(mine.has(a.universe_id!))).slice(0, 40);
  }, [games, find, me?.links]);

  const choose = async (g: KeyGame) => {
    setGame(g); setLinkErr(""); setEdit(false); setMsg(null); setLink(null); setHis("");
    try {
      const r = await creatorApi<{ link: Link }>("/link", { universe_id: g.universe_id, game_name: g.name });
      setLink(r.link); setHis(r.link.his_url || "");
    } catch (e: any) { setLinkErr(e.message); }
  };
  const saveLink = async () => {
    setLinkErr("");
    try {
      const r = await creatorApi<{ link: Link }>("/link", { universe_id: game!.universe_id, game_name: game!.name, his_url: his });
      setLink(r.link); setEdit(false);
    } catch (e: any) { setLinkErr(e.message); }
  };
  const copy = async () => {
    await navigator.clipboard.writeText(`https://go.combowick.com/${link!.our_code}`).catch(() => {});
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };
  const pick = (f?: File) => {
    if (!f) return;
    if (!/^video\//.test(f.type) && !/\.(mp4|mov|mkv)$/i.test(f.name)) { setMsg({ t: "That isn't a video. Choose an MP4 or MOV file.", c: "err" }); return; }
    if (f.size > MAX) { setMsg({ t: "That file is over 900 MB. Record in 1080p and try again.", c: "err" }); return; }
    setFile(f); setMsg(null);
  };

  const send = async () => {
    if (!file || !game) return;
    setBusy(true); setPct(0); setMsg({ t: "Reading your video..." });
    try {
      const duration = await videoDuration(file);
      if (duration < 60) throw new Error("That video is under a minute. Record 10 to 11 minutes.");
      const songs = music === "us" ? (await creatorApi<{ songs: Song[] }>("/songs")).songs : [];
      const getSong = async (id: string) => new Uint8Array(await (await creatorFetch("/song/" + id)).arrayBuffer());
      const parts = await cutVideo(file, duration, songs, getSong, (d, t) => {
        setPct((d / t) * 30); setMsg({ t: `Splitting your video, part ${Math.min(d + 1, t)} of ${t}. Keep this page open.` });
      });
      const start = await creatorApi<{ id: string; chunk: number; parts: string[] }>("/video", {
        universe_id: game.universe_id, music, duration, parts: parts.map((p) => ({ size: p.blob.size, seconds: p.seconds, song: p.song })),
      });
      const total = parts.reduce((a, p) => a + p.blob.size, 0);
      let sent = 0;
      for (let i = 0; i < parts.length; i++) {
        const b = parts[i].blob;
        for (let n = 0; n * start.chunk < b.size; n++) {
          const piece = b.slice(n * start.chunk, (n + 1) * start.chunk);
          await putPiece(`/part/${start.parts[i]}/${n}`, piece, (x) => {
            const p = (sent + x) / total;
            setPct(30 + p * 70); setMsg({ t: `Sending, ${Math.round(p * 100)}%. Keep this page open.` });
          });
          sent += piece.size;
        }
      }
      await creatorApi(`/video/${start.id}/done`, {});
      setFile(null); if (input.current) input.current.value = "";
      setMsg({ t: "Sent. We'll check it and post it for you.", c: "ok" }); load();
    } catch (e: any) { setMsg({ t: e?.message || "That didn't work. Try again.", c: "err" }); }
    setBusy(false);
  };

  const connect = async () => {
    setOwnMsg("");
    try {
      const r = await creatorApi<{ url: string }>("/connect-url");
      sessionStorage.setItem("cw_creator_connect", "1"); window.location.href = r.url;
    } catch (e: any) { setOwnMsg(e.message); }
  };
  const disconnect = async () => {
    if (!window.confirm("Disconnect your channel? Videos already posted stay up.")) return;
    try { await creatorApi("/disconnect", {}); load(); } catch (e: any) { setOwnMsg(e.message); }
  };
  const signIn = () => supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/creator`, queryParams: { prompt: "select_account" } } });
  const shell = (x: React.ReactNode) => <div className="cwc full"><div className="wrap"><div className="brand">COMBO_WICK</div>{x}</div></div>;

  if (!ready) return shell(<div className="card"><p className="sub">Loading...</p></div>);
  if (!session) return shell(<div className="card"><h1>Creator uploads</h1><p className="sub">Sign in with the Google account you gave us.</p><button className="main" type="button" onClick={signIn}>Continue with Google</button></div>);
  if (error && !me) return shell(<div className="card"><p className="msg err">{error}</p><button className="main" type="button" onClick={load}>Try again</button></div>);
  if (!me) return shell(<div className="card"><p className="sub">Loading...</p></div>);
  if (!me.creator) return shell(<div className="card"><h1>Not set up yet</h1><p className="sub">{email} isn't added for uploads. Tell us which Gmail you use and we'll add it.</p><button className="main" type="button" onClick={() => supabase.auth.signOut()}>Use another account</button></div>);

  const saved = !!link?.his_url && !edit;
  return shell(
    <>
      <div className="tabs">
        <button type="button" className={tab === "up" ? "on" : ""} onClick={() => setTab("up")}>Upload</button>
        <button type="button" className={tab === "ch" ? "on" : ""} onClick={() => setTab("ch")}>Channels</button>
      </div>
      {tab === "ch" && <div className="card"><h1>Channels</h1><p className="sub">See what's posted everywhere. You can look at videos here, but not change them.</p><ChannelsView /></div>}
      <div style={{ display: tab === "up" ? undefined : "none" }}>
        <div className="card">
          <h1>Upload a recording</h1>
          <p className="sub">Record 10 to 11 minutes, drop it here, done. We split it and write the title, description and comment.</p>
          <label className="lab" htmlFor="cw-game">Game</label>
          {game ? (
            <div className="box saved" style={{ marginTop: 0 }}>
              <b style={{ minWidth: 0, overflowWrap: "anywhere" }}>{game.name}</b>
              <button className="ghost" type="button" disabled={busy} onClick={() => { setGame(null); setLink(null); setMsg(null); }}>Change</button>
            </div>
          ) : (
            <>
              <input id="cw-game" type="text" placeholder="Search a game" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} />
              <div className="games">
                {found.map((g) => <button key={g.universe_id! + g.game_id} type="button" onClick={() => choose(g)}>{g.name}</button>)}
                {!found.length && <p className="sub" style={{ padding: "10px 14px" }}>{games.length ? "We don't have that game." : "Loading games..."}</p>}
              </div>
            </>
          )}
          {game && !saved && (
            <div className="box">
              <p>{link?.his_url ? "Change your link for this game. Videos already posted follow the new one." : "First video for this game. Set your link once and we reuse it every time."}</p>
              <span className="lab">1. Copy this and put it behind your BSTLAR link</span>
              <div className="row"><div className="mono">{link ? `go.combowick.com/${link.our_code}` : "..."}</div><button className="ghost" type="button" disabled={!link} onClick={copy}>{copied ? "Copied" : "Copy"}</button></div>
              <label className="lab" htmlFor="cw-his">2. Paste your BSTLAR link</label>
              <div className="row"><input id="cw-his" type="text" placeholder="bstlar.com/..." autoComplete="off" value={his} onChange={(e) => setHis(e.target.value)} /><button className="ghost" type="button" disabled={!link || !his.trim()} onClick={saveLink}>Save</button></div>
              {linkErr && <div className="msg err">{linkErr}</div>}
            </div>
          )}
          {game && saved && <div className="box saved"><span>Your link is saved: {link!.his_url!.replace("https://", "")}</span><button className="ghost" type="button" disabled={busy} onClick={() => setEdit(true)}>Change</button></div>}
          <span className="lab">Recording</span>
          <label className={"drop" + (over ? " on" : "")} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) pick(e.dataTransfer.files[0]); }}>
            <input ref={input} type="file" accept="video/*" disabled={busy} onChange={(e) => pick(e.target.files?.[0])} />
            {file ? <span><b>{file.name}</b><br />{(file.size / 1e6).toFixed(0)} MB, ready to send</span> : <span><b>Choose a video</b> or drop it here<br />MP4 or MOV, up to 900 MB</span>}
          </label>
          <span className="lab">Music</span>
          {([["us", "Add music for me", "Each part gets its own song."], ["him", "My video already has music", "We leave the sound alone. Use songs that are free to use."]] as const).map(([v, t, d]) => (
            <label key={v} className={"opt" + (music === v ? " on" : "")}><input type="radio" name="cw-music" checked={music === v} disabled={busy} onChange={() => setMusic(v)} /><span><b>{t}</b><small>{d}</small></span></label>
          ))}
          <button className="main" type="button" disabled={busy || !file || !saved} onClick={send}>{busy ? "Working..." : "Send video"}</button>
          {busy && <div className="bar"><i style={{ width: `${pct}%` }} /></div>}
          {msg ? <div className={"msg " + (msg.c || "")} role="status">{msg.t}</div> : file && !saved && <div className="msg">{game ? "Save your BSTLAR link for this game, then you can send it." : "Pick the game, then you can send it."}</div>}
        </div>
        <div className="card">
          <h2>Your videos</h2>
          {me.videos.length ? me.videos.map((v, i) => {
            const s = state(v);
            return <div key={v.id} className={"item" + (i ? "" : " first")}><div><b>{v.game_name}</b><small>{s.text}</small></div><span className={"tag " + s.cls}>{s.tag}</span></div>;
          }) : <p className="sub">Nothing yet. Your videos show up here after you send them.</p>}
        </div>
        <div className="card">
          <h2>Your own channel</h2>
          <div className="item first">
            <div><b>{me.creator.own || me.creator.name}</b><small>{me.creator.own ? "Connected. It gets its own part of each recording. Your other videos are never touched." : "Want it posted there too? You sign in with Google yourself and can disconnect any time."}</small></div>
            <button className="ghost" type="button" onClick={me.creator.own ? disconnect : connect}>{me.creator.own ? "Disconnect" : "Connect"}</button>
          </div>
          {ownMsg && <div className="msg err">{ownMsg}</div>}
        </div>
        <div className="card">
          <h2>Recording tips</h2>
          <ul className="tips">
            <li>Keep the COMBO_WICK hub open so people can see it.</li>
            <li>Turn on different features and play normally.</li>
            <li>No voice needed. Turn game chat off.</li>
            <li>Record in 1080p as MP4. A 10 minute recording makes {partCount(600)} short videos.</li>
            <li>Don't post this recording anywhere else. Your channel gets its own part of it.</li>
          </ul>
        </div>
        <p className="sub" style={{ textAlign: "center" }}>{email} <button type="button" style={{ textDecoration: "underline" }} onClick={() => supabase.auth.signOut()}>Sign out</button></p>
      </div>
    </>,
  );
};

export default CreatorPage;
