const $ = (id) => document.getElementById(id);

const els = {
  tabLocal: $('tabLocal'),
  tabStream: $('tabStream'),
  sourceInfo: $('sourceInfo'),
  localPanel: $('localPanel'),
  streamPanel: $('streamPanel'),
  addFiles: $('addFiles'),
  fileInput: $('fileInput'),
  ytUrl: $('ytUrl'),
  loadYt: $('loadYt'),
  art: $('art'),
  title: $('title'),
  artist: $('artist'),
  cur: $('cur'),
  dur: $('dur'),
  seek: $('seek'),
  play: $('play'),
  prev: $('prev'),
  next: $('next'),
  shuffle: $('shuffle'),
  repeat: $('repeat'),
  lyricsSearch: $('lyricsSearch'),
};

const audio = new Audio();
audio.preload = 'metadata';

let mode = 'local';          // 'local' or 'stream'
let tracks = [];             // { title, url }
let index = -1;
let isShuffle = false;
let isRepeat = false;

let yt = null;               // YouTube player instance
let ytReady = false;
let pendingVideoId = null;

/* ---------- Helpers ---------- */

function fmt(seconds) {
  if (!isFinite(seconds) || seconds < 0) seconds = 0;
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function setPlayingUI(playing) {
  els.play.textContent = playing ? '❚❚' : '▶';
  els.art.classList.toggle('playing', playing);
}

function setTrackInfo(title, artist) {
  els.title.textContent = title;
  els.artist.textContent = artist;
  const query = artist === 'YouTube' ? `${title} lyrics` : `${title} ${artist} lyrics`;
  els.lyricsSearch.href = 'https://www.google.com/search?q=' + encodeURIComponent(query);
}

function updateSourceInfo() {
  if (mode === 'local') {
    els.sourceInfo.textContent = tracks.length
      ? `Local Music • ${tracks.length} track${tracks.length === 1 ? '' : 's'}`
      : 'Local Music • Add files to begin';
  } else {
    els.sourceInfo.textContent = 'Stream • YouTube';
  }
}

function extractVideoId(input) {
  const match =
    input.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/) ||
    input.match(/^([A-Za-z0-9_-]{11})$/);
  return match ? match[1] : null;
}

/* ---------- Mode switching ---------- */

function setMode(newMode) {
  if (newMode === mode) return;
  mode = newMode;

  els.tabLocal.classList.toggle('active', mode === 'local');
  els.tabStream.classList.toggle('active', mode === 'stream');
  els.localPanel.hidden = mode !== 'local';
  els.streamPanel.hidden = mode !== 'stream';

  pauseEverything();
  updateSourceInfo();
}

function pauseEverything() {
  audio.pause();
  if (yt && yt.pauseVideo) yt.pauseVideo();
  setPlayingUI(false);
}

els.tabLocal.onclick = () => setMode('local');
els.tabStream.onclick = () => setMode('stream');

/* ---------- Local playback ---------- */

els.addFiles.onclick = () => els.fileInput.click();

els.fileInput.onchange = () => {
  const added = [...els.fileInput.files].map((file) => ({
    title: file.name.replace(/\.[^.]+$/, ''),
    url: URL.createObjectURL(file),
  }));
  tracks = tracks.concat(added);
  els.fileInput.value = '';
  updateSourceInfo();
  if (index < 0 && tracks.length) loadLocal(0, false);
};

function loadLocal(i, autoplay = true) {
  if (i < 0 || i >= tracks.length) return;
  if (yt && yt.pauseVideo) yt.pauseVideo();

  index = i;
  const track = tracks[i];
  audio.src = track.url;
  setTrackInfo(track.title, 'Local file');
  updateMediaSession(track);

  if (autoplay) {
    audio.play().catch(() => setPlayingUI(false));
  } else {
    setPlayingUI(false);
  }
}

function nextLocal() {
  if (!tracks.length) return;
  if (isShuffle && tracks.length > 1) {
    let r;
    do { r = Math.floor(Math.random() * tracks.length); } while (r === index);
    loadLocal(r);
  } else if (index < tracks.length - 1) {
    loadLocal(index + 1);
  } else {
    loadLocal(0);
  }
}

function prevLocal() {
  if (!tracks.length) return;
  if (audio.currentTime > 3) {
    audio.currentTime = 0;
  } else {
    loadLocal(index > 0 ? index - 1 : tracks.length - 1);
  }
}

