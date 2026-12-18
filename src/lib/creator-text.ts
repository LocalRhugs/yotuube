/** Title, description and first comment for each channel, in its own language. {link} is filled in by the server. */
export const LANG: Record<string, string> = { en: "English", ko: "Korean", es: "Spanish", th: "Thai", vi: "Vietnamese", id: "Indonesian", pt: "Portuguese", ru: "Russian" };
export interface PartText { title: string; description: string; comment: string }
interface Words { name: (g: string, local: string) => string; title: [string, string]; get: string; what: string; free: string; works: string; cGet: string; cFree: string; cErr: string }

const latin = (g: string) => g;
const both = (g: string, l: string) => (l && l.toLowerCase() !== g.toLowerCase() ? `${l} ${g}` : g);

const W: Record<string, Words> = {
  en: { name: latin, title: ["BEST {g} Script (Free) - {f} | Mobile", "BEST {g} Script - {f} (Free) | PC + Mobile"], get: "Get the {g} script:", what: "What it does:", free: "Free session, no payment needed.", works: "Works on mobile and PC.", cGet: "Get the script:", cFree: "Free session. Only works through this link.", cErr: "Reply if you get any errors." },
  ko: { name: both, title: ["BEST [무료] {g} 스크립트 - {f} | 모바일", "BEST {g} 핵 스크립트 (무료) - {f} | 모바일"], get: "{g} 스크립트 받기:", what: "기능:", free: "무료 세션, 결제 필요 없음.", works: "모바일과 PC에서 작동합니다.", cGet: "스크립트 받기:", cFree: "무료 세션입니다. 이 링크로만 작동합니다.", cErr: "오류가 나면 댓글 남겨주세요." },
  es: { name: latin, title: ["BEST Script de {g} (Gratis) - {f} | Móvil", "BEST {g} Script Gratis - {f} | Móvil y PC"], get: "Consigue el script de {g}:", what: "Qué hace:", free: "Sesión gratis, sin pagar.", works: "Funciona en móvil y PC.", cGet: "Consigue el script:", cFree: "Sesión gratis. Solo funciona con este enlace.", cErr: "Responde si te sale algún error." },
  th: { name: latin, title: ["BEST สคริปต์ {g} (ฟรี) - {f} | มือถือ", "BEST {g} สคริปต์ฟรี - {f} | มือถือ"], get: "รับสคริปต์ {g}:", what: "ทำอะไรได้บ้าง:", free: "เล่นฟรี ไม่ต้องจ่ายเงิน", works: "ใช้ได้ทั้งมือถือและ PC", cGet: "รับสคริปต์:", cFree: "ใช้ฟรี ใช้ได้ผ่านลิงก์นี้เท่านั้น", cErr: "ถ้าเจอข้อผิดพลาด ตอบคอมเมนต์ได้เลย" },
  vi: { name: latin, title: ["BEST Script {g} (Miễn Phí) - {f} | Điện thoại", "BEST {g} Script Miễn Phí - {f} | Điện thoại"], get: "Lấy script {g}:", what: "Tính năng:", free: "Phiên miễn phí, không cần trả tiền.", works: "Chạy được trên điện thoại và PC.", cGet: "Lấy script:", cFree: "Phiên miễn phí. Chỉ hoạt động qua link này.", cErr: "Bị lỗi thì trả lời bình luận này nhé." },
  id: { name: latin, title: ["BEST Script {g} (Gratis) - {f} | HP", "BEST {g} Script Gratis - {f} | HP dan PC"], get: "Ambil script {g}:", what: "Fiturnya:", free: "Sesi gratis, tidak perlu bayar.", works: "Bisa di HP dan PC.", cGet: "Ambil scriptnya:", cFree: "Sesi gratis. Hanya bisa lewat link ini.", cErr: "Balas komentar ini kalau ada error." },
  pt: { name: latin, title: ["BEST Script de {g} (Grátis) - {f} | Celular", "BEST {g} Script Grátis - {f} | Celular e PC"], get: "Pegue o script de {g}:", what: "O que ele faz:", free: "Sessão grátis, sem pagar nada.", works: "Funciona no celular e no PC.", cGet: "Pegue o script:", cFree: "Sessão grátis. Só funciona por este link.", cErr: "Responda se der algum erro." },
  ru: { name: latin, title: ["BEST Скрипт {g} (Бесплатно) - {f} | Телефон", "BEST {g} Скрипт Бесплатно - {f} | Телефон и ПК"], get: "Скачать скрипт {g}:", what: "Что он делает:", free: "Бесплатная сессия, платить не нужно.", works: "Работает на телефоне и ПК.", cGet: "Скачать скрипт:", cFree: "Бесплатная сессия. Работает только по этой ссылке.", cErr: "Напишите в ответ, если есть ошибка." },
};
const KEY_NOTE = "Pick your game, get your key and paste it in the hub.";

export const cleanGame = (n: string) => n.replace(/\[[^\]]*\]|\([^)]*\)/g, " ").replace(/[^\p{L}\p{N}\s'+:!&.-]/gu, " ").replace(/\s+/g, " ").trim() || n.trim();
export const splitFeatures = (s: string) => s.split(/[,\n،、]+/).map((x) => x.trim()).filter(Boolean).slice(0, 6);

export function buildText(o: { lang: string; game: string; localGame?: string; features: string[]; turn: number; main?: boolean; credit?: string | null }): PartText {
  const w = W[o.lang] || W.en;
  const name = w.name(o.game, (o.localGame || "").trim());
  // every channel leads with a different feature, so no two titles are the same list
  const n = o.features.length;
  const list = o.features.map((_, i) => o.features[(i + o.turn) % n]);
  const pattern = o.main ? "BEST {g} Script - {f} | Mobile" : w.title[o.turn % 2];
  const make = (k: number, g: string) => pattern.replace("{g}", () => g).replace("{f}", () => list.slice(0, k).join(", "));
  let title = "";
  for (const g of [name, o.game]) { for (let k = Math.min(3, n); k >= 1; k--) { title = make(k, g); if (title.length <= 100) break; } if (title.length <= 100) break; }
  if (title.length > 100) title = title.slice(0, 100).trim();
  const tag = "#" + o.game.replace(/[^\p{L}\p{N}]/gu, "");
  const description = [
    `${w.get.replace("{g}", () => name)} {link}`, "", w.what, ...list.map((f) => `- ${f}`), "",
    ...(o.main ? [] : [w.free]), w.works, ...(o.credit ? ["", o.credit] : []), "", `#Roblox #RobloxScript ${tag}`,
  ].join("\n");
  const comment = [`${w.cGet} {link}`, o.main ? KEY_NOTE : w.cFree, w.cErr].join("\n");
  return { title, description, comment };
}
