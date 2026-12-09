// Run with: node --test tests/*.test.js
const test = require("node:test")
const assert = require("node:assert/strict")
const Astro = require("../Astro.js")
const Api = require("../Api.js")

test("moon illumination matches known phases", () => {
  // Full moon 13 Jan 2025 22:27 UTC; new moon 29 Jan 2025 12:36 UTC.
  const full = Astro.illumination(Date.parse("2025-01-13T22:27:00Z"))
  assert.ok(full.fraction > 0.99, String(full.fraction))
  assert.equal(Astro.phaseName(full.phase), "Full Moon")
  const fresh = Astro.illumination(Date.parse("2025-01-29T12:36:00Z"))
  assert.ok(fresh.fraction < 0.01, String(fresh.fraction))
  assert.equal(Astro.phaseName(fresh.phase), "New Moon")
  assert.equal(Astro.phaseName(0.1), "Waxing Crescent")
  assert.equal(Astro.phaseName(0.62), "Waning Gibbous")
  assert.equal(Astro.daysToFull(0.25), 7)
  assert.equal(Astro.daysToFull(0.75), 22)
})

test("moon tile for Omaha on 16 Oct 2026", () => {
  const now = Date.parse("2026-10-16T19:52:00Z")
  const moon = Astro.moon(now, 41.25626, -95.94043, -18000)
  assert.equal(moon.name, "Waxing Crescent")
  assert.ok(moon.illuminated > 20 && moon.illuminated < 45, String(moon.illuminated))
  // Moonrise falls on the location's local day (16 Oct, CDT), early afternoon.
  const local = new Date(moon.rise - 18000000)
  assert.equal(local.toISOString().slice(0, 10), "2026-10-16")
  assert.ok(local.getUTCHours() >= 11 && local.getUTCHours() <= 15, local.toISOString())
})

test("one forecast request covers every location", () => {
  const url = Api.forecastUrl([{ latitude: 51.50853, longitude: -0.12574 }, { latitude: 41.25626, longitude: -95.94043 }])
  assert.match(url, /latitude=51\.50853,41\.25626&longitude=-0\.12574,-95\.94043/)
  assert.match(url, /timezone=auto/)
  assert.match(url, /dew_point_2m/)
  assert.match(Api.airQualityUrl([{ latitude: 1, longitude: 2 }]), /current=us_aqi/)
  assert.equal(Api.geocodeUrl("São Paulo"), "https://geocoding-api.open-meteo.com/v1/search?name=S%C3%A3o%20Paulo&count=8&language=en&format=json")
  assert.equal(Api.alertsUrl({ latitude: 41.25626, longitude: -95.94043 }), "https://api.weather.gov/alerts/active?point=41.2563,-95.9404")
})

test("NWS coverage", () => {
  assert.equal(Api.nwsCovers({ countryCode: "US", latitude: 0, longitude: 0 }), true)
  assert.equal(Api.nwsCovers({ countryCode: "PR", latitude: 18.4, longitude: -66.1 }), true)
  assert.equal(Api.nwsCovers({ countryCode: "GB", latitude: 51.5, longitude: -0.1 }), false)
  assert.equal(Api.nwsCovers({ latitude: 41.25626, longitude: -95.94043 }), true)
  assert.equal(Api.nwsCovers({ latitude: 61.2, longitude: -149.9 }), true)
  assert.equal(Api.nwsCovers({ latitude: 51.5, longitude: -0.1 }), false)
  assert.equal(Api.nwsCovers(null), false)
})

test("only NWS requests carry the User-Agent", () => {
  const nws = Api.curl("https://api.weather.gov/alerts/active?point=1,2")
  assert.ok(nws.command.includes(Api.USER_AGENT))
  assert.ok(!Api.curl("https://api.open-meteo.com/v1/forecast").command.includes("-A"))
})

test("request URLs stay out of process arguments", () => {
  const url = Api.geocodeUrl("Omaha \"NE\"")
  const request = Api.curl(url, 6)
  assert.ok(!request.command.some(arg => arg.includes("Omaha") || arg.includes("open-meteo")))
  assert.ok(request.command.includes("6"))
  assert.equal(request.environment.POPOUT_WEATHER_CURL_CONFIG,
    'url = "' + url.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"')
})

test("oversized responses count as failures", () => {
  const max = Api.MAX_RESPONSE_BYTES
  assert.equal(Api.bounded("x".repeat(max)), "x".repeat(max))
  assert.equal(Api.bounded("x".repeat(max + 1)), "")
  assert.equal(Api.bounded(undefined), "")
})

// The real pipeline against a local server: a gzip body that inflates far
// past the cap is cut off at cap + 1 bytes after decompression, and a normal
// body passes through whole.
test("curl output is capped after decompression", { skip: !hasCurl() }, async () => {
  const http = require("node:http")
  const zlib = require("node:zlib")
  const { spawn } = require("node:child_process")
  const bomb = zlib.gzipSync(Buffer.alloc(Api.MAX_RESPONSE_BYTES * 8, 0x20))
  const small = zlib.gzipSync(Buffer.from('{"ok":true}'))
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json", "Content-Encoding": "gzip" })
    res.end(req.url === "/bomb" ? bomb : small)
  })
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  const run = (path) => new Promise((resolve, reject) => {
    const request = Api.curl("http://127.0.0.1:" + server.address().port + path, 10)
    const child = spawn(request.command[0], request.command.slice(1),
      { env: Object.assign({}, process.env, request.environment) })
    let bytes = 0
    let body = ""
    child.stdout.on("data", (chunk) => { bytes += chunk.length; if (body.length < 100) body += chunk })
    child.on("error", reject)
    child.on("close", () => resolve({ bytes, body }))
  })
  try {
    assert.ok(bomb.length < 100 * 1024)
    assert.equal((await run("/bomb")).bytes, Api.MAX_RESPONSE_BYTES + 1)
    assert.equal((await run("/ok")).body, '{"ok":true}')
  } finally {
    server.close()
  }
})

