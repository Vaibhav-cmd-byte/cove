// One active mode at a time (sailing, walking, sitting, activity, binoculars, sleeping).
// A mode owns its controls and its camera; switching modes is the only way those change.
// Each mode: { enter(from, opts), exit(to), update(dt, t) -> number (boat speed for the water sim) }
export const modes = {
  list: {}, name: null, current: null,
  register(name, mode) { this.list[name] = mode; if (!this.current) { this.name = name; this.current = mode; } },
  set(name, opts) {
    if (name === this.name || !this.list[name]) return;
    const from = this.name; this.current.exit?.(name);
    this.name = name; this.current = this.list[name]; this.current.enter?.(from, opts); this.changed?.(name);
  },
  update(dt, t) { return this.current.update(dt, t); },
};
