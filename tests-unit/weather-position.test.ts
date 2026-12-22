import assert from "node:assert/strict";
import { test } from "node:test";
import { browserPosition } from "../src/lib/weather-position";

test("sans position du navigateur, la météo retombe sur le cabinet et non sur 0,0", () => {
  for (const query of ["", "lat=&lon=", "lat=49.4", "lat=abc&lon=1", "lat=120&lon=1"]) assert.equal(browserPosition(new URLSearchParams(query)), null, query);
  assert.deepEqual(browserPosition(new URLSearchParams("lat=49.44&lon=0")), { lat: 49.44, lon: 0 });
});
