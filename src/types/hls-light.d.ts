// hls.js ships types for its main build only; the light build (no subtitles or DRM, which this app doesn't use) has the same API.
declare module "hls.js/light" {
  import Hls from "hls.js";
  export default Hls;
}