audio.onplay = () => setPlayingUI(true);
audio.onpause = () => setPlayingUI(false);
audio.onended = () => {
  if (isRepeat) {
    audio.currentTime = 0;
    audio.play();
  } else {
    nextLocal();
  }
};

/* ---------- YouTube streaming (official IFrame Player API) ---------- */

function loadYouTubeApi() {
  if (document.getElementById('ytApiScript')) return;
  const script = document.createElement('script');
  script.id = 'ytApiScript';
  script.src = 'https://www.youtube.com/iframe_api';
  document.head.appendChild(script);
}

window.onYouTubeIframeAPIReady = () => {
  ytReady = true;
  if (pendingVideoId) createYouTubePlayer(pendingVideoId);
};

function createYouTubePlayer(videoId) {
  if (yt && yt.loadVideoById) {
    yt.loadVideoById(videoId);
    return;
  }
  yt = new YT.Player('ytPlayer', {
    width: '100%',
    height: '100%',
    videoId,
    playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
    events: {
      onStateChange: onYouTubeState,
    },
  });
}

function onYouTubeState(event) {
  // 1 = playing, 2 = paused, 0 = ended
  if (event.data === YT.PlayerState.PLAYING) setPlayingUI(true);
  if (event.data === YT.PlayerState.PAUSED) setPlayingUI(false);
  if (event.data === YT.PlayerState.ENDED) {
    if (isRepeat) {
      yt.seekTo(0, true);
      yt.playVideo();
    } else {
      setPlayingUI(false);
    }
  }
}

els.loadYt.onclick = () => {
  const id = extractVideoId(els.ytUrl.value.trim());
  if (!id) {
    els.sourceInfo.textContent = 'That does not look like a YouTube link';
    return;
  }
  audio.pause();
  setTrackInfo('YouTube stream', 'YouTube');
  updateSourceInfo();

  if (ytReady) {
    createYouTubePlayer(id);
  } else {
    pendingVideoId = id;
    loadYouTubeApi();
  }
};

/* ---------- Shared controls ---------- */

els.play.onclick = () => {
  if (mode === 'local') {
    if (index < 0) {
      if (tracks.length) loadLocal(0);
      return;
    }
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  } else if (yt && yt.getPlayerState) {
    const state = yt.getPlayerState();
    if (state === YT.PlayerState.PLAYING) yt.pauseVideo();
    else yt.playVideo();
  }
};

els.next.onclick = () => {
  if (mode === 'local') nextLocal();
};

els.prev.onclick = () => {
  if (mode === 'local') prevLocal();
};

els.shuffle.onclick = () => {
  isShuffle = !isShuffle;
  els.shuffle.setAttribute('aria-pressed', String(isShuffle));
};

els.repeat.onclick = () => {
  isRepeat = !isRepeat;
  els.repeat.setAttribute('aria-pressed', String(isRepeat));
};

/* Seek bar */
els.seek.addEventListener('input', () => {
  const ratio = els.seek.value / 1000;
  if (mode === 'local') {
    if (isFinite(audio.duration)) audio.currentTime = ratio * audio.duration;
  } else if (yt && yt.getDuration) {
    yt.seekTo(ratio * yt.getDuration(), true);
  }
});

/* Progress display */
setInterval(() => {
  let current = 0;
  let duration = 0;

  if (mode === 'local') {
    current = audio.currentTime;
    duration = audio.duration;
  } else if (yt && yt.getDuration) {
    current = yt.getCurrentTime();
    duration = yt.getDuration();
  }

  els.cur.textContent = fmt(current);
  els.dur.textContent = fmt(duration);
  els.seek.value = duration ? (current / duration) * 1000 : 0;
}, 500);

/* ---------- Media controls (keyboard media keys and OS controls) ---------- */

function updateMediaSession(track) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.title,
    artist: 'Lyra',
    album: 'Local',
  });
  navigator.mediaSession.setActionHandler('play', () => audio.play());
  navigator.mediaSession.setActionHandler('pause', () => audio.pause());
  navigator.mediaSession.setActionHandler('previoustrack', prevLocal);
  navigator.mediaSession.setActionHandler('nexttrack', nextLocal);
}

/* ---------- Init ---------- */

updateSourceInfo();
