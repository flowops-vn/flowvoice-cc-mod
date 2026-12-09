const FRAME_MS = 40;
const FRAME_SECONDS = FRAME_MS / 1e3;
const DEFAULT_POLICY = Object.freeze({
  speechThreshold: 0.5,
  turnThreshold: 0.9,
  preRollMs: 800,
  minSilenceBeforeCheckMs: 0,
  maxSilenceMs: 1600,
  minSpeechMs: 400,
  minConfidentSpeechMs: 200,
  confidentSpeechThreshold: 0.9
});
function frames(ms) {
  const value = ms / FRAME_MS;
  const lower = Math.floor(value);
  return value - lower === 0.5 ? lower + (lower % 2 === 0 ? 0 : 1) : Math.round(value);
}
class TurnSegmenter {
  policy;
  lag;
  start = null;
  speechMs = 0;
  confidentMs = 0;
  pauseFrames = 0;
  lastJudged = -1;
  constructor(lag, policy = {}) {
    if (!Number.isSafeInteger(lag) || lag < 0) {
      throw new RangeError("lag must be a non-negative integer");
    }
    this.lag = lag;
    this.policy = Object.freeze({ ...DEFAULT_POLICY, ...policy });
  }
  get open() {
    return this.start !== null;
  }
  feed(batch) {
    if (!Number.isSafeInteger(batch.first) || batch.first < 0) {
      throw new RangeError("first must be a non-negative integer");
    }
    if (batch.speech.length !== batch.turn.length) {
      throw new RangeError("speech and turn must have equal lengths");
    }
    const closed = [];
    for (let i = 0; i < batch.speech.length; i++) {
      const now = batch.first + i;
      const judged = now - this.lag;
      if (judged < 0) continue;
      const turn = this.frame(judged, now, batch.speech[i], batch.turn[i]);
      if (turn !== null) closed.push(turn);
    }
    return closed;
  }
  /** Call after feeding flush scores; closes at the last judged frame, not emission time. */
  finish() {
    return this.start === null ? [] : [this.close(this.lastJudged + 1, "end")];
  }
  frame(judged, now, speech, turn) {
    const policy = this.policy;
    this.lastJudged = judged;
    const isSpeech = speech >= policy.speechThreshold;
    if (this.start === null) {
      if (!isSpeech) return null;
      this.start = Math.max(0, judged - frames(policy.preRollMs));
      this.speechMs = 0;
      this.confidentMs = 0;
      this.pauseFrames = 0;
    }
    if (isSpeech) {
      this.pauseFrames = 0;
      this.speechMs += FRAME_MS;
      if (speech >= policy.confidentSpeechThreshold) this.confidentMs += FRAME_MS;
      return null;
    }
    this.pauseFrames++;
    const pauseMs = this.pauseFrames * FRAME_MS;
    if (pauseMs >= policy.maxSilenceMs) return this.close(now + 1, "silence");
    if (pauseMs >= policy.minSilenceBeforeCheckMs && turn >= policy.turnThreshold) {
      return this.close(now + 1, "turn");
    }
    return null;
  }
  close(end, reason) {
    const start = this.start;
    const result = {
      start,
      end,
      startSeconds: start * FRAME_SECONDS,
      endSeconds: end * FRAME_SECONDS,
      speechMs: this.speechMs,
      reason,
      kept: this.speechMs >= this.policy.minSpeechMs || this.confidentMs >= this.policy.minConfidentSpeechMs
    };
    this.start = null;
    return result;
  }
}
function segment(curves, lag, policy = {}) {
  const segmenter = new TurnSegmenter(lag, policy);
  if (curves.turn.length !== curves.speech.length || curves.flushTurn.length !== lag) {
    throw new RangeError("turn must match speech length and flushTurn must match lag");
  }
  const turns = Array.from(curves.turn).concat(Array.from(curves.flushTurn));
  return segmenter.feed({
    first: lag,
    speech: curves.speech,
    turn: turns.slice(lag, lag + curves.speech.length)
  }).concat(segmenter.finish());
}
export {
  DEFAULT_POLICY,
  FRAME_MS,
  FRAME_SECONDS,
  TurnSegmenter,
  segment
};