function hasCurl() {
  return require("node:child_process").spawnSync("curl", ["--version"]).status === 0
}

// Api.download against a local HTTPS server with a throwaway certificate.
function hasOpenssl() {
  return require("node:child_process").spawnSync("openssl", ["version"]).status === 0
}

test("downloads are HTTPS only, never redirected, and size-capped", { skip: !hasCurl() || !hasOpenssl() }, async () => {
  const https = require("node:https")
  const os = require("node:os")
  const fs = require("node:fs")
  const path = require("node:path")
  const { spawn, spawnSync } = require("node:child_process")
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "popout-weather-dl-"))
  const key = path.join(dir, "key.pem")
  const cert = path.join(dir, "cert.pem")
  assert.equal(spawnSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
    "-nodes", "-keyout", key, "-out", cert, "-days", "1", "-subj", "/CN=127.0.0.1",
    "-addext", "subjectAltName=IP:127.0.0.1"]).status, 0)
  const max = 1000
  const hits = []
  let hugeSent = false
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
    hits.push(req.url)
    if (req.url === "/ok") return res.end(Buffer.alloc(max, 7))
    if (req.url === "/big") return res.end(Buffer.alloc(max * 50, 7))
    if (req.url === "/huge") {
      // 256 MiB streamed: far more than any socket buffer holds, so it only
      // finishes sending if the client keeps reading past the cap.
      const { Readable } = require("node:stream")
      const chunk = Buffer.alloc(1 << 20, 7)
      res.on("finish", () => { hugeSent = true })
      return Readable.from((function* () { for (let i = 0; i < 256; i++) yield chunk })()).pipe(res)
    }
    if (req.url === "/redirect") {
      res.writeHead(302, { Location: "https://127.0.0.1:" + server.address().port + "/elsewhere" })
      return res.end("moved")
    }
    if (req.url === "/empty") return res.end()
    res.writeHead(404)
    res.end("nope")
  })
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  const base = "https://127.0.0.1:" + server.address().port
  const tiles = path.join(dir, "tiles")
  const run = (url, file) => new Promise((resolve, reject) => {
    const request = Api.download(url, file, max, 10, ["--cacert", cert])
    const child = spawn(request.command[0], request.command.slice(1),
      { env: Object.assign({}, process.env, request.environment) })
    child.on("error", reject)
    child.on("close", (code) => resolve(code))
  })
  try {
    // A good response lands whole, in an owner-only folder and file.
    assert.equal(await run(base + "/ok", path.join(tiles, "ok.png")), 0)
    assert.equal(fs.readFileSync(path.join(tiles, "ok.png")).length, max)
    assert.equal(fs.statSync(tiles).mode & 0o777, 0o700)
    assert.equal(fs.statSync(path.join(tiles, "ok.png")).mode & 0o777, 0o600)
    // Redirects are refused, not followed; oversized, empty and error
    // responses leave nothing behind.
    for (const name of ["redirect", "big", "empty", "missing"])
      assert.notEqual(await run(base + "/" + name, path.join(tiles, name + ".png")), 0, name)
    assert.ok(!hits.includes("/elsewhere"))
    // The cap cuts the transfer off; it doesn't download everything first.
    assert.notEqual(await run(base + "/huge", path.join(tiles, "huge.png")), 0)
    assert.equal(hugeSent, false)
    assert.deepEqual(fs.readdirSync(tiles), ["ok.png"])
    // Plain HTTP is refused before any request is made.
    const plainHits = []
    const plain = require("node:http").createServer((req, res) => { plainHits.push(req.url); res.end("x") })
    await new Promise((resolve) => plain.listen(0, "127.0.0.1", resolve))
    try {
      assert.notEqual(await run("http://127.0.0.1:" + plain.address().port + "/ok", path.join(tiles, "http.png")), 0)
      assert.deepEqual(plainHits, [])
    } finally {
      plain.close()
    }
    // Neither the URL nor the file name is in the process arguments.
    const request = Api.download(base + "/ok", path.join(tiles, "ok.png"), max, 10)
    assert.ok(!request.command.some((arg) => arg.includes("127.0.0.1") || arg.includes("ok.png")))
  } finally {
    server.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
