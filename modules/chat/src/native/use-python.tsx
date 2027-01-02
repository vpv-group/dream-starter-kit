import { useRef, useState } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";

import { scriptText } from "./web-block";

export interface PythonOutput {
  type: "text" | "image";
  value: string;
}

export interface PythonRun {
  status: "loading" | "running" | "done" | "failed";
  outputs: PythonOutput[];
}

const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.23.4/full/";

/** Makes plt.show() print the picture, as the web's code runner does. */
const MATPLOTLIB = `
import io, base64
import matplotlib
matplotlib.use('agg')
from matplotlib import pyplot as plt
plt.clf()
plt.close('all')
def _show(*args, **kwargs):
    if plt.gcf().get_size_inches().prod() * plt.gcf().dpi ** 2 > 25_000_000:
        print("Warning: Plot size too large, reducing quality")
        plt.gcf().set_dpi(100)
    buf = io.BytesIO()
    plt.savefig(buf, format='png')
    print('data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode('utf-8'))
    plt.clf()
    plt.close('all')
plt.show = _show
`;

const page = (code: string) => `<!doctype html><html><head>
<script src="${PYODIDE}pyodide.js"></script></head><body><script>
function post(m){window.ReactNativeWebView.postMessage(JSON.stringify(m))}
function out(t){post({output:{type:t.indexOf("data:image/png;base64")===0?"image":"text",value:t}})}
(async function(){try{
var code=${scriptText(code)};
var py=await loadPyodide({indexURL:"${PYODIDE}"});
py.setStdout({batched:out});
await py.loadPackagesFromImports(code,{messageCallback:function(){}});
if(code.indexOf("matplotlib")>=0||code.indexOf("plt.")>=0)await py.runPythonAsync(${scriptText(MATPLOTLIB)});
post({status:"running"});
await py.runPythonAsync(code);
post({status:"done"});
}catch(e){out(String(e&&e.message||e));post({status:"failed"})}})();
</script></body></html>`;

interface Message {
  status?: PythonRun["status"];
  output?: PythonOutput;
}

/**
 * Runs Python on the phone, in a web view that isn't shown, with the same
 * Pyodide as the web chat. `runner` has to be on screen while it runs.
 */
export function usePython() {
  const [run, setRun] = useState<PythonRun | null>(null);
  const [job, setJob] = useState<{ id: number; html: string } | null>(null);
  const nextId = useRef(0);

  function end() {
    setJob(null);
    setRun(null);
  }

  return {
    run,
    busy: run?.status === "loading" || run?.status === "running",
    start(code: string) {
      nextId.current += 1;
      setRun({ status: "loading", outputs: [] });
      setJob({ id: nextId.current, html: page(code) });
    },
    /** Stops a run that is still going, and clears what it wrote. */
    clear: end,
    runner: job ? (
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
      >
        <WebView
          key={job.id}
          originWhitelist={["*"]}
          source={{ html: job.html }}
          onShouldStartLoadWithRequest={({ url }) => url.startsWith("about:")}
          onContentProcessDidTerminate={() => {
            setJob(null);
            setRun({
              status: "failed",
              outputs: [
                { type: "text", value: "The code used too much memory." },
              ],
            });
          }}
          onMessage={({ nativeEvent }) => {
            const { status, output } = JSON.parse(nativeEvent.data) as Message;
            if (output) {
              setRun(
                (now) => now && { ...now, outputs: [...now.outputs, output] },
              );
            }
            if (status) {
              setRun((now) => now && { ...now, status });
              if (status === "done" || status === "failed") setJob(null);
            }
          }}
        />
      </View>
    ) : null,
  };
}
