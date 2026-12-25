#!/usr/bin/env node
/**
 * Prepara los videos de las demos y los deja en public/media.
 * Necesita ffmpeg instalado. Se corre desde la raíz del repo.
 *
 * El reel de la demo, con los clips de Pexels guardados en crudos/:
 *   node scripts/videos.mjs demo
 *
 * Reel con otros clips: uno por capítulo, en orden.
 *   node scripts/videos.mjs reel crudos/salt.mp4 crudos/bus.mp4 crudos/shadow.mp4 crudos/tungsten.mp4
 *   Opciones:
 *     --segundos 5         cuánto dura cada clip
 *     --inicio 0,3,0,12    desde qué segundo tomar cada clip
 *     --musica tema.mp3    música de fondo (sin esto, el reel queda sin sonido)
 *     --nombre reel-v2     nombre de los archivos que genera
 *
 * El comparador de la demo, con el clip del desierto guardado en crudos/:
 *   node scripts/videos.mjs demo-grade
 *
 * Comparador con otro clip: de uno solo saca la versión plana y la del grade.
 *   node scripts/videos.mjs grade crudos/clip.mp4
 *   node scripts/videos.mjs grade crudos/clip.mp4 --lut crudos/look.cube
 * Con un plano propio: primero el log, después el mismo con el grade.
 *   node scripts/videos.mjs grade crudos/log.mp4 crudos/final.mp4
 *   Opciones: --segundos 8  --inicio 0  --nombre grade-v2
 */
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"

const OUT = join("public", "media")
const FPS = 24

const fail = (message) => {
  console.error(`\n✗ ${message}\n`)
  process.exit(1)
}

function run(tool, args) {
  const result = spawnSync(tool, args, { encoding: "utf8" })
  if (result.error?.code === "ENOENT") {
    fail(
      `No encuentro ${tool}. Instalalo y abrí una terminal nueva:\n` +
        "  Windows: winget install Gyan.FFmpeg\n  Mac: brew install ffmpeg",
    )
  }
  if (result.status !== 0) fail(`${tool} falló:\n${result.stderr}`)
  return result.stdout
}

const ffmpeg = (...args) => run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args])

const durationOf = (file) =>
  Number(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]))

/* ---------- Argumentos ---------- */

let [mode, ...rest] = process.argv.slice(2)
const files = []
const options = {}
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith("--")) options[rest[i].slice(2)] = rest[++i]
  else files.push(rest[i])
}

/* ---------- Reel de la demo ---------- */

// Reconoce cada clip por el número de Pexels, o por el nombre si lo cambiaste.
const DEMO = [
  { title: "Salt", match: /32960171|14047630|salt|ocean|sunset/i, from: 0 },
  { title: "Red Light", match: /19924296|bus|street|calle|red/i, from: 2 },
  { title: "Long Shadow", match: /6573931|shadow|desert|desierto/i, from: 0 },
  { title: "Tungsten", match: /5647317|tungsten|filament|bulb/i, from: 20 },
]

if (mode === "demo") {
  const dir = "crudos"
  if (!existsSync(dir)) fail("No encuentro la carpeta crudos. Corré el comando desde la raíz del repo.")
  const found = readdirSync(dir)
  const videos = found.filter((file) => /\.(mp4|mov|webm|mkv)$/i.test(file))
  const missing = []
  for (const { title, match } of DEMO) {
    const file = videos.find((name) => match.test(name) && !files.includes(join(dir, name)))
    if (file) files.push(join(dir, file))
    else missing.push(title)
  }
  if (missing.length > 0) {
    fail(
      `No reconozco el clip de: ${missing.join(", ")}.\n` +
        `En crudos/ hay: ${found.join(", ") || "nada"}\n` +
        "Renombralos salt.mp4, street.mp4, shadow.mp4 y tungsten.mp4, y volvé a probar.",
    )
  }
  options.inicio ??= DEMO.map((clip) => clip.from).join(",")
  if (!options.musica) {
    const song = found.find((file) => /\.(mp3|wav|m4a|aac|flac|ogg)$/i.test(file))
    const current = join(OUT, "reel.mp4")
    // Sin un tema propio, conserva el sonido del reel actual.
    if (song) options.musica = join(dir, song)
    else if (existsSync(current)) options.musica = current
  }
  console.log("Clips:")
  DEMO.forEach(({ title }, i) => console.log(`  ${title.padEnd(12)} ${files[i]}`))
  console.log(`  ${"Sonido".padEnd(12)} ${options.musica ?? "ninguno"}\n\nConvirtiendo, puede tardar un minuto...`)
  mode = "reel"
  rest = []
  options.demo = true
}

