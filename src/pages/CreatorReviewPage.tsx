import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { creatorApi, creatorFetch } from "@/lib/creator-api";
import { translateText } from "@/lib/smart-link-api";
import { buildText, cleanGame, LANG, splitFeatures, type PartText } from "@/lib/creator-text";
import "@/styles/creator.css";

interface Part { id: string; idx: number; seconds: number; size: number; song: string | null; status: string }
interface Waiting { id: string; game_name: string; universe_id: string; music: string; duration: number; sent_at: string; creator_id: string; creators: { name: string; own_token_id: string | null }; creator_parts: Part[] }
interface RecentPart { id: string; idx: number; status: string; channel: string | null; title: string | null; upload_at: string | null; publish_at: string | null; yt_id: string | null; error: string | null }
interface Recent { id: string; game_name: string; universe_id: string; status: string; reason: string | null; features: string | null; creators: { name: string }; creator_parts: RecentPart[] }
interface Chan { name: string; lang: string; main: boolean; token_id: string | null; own?: boolean; creator_id?: string }
interface Data { creators: { id: string; email: string; name: string; active: boolean }[]; waiting: Waiting[]; recent: Recent[]; channels: Chan[]; own: Chan[] }

const when = (d: string) => new Date(d).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const REASONS = ["Our hub isn't in the video", "The video is too short", "Something private is showing", "The script wasn't working"];

