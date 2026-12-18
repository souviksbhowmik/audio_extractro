// Standalone video -> MP3. Classic scripts only, so it works from file:// with no server.
// Uses the browser's own decoder (Web Audio) + lamejs for MP3 encoding.
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var fileInput = $("file"), drop = $("drop"), go = $("go"), bar = $("bar");
  var statusEl = $("status"), result = $("result");
  var file = null, resultUrl = null;

  function setStatus(t) { statusEl.textContent = t; }
  function tick() { return new Promise(function (r) { setTimeout(r, 0); }); }

  function pick(f) {
    if (!f) return;
    file = f;
    $("fileName").textContent = f.name + " (" + (f.size / 1048576).toFixed(1) + " MB)";
    go.disabled = false;
    result.classList.add("hidden");
  }

  fileInput.addEventListener("change", function () { pick(fileInput.files[0]); });
  drop.addEventListener("dragover", function (e) { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", function () { drop.classList.remove("over"); });
  drop.addEventListener("drop", function (e) {
    e.preventDefault();
    drop.classList.remove("over");
    pick(e.dataTransfer.files[0]);
  });

  function makeContext() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error("Web Audio is not supported in this browser.");
    try { return new AC({ sampleRate: 44100 }); } catch (e) { return new AC(); }
  }

  // Safari (older) only supports the callback form of decodeAudioData.
  function decode(ctx, buf) {
    return new Promise(function (resolve, reject) {
      var p = ctx.decodeAudioData(buf, resolve, reject);
      if (p && p.catch) p.catch(reject);
    });
  }

  function toInt16(f32) {
    var out = new Int16Array(f32.length);
    for (var i = 0; i < f32.length; i++) {
      var s = Math.max(-1, Math.min(1, f32[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  async function encode(audio, kbps) {
    var channels = Math.min(audio.numberOfChannels, 2);
    var left = toInt16(audio.getChannelData(0));
    var right = channels === 2 ? toInt16(audio.getChannelData(1)) : null;
    var enc = new lamejs.Mp3Encoder(channels, audio.sampleRate, kbps);
    var parts = [], block = 1152 * 20, total = left.length;
    for (var i = 0; i < total; i += block) {
      var l = left.subarray(i, i + block);
      var chunk = channels === 2 ? enc.encodeBuffer(l, right.subarray(i, i + block)) : enc.encodeBuffer(l);
      if (chunk.length) parts.push(new Int8Array(chunk));
      if ((i / block) % 25 === 0) { bar.value = Math.round((i / total) * 100); await tick(); }
    }
    var end = enc.flush();
    if (end.length) parts.push(new Int8Array(end));
    return new Blob(parts, { type: "audio/mpeg" });
  }

  go.addEventListener("click", async function () {
    go.disabled = true;
    bar.value = 0;
    bar.classList.remove("hidden");
    result.classList.add("hidden");
    var ctx;
    try {
      setStatus("Reading file...");
      await tick();
      var buf = await file.arrayBuffer();
      setStatus("Decoding audio...");
      await tick();
      ctx = makeContext();
      var audio;
      try { audio = await decode(ctx, buf); }
      catch (e) { throw new Error("Your browser can't decode this file's audio. Try MP4/WebM/MOV, or use the server version (supports MKV/AVI)."); }
      buf = null;
      setStatus("Encoding MP3...");
      var blob = await encode(audio, parseInt($("bitrate").value, 10));

      if (resultUrl) URL.revokeObjectURL(resultUrl);
      resultUrl = URL.createObjectURL(blob);
      var name = file.name.replace(/\.[^.]+$/, "") + ".mp3";
      result.innerHTML = "";
      var player = document.createElement("audio");
      player.controls = true; player.src = resultUrl;
      var a = document.createElement("a");
      a.href = resultUrl; a.download = name; a.textContent = "Save " + name;
      result.appendChild(player); result.appendChild(a);
      result.classList.remove("hidden");
      bar.value = 100;
      setStatus("Done (" + (blob.size / 1048576).toFixed(1) + " MB).");
    } catch (e) {
      console.error(e);
      setStatus("Error: " + (e.message || e));
    } finally {
      if (ctx && ctx.close) ctx.close();
      go.disabled = false;
    }
  });
})();
