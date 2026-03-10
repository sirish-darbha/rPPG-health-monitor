// signal.js — pure signal processing functions (no DOM, no browser APIs)

export function createBuffer(size) {
  return {
    values: new Float64Array(size),
    timestamps: new Float64Array(size),
    count: 0,
    index: 0,
  };
}

export function pushSample(buf, value, timestamp) {
  const size = buf.values.length;
  const pos = buf.index % size;
  buf.values[pos] = value;
  buf.timestamps[pos] = timestamp;
  buf.index++;
  if (buf.count < size) buf.count++;
}

export function getBufferContents(buf) {
  const size = buf.values.length;
  if (buf.count < size) {
    return {
      values: buf.values.slice(0, buf.count),
      timestamps: buf.timestamps.slice(0, buf.count),
    };
  }
  // Buffer has wrapped — return in chronological order
  const start = buf.index % size;
  const values = new Float64Array(size);
  const timestamps = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    const src = (start + i) % size;
    values[i] = buf.values[src];
    timestamps[i] = buf.timestamps[src];
  }
  return { values, timestamps };
}

export function computeSamplingRate(buf) {
  if (buf.count < 2) return 30;
  const { timestamps } = getBufferContents(buf);
  const duration = timestamps[timestamps.length - 1] - timestamps[0];
  if (duration <= 0) return 30;
  return (timestamps.length - 1) / duration;
}
