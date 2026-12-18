import { FFmpeg } from "./vendor/ffmpeg/index.js";
import { fetchFile, toBlobURL } from "./vendor/util/index.js";

const $ = (id) => document.getElementById(id);
const fileInput = $("file"), drop = $("drop"), go = $("go"), bar = $("bar");
const statusEl = $("status"), result = $("result");

const ffmpeg = new FFmpeg();
let loaded = false;
let file = null;
let resultUrl = null;

const setStatus = (t) => (statusEl.textContent = t);

function pick(f) {
  if (!f) return;
  file = f;
  $("fileName").textContent = `${f.name} (${(f.size / 1048576).toFixed(1)} MB)`;
  go.disabled = false;
  result.classList.add("hidden");
}

fileInput.addEventListener("change", () => pick(fileInput.files[0]));
drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  pick(e.dataTransfer.files[0]);
});

ffmpeg.on("progress", ({ progress }) => {
  bar.value = Math.min(100, Math.max(0, Math.round(progress * 100)));
});

async function load() {
  if (loaded) return;
  setStatus("Loading converter (first time only, ~30 MB)...");
  await ffmpeg.load({
    coreURL: await toBlobURL("./vendor/core/ffmpeg-core.js", "text/javascript"),
    wasmURL: await toBlobURL("./vendor/core/ffmpeg-core.wasm", "application/wasm"),
  });
  loaded = true;
}

go.addEventListener("click", async () => {
  go.disabled = true;
  bar.value = 0;
  bar.classList.remove("hidden");
  result.classList.add("hidden");
  try {
    await load();
    setStatus("Reading video...");
    const ext = (file.name.match(/\.[^.]+$/) || [".mp4"])[0];
    const input = "input" + ext, output = "output.mp3";
    await ffmpeg.writeFile(input, await fetchFile(file));
    setStatus("Extracting audio...");
    const code = await ffmpeg.exec(["-i", input, "-vn", "-map", "a:0", "-c:a", "libmp3lame", "-b:a", $("bitrate").value, output]);
    if (code !== 0) throw new Error("This file has no audio track or an unsupported format.");
    const data = await ffmpeg.readFile(output);
    await ffmpeg.deleteFile(input);
    await ffmpeg.deleteFile(output);

    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(new Blob([data.buffer], { type: "audio/mpeg" }));
    const name = file.name.replace(/\.[^.]+$/, "") + ".mp3";
    result.innerHTML = "";
    const audio = Object.assign(document.createElement("audio"), { controls: true, src: resultUrl });
    const a = Object.assign(document.createElement("a"), { href: resultUrl, download: name, textContent: `Save ${name}` });
    result.append(audio, a);
    result.classList.remove("hidden");
    bar.value = 100;
    setStatus(`Done (${(data.length / 1048576).toFixed(1)} MB).`);
  } catch (e) {
    console.error(e);
    setStatus("Error: " + (e.message || e));
  } finally {
    go.disabled = false;
  }
});
