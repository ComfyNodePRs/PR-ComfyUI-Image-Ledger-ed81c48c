// Pure selection and batch logic, shared by the panel and dependency-free tests.
export function chooseSource(nodes, boundId = "") {
  const eligible = nodes.filter((node) =>
    (node.comfyClass || node.type) === "LoadImage" && ![2, 4].includes(node.mode) &&
    !/last[- ]frame|末帧|尾帧|end[- ]frame|mask|遮罩/i.test(node.title || ""));
  if (boundId) return eligible.find((node) => String(node.id) === String(boundId)) || null;
  const primary = eligible.filter((node) => /first[- ]frame|首帧|选择源图|源图|原图/i.test(node.title || ""));
  const candidates = primary.length ? primary : eligible;
  return candidates.length === 1 ? candidates[0] : null;
}

export function sourceReachesOutput(prompt, sourceId, outputId) {
  const pending = [String(outputId)];
  const visited = new Set();
  while (pending.length) {
    const id = pending.pop();
    if (id === String(sourceId)) return true;
    if (visited.has(id)) continue;
    visited.add(id);
    for (const value of Object.values(prompt[id]?.inputs || {})) {
      if (Array.isArray(value) && value.length === 2 && Number.isInteger(value[1]) && prompt[String(value[0])]) {
        pending.push(String(value[0]));
      }
    }
  }
  return false;
}

export class BatchRunner {
  constructor({ submit, poll, onUpdate = () => {}, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
    Object.assign(this, { submit, poll, onUpdate, sleep });
    this.state = "idle";
    this.current = null;
    this.pumping = false;
    this.completed = 0;
    this.failed = 0;
    this.index = 0;
    this.paths = [];
    this.error = "";
  }
  update() { this.onUpdate(this); }
  start(paths, template, policy = "stop") {
    if (this.current || this.pumping || this.state === "paused") throw new Error("A batch is already active.");
    this.paths = [...new Set(paths)];
    this.template = structuredClone(template);
    this.policy = policy;
    this.index = this.completed = this.failed = 0;
    this.error = "";
    this.state = "running";
    this.update();
    return this.pump();
  }
  pause() {
    if (this.state === "running") this.state = "paused";
    this.update();
  }
  resume() {
    if (this.state !== "paused") return;
    this.state = "running";
    this.error = "";
    this.update();
    return this.pump();
  }
  stop() {
    this.state = this.current || this.pumping ? "stopping" : "stopped";
    this.update();
    if (this.current && !this.pumping) void this.pump();
  }
  async pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.index < this.paths.length) {
        if (!this.current) {
          if (this.state !== "running") break;
          try {
            this.current = await this.submit(this.paths[this.index], structuredClone(this.template));
            if (!this.current?.token) throw new Error("Submission did not return a reservation.");
          } catch (error) {
            this.error = String(error.message || error);
            if (error.reservation) {
              this.current = error.reservation;
              this.state = "paused";
              break; // Unknown submission outcome: resume checks its existing ticket.
            }
            this.failed++;
            this.index++;
            if (this.policy !== "skip") { this.state = "failed"; break; }
            this.update();
            continue;
          }
        }
        this.update();
        let run;
        try {
          do {
            await this.sleep(1500);
            run = await this.poll(this.current.token);
          } while (["queued", "running"].includes(run.state));
        } catch (error) {
          // Preserve the accepted reservation. Resume polls it instead of resubmitting.
          this.error = String(error.message || error);
          this.state = "paused";
          break;
        }
        this.current = null;
        this.index++;
        if (run.state === "done") this.completed++;
        else {
          this.failed++;
          this.error = run.error || "No verified video was recorded.";
          if (this.policy !== "skip" && this.state === "running") this.state = "failed";
        }
        this.update();
        if (this.state !== "running") break;
      }
      if (this.state === "stopping") this.state = "stopped";
      else if (this.state === "running" && this.index >= this.paths.length) this.state = "done";
    } finally {
      this.pumping = false;
      this.update();
    }
  }
}
