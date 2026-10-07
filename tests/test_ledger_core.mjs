import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Data URL keeps this suite independent of package.json/module mode and npm packages.
const source = await readFile(new URL("../web/ledger_core.js", import.meta.url), "utf8");
const { BatchRunner, chooseSource, sourceReachesOutput } = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
const tick = () => new Promise((resolve) => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

test("ambiguous loaders require binding, and inactive/mask loaders are excluded", () => {
  const nodes = [{ id: 1, type: "LoadImage", title: "Load Image", mode: 0 }, { id: 2, type: "LoadImage", title: "Load Image", mode: 0 }];
  assert.equal(chooseSource(nodes), null);
  assert.equal(chooseSource(nodes, "2").id, 2);
  nodes[0].title = "First Frame";
  assert.equal(chooseSource(nodes).id, 1);
  nodes[0].mode = 2;
  assert.equal(chooseSource(nodes, "1"), null);
  nodes[1].title = "Last Frame";
  assert.equal(chooseSource(nodes), null);
});

test("writer dependency matching handles cycles and disconnected sources", () => {
  const prompt = { 1: { inputs: {} }, 2: { inputs: { image: ["1", 0], cycle: ["3", 0] } }, 3: { inputs: { video: ["2", 0] } }, 4: { inputs: {} } };
  assert.equal(sourceReachesOutput(prompt, "1", "3"), true);
  assert.equal(sourceReachesOutput(prompt, "4", "3"), false);
});

test("a batch submits once per source and freezes its workflow", async () => {
  const paths = [], snapshots = [];
  const template = { model: "original" };
  const runner = new BatchRunner({ sleep: tick, submit: async (path, snapshot) => {
    paths.push(path); snapshots.push(snapshot.model); snapshot.model = "modified";
    return { token: path };
  }, poll: async () => ({ state: "done" }) });
  const running = runner.start(["a", "a", "b"], template);
  template.model = "switched workflow";
  await running;
  assert.deepEqual(paths, ["a", "b"]);
  assert.deepEqual(snapshots, ["original", "original"]);
  assert.equal(runner.completed, 2);
  assert.equal(runner.state, "done");
});

test("pause waits for current result and resume does not resubmit it", async () => {
  const gate = deferred(), paths = [];
  const runner = new BatchRunner({ sleep: tick, submit: async (path) => { paths.push(path); return { token: path }; },
    poll: async (token) => token === "a" ? gate.promise : { state: "done" } });
  const running = runner.start(["a", "b"], {});
  await tick(); runner.pause(); gate.resolve({ state: "done" });
  await running;
  assert.deepEqual(paths, ["a"]);
  assert.equal(runner.state, "paused");
  await runner.resume();
  assert.deepEqual(paths, ["a", "b"]);
  assert.equal(runner.state, "done");
});

test("stop after current never submits the next source", async () => {
  const gate = deferred(), paths = [];
  const runner = new BatchRunner({ sleep: tick, submit: async (path) => { paths.push(path); return { token: path }; }, poll: () => gate.promise });
  const running = runner.start(["a", "b"], {});
  await tick(); runner.stop(); gate.resolve({ state: "done" });
  await running;
  assert.deepEqual(paths, ["a"]);
  assert.equal(runner.completed, 1);
  assert.equal(runner.state, "stopped");
});

test("default failure policy stops; skip policy advances without marking success", async () => {
  for (const policy of ["stop", "skip"]) {
    const paths = [];
    const runner = new BatchRunner({ sleep: tick, submit: async (path) => { paths.push(path); return { token: path }; },
      poll: async (token) => token === "a" ? { state: "failed", error: "no saved video" } : { state: "done" } });
    await runner.start(["a", "b"], {}, policy);
    assert.equal(runner.failed, 1);
    assert.equal(runner.completed, policy === "skip" ? 1 : 0);
    assert.deepEqual(paths, policy === "skip" ? ["a", "b"] : ["a"]);
    assert.equal(runner.state, policy === "skip" ? "done" : "failed");
  }
});

test("polling disconnection preserves the accepted token across resume", async () => {
  let submissions = 0, disconnected = true;
  const runner = new BatchRunner({ sleep: tick, submit: async () => { submissions++; return { token: "accepted" }; },
    poll: async () => { if (disconnected) throw new Error("offline"); return { state: "done" }; } });
  await runner.start(["a"], {});
  assert.equal(runner.state, "paused");
  assert.equal(runner.current.token, "accepted");
  disconnected = false;
  await runner.resume();
  assert.equal(submissions, 1);
  assert.equal(runner.completed, 1);
});

test("another batch cannot replace a paused accepted run", async () => {
  const runner = new BatchRunner({ sleep: tick, submit: async () => ({ token: "a" }), poll: async () => { throw new Error("offline"); } });
  await runner.start(["a"], {});
  assert.throws(() => runner.start(["b"], {}), /already active/);
});

test("an uncertain submission pauses even with skip policy and never queues a second image", async () => {
  let submissions = 0;
  const runner = new BatchRunner({ sleep: tick, submit: async () => {
    submissions++;
    const error = new Error("submission response lost");
    error.reservation = { token: "possibly-accepted" };
    throw error;
  }, poll: async () => ({ state: "done" }) });
  await runner.start(["a", "b"], {}, "skip");
  assert.equal(runner.state, "paused");
  assert.equal(runner.current.token, "possibly-accepted");
  assert.equal(submissions, 1);
});