const Review = ({ v, data, broken, reload }: { v: Waiting; data: Data; broken: Set<string>; reload: () => void }) => {
  const parts = useMemo(() => [...v.creator_parts].sort((a, b) => a.idx - b.idx), [v]);
  const chans = useMemo(() => [...data.channels, ...data.own.filter((c) => c.creator_id === v.creator_id)], [data, v]);
  const last = data.recent.find((r) => r.universe_id === v.universe_id && r.features)?.features || "";
  const [on, setOn] = useState<string[]>(() => chans.filter((c) => c.token_id && !broken.has(c.token_id)).slice(0, parts.length).map((c) => c.token_id!));
  const [seen, setSeen] = useState(-1), [src, setSrc] = useState<Record<number, string>>({}), [playMsg, setPlayMsg] = useState("");
  const urls = useRef<string[]>([]);
  const [game, setGame] = useState(cleanGame(v.game_name)), [features, setFeatures] = useState(last), [perDay, setPerDay] = useState(1);
  const [texts, setTexts] = useState<Record<string, PartText> | null>(null), [show, setShow] = useState("");
  const [busy, setBusy] = useState(""), [error, setError] = useState(""), [back, setBack] = useState(false), [reason, setReason] = useState(REASONS[0]);
  const picked = chans.filter((c) => c.token_id && on.includes(c.token_id));

  useEffect(() => { const u = urls.current; return () => u.forEach((x) => URL.revokeObjectURL(x)); }, []);
  const play = async (i: number) => {
    setSeen(i); setPlayMsg("");
    if (src[i]) return;
    setPlayMsg("Loading this part...");
    try {
      const b = await (await creatorFetch("/admin/part/" + parts[i].id)).blob(), u = URL.createObjectURL(b);
      urls.current.push(u); setSrc((s) => ({ ...s, [i]: u })); setPlayMsg("");
    } catch (e: any) { setPlayMsg(e.message); }
  };
  const write = async () => {
    const f = splitFeatures(features);
    if (!f.length) { setError("Type at least one feature first."); return; }
    setBusy("Writing the titles..."); setError("");
    let korean = "";
    if (picked.some((c) => c.lang === "ko")) {
      const r = await translateText(game, "ko", "en");
      if (r.success && r.translatedText && r.translatedText.length < 40) korean = r.translatedText.trim();
    }
    const out: Record<string, PartText> = {};
    picked.forEach((c, i) => { out[c.token_id!] = buildText({ lang: c.lang, game, localGame: c.lang === "ko" ? korean : "", features: f, turn: i, main: c.main, credit: parts[i].song }); });
    setTexts(out); setShow(picked[0].token_id!); setBusy("");
  };
  const approve = async () => {
    setBusy("Approving..."); setError("");
    try {
      await creatorApi("/admin/approve", { id: v.id, per_day: perDay, features: splitFeatures(features).join(", "), items: picked.map((c, i) => ({ part_id: parts[i].id, token_id: c.token_id, lang: c.lang, ...texts![c.token_id!] })) });
      reload();
    } catch (e: any) { setError(e.message); setBusy(""); }
  };
  const sendBack = async () => {
    setBusy("Sending back...");
    try { await creatorApi("/admin/back", { id: v.id, reason }); reload(); } catch (e: any) { setError(e.message); setBusy(""); }
  };
  const edit = (k: keyof PartText, val: string) => setTexts((t) => ({ ...t!, [show]: { ...t![show], [k]: val } }));
  const toggle = (c: Chan, yes: boolean) => { setTexts(null); setOn((o) => (yes ? [...o, c.token_id!] : o.filter((x) => x !== c.token_id))); };
  const cur = texts?.[show];

  return (
    <div className="card">
      <h1>{v.game_name}</h1>
      <p className="sub">
        From {v.creators.name}, sent {when(v.sent_at)}. {Math.round(v.duration / 60)} minutes, split into {parts.length} {parts.length === 1 ? "part" : "parts"}. {v.music === "him" ? "The music is already in the video." : "We added a different song to each part."}
      </p>
      <div className="pick">{parts.map((p, i) => <button key={p.id} type="button" className={i === seen ? "on" : ""} onClick={() => play(i)}>Part {i + 1}</button>)}</div>
      {src[seen] ? <video key={seen} src={src[seen]} controls autoPlay /> : <p className="sub">{playMsg || "Press a part to watch it. Check our hub is in it."}</p>}
      <span className="lab">Where it posts. Each channel gets its own part</span>
      {chans.map((c) => {
        const i = picked.indexOf(c), bad = !c.token_id || broken.has(c.token_id);
        return (
          <label key={c.name + c.lang} className="ch">
            <input type="checkbox" checked={i >= 0} disabled={bad || !!busy || (i < 0 && picked.length >= parts.length)} onChange={(e) => toggle(c, e.target.checked)} />
            <div><b>{c.name}</b><small className={bad ? "err" : ""}>{bad ? "Signed out. Connect it again in Settings first" : `${c.own ? "His own channel" : LANG[c.lang]}, ${c.main ? "key link" : "his link"}`}</small></div>
            {i >= 0 && <time>Part {i + 1}</time>}
          </label>
        );
      })}
      <label className="lab" htmlFor={"g" + v.id}>Game name in the title</label>
      <input id={"g" + v.id} type="text" value={game} onChange={(e) => { setGame(e.target.value); setTexts(null); }} />
      <label className="lab" htmlFor={"f" + v.id}>Features, 3 to 6, with commas between them</label>
      <input id={"f" + v.id} type="text" placeholder="Auto Farm, Kill Aura, ESP" value={features} onChange={(e) => { setFeatures(e.target.value); setTexts(null); }} />
      <label className="lab" htmlFor={"d" + v.id}>How fast</label>
      <select id={"d" + v.id} value={perDay} onChange={(e) => setPerDay(+e.target.value)}>
        <option value={1}>1 channel a day (safest)</option><option value={2}>2 channels a day</option><option value={3}>3 channels a day</option>
      </select>
      {cur && (
        <>
          <div className="pick" style={{ marginTop: 20 }}>{picked.map((c) => <button key={c.token_id!} type="button" className={show === c.token_id ? "on" : ""} onClick={() => setShow(c.token_id!)}>{c.name}</button>)}</div>
          <label className="lab" htmlFor={"t" + v.id}>Title, {cur.title.length} of 100 letters</label>
          <input id={"t" + v.id} type="text" maxLength={100} value={cur.title} onChange={(e) => edit("title", e.target.value)} />
          <label className="lab" htmlFor={"x" + v.id}>Description. {"{link}"} becomes the real link</label>
          <textarea id={"x" + v.id} value={cur.description} onChange={(e) => edit("description", e.target.value)} />
          <label className="lab" htmlFor={"c" + v.id}>First comment, posted for you. You pin it on YouTube</label>
          <textarea id={"c" + v.id} className="low" value={cur.comment} onChange={(e) => edit("comment", e.target.value)} />
        </>
      )}
      {error && <div className="msg err">{error}</div>}
      <div className="two">
        {texts
          ? <button className="main" type="button" disabled={!!busy || !picked.length} onClick={approve}>{busy || `Approve for ${picked.length} ${picked.length === 1 ? "channel" : "channels"}`}</button>
          : <button className="main" type="button" disabled={!!busy || !picked.length} onClick={write}>{busy || "Write the titles"}</button>}
        <button className="ghost" type="button" disabled={!!busy} onClick={() => setBack(!back)}>Send back</button>
      </div>
      {back && (
        <>
          <label className="lab" htmlFor={"r" + v.id}>Why? {v.creators.name} will see this</label>
          <select id={"r" + v.id} value={reason} onChange={(e) => setReason(e.target.value)}>{REASONS.map((r) => <option key={r}>{r}</option>)}</select>
          <button className="main" type="button" disabled={!!busy} onClick={sendBack}>Send it back</button>
        </>
      )}
    </div>
  );
};