if (mode === "demo-grade") {
  const clip = existsSync("crudos") && readdirSync("crudos").find(
    (file) => /\.(mp4|mov|webm|mkv)$/i.test(file) && DEMO[2].match.test(file),
  )
  if (!clip) fail("No encuentro el clip del desierto en crudos/. Renombralo shadow.mp4 y volvé a probar.")
  files.push(join("crudos", clip))
  console.log(`Clip: ${files[0]}\n\nConvirtiendo, puede tardar un minuto...`)
  mode = "grade"
  options.demo = true
}

if (!["reel", "grade"].includes(mode) || files.length === 0) {
  fail("Uso:\n  node scripts/videos.mjs demo\n  node scripts/videos.mjs reel clip1.mp4 clip2.mp4 ...\n  node scripts/videos.mjs demo-grade\n  node scripts/videos.mjs grade clip.mp4 [--lut look.cube]\n  node scripts/videos.mjs grade log.mp4 final.mp4")
}
for (const key of Object.keys(options)) {
  if (!["segundos", "inicio", "musica", "nombre", "lut", "demo"].includes(key)) fail(`No conozco la opción --${key}`)
}
for (const file of [...files, options.musica, options.lut].filter(Boolean)) {
  if (!existsSync(file)) fail(`No existe el archivo ${file}`)
}
const seconds = Number(options.segundos ?? (mode === "reel" ? 5 : 8))
if (!(seconds > 0)) fail("--segundos tiene que ser un número mayor a 0")
const starts = String(options.inicio ?? "0").split(",").map(Number)
if (starts.some((s) => !(s >= 0))) fail("--inicio lleva números separados por coma, como 0,3,0,12")

const startOf = (i) => (mode === "grade" ? starts[0] : (starts[i] ?? 0))
files.forEach((file, i) => {
  const length = durationOf(file)
  if (length + 0.05 < startOf(i) + seconds) {
    fail(`${file} dura ${length.toFixed(1)} s y hacen falta ${seconds} s desde el segundo ${startOf(i)}.`)
  }
})

/* ---------- Salida ---------- */

mkdirSync(OUT, { recursive: true })
const name = options.nombre ?? `${mode}-v2`

// Imita un perfil plano: negros levantados, luces contenidas y poco color.
const FLAT = "eq=saturation=0.42,curves=all='0/0.2 0.5/0.5 1/0.8'"
// Look cálido con sombras azuladas y más contraste.
const LOOK =
  "curves=r='0/0 0.25/0.19 0.5/0.55 0.75/0.86 1/1'" +
  ":g='0/0 0.25/0.2 0.5/0.5 0.75/0.78 1/0.98'" +
  ":b='0/0.05 0.25/0.24 0.5/0.45 0.75/0.69 1/0.94',eq=saturation=1.2"

/** Recorta para llenar el cuadro, sin deformar ni dejar barras. */
const fit = (w, h) =>
  `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},fps=${FPS},setsar=1,format=yuv420p,setpts=PTS-STARTPTS`

// Un cuadro clave por segundo, para que saltar a un capítulo sea inmediato.
const h264 = (crf) => [
  "-c:v", "libx264", "-preset", "slow", "-crf", String(crf),
  "-g", String(FPS), "-pix_fmt", "yuv420p", "-movflags", "+faststart",
]

const made = []
const out = (file) => {
  const path = join(OUT, file)
  made.push(path)
  return path
}

