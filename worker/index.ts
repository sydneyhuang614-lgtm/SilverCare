/** Cloudflare Worker entry point for the vinext-starter template. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  LINE_CHANNEL_ACCESS_TOKEN?: string;
  LINE_CHANNEL_SECRET?: string;
  LINE_RECIPIENT_USER_ID?: string;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if(url.pathname==="/api/care"){
      const reply=(status:number,data:unknown={})=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
      if(request.method!=="POST"||request.headers.get("Origin")!==url.origin)return reply(403);
      if(Number(request.headers.get("Content-Length"))>150000)return reply(413);
      const body=await request.json().catch(()=>null) as {token:string;action:string;payload:string;previous:string}|null;
      if(!body||typeof body.token!=="string"||!/^\w{64}$/.test(body.token))return reply(400);
      const id=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(body.token))),v=>v.toString(16).padStart(2,"0")).join("");
      const now=Date.now(),end=now+7*86400000;
      const db=env.DB;
      if(body.action==="read"){
        const row=await db.prepare("SELECT payload FROM care_rooms WHERE id=? AND expires>?").bind(id,now).first();
        return row?reply(200,row):reply(404);
      }
      if(body.action==="remove"){
        await db.prepare("DELETE FROM care_rooms WHERE id=?").bind(id).run();
        return reply(200);
      }
      if(typeof body.payload!=="string"||body.payload.length>70000)return reply(400);
      const stmt=body.action==="create"
        ?db.prepare("INSERT OR IGNORE INTO care_rooms(id,payload,expires) VALUES(?,?,?)").bind(id,body.payload,end)
        :body.action==="write"&&typeof body.previous==="string"
        ?db.prepare("UPDATE care_rooms SET payload=?,expires=? WHERE id=? AND payload=? AND expires>?").bind(body.payload,end,id,body.previous,now):null;
      if(!stmt)return reply(400);
      const result=await stmt.run();
      if(body.action==="create")ctx.waitUntil(db.prepare("DELETE FROM care_rooms WHERE expires<=?").bind(now).run());
      return reply(result.meta.changes?200:409);
    }

    if (url.pathname === "/api/family-message" && request.method === "GET") {
      const latest = await env.DB.prepare("SELECT message, created_at AS createdAt FROM family_messages ORDER BY id DESC LIMIT 1").first<{ message: string; createdAt: string }>();
      return Response.json({ ok: true, message: latest?.message ?? null, createdAt: latest?.createdAt ?? null }, { headers: { "Cache-Control": "no-store" } });
    }

    if (url.pathname === "/api/line/webhook" && request.method === "POST") {
      if (!env.LINE_CHANNEL_SECRET || !env.LINE_CHANNEL_ACCESS_TOKEN || !env.LINE_RECIPIENT_USER_ID) {
        return Response.json({ ok: false, reason: "not_configured" }, { status: 503 });
      }
      const rawBody = await request.text();
      const signature = request.headers.get("x-line-signature") ?? "";
      const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.LINE_CHANNEL_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
      let signatureBytes: Uint8Array;
      try { signatureBytes = Uint8Array.from(atob(signature), character => character.charCodeAt(0)); }
      catch { return Response.json({ ok: false }, { status: 401 }); }
      const valid = await crypto.subtle.verify("HMAC", key, signatureBytes, new TextEncoder().encode(rawBody));
      if (!valid) return Response.json({ ok: false }, { status: 401 });

      type LineEvent = { type?: string; replyToken?: string; source?: { userId?: string }; message?: { type?: string; text?: string } };
      let payload: { events?: LineEvent[] };
      try { payload = JSON.parse(rawBody); } catch { return Response.json({ ok: false }, { status: 400 }); }
      for (const event of payload.events ?? []) {
        if (event.type !== "message" || event.message?.type !== "text" || event.source?.userId !== env.LINE_RECIPIENT_USER_ID) continue;
        const text = event.message.text?.trim() ?? "";
        const match = text.match(/^留言[：:]\s*(.+)$/s);
        const message = match?.[1]?.trim().slice(0, 80) ?? "";
        const replyText = message
          ? "已經把留言放到暖日的陪伴卡了 ☀️"
          : text === "使用方式"
            ? "要把關心送到暖日，請輸入：\n留言：晚上我會打電話給您\n\n留言最多 80 個字，送出後約 15 秒會顯示在長輩端。"
            : text === "使用須知"
              ? "暖日是日常健康陪伴與家人關懷工具，不是醫療診斷或緊急救援服務。若長輩身體明顯不適或遇到緊急狀況，請立即聯絡家人、119 或醫療單位。"
              : "請輸入「留言：想對長輩說的話」，或使用下方選單查看說明。";
        if (message) await env.DB.prepare("INSERT INTO family_messages (message) VALUES (?)").bind(message).run();
        if (event.replyToken) {
          ctx.waitUntil(fetch("https://api.line.me/v2/bot/message/reply", {
            method: "POST",
            headers: { "Authorization": `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}`, "Content-Type": "application/json" },
            body: JSON.stringify({ replyToken: event.replyToken, messages: [{ type: "text", text: replyText }] }),
          }));
        }
      }
      return Response.json({ ok: true });
    }

    if (url.pathname === "/api/line/notify" && request.method === "POST") {
      const origin = request.headers.get("Origin");
      if (origin !== url.origin) return Response.json({ ok: false }, { status: 403 });
      if (!env.LINE_CHANNEL_ACCESS_TOKEN || !env.LINE_RECIPIENT_USER_ID) {
        return Response.json({ ok: false, reason: "not_configured" }, { status: 503 });
      }
      let payload: { type?: string; detail?: string };
      try { payload = await request.json(); } catch { return Response.json({ ok: false }, { status: 400 }); }
      const detail = typeof payload.detail === "string" ? payload.detail.slice(0, 80) : "";
      const message = payload.type === "safe"
        ? "暖日通知：媽媽今天已回報平安，請放心。"
        : payload.type === "help" && detail
          ? `暖日關懷通知：媽媽表示「${detail}」，請盡快關心她。`
          : "";
      if (!message) return Response.json({ ok: false }, { status: 400 });
      const lineResponse = await fetch("https://api.line.me/v2/bot/message/push", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ to: env.LINE_RECIPIENT_USER_ID, messages: [{ type: "text", text: message }] }),
      });
      return Response.json({ ok: lineResponse.ok }, { status: lineResponse.ok ? 200 : 502 });
    }

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(request, {
        fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        },
      }, allowedWidths);
    }

    return handler.fetch(request, env, ctx);
  },
};

export default worker;
