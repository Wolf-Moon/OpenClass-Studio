/** Serialized into the player. Native volume remains the master knob; gain only boosts above 100%. */
export function applyMediaVolume(media: HTMLMediaElement, value = 1, dispose = false) {
  const element = media as HTMLMediaElement & {
    __ocAudio?: {
      source: MediaElementAudioSourceNode;
      gain: GainNode;
      resume: () => void;
      connected: boolean;
    };
  };
  const host = window as typeof window & {
    __ocAudioContext?: AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  if (dispose) {
    if (element.__ocAudio) {
      element.__ocAudio.source.disconnect();
      element.__ocAudio.gain.disconnect();
      element.__ocAudio.connected = false;
      media.removeEventListener('play', element.__ocAudio.resume);
    }
    return;
  }
  const volume = Number.isFinite(value) ? Math.max(0, Math.min(5, value)) : 1;
  media.volume = Math.min(1, volume);
  if (volume > 1 && !element.__ocAudio) {
    const Context = window.AudioContext ?? host.webkitAudioContext;
    if (!Context) {
      media.dataset.volumeBoostUnavailable = 'true';
      return;
    }
    try {
      const context = host.__ocAudioContext ?? (host.__ocAudioContext = new Context());
      const source = context.createMediaElementSource(media),
        gain = context.createGain();
      const resume = () => {
        void context.resume().catch(() => {});
      };
      element.__ocAudio = { source, gain, resume, connected: false };
    } catch {
      media.dataset.volumeBoostUnavailable = 'true';
      return;
    }
  }
  const node = element.__ocAudio;
  if (node) {
    if (!node.connected) {
      node.source.connect(node.gain);
      node.gain.connect(host.__ocAudioContext!.destination);
      media.addEventListener('play', node.resume);
      node.connected = true;
    }
    node.gain.gain.value = volume > 1 ? volume : 1;
    node.resume();
  }
  delete media.dataset.volumeBoostUnavailable;
  media.dataset.requestedVolume = String(volume);
}
