import { Composition } from 'remotion';
import { DerbyVideo, TOTAL_FRAMES } from './DerbyVideo';

export const RemotionRoot = () => (
  <Composition id="DailyDerby" component={DerbyVideo} durationInFrames={TOTAL_FRAMES} fps={30} width={1920} height={1080} />
);
