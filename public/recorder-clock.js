// A steady tick for drawing the recording, from a worker so it keeps going when the tab is in the background.
let timer = null;
self.onmessage = (event) => {
  clearInterval(timer);
  if (event.data > 0) timer = setInterval(() => self.postMessage(0), event.data);
};
