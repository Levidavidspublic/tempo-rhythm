import { memo } from "react";
import { Boat, Swell } from "../flow/glass/Sea";

/** The waves of the print, still, for the side of a hero card. */
export const WaveArt = memo(function WaveArt() {
  return (
    <div className="look-waves" aria-hidden="true">
      <Swell level={1} amp={17} count={6} height={0} seconds={0} place="hero" />
      <Swell level={2} amp={25} count={4} height={0} seconds={0} place="hero" />
      <Boat />
      <Swell level={3} amp={35} count={3} height={0} seconds={0} place="hero" />
      <Swell level={4} amp={30} count={2} height={0} seconds={0} place="hero" />
    </div>
  );
});
