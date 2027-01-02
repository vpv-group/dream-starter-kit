import { useState } from "react";
import { WebView } from "react-native-webview";
import { useTheme } from "expo-router";

/**
 * Diagrams and formulas: the same Mermaid and KaTeX the web chat uses, drawn
 * in a small web view that opens nothing else. The hashes are of the files in
 * the npm packages; change them with the version.
 */
const PAGES = {
  mermaid: {
    head: `<script src="https://cdn.jsdelivr.net/npm/mermaid@11.17.2/dist/mermaid.min.js" integrity="sha384-EOXBFmc3gx5mb+vn0vPvvGqACToJD24hhacX5Yx+8NUUQrHIle/Qi5Bg9o3zKwW2" crossorigin="anonymous"></script>`,
    draw: `mermaid.initialize({startOnLoad:false,securityLevel:"strict",theme:DARK?"dark":"default"});
mermaid.render("drawing",SOURCE).then(function(r){box.innerHTML=r.svg;done()}).catch(fail);`,
  },
  math: {
    head: `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/katex.min.css" integrity="sha384-WwGtaC6ywCHxA5cstpj/3+xIZvTez8dq2IcBQaXRkenHZ7FVVq1ZROtURwfbtTlG" crossorigin="anonymous"><script src="https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/katex.min.js" integrity="sha384-a1WQdjRj162i159OYq041X6I4K8NenkrI09LlPmiHg0YOb7CR+wJOraXwK9abpnE" crossorigin="anonymous"></script>`,
    draw: `katex.render(SOURCE,box,{displayMode:true,throwOnError:true});document.fonts.ready.then(done);done();`,
  },
};

/** Text as a script literal that can't end the script it is in. */
export const scriptText = (text: string) =>
  JSON.stringify(text)
    .replaceAll("<", "\\u003c")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");

export function WebBlock({
  kind,
  source,
  onFailed,
}: {
  kind: keyof typeof PAGES;
  source: string;
  /** It couldn't be drawn (offline, or not valid): show the source. */
  onFailed: () => void;
}) {
  const { colors, dark } = useTheme();
  const [height, setHeight] = useState(kind === "math" ? 56 : 160);
  const page = PAGES[kind];
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;background:transparent;color:${String(colors.text)}}#box{overflow-x:auto;padding:2px}svg{max-width:100%;height:auto}</style>
${page.head}</head><body><div id="box"></div><script>
var box=document.getElementById("box"),DARK=${String(dark)},SOURCE=${scriptText(source)};
function post(m){window.ReactNativeWebView.postMessage(JSON.stringify(m))}
function done(){post({height:Math.ceil(box.getBoundingClientRect().height)})}
function fail(){post({failed:true})}
try{${page.draw}}catch(e){fail()}
</script></body></html>`;
  return (
    <WebView
      accessibilityLabel={kind === "math" ? `Formula: ${source}` : "Diagram"}
      originWhitelist={["*"]}
      source={{ html }}
      style={{ height, backgroundColor: "transparent" }}
      scrollEnabled={false}
      // Only the page itself: a link in a diagram goes nowhere.
      onShouldStartLoadWithRequest={({ url }) => url.startsWith("about:")}
      onError={onFailed}
      onMessage={({ nativeEvent }) => {
        const message = JSON.parse(nativeEvent.data) as {
          height?: number;
          failed?: boolean;
        };
        if (message.failed) onFailed();
        else if (message.height) setHeight(message.height);
      }}
    />
  );
}
