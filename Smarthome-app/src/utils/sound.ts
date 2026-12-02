import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const SOUND_STORAGE_KEY = 'smarthome_ui_sound_enabled';

type SoundKind = 'tap' | 'toggleOn' | 'toggleOff';

let soundEnabled = true;
let audioModeReady = false;
let webAudioCtx: AudioContext | null = null;
const nativePlayers: Partial<Record<SoundKind, AudioPlayer>> = {};

const SOUND_SOURCES: Record<SoundKind, number> = {
  tap: require('../../assets/sounds/tap.wav'),
  toggleOn: require('../../assets/sounds/toggle_on.wav'),
  toggleOff: require('../../assets/sounds/toggle_off.wav'),
};

export async function hydrateSoundPreference(): Promise<boolean> {
  try {
    const stored = await AsyncStorage.getItem(SOUND_STORAGE_KEY);
    if (stored === 'false') {
      soundEnabled = false;
    } else if (stored === 'true') {
      soundEnabled = true;
    }
  } catch {
    // ignore storage errors
  }
  return soundEnabled;
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

export async function setSoundEnabled(enabled: boolean): Promise<boolean> {
  soundEnabled = enabled;
  try {
    await AsyncStorage.setItem(SOUND_STORAGE_KEY, String(enabled));
  } catch {
    // ignore storage errors
  }
  if (enabled) {
    playTapFeedback();
  }
  return soundEnabled;
}

function playWebSynth(kind: SoundKind) {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) {
      return;
    }
    if (!webAudioCtx) {
      webAudioCtx = new AudioCtx();
    }
    if (webAudioCtx.state === 'suspended') {
      void webAudioCtx.resume();
    }

    const now = webAudioCtx.currentTime;
    const osc = webAudioCtx.createOscillator();
    const gain = webAudioCtx.createGain();
    osc.connect(gain);
    gain.connect(webAudioCtx.destination);

    if (kind === 'tap') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.028);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.09, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.032);
      osc.start(now);
      osc.stop(now + 0.035);
    } else if (kind === 'toggleOn') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.setValueAtTime(920, now + 0.032);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.1, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);
      osc.start(now);
      osc.stop(now + 0.09);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(380, now + 0.06);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.085, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.068);
      osc.start(now);
      osc.stop(now + 0.07);
    }
  } catch {
    // ignore browser audio policy errors
  }
}

async function playNativeSound(kind: SoundKind) {
  try {
    if (!audioModeReady) {
      audioModeReady = true;
      await setAudioModeAsync({
        playsInSilentMode: false,
        shouldPlayInBackground: false,
        interruptionMode: 'mixWithOthers',
      });
    }
    let player = nativePlayers[kind];
    if (!player) {
      player = createAudioPlayer(SOUND_SOURCES[kind]);
      player.volume = 0.45;
      nativePlayers[kind] = player;
    }
    await player.seekTo(0);
    player.play();
  } catch {
    // ignore native audio playback errors
  }
}

export function playTapFeedback() {
  if (!soundEnabled) {
    return;
  }
  if (Platform.OS === 'web') {
    playWebSynth('tap');
    return;
  }
  void Haptics.selectionAsync().catch(() => {});
  void playNativeSound('tap');
}

export function playTabFeedback() {
  if (!soundEnabled) {
    return;
  }
  if (Platform.OS === 'web') {
    playWebSynth('tap');
    return;
  }
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  void playNativeSound('tap');
}

export function playToggleFeedback(isOn: boolean) {
  if (!soundEnabled) {
    return;
  }
  const kind: SoundKind = isOn ? 'toggleOn' : 'toggleOff';
  if (Platform.OS === 'web') {
    playWebSynth(kind);
    return;
  }
  void Haptics.impactAsync(
    isOn
      ? Haptics.ImpactFeedbackStyle.Medium
      : Haptics.ImpactFeedbackStyle.Light,
  ).catch(() => {});
  void playNativeSound(kind);
}
