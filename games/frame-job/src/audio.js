// Tiny synthesized cues. Nothing plays until the player has touched the page.
let ctx = null,
  enabled = false
const cues = {
  tick: { notes: [880], wave: 'triangle', len: 0.04, vol: 0.03 },
  go: { notes: [330, 440], wave: 'triangle', len: 0.09, vol: 0.04 },
  step: { notes: [140], wave: 'sine', len: 0.05, vol: 0.05, drop: true },
  grab: { notes: [988, 1319], wave: 'triangle', len: 0.1, vol: 0.04 },
  key: { notes: [1568, 2093, 1568], wave: 'triangle', len: 0.05, vol: 0.035 },
  hmm: { notes: [392, 466], wave: 'square', len: 0.08, vol: 0.025 },
  spot: { notes: [740, 740, 740], wave: 'square', len: 0.06, vol: 0.035 },
  caught: { notes: [220, 165, 110], wave: 'sawtooth', len: 0.16, vol: 0.04 },
  pause: { notes: [523, 392], wave: 'triangle', len: 0.08, vol: 0.035 },
  escape: { notes: [523, 659, 784, 1047], wave: 'triangle', len: 0.11, vol: 0.04 },
}
export function setSound(on) {
  enabled = on
  if (on) unlock()
}
export function unlock() {
  if (!enabled) return
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  } catch {
    enabled = false
  }
}
export function sound(name) {
  if (!enabled || !ctx || ctx.state !== 'running') return
  const cue = cues[name] || cues.tick
  cue.notes.forEach((f, i) => {
    const t = ctx.currentTime + i * cue.len * 0.9
    const osc = ctx.createOscillator(),
      gain = ctx.createGain()
    osc.type = cue.wave
    osc.frequency.setValueAtTime(f, t)
    if (cue.drop) osc.frequency.exponentialRampToValueAtTime(50, t + cue.len)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(cue.vol, t + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + cue.len)
    osc.connect(gain).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + cue.len + 0.02)
  })
}
