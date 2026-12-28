// Pictures, drawings and voices, made ready for the app.
const MAX_FILE = 3 << 20, RATE = 32000;

async function fileName(blob, ext) {
  const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('') + '.' + ext;
}

// Keeps the voice, cuts the silence round it, and brings it to one level.
function polish(x, rate) {
  const w = Math.round(rate / 100), n = Math.floor(x.length / w), e = [];
  let mean = 0;
  for (const v of x) mean += v;
  mean /= x.length || 1;
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < w; j++) s += (x[i * w + j] - mean) ** 2; e.push(Math.sqrt(s / w)); }
  const top = Math.max(0, ...e), quiet = [...e].sort((a, b) => a - b)[Math.floor(n * .1)] || 0;
  if (top < .004) throw new Error('الصوت واطي جدًا، قرّب من الميكروفون');
  const t = Math.min(top * .3, Math.max(top * .04, quiet * 2.5));
  let a = e.findIndex(v => v > t), b = n - 1;
  while (b > a && e[b] <= t) b--;
  a = Math.max(0, a - 6); b = Math.min(n - 1, b + 14);
  const y = Float32Array.from(x.subarray(a * w, (b + 1) * w), v => v - mean);
  const loud = e.slice(a, b + 1).filter(v => v > top * .1), rms = Math.sqrt(loud.reduce((s, v) => s + v * v, 0) / loud.length);
  const g = Math.min(.125 / rms, 20), f = Math.round(rate * .008);
  for (let i = 0; i < y.length; i++) {
    let v = y[i] * g;
    const m = Math.abs(v);
    if (m > .6) v = Math.sign(v) * (.6 + .32 * Math.tanh((m - .6) / .32));
    y[i] = v * Math.min(1, i / f, (y.length - 1 - i) / (f * 5));
  }
  return y;
}

function wav(x, rate) {
  const d = new DataView(new ArrayBuffer(44 + x.length * 2)), s = (o, t) => [...t].forEach((c, i) => d.setUint8(o + i, c.charCodeAt()));
  s(0, 'RIFF'); d.setUint32(4, 36 + x.length * 2, true); s(8, 'WAVEfmt '); d.setUint32(16, 16, true);
  d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, rate, true); d.setUint32(28, rate * 2, true);
  d.setUint16(32, 2, true); d.setUint16(34, 16, true); s(36, 'data'); d.setUint32(40, x.length * 2, true);
  x.forEach((v, i) => d.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return new Blob([d], { type: 'audio/wav' });
}

async function voice(blob) {
  const ctx = new OfflineAudioContext(1, RATE, RATE);
  let raw;
  try { raw = await ctx.decodeAudioData(await blob.arrayBuffer()); } catch { throw new Error('الملف ده مش صوت مفهوم'); }
  if (raw.duration > 60) throw new Error('الصوت طويل جدًا، خليه أقل من ١٥ ثانية');
  const mix = new OfflineAudioContext(1, Math.ceil(raw.duration * RATE), RATE), src = mix.createBufferSource();
  src.buffer = raw; src.connect(mix.destination); src.start();
  const y = polish((await mix.startRendering()).getChannelData(0), RATE);
  if (y.length > RATE * 15) throw new Error('الصوت طويل جدًا، خليه أقل من ١٥ ثانية');
  return { blob: wav(y, RATE), ext: 'wav', seconds: y.length / RATE };
}

class Recorder {
  async start(onLevel, onEnd) {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
    this.ctx = new AudioContext();
    const meter = this.ctx.createAnalyser(), data = new Float32Array(1024);
    this.ctx.createMediaStreamSource(this.stream).connect(meter);
    meter.fftSize = 1024;
    this.timer = setInterval(() => { meter.getFloatTimeDomainData(data); onLevel(Math.min(1, Math.sqrt(data.reduce((s, v) => s + v * v, 0) / 1024) * 6)); }, 80);
    const parts = [];
    this.rec = new MediaRecorder(this.stream);
    this.rec.ondataavailable = e => parts.push(e.data);
    this.done = new Promise(ok => { this.rec.onstop = () => { this.close(); ok(new Blob(parts, { type: this.rec.mimeType })); }; });
    this.rec.start();
    this.limit = setTimeout(onEnd, 12000);
  }
  stop() { if (this.rec?.state === 'recording') this.rec.stop(); return this.done; }
  close() { clearInterval(this.timer); clearTimeout(this.limit); this.stream?.getTracks().forEach(t => t.stop()); this.ctx?.close().catch(() => {}); this.ctx = null; }
}

// A drawing must be square, small, and carry nothing from outside.
async function drawing(blob) {
  let j;
  try { j = JSON.parse(await blob.text()); } catch { throw new Error('ملف الحركة مش سليم'); }
  if (!Array.isArray(j?.layers) || !j.w || !j.fr || !(j.op > j.ip)) throw new Error('الملف ده مش Lottie');
  if (j.w !== j.h) throw new Error('الرسمة لازم تكون مربعة');
  if ((j.assets || []).some(a => a.p || a.u)) throw new Error('الرسمة فيها صور خارجية، احفظها رسم فيكتور بس');
  if ((j.op - j.ip) / j.fr > 10) throw new Error('الحركة أطول من ١٠ ثواني');
  if (blob.size > MAX_FILE) throw new Error('الملف أكبر من ٣ ميجا');
  return { blob, ext: 'json' };
}

const jpeg = canvas => new Promise((ok, no) => canvas.toBlob(b => (b ? ok({ blob: b, ext: 'jpg' }) : no(new Error('الصورة ما اتحفظتش'))), 'image/jpeg', .86));
