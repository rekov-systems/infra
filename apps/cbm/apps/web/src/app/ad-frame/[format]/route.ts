type AdFrameConfig =
  | { kind: "iframe"; width: number; height: number; key: string; src: string }
  | { kind: "native"; width: number; height: number; containerId: string; src: string };

const frames: Record<string, AdFrameConfig> = {
  "leaderboard.html": { kind: "iframe", width: 728, height: 90, key: "8f46bb5ee90b027497c19ac29801c16b", src: "https://bauval.org/22/8f46bb5ee90b027497c19ac29801c16b" },
  "rectangle.html": { kind: "iframe", width: 300, height: 250, key: "ba1986d4465a5b5124c55e5c7a08a2b6", src: "https://bauval.org/22/ba1986d4465a5b5124c55e5c7a08a2b6" },
  "mobile.html": { kind: "iframe", width: 320, height: 50, key: "36a12d072a67d3555ba8ec2b309d8134", src: "https://bauval.org/22/36a12d072a67d3555ba8ec2b309d8134" },
  "wide.html": { kind: "iframe", width: 468, height: 60, key: "318b7b769a93a7891c205c7f4da76fbf", src: "https://bauval.org/22/318b7b769a93a7891c205c7f4da76fbf" },
  "rail.html": { kind: "iframe", width: 160, height: 600, key: "b7139d736f6bef493974d0951056f5b0", src: "https://bauval.org/22/b7139d736f6bef493974d0951056f5b0" },
  "shortRail.html": { kind: "iframe", width: 160, height: 300, key: "606eb0d7e0f98ea29c83435d61cf0294", src: "https://bauval.org/22/606eb0d7e0f98ea29c83435d61cf0294" },
  "native.html": { kind: "native", width: 728, height: 300, containerId: "container-2938d81e9c859ac0e72d4216ca18db9e", src: "https://bauval.org/21/2938d81e9c859ac0e72d4216ca18db9e" },
};

function documentFor(frame: AdFrameConfig) {
  const payload = frame.kind === "native"
    ? `<script async fetchpriority="high" data-cfasync="false" src="${frame.src}"></script><div id="${frame.containerId}"></div>`
    : `<script>var atOptions={key:"${frame.key}",format:"iframe",height:${frame.height},width:${frame.width},params:{}};</script><script data-cfasync="false" src="${frame.src}"></script>`;
  const filledExpression = frame.kind === "native"
    ? `!!(document.getElementById("${frame.containerId}")?.children.length)`
    : `!!document.querySelector("iframe, img, ins")`;

  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;padding:0;overflow:hidden}body{width:${frame.width}px;height:${frame.height}px}</style></head>
<body>${payload}<script>
let attempts=0;
const watcher=setInterval(()=>{
  attempts++;
  if(${filledExpression}){parent.postMessage({type:"cbm-ad-state",filled:true},"*");clearInterval(watcher);return;}
  if(attempts>=40){parent.postMessage({type:"cbm-ad-state",filled:false},"*");clearInterval(watcher);}
},250);
</script></body></html>`;
}

export async function GET(_request: Request, context: { params: Promise<{ format: string }> }) {
  const { format } = await context.params;
  const frame = frames[format];
  if (!frame) return new Response("Not found", { status: 404 });
  return new Response(documentFor(frame), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