const partText = (p: RecentPart) => {
  if (p.error) return p.error;
  const t = when(p.publish_at!);
  if (!p.yt_id) return `Goes public ${t}`;
  return Date.parse(p.publish_at!) < Date.now() ? `Posted ${t}` : `Uploaded, goes public ${t}`;
};

const CreatorReviewPage = () => {
  const [data, setData] = useState<Data | null>(null), [broken, setBroken] = useState<Set<string> | null>(null), [error, setError] = useState("");
  const [name, setName] = useState(""), [email, setEmail] = useState(""), [note, setNote] = useState("");
  const load = useCallback(() => creatorApi<Data>("/admin").then((d) => { setData(d); setError(""); }, (e) => setError(e.message)), []);
  useEffect(() => {
    load();
    creatorApi<{ broken: string[] }>("/admin/health").then((r) => setBroken(new Set(r.broken)), () => setBroken(new Set()));
  }, [load]);
  const run = (path: string, body: unknown) => creatorApi(path, body).then(load, (e) => setError(e.message));
  const add = async () => {
    setNote("");
    try { await creatorApi("/admin/creator", { name, email }); setName(""); setEmail(""); setNote("Added. Send them the link below."); load(); } catch (e: any) { setNote(e.message); }
  };

  if (!data || !broken) return <div className="cwc wide"><div className="wrap"><div className="card"><p className={error ? "msg err" : "sub"}>{error || "Loading..."}</p></div></div></div>;
  const dead = data.channels.filter((c) => !c.token_id || broken.has(c.token_id));
  return (
    <div className="cwc wide"><div className="wrap">
      {dead.length > 0 && (
        <div className="card"><h2>{dead.length} {dead.length === 1 ? "channel is" : "channels are"} signed out</h2><p className="sub">Nothing can post there until you connect them again in Settings: {dead.map((c) => c.name).join(", ")}.</p></div>
      )}
      {data.waiting.length
        ? data.waiting.map((v) => <Review key={v.id} v={v} data={data} broken={broken} reload={load} />)
        : <div className="card"><h1>Nothing to check</h1><p className="sub">New recordings show up here.</p></div>}
      {data.recent.length > 0 && (
        <div className="card">
          <h2>Approved and sent back</h2>
          {data.recent.map((r, n) => (
            <div key={r.id} style={{ marginTop: n ? 18 : 0 }}>
              <div className="item first"><div><b>{r.game_name}</b><small>{r.creators.name}{r.reason ? `. ${r.reason}` : ""}</small></div><span className={"tag " + (r.status === "approved" ? "g" : "r")}>{r.status === "approved" ? "Approved" : "Sent back"}</span></div>
              {r.creator_parts.filter((p) => p.channel).sort((a, b) => a.idx - b.idx).map((p) => (
                <div key={p.id} className="item">
                  <div><b>{p.channel}</b><small className={p.error ? "err" : ""}>{partText(p)}</small></div>
                  {p.yt_id
                    ? <a className="ghost" href={`https://www.youtube.com/watch?v=${p.yt_id}`} target="_blank" rel="noreferrer">Open</a>
                    : p.status === "failed" && <button className="ghost" type="button" onClick={() => run("/admin/retry", { part_id: p.id })}>Retry</button>}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      <div className="card">
        <h2>Creators</h2>
        {data.creators.map((c, i) => (
          <div key={c.id} className={"item" + (i ? "" : " first")}>
            <div><b>{c.name}</b><small>{c.email}. Can send videos and look at the channels, nothing else.</small></div>
            <button className="ghost" type="button" onClick={() => run("/admin/creator", { id: c.id, active: !c.active })}>{c.active ? "Turn off" : "Turn on"}</button>
          </div>
        ))}
        <label className="lab" htmlFor="cn">Add a creator</label>
        <div className="row">
          <input id="cn" type="text" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <input type="email" aria-label="Their Gmail" placeholder="Their Gmail" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="ghost" type="button" onClick={add}>Add</button>
        </div>
        {note && <div className="msg">{note}</div>}
        {error && <div className="msg err">{error}</div>}
        <span className="lab">Their page</span><div className="mono">{`${window.location.origin}/creator`}</div>
      </div>
    </div></div>
  );
};

export default CreatorReviewPage;
