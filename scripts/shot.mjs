import fs from "node:fs";

// 通过 Chrome DevTools Protocol 截图，支持真实的移动端视口（390px）
// 用法：node scripts/shot.mjs <url> <out.png> [width] [height] [mobile:0|1] [dpr]
const [, , url, out, w = "390", h = "900", mobile = "1", dpr = "1"] = process.argv;
const BASE = process.env.CDP || "http://127.0.0.1:9333";

const target = (await (await fetch(`${BASE}/json/list`)).json()).find(
  (item) => item.type === "page",
);
if (!target) throw new Error("没有可用的页面目标");

const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0;
const pending = new Map();

ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  }
};

await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});

const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

await send("Page.enable");
await send("Network.enable");
if (process.env.COOKIE) {
  const [name, ...value] = process.env.COOKIE.split("=");
  await send("Network.setCookie", {
    name,
    value: value.join("="),
    url: new URL(url).origin,
  });
}
await send("Emulation.setDeviceMetricsOverride", {
  width: Number(w),
  height: Number(h),
  deviceScaleFactor: Number(dpr),
  mobile: mobile === "1",
});
await send("Page.navigate", { url });
const waitMs = Number(process.env.SHOT_WAIT || 4000);
await new Promise((resolve) => setTimeout(resolve, waitMs));

if (process.env.SHOT_CLICK) {
  await send("Runtime.evaluate", {
    expression: process.env.SHOT_CLICK,
    awaitPromise: true,
    returnByValue: true,
  });
  await new Promise((resolve) => setTimeout(resolve, 600));
}

const shot = await send("Page.captureScreenshot", {
  format: "png",
  fromSurface: true,
  captureBeyondViewport: false,
});
fs.writeFileSync(out, Buffer.from(shot.data, "base64"));
console.log(`saved ${out} (${w}x${h} mobile=${mobile === "1"})`);

ws.close();

if (process.env.CDP_CLOSE === "1") {
  try {
    const version = await (await fetch(`${BASE}/json/version`)).json();
    const browser = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve) => (browser.onopen = resolve));
    browser.send(JSON.stringify({ id: 1, method: "Browser.close" }));
  } catch {
    // ignore
  }
}
