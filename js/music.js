/* INF Music Lounge, merged into the panel.
 * Look and settings follow the panel (theme, accent colour, glass blur) - the lounge has no settings of its own.
 * Library: playlist metadata in localStorage (inf_music_tracks_v1), imported audio in IndexedDB (INFMusicLoungeLibrary).
 * Microphone: drives the audio ring around the Infinity avatar; it is switched off when the Music tab is left. */
(function () {
  'use strict';
  const section = document.getElementById("music");
  if (!section) return;
  // Dual-source music engine: YouTube embeds + local audio files.
  const playlistGrid = document.getElementById("playlistGrid");
  const songList = document.getElementById("songList");
  const videoView = document.getElementById("videoView");
  const contentTitle = document.getElementById("contentTitle");
  const trackList = document.getElementById("trackList");
  const libraryEmpty = document.getElementById("libraryEmpty");
  const addYoutubeTrack = document.getElementById("addYoutubeTrack");
  const importAudioTracks = document.getElementById("importAudioTracks");
  const audioFilePicker = document.getElementById("audioFilePicker");
  const trackModal = document.getElementById("trackModal");
  const youtubeTrackForm = document.getElementById("youtubeTrackForm");
  const youtubeTrackTitle = document.getElementById("youtubeTrackTitle");
  const youtubeTrackArtist = document.getElementById("youtubeTrackArtist");
  const youtubeTrackUrl = document.getElementById("youtubeTrackUrl");
  const playerStage = document.getElementById("playerStage");
  const nowPlayingTitle = document.getElementById("nowPlayingTitle");
  const nowPlayingArtist = document.getElementById("nowPlayingArtist");
  const nowPlayingSource = document.getElementById("nowPlayingSource");
  const togglePlayback = document.getElementById("togglePlayback");
  const previousTrack = document.getElementById("previousTrack");
  const nextTrack = document.getElementById("nextTrack");
  const expandPlayer = document.getElementById("expandPlayer");

  const playlistNames = {
    romantic: "Romantic", relax: "Relax & Chill", arabic: "Arabic Hits",
    classic: "Classic Music", feeling: "Deep Feelings", energy: "Party Vibes"
  };
  const playlistKeys = Object.keys(playlistNames);
  let currentPlaylist = "romantic";
  let currentTrackId = null;
  let currentAudio = null;
  let currentObjectUrl = null;
  let youtubePlayer = null;
  let youtubeReadyPromise = null;
  let isPlaying = false;
  let tracks = loadTrackMetadata();

  function loadTrackMetadata() {
    try {
      const parsed = JSON.parse(localStorage.getItem("inf_music_tracks_v1") || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) { return []; }
  }
  function saveTrackMetadata() {
    try { localStorage.setItem("inf_music_tracks_v1", JSON.stringify(tracks)); }
    catch (_) { alert("The browser could not save your music library metadata."); }
  }
  function makeId() {
    return `track-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
  function getCurrentTracks() {
    return tracks.filter((track) => track.playlist === currentPlaylist);
  }
  function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return "—:—";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60).toString().padStart(2, "0");
    return `${mins}:${secs}`;
  }
  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
    }[char]));
  }
  function extractYoutubeId(raw) {
    const value = String(raw || "").trim();
    if (/^[a-zA-Z0-9_-]{11}$/.test(value)) return value;
    try {
      const url = new URL(value);
      if (url.hostname === "youtu.be" || url.hostname.endsWith(".youtu.be")) {
        return url.pathname.split("/").filter(Boolean)[0] || null;
      }
      if (url.hostname.includes("youtube.com")) {
        if (url.pathname === "/watch") return url.searchParams.get("v");
        const parts = url.pathname.split("/").filter(Boolean);
        if (["embed", "shorts", "live"].includes(parts[0])) return parts[1] || null;
      }
    } catch (_) { return null; }
    return null;
  }

  // IndexedDB stores actual audio bytes; localStorage stores only track metadata.
  const DB_NAME = "INFMusicLoungeLibrary";
  const DB_VERSION = 1;
  let dbPromise = null;
  function openMusicDB() {
    if (!("indexedDB" in window)) return Promise.reject(new Error("IndexedDB is not available in this WebView."));
    if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("audioFiles")) db.createObjectStore("audioFiles", { keyPath: "id" });
      };
      request.onsuccess = () => { const db = request.result; db.onversionchange = () => { db.close(); dbPromise = null; }; resolve(db); };
      request.onerror = () => reject(request.error || new Error("Could not open local music storage."));
    });
    return dbPromise;
  }
  async function saveAudioBlob(id, file) {
    const db = await openMusicDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("audioFiles", "readwrite");
      tx.objectStore("audioFiles").put({ id, blob: file, name: file.name, type: file.type });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Could not save this audio file."));
    });
  }
  async function getAudioBlob(id) {
    const db = await openMusicDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("audioFiles", "readonly");
      const request = tx.objectStore("audioFiles").get(id);
      request.onsuccess = () => resolve(request.result?.blob || null);
      request.onerror = () => reject(request.error || new Error("Could not read this audio file."));
    });
  }
  async function deleteAudioBlob(id) {
    try {
      const db = await openMusicDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction("audioFiles", "readwrite");
        tx.objectStore("audioFiles").delete(id);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {}
  }

  function showSongs(key) {
    currentPlaylist = key;
    playlistGrid.classList.add("ml-is-hidden");
    videoView.classList.add("ml-is-hidden");
    songList.classList.remove("ml-is-hidden");
    contentTitle.textContent = playlistNames[key] || "Playlist";
    renderTrackList();
  }
  function showPlaylists() {
    // Navigation changes the visible view only; playback continues in the background.
    songList.classList.add("ml-is-hidden");
    videoView.classList.add("ml-is-hidden");
    playlistGrid.classList.remove("ml-is-hidden");
    contentTitle.textContent = "Our Playlists";
  }
  function showVideo() {
    songList.classList.add("ml-is-hidden");
    playlistGrid.classList.add("ml-is-hidden");
    videoView.classList.remove("ml-is-hidden");
    contentTitle.textContent = "Now Playing";
  }
  document.querySelectorAll("[data-playlist]").forEach((card) => {
    card.addEventListener("click", () => showSongs(card.dataset.playlist));
  });
  document.getElementById("backToPlaylists")?.addEventListener("click", showPlaylists);
  document.getElementById("backToSongs")?.addEventListener("click", () => {
    videoView.classList.add("ml-is-hidden");
    videoView.classList.remove("ml-is-expanded");
    songList.classList.remove("ml-is-hidden");
    contentTitle.textContent = playlistNames[currentPlaylist] || "Playlist";
  });

  function renderTrackList() {
    if (!trackList) return;
    const list = getCurrentTracks();
    if (!list.length) {
      trackList.innerHTML = `<div class="ml-library-empty" id="libraryEmpty"><i data-lucide="music-4"></i><strong>This playlist is waiting for music</strong><span>Add a YouTube link or import audio files from this device</span></div>`;
      if (window.lucide) window.lucide.createIcons({ root: trackList });
      return;
    }
    trackList.innerHTML = list.map((track) => `
      <div class="ml-track-item"><button class="ml-track-row ${track.id === currentTrackId ? "ml-is-playing" : ""}" type="button" data-track-id="${escapeHTML(track.id)}">
        <span class="ml-track-row-art"><i data-lucide="${track.source === "youtube" ? "circle-play" : (track.media === "video" ? "film" : "music-2")}"></i></span>
        <span class="ml-track-row-meta"><strong>${escapeHTML(track.title)}</strong><small>${escapeHTML(track.artist || (track.source === "youtube" ? "YouTube" : (track.media === "video" ? "Local video" : "Local audio")))}</small></span>
        <span class="ml-track-row-duration">${escapeHTML(track.duration || "—:—")}</span>
        <i data-lucide="${track.id === currentTrackId && isPlaying ? "volume-2" : "play-circle"}"></i>
      </button><button class="ml-track-delete" type="button" data-delete-track="${escapeHTML(track.id)}" aria-label="Delete ${escapeHTML(track.title)}" title="Delete"><i data-lucide="trash-2"></i></button></div>`).join("");
    if (window.lucide) window.lucide.createIcons({ root: trackList });
    trackList.querySelectorAll("[data-track-id]").forEach((row) => {
      row.addEventListener("click", () => playTrack(row.dataset.trackId));
    });
    trackList.querySelectorAll("[data-delete-track]").forEach((btn) => {
      btn.addEventListener("click", (event) => { event.stopPropagation(); deleteTrack(btn.dataset.deleteTrack); });
    });
  }

  async function deleteTrack(id) {
    const track = tracks.find((item) => item.id === id);
    if (!track) return;
    const kind = track.source === "youtube" ? "video link" : (track.media === "video" ? "video" : "song");
    if (!confirm(`Delete this ${kind} from the library?\n\n${track.title}`)) return;
    if (id === currentTrackId) stopCurrentPlayback();
    tracks = tracks.filter((item) => item.id !== id);
    if (track.source === "local") { try { await deleteAudioBlob(id); } catch (error) { console.warn("Could not remove the stored file.", error); } }
    saveTrackMetadata();
    renderTrackList();
    updatePlaylistCounts();
  }

  function openTrackModal() {
    trackModal?.classList.remove("ml-is-hidden");
    youtubeTrackForm?.reset();
    setTimeout(() => youtubeTrackTitle?.focus(), 30);
  }
  function closeTrackModal() { trackModal?.classList.add("ml-is-hidden"); }
  addYoutubeTrack?.addEventListener("click", openTrackModal);
  trackModal?.querySelectorAll("[data-close-modal]").forEach((el) => el.addEventListener("click", closeTrackModal));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeTrackModal();
  });
  youtubeTrackForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const videoId = extractYoutubeId(youtubeTrackUrl.value);
    if (!videoId) {
      alert("Please enter a valid YouTube video link or 11-character video ID.");
      youtubeTrackUrl.focus();
      return;
    }
    const track = {
      id: makeId(), playlist: currentPlaylist, source: "youtube", videoId,
      title: youtubeTrackTitle.value.trim(), artist: youtubeTrackArtist.value.trim(),
      duration: "—:—", addedAt: Date.now()
    };
    if (!track.title) return;
    tracks.push(track);
    saveTrackMetadata();
    closeTrackModal();
    renderTrackList();
  });

  // ---- YouTube search (the API key is typed in by the owner and kept on this device only) ----
  function openYoutubeSearch() {
    const make = (tag, props) => Object.assign(document.createElement(tag), props);
    const box = make("div", { className: "inf-sec-box" }), back = make("div", { className: "inf-sec-back" });
    const key = make("input", { type: "password", placeholder: "YouTube Data API key", value: localStorage.getItem("yt_api_key") || "" });
    const query = make("input", { type: "search", placeholder: "Song or artist" });
    const results = make("div", { className: "inf-mode-devices" }), msg = make("small", {});
    const search = async () => {
      if (!key.value.trim() || !query.value.trim()) { msg.textContent = "Enter the API key and a song name."; return; }
      localStorage.setItem("yt_api_key", key.value.trim());
      msg.textContent = "Searching…"; results.textContent = "";
      try {
        const reply = await fetch("https://www.googleapis.com/youtube/v3/search?" + new URLSearchParams({ part: "snippet", type: "video", videoEmbeddable: "true", maxResults: "15", q: query.value.trim(), key: key.value.trim() }));
        const data = await reply.json();
        if (!reply.ok) throw new Error(data.error?.message || "HTTP " + reply.status);
        msg.textContent = data.items.length ? "Tap a result to add it and play." : "No results.";
        data.items.forEach(item => {
          const decode = s => new DOMParser().parseFromString(s, "text/html").body.textContent;
          results.append(make("button", { type: "button", className: "inf-sec-btn", textContent: decode(item.snippet.title), onclick: () => {
            let track = tracks.find(t => t.videoId === item.id.videoId && t.playlist === currentPlaylist);
            if (!track) {
              track = { id: makeId(), playlist: currentPlaylist, source: "youtube", videoId: item.id.videoId, title: decode(item.snippet.title).slice(0, 100), artist: decode(item.snippet.channelTitle), duration: "—:—", addedAt: Date.now() };
              tracks.push(track); saveTrackMetadata(); renderTrackList();
            }
            back.remove(); playTrack(track.id);
          } }));
        });
      } catch (error) { msg.textContent = "Search failed: " + error.message; }
    };
    query.addEventListener("keydown", e => { if (e.key === "Enter") search(); });
    box.append(make("h3", { textContent: "Search YouTube" }), key, query, make("button", { type: "button", className: "inf-sec-btn", textContent: "Search", onclick: search }), msg, results,
      make("button", { type: "button", className: "inf-sec-btn", textContent: "Close", onclick: () => back.remove() }));
    back.append(box); document.body.append(back);
  }
  const searchButton = Object.assign(document.createElement("button"), { type: "button", className: "inf-yt-search", textContent: "Search YouTube", onclick: openYoutubeSearch });
  document.querySelector("#music .ml-playlist-grid")?.after(searchButton);

  // The file input sits transparently over its visible label. This uses a
  // direct user activation, which is more reliable in Android WebViews than
  // calling input.click() from a separate button handler.
  // Open the native chooser from a direct trusted button gesture. This can
  // work around label-overlay handling differences in some Android WebViews.
  importAudioTracks?.addEventListener("click", () => {
    if (importAudioTracks.classList.contains("ml-is-disabled")) return;
    try { audioFilePicker?.click(); }
    catch (error) { alert("This app container did not open the device file picker. Try opening the lounge in Chrome."); }
  });
  audioFilePicker?.addEventListener("change", async () => {
    const files = [...(audioFilePicker.files || [])];
    if (!files.length) return;
    importAudioTracks.classList.add("ml-is-disabled");
    importAudioTracks.setAttribute("aria-disabled", "true");
    const importLabelText = importAudioTracks.querySelector("span");
    if (importLabelText) importLabelText.textContent = "Importing…";
    try {
      for (const file of files) {
        const isVideo = file.type.startsWith("video/") || /\.(mp4|m4v|webm|mov|mkv)$/i.test(file.name);
        if (!isVideo && !file.type.startsWith("audio/") && !/\.(mp3|m4a|wav|ogg|aac|flac)$/i.test(file.name)) continue;
        const id = makeId();
        await saveAudioBlob(id, file);
        const title = file.name.replace(/\.[^.]+$/, "");
        tracks.push({ id, playlist: currentPlaylist, source: "local", media: isVideo ? "video" : "audio", title, artist: isVideo ? "Local video" : "Local audio", duration: "—:—", addedAt: Date.now() });
      }
      saveTrackMetadata();
      renderTrackList();
    } catch (error) {
      alert(`Could not import audio: ${error.message}`);
    } finally {
      audioFilePicker.value = "";
      importAudioTracks.classList.remove("ml-is-disabled");
      importAudioTracks.removeAttribute("aria-disabled");
      const importLabelText = importAudioTracks.querySelector("span");
      if (importLabelText) importLabelText.textContent = "Import audio / video";
    }
  });

  function clearPlayerStage() {
    if (currentAudio) {
      currentAudio.pause();
      currentAudio.removeAttribute("src");
      currentAudio.load();
      currentAudio = null;
    }
    if (currentObjectUrl) {
      URL.revokeObjectURL(currentObjectUrl);
      currentObjectUrl = null;
    }
    if (youtubePlayer) {
      try { youtubePlayer.destroy(); } catch (_) {}
      youtubePlayer = null;
    }
    playerStage.innerHTML = `<div class="ml-player-empty" id="playerEmpty"><div class="ml-video-art"><i data-lucide="audio-lines"></i></div><span class="ml-video-label">INF AUDIO PLAYER</span><span class="ml-video-note">Choose a track to begin listening</span></div>`;
    if (window.lucide) window.lucide.createIcons({ root: playerStage });
    isPlaying = false;
    updatePlaybackButton();
  }
  function updatePlaybackButton() {
    if (!togglePlayback) return;
    togglePlayback.innerHTML = `<i data-lucide="${isPlaying ? "pause" : "play"}"></i>`;
    togglePlayback.setAttribute("aria-label", isPlaying ? "Pause" : "Play");
    if (window.lucide) window.lucide.createIcons({ root: togglePlayback });
  }
  function updateNowPlaying(track) {
    nowPlayingTitle.textContent = track.title;
    nowPlayingArtist.textContent = track.artist || (track.source === "youtube" ? "YouTube" : (track.media === "video" ? "Local video" : "Local audio"));
    nowPlayingSource.textContent = track.source === "youtube" ? "YOUTUBE" : (track.media === "video" ? "LOCAL VIDEO" : "LOCAL AUDIO");
  }
  async function ensureYoutubeAPI() {
    if (window.YT?.Player) return;
    if (!youtubeReadyPromise) {
      youtubeReadyPromise = new Promise((resolve, reject) => {
        const previousCallback = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = () => {
          try { if (typeof previousCallback === "function") previousCallback(); } catch (_) {}
          resolve();
        };
        const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
        if (!existing) {
          const script = document.createElement("script");
          script.src = "https://www.youtube.com/iframe_api";
          script.onerror = () => reject(new Error("YouTube player API could not be loaded."));
          document.head.appendChild(script);
        }
      });
    }
    return youtubeReadyPromise;
  }

  // Preload the YouTube API while the user browses the library. This reduces
  // startup delay on mobile; Android/WebView may still enforce a user gesture.
  /* the YouTube API is loaded the first time the Music tab is opened */

  async function playTrack(id, { navigateToVideo = true } = {}) {
    const track = tracks.find((item) => item.id === id);
    if (!track) return;
    currentTrackId = id;
    if (navigateToVideo) showVideo();
    updateNowPlaying(track);
    renderTrackList();
    clearPlayerStage();

    if (track.source === "youtube") {
      playerStage.innerHTML = '<div id="ytPlayer" class="ml-yt-player-host"></div>';
      try {
        await ensureYoutubeAPI();
        youtubePlayer = new YT.Player("ytPlayer", {
          width: "100%", height: "100%", videoId: track.videoId,
          playerVars: { playsinline: 1, rel: 0, modestbranding: 1, autoplay: 1 },
          events: {
            onReady: (event) => { event.target.playVideo(); },
            onStateChange: (event) => {
              if (event.data === YT.PlayerState.PLAYING) isPlaying = true;
              else if ([YT.PlayerState.PAUSED, YT.PlayerState.ENDED, YT.PlayerState.CUED].includes(event.data)) isPlaying = false;
              if (event.data === YT.PlayerState.ENDED) playAdjacent(1);
              updatePlaybackButton();
              renderTrackList();
            },
            onAutoplayBlocked: () => {
              isPlaying = false;
              nowPlayingArtist.textContent = "Autoplay was blocked. Tap Play to start the video.";
              updatePlaybackButton();
            },
            onError: (event) => {
              nowPlayingArtist.textContent = `YouTube playback error (${event.data}). This video may block embedding.`;
              isPlaying = false;
              updatePlaybackButton();
            }
          }
        });
      } catch (error) {
        playerStage.innerHTML = `<div class="ml-player-empty"><strong>Could not load YouTube</strong><span class="ml-video-note">${escapeHTML(error.message)}</span></div>`;
      }
    } else {
      try {
        const blob = await getAudioBlob(track.id);
        if (!blob) throw new Error("The original audio file is missing. Please import it again.");
        currentObjectUrl = URL.createObjectURL(blob);
        playerStage.innerHTML = (track.media === "video" ? `<video id="localVideoPlayer" controls autoplay playsinline preload="metadata"></video>` : `<audio id="localAudioPlayer" controls autoplay playsinline preload="metadata"></audio>`);
        currentAudio = playerStage.querySelector(track.media === "video" ? "video" : "audio");
        currentAudio.src = currentObjectUrl;
        currentAudio.addEventListener("play", () => { isPlaying = true; updatePlaybackButton(); });
        currentAudio.addEventListener("pause", () => { isPlaying = false; updatePlaybackButton(); });
        currentAudio.addEventListener("ended", () => playAdjacent(1));
        currentAudio.addEventListener("loadedmetadata", () => {
          track.duration = formatDuration(currentAudio.duration);
          saveTrackMetadata();
          renderTrackList();
        });
        currentAudio.addEventListener("error", () => {
          nowPlayingArtist.textContent = "This file format could not be played here (MP4 H.264, WebM, MP3, M4A, WAV and OGG are supported).";
        });
        const playPromise = currentAudio.play();
        if (playPromise?.catch) playPromise.catch(() => {
          nowPlayingArtist.textContent = "Tap play in the audio controls to start playback.";
        });
      } catch (error) {
        playerStage.innerHTML = `<div class="ml-player-empty"><strong>Could not open audio</strong><span class="ml-video-note">${escapeHTML(error.message)}</span></div>`;
      }
    }
    renderTrackList();
  }
  function getCurrentTrackIndex() {
    return getCurrentTracks().findIndex((track) => track.id === currentTrackId);
  }
  function playAdjacent(direction) {
    const list = getCurrentTracks();
    if (!list.length) return;
    const index = getCurrentTrackIndex();
    const nextIndex = (index + direction + list.length) % list.length;

    // Previous/Next changes the active track without changing the user's
    // current library section. Track-row selection still opens the video view.
    const isVideoVisible = !videoView.classList.contains("ml-is-hidden");
    const isSongsVisible = !songList.classList.contains("ml-is-hidden");
    const isPlaylistsVisible = !playlistGrid.classList.contains("ml-is-hidden");
    const hasVisibleLibraryView = isVideoVisible || isSongsVisible || isPlaylistsVisible;
    playTrack(list[nextIndex].id, { navigateToVideo: !hasVisibleLibraryView || isVideoVisible });
  }
  function stopCurrentPlayback() {
    clearPlayerStage();
    currentTrackId = null;
    nowPlayingTitle.textContent = "Nothing playing";
    nowPlayingArtist.textContent = "Choose a track from your library";
    nowPlayingSource.textContent = "READY";
    renderTrackList();
  }
  togglePlayback?.addEventListener("click", () => {
    if (currentAudio) {
      if (currentAudio.paused) currentAudio.play().catch(() => {});
      else currentAudio.pause();
    } else if (youtubePlayer?.getPlayerState) {
      const state = youtubePlayer.getPlayerState();
      if (state === YT.PlayerState.PLAYING) youtubePlayer.pauseVideo();
      else youtubePlayer.playVideo();
    }
  });
  previousTrack?.addEventListener("click", () => playAdjacent(-1));
  nextTrack?.addEventListener("click", () => playAdjacent(1));
  expandPlayer?.addEventListener("click", () => {
    videoView.classList.toggle("ml-is-expanded");
    expandPlayer.innerHTML = `<i data-lucide="${videoView.classList.contains("ml-is-expanded") ? "minimize-2" : "maximize-2"}"></i>`;
    if (window.lucide) window.lucide.createIcons({ root: expandPlayer });
  });

  // Initialize playlist counts and saved track library.
  function updatePlaylistCounts() {
    document.querySelectorAll("[data-playlist]").forEach((card) => {
      const key = card.dataset.playlist;
      const count = tracks.filter((track) => track.playlist === key).length;
      const countNode = card.querySelector(".ml-playlist-count");
      if (countNode) countNode.textContent = `${count} ${count === 1 ? "song" : "songs"}`;
    });
  }
  updatePlaylistCounts();
  document.querySelectorAll("[data-playlist]").forEach((card) => {
    const originalHandler = card;
    // Counts are derived from the saved local library; no demo tracks are preloaded.
  });
  const originalSaveTracks = saveTrackMetadata;
  saveTrackMetadata = function() { originalSaveTracks(); updatePlaylistCounts(); };
  renderTrackList();

  // Live microphone response is limited to the circular rings around Infinity.
  // The Infinity artwork, footer label/icon and mini-wave remain independent.
  const micOn = document.getElementById("micOn");
  const micOff = document.getElementById("micOff");
  const avatarStage = document.querySelector(".ml-avatar-stage");
  const ringBars = [...document.querySelectorAll(".ml-audio-ring .ml-ring-bar")];
  let micStream = null;
  let micContext = null;
  let micAnalyser = null;
  let micFrame = 0;
  let micActive = false;
  let smoothedLevel = 0;

  function setMicUI(active) {
    micOn?.classList.toggle("ml-is-on", active);
    micOff?.classList.toggle("ml-is-on", !active);
    avatarStage?.classList.toggle("ml-is-listening", active);
    avatarStage?.classList.toggle("ml-is-muted", !active);
    if (!active) {
      avatarStage?.style.setProperty("--audio-level", "0");
      ringBars.forEach((bar) => { bar.style.height = ""; bar.style.opacity = ""; });
    }
  }

  function stopMicrophone() {
    micActive = false;
    if (micFrame) cancelAnimationFrame(micFrame);
    micFrame = 0;
    if (micStream) micStream.getTracks().forEach((track) => track.stop());
    micStream = null;
    if (micContext) micContext.close().catch(() => {});
    micContext = null;
    micAnalyser = null;
    smoothedLevel = 0;
    setMicUI(false);
  }

  function animateAvatarAudio() {
    if (!micActive || !micAnalyser) return;
    const samples = new Uint8Array(micAnalyser.frequencyBinCount);
    micAnalyser.getByteFrequencyData(samples);
    let total = 0;
    // Ignore the very lowest bins (handling noise/rumble) for steadier response.
    for (let i = 2; i < Math.min(samples.length, 42); i++) total += samples[i];
    const count = Math.max(1, Math.min(samples.length, 42) - 2);
    const raw = total / count / 255;
    // Medium sensitivity: audible speech/music produces a clear but controlled ring motion.
    const targetLevel = Math.max(0, Math.min(1, (raw - .018) * 4.2));
    smoothedLevel += (targetLevel - smoothedLevel) * (targetLevel > smoothedLevel ? .30 : .16);
    const level = Math.max(0, Math.min(1, smoothedLevel));
    avatarStage?.style.setProperty("--audio-level", level.toFixed(3));

    ringBars.forEach((bar, index) => {
      const bin = 2 + ((index * 2) % Math.max(1, count));
      const sample = (samples[bin] || 0) / 255;
      const pulse = Math.max(level * .38, sample * .78 + level * .22);
      const base = index % 5 === 0 ? 21 : index % 3 === 0 ? 15 : 10;
      bar.style.height = `${base + pulse * 31}px`;
      bar.style.opacity = String(.58 + pulse * .42);
    });
    micFrame = requestAnimationFrame(animateAvatarAudio);
  }

  async function startMicrophone() {
    if (micActive) return;
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false });
      micStream = stream;
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) throw new Error("Audio analysis is not supported in this browser.");
      micContext = new AudioContextClass();
      if (micContext.state === "suspended") await micContext.resume();
      micAnalyser = micContext.createAnalyser();
      micAnalyser.fftSize = 256;
      micAnalyser.smoothingTimeConstant = .68;
      micContext.createMediaStreamSource(stream).connect(micAnalyser);
      micActive = true;
      setMicUI(true);
      animateAvatarAudio();
    } catch (error) {
      stopMicrophone();
      console.warn("Microphone could not be started.", error);
      window.INFFiles?.toast(`Microphone error: ${error.name}. Allow Microphone in Android app permissions.`, 9000);
    }
  }

  setMicUI(false);
  micOn?.addEventListener("click", startMicrophone);
  micOff?.addEventListener("click", stopMicrophone);
  document.addEventListener("visibilitychange", () => { if (document.hidden && micActive) stopMicrophone(); });
  window.addEventListener("pagehide", stopMicrophone);

  // ---- panel integration ---------------------------------------------------
  function applyGlass() {
    const value = localStorage.getItem("inf_clock_glass_opacity") || "24";
    section.style.setProperty("--ml-glass", String(Number(value) || 0));
    section.classList.toggle("ml-clear-glass", localStorage.getItem("inf_clock_clear_glass") === "1");
  }
  applyGlass();
  window.addEventListener("inf-glass-change", applyGlass);
  window.addEventListener("storage", applyGlass);
  const nowText = document.getElementById("ml-now-text");
  const liveText = document.getElementById("mlLiveText");
  function syncNowPlaying() {
    const track = tracks.find((item) => item.id === currentTrackId);
    if (nowText) nowText.textContent = track ? track.title : "Nothing playing";
    if (liveText) liveText.textContent = track ? (isPlaying ? "NOW PLAYING" : "PAUSED") : "LOUNGE READY";
  }
  const basePlaybackButton = updatePlaybackButton;
  updatePlaybackButton = function () { basePlaybackButton(); syncNowPlaying(); };
  const baseNowPlaying = updateNowPlaying;
  updateNowPlaying = function (track) { baseNowPlaying(track); syncNowPlaying(); };
  const baseStop = stopCurrentPlayback;
  stopCurrentPlayback = function () { baseStop(); syncNowPlaying(); };
  syncNowPlaying();

  new MutationObserver(() => {
    if (section.classList.contains("active")) ensureYoutubeAPI().catch(() => {});
    else if (micActive) stopMicrophone();          // never keep listening while another tab is open
  }).observe(section, { attributes: true, attributeFilter: ["class"] });

  window.INFMusic = {
    play: (id) => playTrack(id, { navigateToVideo: false }),
    stop: () => { currentAudio?.pause(); youtubePlayer?.pauseVideo?.(); },
    getTracks: () => tracks.slice(),
    nowPlaying: () => tracks.find((item) => item.id === currentTrackId) || null,
    isMicActive: () => micActive,
    startMicrophone, stopMicrophone
  };
})();
