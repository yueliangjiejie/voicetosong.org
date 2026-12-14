import assert from "node:assert/strict";
import test from "node:test";
import worker from "../worker.mjs";

test("share URLs update page metadata without corrupting length-prefixed Next payloads", async () => {
  const template = "https://voicetosong.org/share/:id/";
  const link = "https://voicetosong.org/share/0123456789abcdef01234567/";
  const schema = JSON.stringify({url: template});
  const frame = "a:T" + Buffer.byteLength(schema).toString(16) + "," + schema;
  const script = '<script>self.__next_f.push(' + JSON.stringify([1,frame]) + ')</script>';
  const html = '<link rel="canonical" href="' + template + '"><meta property="og:url" content="' + template + '">' +
    '<script type="application/ld+json">' + schema + '</script>' + script;
  const response = await worker.fetch(new Request(link), {
    NEXT_PUBLIC_SITE_URL: "https://voicetosong.org",
    ASSETS: {fetch: async () => new Response(html, {headers: {"Content-Type": "text/html"}})},
  });
  const output = await response.text();
  assert.ok(output.endsWith(script), "Next data must remain byte-identical");
  assert.equal(output, html.slice(0,-script.length).replaceAll(template, link) + script);
  assert.match(response.headers.get("X-Robots-Tag"), /noindex/);
});
