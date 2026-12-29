import type { CSSProperties } from 'react';
import type { MediaFit } from '../../../../shared/engine/state';
import { mediaUrl } from '../../../../shared/video-and-sound/media';
import { OBJECT_FIT } from '../wallpaper/media-style';
import { PreviewPicture, usePreviewsOnly } from '../slide/previews';
import { VideoStill } from '../slide/SlideView';
import { Looked } from '../slide/picture-looks';
import { useListPicture } from '../../ui/Near';

/** An image, or a video's still frame, filling its box (for thumbnails and previews; never plays). */
export function MediaStill({
  mediaId,
  media,
  fit = 'fit',
}: {
  mediaId: string;
  media: 'image' | 'video';
  fit?: MediaFit;
}) {
  const style: CSSProperties = {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: OBJECT_FIT[fit],
  };
  const given = useListPicture();
  if (usePreviewsOnly()) return <PreviewPicture mediaId={mediaId} style={style} />;
  // A picture's thumbnail follows its look (Session 26e).
  return media === 'image' ? (
    <Looked mediaId={mediaId} showing={null} style={style}>
      {(s, copy) => <img {...given(copy?.url ?? mediaUrl(mediaId))} alt="" draggable={false} style={s} />}
    </Looked>
  ) : (
    <VideoStill mediaId={mediaId} style={style} />
  );
}
