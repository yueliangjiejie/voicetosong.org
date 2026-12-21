import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.mjs";

const origin = "https://voicetosong.org";
const env = {
  NEXT_PUBLIC_SITE_URL: origin,
  ASSETS: { fetch: async () => new Response("missing", { status: 404 }) },
};

test("legacy page links go straight to their canonical pages with the query intact", async () => {
  for (const [old, target] of [["team","about"],["privacy-policy","privacy"],["pitch-changer","change-audio-pitch"]]) {
    for (const method of ["GET","HEAD"]) for (const suffix of ["","/"]) {
      const query = "?utm_source=test&from=%2Fmemo%2F";
      const response = await worker.fetch(new Request(origin+"/"+old+suffix+query, {method}),env);
      assert.equal(response.status,308,old);
      assert.equal(response.headers.get("location"),origin+"/"+target+"/"+query);
    }
  }
});

test("aliases leave unrelated requests and non-navigation methods alone", async () => {
  for (const [path,method] of [["/change-audio/extra","GET"],["/change-audio","POST"],["/route-miss-6f27/","GET"],["/teamwork/","GET"],["/team/member/","GET"],["/team/","POST"],["/privacy-policy.css","GET"],["/pitch-changer/extra/","GET"]]) {
    const response = await worker.fetch(new Request(origin+path,{method}),env);
    assert.equal(response.status,404);
    assert.equal(response.headers.get("location"),null);
  }
});

test("change-audio opens the audio editing section directly", async () => {
  for (const method of ["GET","HEAD"]) for (const suffix of ["","/"]) {
    const query = "?utm_source=audio&from=%2Fmemo%2F";
    const response = await worker.fetch(new Request(origin+"/change-audio"+suffix+query, {method}),env);
    assert.equal(response.status,301);
    assert.equal(response.headers.get("location"),origin+"/"+query+"#effects-home-title");
  }
});
