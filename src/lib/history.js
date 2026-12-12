// Unlimited undo/redo over whole-library snapshots.
// checkpoint(key) is called BEFORE a change; checkpoints with the same key within `coalesceMs`
// (typing a name, dragging a slider) make one undo step.
export class History {
  #undo = []; #redo = []; #key = null; #time = 0;

  constructor(snapshot, { coalesceMs = 1500, now = Date.now } = {}) {
    this.snapshot = snapshot; this.coalesceMs = coalesceMs; this.now = now;
  }
  /** Records the state before a change. Returns false when it joined the previous step. */
  checkpoint(key) {
    const t = this.now();
    if (key && key === this.#key && t - this.#time < this.coalesceMs) { this.#time = t; return false; }
    this.#key = key || null; this.#time = t;
    this.#undo.push(this.snapshot()); this.#redo.length = 0;
    return true;
  }
  /** The state to go back to (the current one is kept for redo), or null. */
  undo() { return this.#step(this.#undo, this.#redo); }
  redo() { return this.#step(this.#redo, this.#undo); }
  #step(from, to) {
    if (!from.length) return null;
    to.push(this.snapshot()); this.#key = null;
    return from.pop();
  }
  clear() { this.#undo.length = 0; this.#redo.length = 0; this.#key = null; }
  get undoCount() { return this.#undo.length; }
  get redoCount() { return this.#redo.length; }
}
