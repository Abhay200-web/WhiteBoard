import { describe, expect, it } from 'vitest';

import { videoEmbedUrl } from './video';

describe('videoEmbedUrl', () => {
  it('turns YouTube links into the no-cookie player', () => {
    const player = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ';
    expect(videoEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s')).toBe(player);
    expect(videoEmbedUrl('https://youtu.be/dQw4w9WgXcQ?si=abc')).toBe(player);
    expect(videoEmbedUrl('https://m.youtube.com/shorts/dQw4w9WgXcQ')).toBe(player);
    expect(videoEmbedUrl('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe(player);
  });

  it('turns Vimeo links into the Vimeo player', () => {
    expect(videoEmbedUrl('https://vimeo.com/76979871')).toBe(
      'https://player.vimeo.com/video/76979871',
    );
    expect(videoEmbedUrl('https://vimeo.com/channels/staffpicks/76979871')).toBe(
      'https://player.vimeo.com/video/76979871',
    );
  });

  it('leaves other links alone', () => {
    expect(videoEmbedUrl('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(videoEmbedUrl('https://www.youtube.com/watch?v=short')).toBeNull();
    expect(videoEmbedUrl('https://www.youtube.com/@channel')).toBeNull();
    expect(videoEmbedUrl('https://vimeo.com/about')).toBeNull();
    expect(videoEmbedUrl('javascript:alert(1)')).toBeNull();
    expect(videoEmbedUrl('not a link')).toBeNull();
  });
});
