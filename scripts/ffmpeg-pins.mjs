// Shared pinned FFmpeg build data for the download command and read-only fixture checks.
export const FFMPEG_VERSION = '9.0.2';

/**
 * Where each build comes from. macOS: Martin Riedl's static builds (signed by
 * him, with VideoToolbox, x264 and OpenSSL for RTMPS). Windows: Gyan Doshi's
 * "essentials" build as published on GitHub (with NVENC, Quick Sync, AMF,
 * Media Foundation, x264 and Schannel/OpenSSL for RTMPS).
 */
export const FFMPEG_BUILDS = {
  'darwin-arm64': {
    url: 'https://ffmpeg.martin-riedl.de/download/macos/arm64/1789931890_9.0.2/ffmpeg.zip',
    sha256: 'c8ed4c4e6978a03c485edbfe4e0a5dc2380f8a30bba5150531b31b094492d924',
    member: 'ffmpeg',
    exe: 'ffmpeg',
  },
  'darwin-x64': {
    url: 'https://ffmpeg.martin-riedl.de/download/macos/amd64/1789931006_9.0.2/ffmpeg.zip',
    sha256: '7c6b4125b191cbf773832dc51f424cf2b6bb7da43007d1e066f95909e47cacd4',
    member: 'ffmpeg',
    exe: 'ffmpeg',
  },
  'win32-x64': {
    url: 'https://github.com/GyanD/codexffmpeg/releases/download/9.0.2/ffmpeg-9.0.2-essentials_build.zip',
    sha256: '60f467265b1e312373dbcd92200c2618a74850f98d3d078e94296bb3fa2047ba',
    member: 'ffmpeg-9.0.2-essentials_build/bin/ffmpeg.exe',
    exe: 'ffmpeg.exe',
  },
};
