// Use em todo contexto do Playwright: await context.addInitScript(browserClock())
import fs from "node:fs";
export const rehearsalNow = () => new Date(Date.now() + shiftSeconds() * 1000);
export const shiftSeconds = () =>
  Number(fs.readFileSync(new URL("./shift.txt", import.meta.url), "utf8")) || 0;
export const browserClock = () =>
  `(() => { const off=${"${D}"}, R=Date; globalThis.Date=new Proxy(R,{construct:(r,a,n)=>Reflect.construct(r,a.length?a:[r.now()+off],n),apply:(r)=>new r(r.now()+off).toString(),get:(r,k)=>k==="now"?()=>r.now()+off:Reflect.get(r,k)}); })()`.replace(
    "${D}",
    String(shiftSeconds() * 1000),
  );
