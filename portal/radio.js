// Game portals (Game Jolt, CrazyGames…) get Cove without the radio: no outside stations, no YouTube.
// Same shape as www/js/activities/radio.js, so the rest of the game doesn't need to know.
export const STATIONS = [];
export function createRadio({ snd }) {
  return {
    st: { state: 'off', src: null }, meshes: [], holding: false,
    open() {}, pause() {}, resume() {}, toBoat() {},
    update() { const s = snd(); if (s) s.radioOn = false; },
  };
}
