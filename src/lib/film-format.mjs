// CSS pixels set the composition and clock. Chrome rasterises that layout at the delivery density.
export const layout = Object.freeze({width:1280,height:720});

export function filmFormat(preview) {
  if (![undefined,'','0','1'].includes(preview)) throw Error('Use SONNET_PREVIEW=1 for a 1080p preview');
  const scale = preview === '1' ? 1.5 : 3;
  return Object.freeze({scale, width:layout.width*scale, height:layout.height*scale});
}

export const picture = filmFormat(process.env.SONNET_PREVIEW);

// Fractional CSS borders at higher device pixel ratios alter the measured route.
// Keep layout at DPR 1 and request a high-resolution paint directly from Chrome.
export const studioDensity = '--force-device-scale-factor=1';
export function prepareCanvas(page, density=picture.scale) {
  return page.addInitScript(scale => {
    Object.defineProperty(window,'sonnetRasterScale',{value:scale});
    // Choose the same raster surface as the recording document before deferred painters run.
    document.addEventListener('readystatechange', () => {
      if (document.readyState === 'interactive')
        document.querySelector('#textbook canvas')?.getContext('2d',{willReadFrequently:true});
    });
  },density);
}

export function captureOptions(y) {
  return {format:'jpeg',quality:95,fromSurface:true,optimizeForSpeed:true,
    clip:{...layout,x:0,y,scale:picture.scale}};
}

export function checkFormat(video, expected=picture) {
  if (video?.width !== expected.width || video?.height !== expected.height)
    throw Error('Expected '+expected.width+'x'+expected.height+', got '+video?.width+'x'+video?.height);
}

// Convert Chrome's full-range JPEG/601 samples to limited-range BT.709 at their original dimensions.
// Pick the encoder before recording. Its arguments also identify the reel cache.
export function encoderOptions(name='x264') {
  if (!['x264','nvenc'].includes(name)) throw Error('Choose x264 or nvenc for SONNET_ENCODER');
  const codec = name==='nvenc' ?
    ['-c:v','h264_nvenc','-preset','p5','-tune','hq','-rc','constqp','-qp','16','-g','240','-bf','2'] :
    ['-c:v','libx264','-threads','2','-preset','veryfast','-crf','16'];
  return Object.freeze([
    '-vf','scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
    ...codec,'-pix_fmt','yuv420p',
    '-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
    '-video_track_timescale','90000'
  ]);
}

export const pictureEncoder = encoderOptions(process.env.SONNET_ENCODER);

export function shortSource(script,browserVersion) {
  const format = JSON.stringify([browserVersion,layout,captureOptions(0),pictureEncoder]);
  return Buffer.concat([script,Buffer.from(format)]);
}
