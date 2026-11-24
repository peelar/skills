import { Composition } from "remotion";
import { Rewind, DURATION } from "./Rewind.jsx";

// Rendered with --props=<out>/rewind.json; the props are the page's rewind.json as-is.
export const Root = () => (
  <Composition id="Rewind" component={Rewind} durationInFrames={DURATION} fps={30} width={1080} height={1920} defaultProps={{}} />
);