if (mode === "reel") {
  const total = files.length * seconds
  const inputs = files.flatMap((file, i) => ["-ss", String(startOf(i)), "-t", String(seconds), "-i", file])
  const chain =
    files.map((_, i) => `[${i}:v:0]${fit(1280, 720)}[v${i}]`).join(";") +
    `;${files.map((_, i) => `[v${i}]`).join("")}concat=n=${files.length}:v=1:a=0[v]`
  const music = options.musica
    ? [
        "-map", `${files.length}:a:0`, "-c:a", "aac", "-b:a", "128k",
        "-af", `afade=t=in:d=0.5,afade=t=out:st=${Math.max(0, total - 1.5)}:d=1.5`,
      ]
    : []
  const reel = out(`${name}.mp4`)
  ffmpeg(
    ...inputs,
    ...(options.musica ? ["-stream_loop", "-1", "-i", options.musica] : []),
    "-filter_complex", chain, "-map", "[v]", ...music, "-t", String(total), ...h264(24), reel,
  )
  // El loop muestra el comienzo de cada clip, sin sonido. Dura unos 10 segundos.
  const slice = Math.min(seconds, Math.max(1.5, 10 / files.length))
  ffmpeg(
    "-i", reel, "-an",
    "-vf", `select='lt(mod(t+0.001,${seconds}),${slice})',setpts=N/${FPS}/TB`,
    "-r", String(FPS), ...h264(27), out(`${name}-loop.mp4`),
  )
  ffmpeg("-i", reel, "-frames:v", "1", "-q:v", "3", out(`${name}-poster.jpg`))
} else {
  if (files.length > 2) fail("El comparador lleva un clip, o dos: primero el log, después el final.")
  const single = files.length === 1
  if (!single && options.lut) fail("--lut se usa con un solo clip.")
  // ffmpeg necesita barras comunes y los dos puntos escapados, también en Windows.
  const lut = options.lut?.replaceAll("\\", "/").replaceAll(":", "\\:")
  const looks = single ? [FLAT, lut ? `lut3d='${lut}'` : LOOK] : [null, null]
  const pair = single ? [files[0], files[0]] : files
  pair.forEach((file, i) => {
    const base = `${name}-${i === 0 ? "before" : "after"}`
    const video = out(`${base}.mp4`)
    ffmpeg(
      "-ss", String(startOf(0)), "-t", String(seconds), "-i", file, "-an",
      "-vf", [fit(1600, 900), looks[i], "format=yuv420p"].filter(Boolean).join(","), "-frames:v", String(Math.round(seconds * FPS)), ...h264(23), video,
    )
    ffmpeg("-i", video, "-frames:v", "1", "-q:v", "3", out(`${base}.jpg`))
  })
}

console.log("\n✓ Listo:")
for (const path of made) {
  const mb = statSync(path).size / 1e6
  console.log(`  ${path}  ${mb.toFixed(1)} MB${mb > 20 ? "  (pesa mucho: usá menos segundos)" : ""}`)
}
if (options.demo) {
  console.log("\nMiralo con: npm run dev\n")
  process.exit(0)
}
console.log("\nCambiá estas líneas en la demo:\n")
if (mode === "reel") {
  console.log(`  src={\`\${MEDIA}/${name}.mp4\`}\n  loopSrc={\`\${MEDIA}/${name}-loop.mp4\`}\n  poster={\`\${MEDIA}/${name}-poster.jpg\`}\n`)
  console.log("  const chapters = [")
  files.forEach((_, i) => console.log(`    { time: ${i * seconds}, title: "Título ${i + 1}" },`))
  console.log("  ]\n")
  if (!options.musica) console.log("Ojo: el reel no tiene sonido. Sumale música con --musica tema.mp3\n")
} else {
  for (const side of ["before", "after"]) {
    console.log(`  ${side}: src \`\${MEDIA}/${name}-${side}.mp4\`, poster \`\${MEDIA}/${name}-${side}.jpg\``)
  }
  console.log("")
}
