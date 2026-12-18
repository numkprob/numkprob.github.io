import { createFilter } from "./candidates.js";

let filter;
self.onmessage = ({data}) => {
  const {digits, repeat, guess, hits, step} = data;
  filter ??= createFilter(digits, repeat, hits.length);
  self.postMessage({step, counts: filter(guess, hits)});
};
